import record from '../deployment.json' with { type: 'json' }

export type Address = `0x${string}`
export const network = {
  id: 97,
  rpc: 'https://data-seed-prebsc-1-s1.bnbchain.org:8545',
  scan: 'https://testnet.bscscan.com',
  token: '0xbD875FBC6048461f703691793049Da082CeF9e78',
  plain: '0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc',
  acl: '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36',
  verifier: '0xDd378841F0125656b97818d9d371e1027Df4c424',
} as const
// Only populate from an owner-reviewed deployment record, never a URL or wallet response.
export type Target = { queue: Address; runtimeHash: Address }
// Written by contracts/ops/deploy after it has checked the finalized contract.
// Anything incomplete keeps deposits closed.
export function target(value: unknown): Target | null {
  const row = value as {chainId?:unknown;vault?:unknown;runtimeHash?:unknown} | null
  return row && row.chainId === network.id && typeof row.vault === 'string' && /^0x[\da-f]{40}$/i.test(row.vault) &&
    BigInt(row.vault) !== 0n && typeof row.runtimeHash === 'string' && /^0x[\da-f]{64}$/.test(row.runtimeHash)
    ? {queue: row.vault as Address, runtimeHash: row.runtimeHash as Address} : null
}
export const deployment: Target | null = target(record)
export function explorer(kind: 'address' | 'tx', value: string) {
  if (
    !(kind === 'address' ? /^0x[\da-f]{40}$/i : /^0x[\da-f]{64}$/i).test(value)
  )
    return null
  return network.scan + '/' + kind + '/' + value
}
export function rpcReader(call: typeof fetch) {
  let sequence = 0
  return async function read(method: string, params: (string | boolean | {to: Address; data: string; from?: Address})[] = []) {
    const id = ++sequence
    const resp = await call(network.rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, jsonrpc: '2.0', method, params }),
      signal: AbortSignal.timeout(12000),
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
      redirect: 'error',
    })
    if (!resp.ok) throw Error('RPC unavailable')
    const body = await resp.json()
    if (body?.jsonrpc !== '2.0' || body.id !== id || 'error' in body ||
        (body.result == null && !(method === 'eth_getTransactionReceipt' && body.result === null)))
      // A contract that refuses answers with its own code. Only the demo lock reads it.
      throw Object.assign(Error('Incomplete response'), { refusal: body?.id === id ? body.error?.data : undefined })
    return body.result
  }
}

export async function receiptState(hash: string, call = fetch) {
  return (await receiptRecord(hash, call)).state
}

export async function receiptRecord(hash: string, call: typeof fetch) {
  if (!explorer('tx', hash)) throw Error('Invalid hash')
  const read = rpcReader(call)
  if (await read('eth_chainId') !== '0x61') throw Error('Wrong chain')
  const receipt = await read('eth_getTransactionReceipt', [hash])
  if (receipt === null) return {state:'unknown'} as const
  const block = receipt.blockNumber
  const height = (v: unknown) => typeof v === 'string' && /^0x[1-9a-f][0-9a-f]{0,15}$/i.test(v)
  if (receipt.transactionHash?.toLowerCase() !== hash.toLowerCase() ||
      !height(block) || typeof receipt.blockHash !== 'string' ||
      !/^0x[0-9a-f]{64}$/i.test(receipt.blockHash) || !['0x0','0x1'].includes(receipt.status))
    throw Error('Invalid receipt')
  const finalized = await read('eth_getBlockByNumber', ['finalized', false])
  if (!height(finalized.number)) throw Error('Invalid finality')
  if (BigInt(block) > BigInt(finalized.number)) return {state:'pending'} as const
  const canonical = await read('eth_getBlockByNumber', [block, false])
  if (canonical.number !== block || canonical.hash !== receipt.blockHash ||
      !Array.isArray(canonical.transactions) || !canonical.transactions.includes(receipt.transactionHash) ||
      await read('eth_chainId') !== '0x61') throw Error('Inconsistent receipt')
  return {state:receipt.status === '0x1' ? 'success' : 'failed', receipt, canonical,
    transaction: () => read('eth_getTransactionByHash', [hash])} as const
}

export async function checkInfrastructure(call = fetch) {
  const read = rpcReader(call)
  return verifiedBlock(read)
}

export type Read = (method:string, params?: (string | boolean | {to:Address;data:string})[]) => Promise<any>
export async function verifiedBlock(read: Read, inspect?: (block:string)=>Promise<void>) {
  if (await read('eth_chainId') !== '0x61') throw Error('Wrong chain')
  const first = await read('eth_getBlockByNumber', ['finalized', false])
  const block = first.number
  if (typeof block !== 'string' || !/^0x[1-9a-f][0-9a-f]*$/i.test(block) ||
      typeof first.hash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(first.hash) ||
      BigInt(first.hash) === 0n) throw Error('Invalid block')
  const codes = await Promise.all(
    [network.token, network.plain, network.acl, network.verifier].map((a) =>
      read('eth_getCode', [a, block]),
    ),
  )
  if (!codes.every((code) => typeof code === 'string' && /^0x([0-9a-f]{2})+$/i.test(code) && !/^0x0+$/.test(code)))
    throw Error('Missing code')
  // These reads validate the unit mapping, not the market price or vault custody.
  const checks = [
    [network.token, '0x6f307dc3', network.plain.slice(2).toLowerCase()], // underlying()
    [network.token, '0x2c4e722e', '1'], // rate()
    [network.token, '0x313ce567', '6'], // decimals()
    [network.plain, '0x313ce567', '6'],
  ] as const
  await Promise.all(checks.map(async ([to, data, expected]) => {
    const word = await read('eth_call', [{to, data}, block])
    if (typeof word !== 'string' || word.toLowerCase() !== '0x' + expected.padStart(64, '0'))
      throw Error('Unexpected token configuration')
  }))
  if (inspect) await inspect(block)
  const last = await read('eth_getBlockByNumber', [block, false])
  if (last.number !== block || last.hash !== first.hash || await read('eth_chainId') !== '0x61')
    throw Error('Network changed')
  return BigInt(block)
}

type Snapshot = { wallet: bigint; owed: bigint; balance: bigint; asked: bigint }
export type Observation = {
  before: Snapshot
  after: Snapshot
  requested?: bigint
  confirmed: boolean
  isolated: boolean
}
export function reconcile(
  step: 'deposit' | 'ask' | 'collect',
  evidence: Observation,
) {
  const { before: b, after: a, confirmed, isolated, requested } = evidence
  const valid = (v: bigint) => typeof v === 'bigint' && v >= 0n && v < 2n ** 64n
  const complete = (s: Snapshot) =>
    s && [s.wallet, s.balance, s.owed, s.asked].every(valid)
  if (
    confirmed !== true || isolated !== true ||
    !['deposit', 'ask', 'collect'].includes(step) ||
    !complete(b) || !complete(a) ||
    (requested !== undefined && (!valid(requested) || requested === 0n))
  )
    return 'unresolved'
  const debit =
    step === 'deposit'
      ? b.wallet - a.wallet
      : step === 'ask'
        ? b.balance - a.balance
        : b.owed - a.owed
  const credit =
    step === 'deposit'
      ? a.balance - b.balance
      : step === 'ask'
        ? a.asked - b.asked
        : a.wallet - b.wallet
  const unchanged =
    step === 'deposit'
      ? a.asked === b.asked && a.owed === b.owed
      : step === 'ask'
        ? a.wallet === b.wallet && a.owed === b.owed
        : a.balance === b.balance && a.asked === b.asked
  if (!unchanged || credit !== debit || credit < 0n) return 'unresolved'
  if (credit === 0n) return 'unchanged'
  if (requested !== undefined) {
    const expected = step === 'ask' && requested > b.balance ? b.balance : requested
    if (step === 'collect' ? expected !== b.owed : expected !== credit)
      return 'unresolved'
  }
  if (step === 'collect' && a.owed > 0n) return 'partial'
  return 'moved'
}
