import { createPublicClient, createWalletClient, custom, encodeFunctionData, http, keccak256, parseAbi, parseEventLogs,
  BaseError, ContractFunctionRevertedError, InsufficientFundsError, TransactionNotFoundError, TransactionReceiptNotFoundError, type Hex, type PublicClient, type TransactionReceipt } from 'viem'
import { bscTestnet } from 'viem/chains'
import { network, type Address, type Target } from './network'
import { formatAmount } from './amount'
import { depositLimit, goalDeposit } from './goal-deposit'
import { positions } from './goal-positions'
import type { Cipher, Pair } from './cipher'
import { drop, dropOld, keep, notes, sentOff, waiting } from './conversions'
import { openedAmounts } from './reading-key'
import type { Provider } from './wallet-read'
import { generatePrivateKey, privateKeyToAccount } from './link-key'
import { cardLink, lockProof } from './lock-proof'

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
  'function allowance(address, address) view returns (uint256)', 'function approve(address, uint256) returns (bool)',
  'event Transfer(address indexed from, address indexed to, uint256 value)'])

const listAbi = parseAbi(['function allow(bytes32 handle, address account)', 'function persistAllowed(bytes32, address) view returns (bool)'])
const proofAbi = parseAbi(['function prove(bytes32 goal, bytes32 handle, bytes proof, address reader)',
  'function proofs(address, address) view returns (bytes32 enough, bytes32 atLeast, bytes32 goal, uint48 lockedUntil, uint48 madeAt)',
  'error NoReader()', 'error MissingProof()', 'error NoLock()', 'error PermissionFirst()'])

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
  NoLock: 'This lock has ended, so there is nothing to prove any more.', PermissionFirst: 'The permission from step 1 is not there yet. Try again in a minute.',
}
const kept = 'Collected. The money is now in your private wallet balance and its amount is still hidden.'
const changed = 'Your balance changed. Enter the amount again.'
const digits = (amount: bigint) => formatAmount(amount, amount % 10000n !== 0n)
/** Gas for allowing an amount and making it private, with room. The testnet asked for about 440,000 on 1 January 2027. */
const bothSteps = 600_000n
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
  // The newest block that holds a step of this wallet.
  let newest = 0n
  let closed = false
  let trusted: Promise<void> | undefined
  let engine: Promise<Cipher> | undefined
  let deposit: { check(): Promise<string>; passed?: boolean } | undefined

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
    // A node that does not know this wallet's last step yet would call locked money free. read() asks again.
    if (blockNumber < newest) throw Error('The node is behind')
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
  // Reading needs a signature from the address's own key. An account with an add-on (0xef0100) still has one, a contract does not.
  async function ordinary(why: string) {
    const code = await client.getCode({ address: owner })
    if (code && !/^0x(ef0100|$)/i.test(code)) throw new Stop('This wallet is a smart contract account. ' + why + ' Use an ordinary wallet. Nothing was sent.')
  }
  /** Asked before the balances are read, so a step that finishes in between is already in them. */
  async function queued() {
    // Right after a step a node can be a block behind, so only an answer that stays the same counts.
    for (let turn = 0; turn < 3; turn++) {
      if (turn) await wait(1500)
      const [sent, known] = await Promise.all((['latest', 'pending'] as const).map(blockTag => client.getTransactionCount({ address: owner, blockTag })))
      if (known <= sent) return false
    }
    return true
  }
  /** The goal still holds what the screen showed. A node can be a block behind, so a difference counts only when it stays. */
  async function unchanged(source: Position) {
    for (let turn = 0; turn < 3; turn++) {
      if (turn) await wait(1200)
      if (await client.readContract({ address: vault, abi: vaultAbi, functionName: 'goalBalance', args: [source.id], account: owner }) === source.handle) return true
    }
    return false
  }
  /** Neither waiting nor carried out, as far as the network knows. A node hears of a new transaction a moment late, so it is asked for a while. */
  async function unknown(hash: Hex, turns: number) {
    for (let turn = 0; turn < turns; turn++) {
      if (turn) await wait(2000)
      const found = await Promise.all([client.getTransactionReceipt({ hash }).then(() => true, error => !(error instanceof TransactionReceiptNotFoundError)),
        client.getTransaction({ hash }).then(() => true, error => !(error instanceof TransactionNotFoundError))])
      if (found.some(Boolean)) return false
    }
    return true
  }
  /** A permission to read lasts a day by both clocks, so half a day between them still leaves time to read. */
  function punctual(time: number) {
    if (Math.abs(Date.now() / 1000 - time) > 43_200) throw new Stop('The date or time of this device looks wrong, so this page may not be able to read private money. Correct it, then try again. Nothing was sent.')
  }
  const inLine = 'Your wallet still has an earlier step waiting on the network. Let it finish, or speed it up in your wallet. Nothing was sent.'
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
        // A node that has not seen the previous step yet answers with a plain refusal. So does the proof contract, in its own words.
        if (turn === 4 || (reason && reason !== refusals.PermissionFirst && turn >= 1)) throw new Stop(reason ?? 'The network refused this step. Nothing was sent.')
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
    let same = false, faster = false, cancelled = false
    try {
      receipt = await client.waitForTransactionReceipt({ hash, timeout: 90000, onReplaced: ({ reason, transaction }) => {
        faster = reason === 'repriced'
        // A wallet with an add-on can carry out a step in a call to itself. Only an empty one is a cancellation.
        cancelled = reason === 'cancelled' && /^(0x)?$/.test(transaction.input ?? '')
        if (faster && moved) { same = true; moved(transaction.hash) }
      } })
    } catch { throw new Stop(unsure, false, true) }
    // A sped-up or cancelled transaction comes back under another hash.
    const mined = receipt.transactionHash.toLowerCase() === hash.toLowerCase()
    if (mined || faster) seen(receipt.transactionHash, receipt.status === 'success' ? 'success' : 'failed', mined ? undefined : hash)
    else { seen(hash, 'replaced'); gone?.() }
    if (cancelled) throw new Stop('You cancelled this step in your wallet, so it changed nothing.')
    if (!same && !mined) throw new Stop(unsure, false, true)
    if (receipt.status !== 'success') throw new Stop('The network rejected this step. Your savings did not change. The fee was spent.')
    if (receipt.blockNumber > newest) newest = receipt.blockNumber
    return receipt
  }
  async function act(call: Call, tell: Tell, text: string) {
    const waiting = (hash: Hex) => tell(text + ' Waiting for the network…', hash)
    const hash = await send(call, tell, text)
    waiting(hash)
    // The same step sent again with a higher fee is still this step.
    return settled(hash, waiting)
  }
  /** The two public steps: allow exactly this amount, then make it private. A permission left by a stopped try is used if it is equal and replaced if not. */
  async function hide(amount: bigint, part: string, steps: 2 | 3, tell: Tell) {
    const allowance = (blockNumber?: bigint) => client.readContract({ address: plain, abi: plainAbi, functionName: 'allowance', args: [owner, token], blockNumber })
    if (await allowance() !== amount) {
      const { blockNumber } = await act({ address: plain, abi: plainAbi, functionName: 'approve', args: [token, amount] }, tell, 'Step 1 of ' + steps + ': allow ' + part + ' only.')
      // Wallets let people change this amount. If it cannot be read, the next step finds out.
      if (await patient(() => allowance(blockNumber)).catch(() => amount) !== amount)
        throw new Stop('Your wallet did not allow exactly this amount. Your money did not move. Try again and keep the amount your wallet suggests.')
    }
    const receipt = await act({ address: token, abi: tokenAbi, functionName: 'wrap', args: [owner, amount] }, tell, 'Step 2 of ' + steps + ': make ' + part + ' private.')
      .catch(error => { throw error instanceof Stop && !error.maybe ? partway(error, 'Your money did not move. The amount you allowed is public.') : error })
    // Some wallets pass a step on through another contract, and that succeeds even when the step inside it fails. Only the token's own record counts.
    const moved = parseEventLogs({ abi: plainAbi, eventName: 'Transfer', logs: receipt.logs.filter(l => l.address.toLowerCase() === plain.toLowerCase()) })
      .some(({ args }) => args.from.toLowerCase() === owner.toLowerCase() && args.to.toLowerCase() === token.toLowerCase() && args.value === amount)
    if (!moved) throw new Stop('Your wallet finished this step, but your money did not move. The amount you allowed is public. Show your numbers before you repeat it.', false, true)
    return receipt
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
      // The same deposit must not go twice. One that still waits keeps its check. One that arrived, was sent again by the wallet
      // or got lost stops the next one once, so the saver looks at the numbers first. After that the page is free again.
      const early = deposit
      if (await queued()) {
        if (early) early.passed = true
        throw new Stop(inLine, !!early, false)
      }
      deposit = undefined
      if (early) throw new Stop('Your earlier deposit was not checked to the end. Show your numbers to see whether it arrived, then enter this one again. Nothing was sent.')
      const start = await read()
      if (!start.open) throw new Stop(refusals.Paused)
      await ordinary('It could deposit here but never read or withdraw its savings.')
      // With nothing private yet, nothing has been read, so nothing has shown that this page can.
      if (!start.wallet && !start.positions.length) punctual(start.time)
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
        await hide(wrapped, wrapped > missing ? digits(wrapped) + ' USDCMock' : 'this amount', 3, tell)
      }
      const last = missing ? 'Step 3 of 3: deposit.' : 'Deposit.'
      const halfway = 'Your money is already private and safe in your wallet. Enter the same amount to finish, or convert it back in Withdrawals.'
      const context = { chain: network.id, owner, token, vault, goal } as const
      let refused: Stop | undefined
      let returned = false
      let sent = false
      let odd = false
      let evidence: ReturnType<typeof compare> | undefined
      // The same deposit sent again with a higher fee has another number. The first one never gets an answer.
      let latest: Hex | undefined
      const astray = new Stop('The network does not know this transaction. Your wallet may have replaced it or not passed it on. Show your numbers to see whether the deposit arrived before you send another.', false, true)
      async function compare(hash: Hex) {
        const gone = (turns: number) => unknown(latest ?? hash, turns).catch(() => false)
        if (await gone(8)) throw astray
        const receipt = await settled(latest ?? hash, next => { latest = next; tell(last + ' Waiting for the network…', next) })
          .catch(async error => { throw error instanceof Stop && error.maybe && await gone(3) ? astray : error })
        const side = async (blockNumber: bigint) => {
          const [held, flexible, [principal, unlockAt], count] = await Promise.all([
            client.readContract({ address: token, abi: tokenAbi, functionName: 'confidentialBalanceOf', args: [owner], blockNumber }),
            client.readContract({ address: vault, abi: vaultAbi, functionName: 'goalBalance', args: [goal], account: owner, blockNumber }),
            client.readContract({ address: vault, abi: vaultAbi, functionName: 'goalTerms', args: [owner, goal], blockNumber }),
            client.getTransactionCount({ address: owner, blockNumber })])
          return { handles: [held, flexible, principal], unlockAt: BigInt(unlockAt), count }
        }
        // Public nodes forget old balances after about a minute, so a late check has to end here instead of asking for ever.
        const [before, after] = await patient(() => Promise.all([side(receipt.blockNumber - 1n), side(receipt.blockNumber)]))
          .catch(() => { throw new Stop('Your deposit is on the network, but this page could not compare your balances. Show your numbers to see it before you send another.', false, true) })
        return { receipt, before, after }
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
          tell(last + ' Checking your private balance…', receipt.transactionHash)
          const finalized = await finality(receipt.blockNumber, receipt.blockHash)
          // A block the network took back is never final. The next check looks for the new one.
          if (!finalized) evidence = undefined
          const now = Number((await client.getBlock({ blockNumber: receipt.blockNumber })).timestamp)
          // An answer about an older deposit is not an answer about this one.
          if (now < start.time) { evidence = undefined; throw Error('Older receipt') }
          const contracts = [token, vault, vault]
          const values = await reveal([before, after].flatMap(s => s.handles.map((handle, i) => ({ handle, contract: contracts[i] }))), now)
          const side = (i: number, unlockAt: bigint) => ({ ...context, wallet: values[i], flexible: values[i + 1], locked: values[i + 2], unlockAt })
          const result = { hash, finalized, isolated: after.count === before.count + 1, before: side(0, before.unlockAt), after: side(3, after.unlockAt) }
          returned = finalized && result.isolated && values[0] === values[3] && values[1] === values[4]
          odd = finalized && !returned && !(result.isolated && values[0] - values[3] === amount && values[4] - values[1] === amount &&
            values[2] === values[5] && before.unlockAt === after.unlockAt)
          return result
        },
      })
      const check = async () => {
        refused = undefined
        odd = false
        const outcome = await controller.confirm()
        if (outcome === 'credited') {
          deposit = undefined
          // No private figure here: this message stays on screen after the saver hides the numbers.
          return 'Deposited. Your private savings went up by exactly the amount you entered.' + (rest ? ' The rest stays private in your wallet for next time.' : '')
        }
        const reason = refused as Stop | undefined
        if (reason && reason.message !== unsure) { deposit = undefined; controller.dispose(); throw missing && !reason.maybe ? partway(reason, halfway) : reason }
        if (returned) { deposit = undefined; throw new Stop('The vault returned this deposit to your private wallet balance. Nothing was lost.') }
        if (outcome === 'blocked') { deposit = undefined; throw new Stop('Your wallet or the vault changed before the last step. Nothing more was sent.' + (missing ? ' ' + halfway : '')) }
        // Nothing more to wait for, so the page does not ask for another check that can only say the same.
        if (odd) { deposit = undefined; throw new Stop('Your deposit is on the network, but something else changed in the same block, so this page cannot check the amount. Show your numbers before you send another.', false, true) }
        if (!sent) deposit = undefined
        throw new Stop(sent ? 'Your deposit was sent, but it is not confirmed yet. Check again before you send another.' : unsure, sent, true)
      }
      deposit = { check }
      return check()
    },
    /** Makes public money private without saving it, so later deposits need no public amount. Everyone sees this one. */
    async makePrivate(amount: bigint, tell: Tell) {
      if (await queued()) throw new Stop(inLine)
      const start = await read()
      await ordinary('This app could not read or move private money for it.')
      if (amount <= 0n || amount > start.plain) throw new Stop(changed)
      punctual(start.time)
      // A new wallet has nothing to read yet, so nobody has asked for its signature. Ask before the money moves, not after.
      tell('Checking that this page can read private money. If your wallet asks, the signature is free. It lets this page read your amounts for one day.')
      await guard()
      try { await (await cipher()).reveal([], start.time) } catch (error) {
        throw new Stop(code(error) === 4001 ? 'Private money can only be read with this free signature, so it comes first. Nothing was sent.' :
          'This page could not get permission to read private money. Nothing was sent. Try again later, or use an ordinary wallet.')
      }
      const short = await Promise.all([client.getBalance({ address: owner }), client.getGasPrice()]).then(([held, price]) => held < bothSteps * price, () => false)
      if (short) throw new Stop(penniless)
      const receipt = await hide(amount, 'this amount', 2, tell)
      tell('Step 2 of 2: make this amount private. Checking your balances…', receipt.transactionHash)
      let final = true, exact = true
      try {
        final = await finality(receipt.blockNumber, receipt.blockHash)
        const side = async (blockNumber: bigint) => {
          const [held, coins] = await Promise.all([
            client.readContract({ address: token, abi: tokenAbi, functionName: 'confidentialBalanceOf', args: [owner], blockNumber }),
            client.readContract({ address: plain, abi: plainAbi, functionName: 'balanceOf', args: [owner], blockNumber })])
          return { held, coins }
        }
        if (final) {
          // A node that lags behind does not know this block yet, so it is asked again.
          const [before, after] = await patient(() => Promise.all([side(receipt.blockNumber - 1n), side(receipt.blockNumber)]))
          const [was, is] = await reveal([before, after].map(s => ({ handle: s.held, contract: token })), start.time)
          // Another step of this wallet in the same block would change the balances too. Then it is not called done either.
          exact = is - was === amount && before.coins - after.coins === amount
        }
      } catch { return 'Your money is private now. This page could not check your private balance yet. Show your numbers to see it.' }
      if (!final) throw new Stop('The network has not confirmed this step for good yet. Show your numbers in a minute before you repeat it.', false, true)
      if (!exact) throw new Stop('The step went through, but your balances did not change by exactly this amount. Show your numbers before you repeat it.', false, true)
      // No figure here: this message stays on screen after the saver hides the numbers.
      return 'Done. This money is private and still in your wallet. It is not saved in a goal yet. A deposit that fits inside it shows no amount.'
    },
    async recheck() {
      const early = deposit
      if (!early) throw new Stop('Show your numbers again to see the result.')
      const text = await early.check()
      return early.passed ? 'Your earlier deposit arrived, and your private savings went up by exactly its amount. What you entered after it was not sent.' : text
    },
    async ask(source: Position, amount: bigint, tell: Tell) {
      // The vault adds a second request to the first one, so the same request must not go twice either.
      if (await queued()) throw new Stop(inLine)
      tell(locking)
      // The vault pays what the goal still holds, and that is nothing once another window has locked it.
      if (!await unchanged(source)) throw new Stop(changed)
      const [handle, proof] = await sealed(vault, amount)
      // Encrypting takes a while, so look again.
      if (!await unchanged(source)) throw new Stop(changed)
      await act({ address: vault, abi: vaultAbi, functionName: 'requestGoal', args: [source.id, handle, proof] }, tell, 'Asking to withdraw.')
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
      // A first lock that still waits would win, with its own days, and nobody can undo it.
      if (await queued()) throw new Stop(inLine)
      const { blockNumber } = await act({ address: vault, abi: vaultAbi, functionName: 'lockGoal', args: [position.id, position.handle, days] }, tell, 'Starting the lock.')
      // A wallet that passes steps on through its own contract can report success although nothing was locked.
      const terms = await patient(() => client.readContract({ address: vault, abi: vaultAbi, functionName: 'goalTerms', args: [owner, position.id], blockNumber })).catch(() => { throw new Stop(unsure, false, true) })
      if (!terms[1]) throw new Stop('Your wallet finished this step, but the lock did not start. Show your numbers before you repeat it.', false, true)
      return 'The savings you chose are locked for ' + days + (days === 1 ? ' day.' : ' days.')
    },
    async release(goal: Hex, tell: Tell) {
      await act({ address: vault, abi: vaultAbi, functionName: 'releaseGoal', args: [goal] }, tell, 'Releasing the lock.')
      return 'Released to the same goal. You can now ask to withdraw it.'
    },
    /** Lets one link show that a lock holds at least this much. `keep` gets the link as soon as the step is with the network, because its
     *  key exists only here. It hears again when the proof is final, or when it will surely never exist. */
    async prove(position: Position, atLeast: bigint, keep: (link: string, state: 'waiting' | 'ready' | 'gone') => void, tell: Tell) {
      const at = lockProof?.address
      if (!at) throw new Stop('Proofs are not open yet.')
      if (await queued()) throw new Stop(inLine)
      const code = await client.getCode({ address: at })
      if (!code || keccak256(code) !== lockProof!.runtimeHash) throw new Stop('The proof contract could not be verified. Nothing was sent.')
      const [[principal, unlockAt], block] = await Promise.all([client.readContract({ address: vault, abi: vaultAbi, functionName: 'goalTerms', args: [owner, position.id] }),
        client.getBlock()])
      // A lock never changes while it runs. Another end date means another lock than the one on screen.
      if (!unlockAt || unlockAt !== position.unlockAt || BigInt(unlockAt) <= block.timestamp) throw new Stop('This lock has ended or changed. Show your numbers again. Nothing was sent.')
      // A proof that says no helps nobody and still gives something away.
      if (atLeast <= 0n || atLeast > position.locked) throw new Stop('This lock holds less than that. Nothing was sent.')
      tell('Encrypting the number on this device. This can take a minute, or longer on a phone. Keep this tab open.')
      const [handle, proof] = await sealed(at, atLeast)
      const allowed = (blockNumber?: bigint) => client.readContract({ address: network.acl, abi: listAbi, functionName: 'persistAllowed', args: [principal, at], blockNumber })
      const first = !await allowed()
      if (first) {
        const { blockNumber } = await act({ address: network.acl, abi: listAbi, functionName: 'allow', args: [principal, at] }, tell, 'Step 1 of 2: let the proof contract compare this lock. It can’t move money.')
        if (!await patient(() => allowed(blockNumber)).catch(() => true)) throw new Stop('Your wallet finished this step, but the permission did not arrive. No proof was made.', false, true)
      }
      const key = generatePrivateKey(), reader = privateKeyToAccount(key).address
      const link = cardLink(location.origin, { saver: owner, key })
      const text = (first ? 'Step 2 of 2: m' : 'M') + 'ake the proof.'
      let sent
      try {
        const hash = await send({ address: at, abi: proofAbi, functionName: 'prove', args: [position.id, handle, proof, reader] }, tell, text)
        keep(link, 'waiting')
        const waiting = (next: Hex) => tell(text + ' Waiting for the network. Keep this tab open.', next)
        waiting(hash)
        sent = await settled(hash, waiting)
      } catch (error) {
        if (error instanceof Stop && error.maybe) { keep(link, 'waiting'); throw new Stop('We can’t tell yet whether the proof was made. Open its link in Savings in a minute. If it shows nothing, make a new one.', false, true) }
        keep(link, 'gone')
        throw error instanceof Stop && first ? partway(error, 'No proof was made. The permission from step 1 stays. It shows nobody the amount.') : error
      }
      // A wallet that passes steps on through its own contract can report success although nothing was made in this saver's name.
      const row = await patient(() => client.readContract({ address: at, abi: proofAbi, functionName: 'proofs', args: [owner, reader], blockNumber: sent.blockNumber })).catch(() => undefined)
      if (row && !row[4]) { keep(link, 'gone'); throw new Stop('Your wallet finished this step, but no proof was made.', false, true) }
      const final = await finality(sent.blockNumber, sent.blockHash).catch(() => false)
      if (!final) throw new Stop('The network has not confirmed this proof for good yet. Open its link in Savings in a minute before you send it.', false, true)
      keep(link, 'ready')
      return 'Proof made. Your link is in Savings.'
    },
    async convert(amount: bigint, tell: Tell) {
      // A repeat would make a second amount public.
      if (await queued()) throw new Stop(inLine)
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
