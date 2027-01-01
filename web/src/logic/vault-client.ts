import { createPublicClient, createWalletClient, custom, encodeFunctionData, http, keccak256, parseAbi, parseEventLogs,
  BaseError, ContractFunctionRevertedError, InsufficientFundsError, type Hex, type PublicClient, type TransactionReceipt } from 'viem'
import { bscTestnet } from 'viem/chains'
import { network, type Address, type Target } from './network'
import { formatAmount } from './amount'
import { depositLimit, goalDeposit } from './goal-deposit'
import { positions } from './goal-positions'
import type { Cipher, Pair } from './cipher'
import { drop, dropOld, keep, notes, sentOff, waiting } from './conversions'
import { openedAmounts } from './reading-key'
import type { Provider } from './wallet-read'

const vaultAbi = parseAbi([
  'function depositsOpen() view returns (bool)', 'function pausedUntil() view returns (uint48)',
  'function currentRound() view returns (uint256)', 'function roundsOf(address) view returns (uint256[])',
  'function rounds(uint256) view returns (uint8 phase, uint48 closesAt, uint48 closedAt, uint48 payableAt, uint32 people, bytes32 total, bytes32 share)',
  'function settled(uint256, address) view returns (bool)',
  'function requestOf(uint256, address) view returns (bytes32)', 'function requestSource(uint256, address) view returns (bytes32)',
  'function owedTo(address) view returns (bytes32)', 'function goalBalance(bytes32) view returns (bytes32)',
  'function goalTerms(address, bytes32) view returns (bytes32 principal, uint48 unlockAt)',
  'function requestGoal(bytes32 goal, bytes32 handle, bytes proof)', 'function finishRound()', 'function collect(uint256 id)',
  'function withdraw()', 'function lockGoal(bytes32 goal, bytes32 expected, uint16 daysLocked)', 'function releaseGoal(bytes32 goal)',
  'error Paused()', 'error VaultFull()', 'error MixedSources()', 'error WrongPhase()', 'error TooEarly()', 'error NothingToDo()',
  'error InvalidTerm()', 'error InvalidGoal()', 'error TermUnavailable()',
])
const tokenAbi = parseAbi([
  'function confidentialBalanceOf(address) view returns (bytes32)', 'function wrap(address to, uint256 amount)',
  'function confidentialTransferAndCall(address to, bytes32 handle, bytes proof, bytes data)',
  'function unwrap(address from, address to, bytes32 handle, bytes proof)',
  'function finalizeUnwrap(bytes32 id, uint64 amount, bytes proof)', 'function unwrapRequester(bytes32) view returns (address)',
  'event UnwrapRequested(address indexed receiver, bytes32 indexed id, bytes32 amount)',
  'error Paused()', 'error VaultFull()',
])
const plainAbi = parseAbi(['function balanceOf(address) view returns (uint256)', 'function mint(address to, uint256 amount)',
  'function allowance(address, address) view returns (uint256)', 'function approve(address, uint256) returns (bool)'])

const phases = ['None', 'Open', 'Closed', 'Computed', 'Void'] as const
export type VaultRound = { id: bigint; phase: (typeof phases)[number]; closesAt: number; payableAt: number; people: number }
export type Position = { id: Hex; handle: Hex; flexible: bigint; locked: bigint; unlockAt: number }
export type Ask = { round: VaultRound; goal: Hex; amount: bigint }
export type Account = {
  plain: bigint; wallet: bigint; owed: bigint; positions: Position[]; asks: Ask[]; conversions: Hex[]
  round: VaultRound; open: boolean; pausedUntil: number; time: number
}
/** Something the saver should read. `again`: the same action can be checked without sending it twice.
 *  `maybe`: a transaction may have gone out. */
export class Stop extends Error {
  readonly again: boolean
  readonly maybe: boolean
  constructor(message: string, again = false, maybe = again) { super(message); this.again = again; this.maybe = maybe }
}
export type Tell = (text: string, hash?: Hex) => void
export type Vault = ReturnType<typeof openVault>

const cancelled = 'You cancelled in your wallet.'
const unsent = ' Nothing was sent.'
/** Stopping partway: "nothing was sent" is only true of the first step, so later steps say where the money is. */
const partway = (stop: Stop, where: string) => new Stop(stop.message.replace(unsent, '') + ' ' + where, stop.again, stop.maybe)
const unsure = 'We can’t tell yet whether this went through. Check your wallet’s activity before you try again.'
const lostConversion = 'We can’t tell yet whether the conversion started. If your wallet’s activity shows it, check its transaction hash in Activity to finish it.'
const refusals: Record<string, string> = {
  Paused: 'New deposits are paused for now. Withdrawals still work.', VaultFull: 'The vault has reached its deposit count.',
  MixedSources: 'You already asked from another goal in this round. Use that goal or wait for the next round.',
  WrongPhase: 'This round has already moved on. Show your numbers again.', TooEarly: 'It is too early for this step. Wait for the timer.',
  NothingToDo: 'There is nothing left to do here. Show your numbers again.', InvalidTerm: 'This goal already has a lock.',
  InvalidGoal: 'This goal changed. Show your numbers again.', TermUnavailable: 'This lock has not ended yet.',
}
const kept = 'Collected. The money is now in your private wallet balance and its amount is still hidden. Keep it private, or convert it below to spend it.'
const changed = 'Your balance changed. Enter the amount again.'
const digits = (amount: bigint) => formatAmount(amount, amount % 10000n !== 0n)
const wait = (ms: number) => new Promise(done => setTimeout(done, ms))
/** Zama's service learns about a new amount a few seconds after the chain does. A refusal by the saver is never repeated. */
async function patient<T>(job: () => Promise<T>) {
  for (let turn = 1; ; turn++) {
    try { return await job() } catch (error) {
      if (turn === 4 || error instanceof Stop || code(error) === 4001) throw error
      await wait(turn * 2000)
    }
  }
}
const zero = (handle: Hex) => BigInt(handle) === 0n
const code = (error: unknown) => {
  for (let e = error as { code?: unknown; cause?: unknown } | undefined, i = 0; e && i < 8; e = e.cause as typeof e, i++)
    if (typeof e.code === 'number') return e.code
}

/** One wallet, one verified vault. Values and the reading key stay in memory and go when it is closed. */
export function openVault(provider: Provider, owner: Address, target: Target, report: (hash: Hex, state: 'pending' | 'success' | 'failed' | 'replaced', kind?: string, was?: Hex) => void) {
  const vault = target.queue, token = network.token, plain = network.plain
  const client = createPublicClient({ chain: bscTestnet, pollingInterval: 1500,
    transport: http(network.rpc, { batch: { batchSize: 40 }, timeout: 15000,
      fetchOptions: { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' } }) }) as PublicClient
  const signer = createWalletClient({ account: owner, chain: bscTestnet, transport: custom(provider, { retryCount: 0 }) })
  const opened = openedAmounts<Hex, bigint>()
  // The newest block in which each open conversion was seen waiting.
  const met = new Map<Hex, bigint>()
  const past = new Set<bigint>()
  const kinds = new Map<string, string>()
  const seen = (hash: Hex, state: 'pending' | 'success' | 'failed' | 'replaced', was?: Hex) => report(hash, state, kinds.get((was ?? hash).toLowerCase()), was)
  let closed = false
  let trusted: Promise<void> | undefined
  let engine: Promise<Cipher> | undefined
  let deposit: { check(): Promise<string> } | undefined

  async function guard() {
    if (closed) throw new Stop('Your wallet changed. Connect again.')
    const [account] = await provider.request({ method: 'eth_accounts' }) as string[]
    if (closed || account?.toLowerCase() !== owner || await provider.request({ method: 'eth_chainId' }) !== '0x61')
      throw new Stop('Your wallet or network changed. Connect again on BSC Testnet.')
  }
  // The code on the network must be the code that was reviewed, before any number or button is trusted.
  function trust() {
    return trusted ??= client.getCode({ address: vault }).then(found => {
      if (!found || keccak256(found) !== target.runtimeHash) throw new Stop('The vault could not be verified. Nothing was sent.')
    }).catch(error => { trusted = undefined; throw error })
  }
  function cipher() {
    return engine ??= import('./cipher').then(m => m.openCipher(owner, [vault, token], signer))
      .catch(error => { engine = undefined; throw error })
  }
  async function reveal(pairs: Pair[], now: number) {
    const known = opened.get()
    const missing = pairs.filter((p, i) => !zero(p.handle) && !known.has(p.handle) && pairs.findIndex(o => o.handle === p.handle) === i)
    if (missing.length) {
      await guard()
      const values = await patient(async () => (await cipher()).reveal(missing, now))
      missing.forEach((p, i) => known.set(p.handle, values[i]))
    }
    return pairs.map(p => zero(p.handle) ? 0n : known.get(p.handle)!)
  }
  async function round(id: bigint, blockNumber: bigint): Promise<VaultRound> {
    const [phase, closesAt, , payableAt, people] = await client.readContract({ address: vault, abi: vaultAbi, functionName: 'rounds', args: [id], blockNumber })
    return { id, phase: phases[phase] ?? 'None', closesAt, payableAt, people }
  }
  /** Rounds this wallet asked in and has not settled, newest first. A settled round never changes, so it is read once. */
  async function joined(blockNumber: bigint) {
    const at = { address: vault, abi: vaultAbi, blockNumber } as const
    const ids = (await client.readContract({ ...at, functionName: 'roundsOf', args: [owner] })).filter(id => !past.has(id))
    const done = await Promise.all(ids.map(id => client.readContract({ ...at, functionName: 'settled', args: [id, owner] })))
    ids.forEach((id, i) => { if (done[i]) past.add(id) })
    return ids.filter((_, i) => !done[i]).reverse()
  }
  /** Reads a conversion's number from its receipt and stores it, so a reload or a slow network cannot lose it. */
  async function file(hash: Hex, receipt: TransactionReceipt) {
    const [event] = parseEventLogs({ abi: tokenAbi, eventName: 'UnwrapRequested', logs: receipt.logs.filter(l => l.address.toLowerCase() === token.toLowerCase()) })
    // The conversion belongs to the wallet it pays, whoever is connected when its receipt is read.
    if (event) met.set(event.args.id, receipt.blockNumber)
    // The first note goes only when the second one is stored.
    if (!event || await keep(waiting, event.args.receiver, event.args.id, receipt.blockNumber)) await drop(sentOff, hash)
    return event?.args.id
  }
  async function snapshot(signal: AbortSignal): Promise<Account> {
    const next = await positions(client, vault, owner, () => closed ? undefined : owner, signal, network.id)
    const rows: Awaited<ReturnType<typeof next>>['rows'] = []
    let page
    do { page = await next(); rows.push(...page.rows) } while (page.more)
    const { blockNumber } = page
    await Promise.all((await notes(sentOff, owner)).map(async hash => {
      const receipt = await client.getTransactionReceipt({ hash }).catch(() => undefined)
      if (receipt) await file(hash, receipt)
    }))
    const at = { address: vault, abi: vaultAbi, blockNumber } as const
    const [block, coins, held, owed, open, pausedUntil, current] = await Promise.all([
      client.getBlock({ blockNumber }),
      client.readContract({ address: plain, abi: plainAbi, functionName: 'balanceOf', args: [owner], blockNumber }),
      client.readContract({ address: token, abi: tokenAbi, functionName: 'confidentialBalanceOf', args: [owner], blockNumber }),
      client.readContract({ ...at, functionName: 'owedTo', args: [owner] }),
      client.readContract({ ...at, functionName: 'depositsOpen' }), client.readContract({ ...at, functionName: 'pausedUntil' }),
      client.readContract({ ...at, functionName: 'currentRound' }),
    ])
    const [now, ids, unfinished] = await Promise.all([round(current, blockNumber), joined(blockNumber),
      notes(waiting, owner).then(list => Promise.all(list.map(async id => [id, (await client.readContract({ address: token, abi: tokenAbi,
        functionName: 'unwrapRequester', args: [id], blockNumber })).toLowerCase()] as const)))])
    const asks = await Promise.all(ids.map(async id => {
      const args = [id, owner] as const
      const [info, handle, goal] = await Promise.all([id === current ? now : round(id, blockNumber),
        client.readContract({ ...at, functionName: 'requestOf', args }), client.readContract({ ...at, functionName: 'requestSource', args })])
      return { round: info, handle, goal }
    }))
    for (const [id, who] of unfinished) if (/^0x0+$/.test(who)) await dropOld(waiting, id, { block: blockNumber, time: Number(block.timestamp) * 1000 })
      else met.set(id, blockNumber)
    signal.throwIfAborted()
    const mine = (handle: Hex) => ({ handle, contract: vault })
    const values = await reveal([{ handle: held, contract: token }, mine(owed), ...rows.flatMap(r => [mine(r.flexible), mine(r.locked)]),
      ...asks.map(a => mine(a.handle))], Number(block.timestamp))
    signal.throwIfAborted()
    await guard()
    const [walletAmount, owedAmount] = values
    return { plain: coins, wallet: walletAmount, owed: owedAmount, open, pausedUntil, round: now, time: Number(block.timestamp),
      positions: rows.map((r, i) => ({ id: r.id, handle: r.flexible, flexible: values[2 + 2 * i], locked: values[3 + 2 * i], unlockAt: r.unlockAt })),
      asks: asks.map((a, i) => ({ round: a.round, goal: a.goal, amount: values[2 + 2 * rows.length + i] })),
      conversions: unfinished.filter(([, who]) => who === owner).map(([id]) => id) }
  }
  /** Public nodes sit behind one address and can lag each other by a block, so an incomplete read is tried again. */
  async function read(signal = new AbortController().signal) {
    await guard()
    await trust()
    for (let turn = 0; ; turn++) {
      try { return await snapshot(signal) } catch (error) {
        if (signal.aborted || closed || error instanceof Stop) throw error
        if (code(error) === 4001) throw new Stop('Reading your private savings needs a signature. It moves no money and lets this page read your amounts for one day. Sign it only here.')
        if (turn === 2) throw error
        await wait(1200)
      }
    }
  }
  const penniless = 'You need more tBNB for the network fee. It is free: BNB Chain gives it on Telegram and Discord. Nothing was sent.'
  function explain(error: unknown) {
    const revert = error instanceof BaseError && error.walk(e => e instanceof ContractFunctionRevertedError)
    const name = revert instanceof ContractFunctionRevertedError ? revert.data?.errorName : undefined
    if (name && refusals[name]) return refusals[name]
    if (error instanceof BaseError && error.walk(e => e instanceof InsufficientFundsError)) return penniless
  }
  type Call = { address: Address; abi: any; functionName: string; args?: readonly unknown[] }
  /** Asks the wallet for one transaction. Everything that can be checked is checked before the prompt opens. */
  async function send(call: Call, tell: Tell, text: string, leaving?: () => void): Promise<Hex> {
    await trust()
    tell(text + ' Checking the fee…')
    let gas = 0n
    for (let turn = 0; ; turn++) {
      try { gas = await client.estimateContractGas({ ...call, account: owner } as any); break } catch (error) {
        const reason = explain(error)
        // A node that has not seen the previous step yet answers with a plain refusal.
        if (turn === 4 || (reason && turn >= 1)) throw new Stop(reason ?? 'The network refused this step. Nothing was sent.')
        await wait(1500)
      }
    }
    gas = gas * 6n / 5n
    // The estimate succeeds without fee money. If the balance cannot be read, the wallet still has the last word.
    const short = await Promise.all([client.getBalance({ address: owner }), client.getGasPrice()]).then(([held, price]) => held < gas * price, () => false)
    if (short) throw new Stop(penniless)
    await guard()
    tell(text + ' Confirm in your wallet.')
    leaving?.()
    try {
      const hash = await signer.sendTransaction({ to: call.address, data: encodeFunctionData(call as any), gas })
      if (!/^0x[\da-f]{64}$/i.test(hash)) throw Error('Bad hash')
      kinds.set(hash.toLowerCase(), call.functionName)
      seen(hash, 'pending')
      return hash
    } catch (error) {
      if (code(error) === 4001) throw new Stop(cancelled + unsent)
      throw new Stop(unsure, false, true)
    }
  }
  /** `moved` hears about the same transaction sent again with a higher fee. Without it, a new hash counts as unknown.
   *  `gone` hears that another transaction took its place, so this one will never have a receipt. */
  async function settled(hash: Hex, moved?: (hash: Hex) => void, gone?: () => void) {
    let receipt
    let same = false, faster = false
    try {
      receipt = await client.waitForTransactionReceipt({ hash, timeout: 90000, onReplaced: ({ reason, transaction }) => {
        faster = reason === 'repriced'
        if (faster && moved) { same = true; moved(transaction.hash) }
      } })
    } catch { throw new Stop(unsure, false, true) }
    // A sped-up or cancelled transaction comes back under another hash.
    const mined = receipt.transactionHash.toLowerCase() === hash.toLowerCase()
    if (mined || faster) seen(receipt.transactionHash, receipt.status === 'success' ? 'success' : 'failed', mined ? undefined : hash)
    else { seen(hash, 'replaced'); gone?.() }
    if (!same && !mined) throw new Stop(unsure, false, true)
    if (receipt.status !== 'success') throw new Stop('The network rejected this step. Your savings did not change. The fee was spent.')
    return receipt
  }
  async function act(call: Call, tell: Tell, text: string) {
    const hash = await send(call, tell, text)
    tell(text + ' Waiting for the network…', hash)
    return settled(hash)
  }
  async function sealed(contract: Address, amount: bigint) {
    await guard()
    try { return await (await cipher()).encrypt(contract, amount) } catch {
      throw new Stop('Encryption is not available right now. Nothing was sent.')
    }
  }
  const locking = 'Encrypting the amount on this device. This can take a minute, or longer on a phone. Keep this tab open.'

  return {
    owner,
    close() { closed = true; opened.forget(); void engine?.then(e => e.close(), () => {}) },
    read,
    async mint(tell: Tell) {
      await act({ address: plain, abi: plainAbi, functionName: 'mint', args: [owner, 1_000_000_000n] }, tell, 'Getting 1,000 USDCMock.')
      return '1,000 USDCMock added. It has no cash value.'
    },
    /** Uses private wallet money first. `shown` is the public amount the saver saw on screen, zero when there was none.
     *  It may cover more than the missing part, never less. A repeat starts from what is really there. */
    async deposit(goal: Hex, amount: bigint, shown: bigint, tell: Tell, leaving?: () => void) {
      deposit = undefined
      const start = await read()
      if (!start.open) throw new Stop(refusals.Paused)
      // Reading needs a signature from the address's own key. An account with an add-on (0xef0100) still has one, a contract does not.
      const code = await client.getCode({ address: owner })
      if (code && !/^0x(ef0100|$)/i.test(code)) throw new Stop('This wallet is a smart contract account. It could deposit here but never read or withdraw its savings. Use an ordinary wallet. Nothing was sent.')
      if (amount <= 0n || amount > depositLimit || amount > start.plain + start.wallet) throw new Stop(changed)
      const missing = amount > start.wallet ? amount - start.wallet : 0n
      const wrapped = missing && shown
      // What the saver agreed to show must still fit. Never show a different amount instead.
      if (wrapped < missing || wrapped > start.plain) throw new Stop(changed)
      const rest = start.wallet + wrapped - amount
      // Zama's service has to accept the encrypted amount first, so an outage stops here, before any money moves.
      tell(locking)
      const ready = await sealed(token, amount)
      if (missing) {
        // An exact amount is left out, because these lines stay on screen after the saver hides the numbers.
        const part = wrapped > missing ? digits(wrapped) + ' USDCMock' : 'this amount'
        const allowed = await client.readContract({ address: plain, abi: plainAbi, functionName: 'allowance', args: [owner, token] })
        if (allowed !== wrapped) await act({ address: plain, abi: plainAbi, functionName: 'approve', args: [token, wrapped] }, tell, 'Step 1 of 3: allow ' + part + ' only.')
        await act({ address: token, abi: tokenAbi, functionName: 'wrap', args: [owner, wrapped] }, tell, 'Step 2 of 3: make ' + part + ' private.')
          .catch(error => { throw error instanceof Stop && !error.maybe ? partway(error, 'Your money did not move. The amount you allowed is public.') : error })
      }
      const last = missing ? 'Step 3 of 3: deposit.' : 'Deposit.'
      const halfway = 'Your money is already private and safe in your wallet. Enter the same amount to finish, or convert it back in Withdrawals.'
      const context = { chain: network.id, owner, token, vault, goal } as const
      let refused: Stop | undefined
      let returned = false
      let sent = false
      let evidence: ReturnType<typeof compare> | undefined
      async function compare(hash: Hex) {
        const receipt = await settled(hash)
        const side = async (blockNumber: bigint) => {
          const [held, flexible, [principal, unlockAt], count] = await Promise.all([
            client.readContract({ address: token, abi: tokenAbi, functionName: 'confidentialBalanceOf', args: [owner], blockNumber }),
            client.readContract({ address: vault, abi: vaultAbi, functionName: 'goalBalance', args: [goal], account: owner, blockNumber }),
            client.readContract({ address: vault, abi: vaultAbi, functionName: 'goalTerms', args: [owner, goal], blockNumber }),
            client.getTransactionCount({ address: owner, blockNumber })])
          return { handles: [held, flexible, principal], unlockAt: BigInt(unlockAt), count }
        }
        return { receipt, before: await side(receipt.blockNumber - 1n), after: await side(receipt.blockNumber) }
      }
      const controller = goalDeposit({ ...context, amount }, {
        async current() {
          await guard()
          return { ...context, paused: !await client.readContract({ address: vault, abi: vaultAbi, functionName: 'depositsOpen' }) }
        },
        async encrypt() { return ready },
        async transfer([to, handle, proof, data]) {
          try {
            const hash = await send({ address: token, abi: tokenAbi, functionName: 'confidentialTransferAndCall', args: [to, handle, proof, data] }, tell, last, leaving)
            sent = true
            tell(last + ' Waiting for the network…', hash)
            return hash
          } catch (error) { if (error instanceof Stop) refused = error; throw error }
        },
        async inspect(hash) {
          const { receipt, before, after } = await (evidence ??= compare(hash).catch(error => {
            evidence = undefined
            if (error instanceof Stop) refused = error
            throw error
          }))
          tell(last + ' Checking your private balance…', hash)
          const finalized = await finality(receipt.blockNumber, receipt.blockHash)
          const now = Number((await client.getBlock({ blockNumber: receipt.blockNumber })).timestamp)
          // An answer about an older deposit is not an answer about this one.
          if (now < start.time) { evidence = undefined; throw Error('Older receipt') }
          const contracts = [token, vault, vault]
          const values = await reveal([before, after].flatMap(s => s.handles.map((handle, i) => ({ handle, contract: contracts[i] }))), now)
          const side = (i: number, unlockAt: bigint) => ({ ...context, wallet: values[i], flexible: values[i + 1], locked: values[i + 2], unlockAt })
          const result = { hash, finalized, isolated: after.count === before.count + 1, before: side(0, before.unlockAt), after: side(3, after.unlockAt) }
          returned = finalized && result.isolated && values[0] === values[3] && values[1] === values[4]
          return result
        },
      })
      const check = async () => {
        refused = undefined
        const outcome = await controller.confirm()
        if (outcome === 'credited') {
          deposit = undefined
          // No private figure here: this message stays on screen after the saver hides the numbers.
          return 'Deposited. Your private savings went up by exactly this amount.' + (rest ? ' The rest stays private in your wallet for next time.' : '')
        }
        const reason = refused as Stop | undefined
        if (reason && reason.message !== unsure) { deposit = undefined; controller.dispose(); throw missing ? partway(reason, halfway) : reason }
        if (returned) { deposit = undefined; throw new Stop('The vault returned this deposit to your private wallet balance. Nothing was lost.') }
        if (outcome === 'blocked') { deposit = undefined; throw new Stop('Your wallet or the vault changed before the last step. Nothing more was sent.' + (missing ? ' ' + halfway : '')) }
        throw new Stop(sent ? 'Your deposit was sent, but it is not confirmed yet. Check again before you send another.' : unsure, sent, true)
      }
      deposit = { check }
      return check()
    },
    async recheck() {
      if (!deposit) throw new Stop('Show your numbers again to see the result.')
      return deposit.check()
    },
    async ask(goal: Hex, amount: bigint, tell: Tell) {
      tell(locking)
      const [handle, proof] = await sealed(vault, amount)
      await act({ address: vault, abi: vaultAbi, functionName: 'requestGoal', args: [goal, handle, proof] }, tell, 'Asking to withdraw.')
      return 'Request sent. Your money is set aside in this round.'
    },
    async finish(tell: Tell) {
      await act({ address: vault, abi: vaultAbi, functionName: 'finishRound' }, tell, 'Finishing the round.')
      return 'Round finished.'
    },
    async collect(id: bigint, cancelled: boolean, tell: Tell) {
      await act({ address: vault, abi: vaultAbi, functionName: 'collect', args: [id] }, tell, cancelled ? 'Returning the money to your goal.' : 'Collecting.')
      return cancelled ? 'This round was cancelled. The full amount is back in your goal and no fee was taken.' : kept
    },
    async collectOwed(tell: Tell) {
      await act({ address: vault, abi: vaultAbi, functionName: 'withdraw' }, tell, 'Collecting.')
      return kept
    },
    async lock(position: Position, days: number, tell: Tell) {
      await act({ address: vault, abi: vaultAbi, functionName: 'lockGoal', args: [position.id, position.handle, days] }, tell, 'Starting the lock.')
      return 'Locked for ' + days + (days === 1 ? ' day.' : ' days.')
    },
    async release(goal: Hex, tell: Tell) {
      await act({ address: vault, abi: vaultAbi, functionName: 'releaseGoal', args: [goal] }, tell, 'Releasing the lock.')
      return 'Released to the same goal. You can now ask to withdraw it.'
    },
    async convert(amount: bigint, tell: Tell) {
      const { wallet } = await read()
      if (amount <= 0n || amount > wallet) throw new Stop(changed)
      tell('Step 1 of 2. ' + locking)
      const [handle, proof] = await sealed(token, amount)
      const first = 'Step 1 of 2: ask to convert.'
      let hash = await send({ address: token, abi: tokenAbi, functionName: 'unwrap', args: [owner, owner, handle, proof] }, tell, first)
        .catch(error => { throw error instanceof Stop && error.maybe ? new Stop(lostConversion, false, true) : error })
      await keep(sentOff, owner, hash)
      tell(first + ' Waiting for the network…', hash)
      const receipt = await settled(hash, next => { void keep(sentOff, owner, next); void drop(sentOff, hash); hash = next },
        () => void drop(sentOff, hash))
      const id = await file(hash, receipt)
      if (!id) throw new Stop('The conversion started but its number is missing. Keep the transaction hash.')
      return await this.complete(id, tell) + (wallet > amount ? ' The rest stays private.' : '')
    },
    async complete(id: Hex, tell: Tell) {
      tell('Step 2 of 2. Waiting for the public result…')
      let result
      try { result = await patient(async () => (await cipher()).publish(id)) } catch {
        throw new Stop('The conversion is waiting for its public result. Finish it from the withdrawals page.')
      }
      // The token moves all or nothing, and reports zero when the private balance no longer covered the amount.
      if (!result.value) {
        await drop(waiting, id)
        throw new Stop('Nothing was converted. Your private balance was too low by the time the network handled this. No money moved.')
      }
      const done = 'The USDCMock is in your wallet and its amount is public.'
      try { await act({ address: token, abi: tokenAbi, functionName: 'finalizeUnwrap', args: [id, result.value, result.proof] }, tell, 'Step 2 of 2: receive USDCMock.') } catch (error) {
        if (!(error instanceof Stop) || error.maybe) throw error
        // Anyone may do this step, and the money always goes to the wallet that asked. The token then forgets the number.
        // Only a block at or after one that showed it waiting proves that. A node that lags behind says the same about a new conversion.
        const since = met.get(id), head = await client.getBlockNumber({ cacheTime: 0 }).catch(() => 0n)
        const who = since === undefined ? owner : await client.readContract({ address: token, abi: tokenAbi, functionName: 'unwrapRequester',
          args: [id], blockNumber: head > since ? head : since }).catch(() => owner)
        if (!/^0x0+$/.test(who)) throw partway(error, 'Your conversion is still waiting for this step. Finish it in Withdrawals.')
        await drop(waiting, id)
        return 'Converted. Somebody else completed the last step. ' + done
      }
      await drop(waiting, id)
      return 'Converted. ' + done
    },
  }

  async function finality(number: bigint, hash: Hex) {
    for (let turn = 0; turn < 30; turn++) {
      const last = await client.getBlock({ blockTag: 'finalized' })
      if (last.number! >= number) return (await client.getBlock({ blockNumber: number })).hash === hash
      await wait(1500)
    }
    return false
  }
}
