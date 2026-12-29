// Offline comparison only. Callers must independently verify canonical receipts,
// decoded calls and owner-authorized snapshots before supplying this evidence.
type Context = {
  chain: 31337 | 97
  owner: string
  vault: string
  goal: string
}
export type Intent = Context & {
  tx: string
  action: 'lock' | 'release'
  amount: bigint
  // Duration in days for locks, reviewed maturity timestamp for releases.
  term: bigint
}
export type Snapshot = Context & {
  blockHash: string
  flexible: bigint
  locked: bigint
  unlockAt: bigint
  wallet: bigint
}
type Evidence = Intent & {
  confirmed: boolean
  isolated: boolean
  timestamp: bigint
  parentHash: string
  blockHash: string
  before: Snapshot
  after: Snapshot
}

const hex = (v: string, n: number) => typeof v === 'string' && v.length === n + 2 &&
  /^0x[0-9a-fA-F]+$/.test(v) && !/^0x0+$/.test(v)
const uint = (v: bigint, bits = 64n) => typeof v === 'bigint' && v >= 0n && v < 2n ** bits
const valid = (s: Snapshot) => s && uint(s.flexible) && uint(s.locked) &&
  uint(s.flexible + s.locked) && uint(s.wallet) && uint(s.unlockAt,48n)

export function goalReceipt(intent: Intent, e?: Evidence) {
  if (!intent || !e || e.confirmed !== true || e.isolated !== true) return 'unconfirmed'
  const {owner,vault,chain,goal,tx,action,term,amount} = intent
  const {before:b,after:a,timestamp:t} = e
  if (![97,31337].includes(chain) || !hex(owner,40) || !hex(vault,40) ||
      !hex(goal,64) || !hex(tx,64) || !uint(amount) || !amount || !uint(term,48n) ||
      !term || !uint(t,48n) || !t || !valid(b) || !valid(a) ||
      ![e,b,a].every(x => x.chain === chain && x.owner === owner && x.vault === vault && x.goal === goal) ||
      e.tx !== tx || e.action !== action || e.amount !== amount || e.term !== term ||
      !hex(e.parentHash,64) || !hex(e.blockHash,64) ||
      e.parentHash.toLowerCase() === e.blockHash.toLowerCase() ||
      b.blockHash !== e.parentHash || a.blockHash !== e.blockHash ||
      b.wallet !== a.wallet) return 'unconfirmed'

  if (action === 'lock' && term <= 365n && b.flexible === amount &&
      b.locked === 0n && b.unlockAt === 0n && a.flexible === 0n &&
      a.locked === amount && a.unlockAt === t + term * 86400n) return 'locked'
  if (action === 'release' && b.unlockAt === term && t >= term &&
      b.locked === amount && a.locked === 0n && a.unlockAt === 0n &&
      a.flexible === b.flexible + amount) return 'released'
  return 'unconfirmed'
}
