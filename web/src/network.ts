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
export const deployment: Target | null = null
export function explorer(kind: 'address' | 'tx', value: string) {
  if (
    !(kind === 'address' ? /^0x[\da-f]{40}$/i : /^0x[\da-f]{64}$/i).test(value)
  )
    return null
  return network.scan + '/' + kind + '/' + value
}
export async function checkInfrastructure(call = fetch) {
  async function read(method: string, params: string[] = []) {
    const resp = await call(network.rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
      signal: AbortSignal.timeout(12000),
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
      redirect: 'error',
    })
    if (!resp.ok) throw Error('RPC unavailable')
    const body = await resp.json()
    if (body.id !== 1 || body.error || typeof body.result !== 'string')
      throw Error('Incomplete response')
    return body.result as string
  }
  if (BigInt(await read('eth_chainId')) !== 97n) throw Error('Wrong chain')
  const block = await read('eth_blockNumber')
  if (!/^0x[0-9a-f]+$/i.test(block)) throw Error('Invalid block')
  const codes = await Promise.all(
    [network.token, network.acl, network.verifier].map((a) =>
      read('eth_getCode', [a, block]),
    ),
  )
  if (!codes.every((code) => /^0x([0-9a-f]{2})+$/i.test(code)))
    throw Error('Missing code')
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
