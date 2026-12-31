type Hex = `0x${string}`
type Context = { chain: number; owner: Hex; token: Hex; vault: Hex; goal: Hex }
type Intent = Context & { amount: bigint }
type Snapshot = Context & { wallet: bigint; flexible: bigint; locked: bigint; unlockAt: bigint }
type Evidence = {
  hash: Hex; finalized: boolean; isolated: boolean; before: Snapshot; after: Snapshot
}
type Ports = {
  current(): Promise<Context & { paused: boolean }>
  encrypt(intent: Readonly<Intent>): Promise<readonly [Hex, Hex]>
  transfer(args: readonly [Hex, Hex, Hex, Hex]): Promise<Hex>
  // The reader must independently bind the canonical receipt, call and private snapshots.
  inspect(hash: Hex): Promise<Evidence>
}
// The vault returns anything larger. Public, so a refusal says nothing about other savers.
export const depositLimit = 10_000_000_000n
const word = (v: string) => /^0x[0-9a-f]{64}$/i.test(v) && BigInt(v) !== 0n
const uint = (v: bigint) => typeof v === 'bigint' && v >= 0n && v < 1n << 64n

// One instance per explicit confirmation, retained across retries. Chain 97 or a local rehearsal.
export function goalDeposit(input: Intent, ports: Ports) {
  const intent = Object.freeze({...input})
  const {chain, owner, token, vault, goal, amount} = intent
  const addresses = [owner, token, vault]
  if (![97,31337].includes(chain) || !word(goal) || !uint(amount) || amount === 0n || amount > depositLimit ||
      addresses.some(a => !/^0x[0-9a-f]{40}$/i.test(a) || BigInt(a) === 0n) ||
      new Set(addresses.map(a => a.toLowerCase())).size !== 3) throw Error('Invalid deposit')
  const matches = (s: Context) => s.chain === chain && s.owner === owner &&
    s.token === token && s.vault === vault && s.goal === goal
  const valid = (s: Snapshot) => matches(s) && uint(s.wallet) && uint(s.flexible) &&
    uint(s.locked) && uint(s.unlockAt) && s.unlockAt < 1n << 48n
  let disposed = false
  let attempted = false
  let hash: Hex | undefined
  let active: Promise<string> | undefined
  let credited = false
  async function ready() {
    const state = await ports.current()
    return !disposed && matches(state) && state.paused === false
  }
  async function run() {
    if (credited) return 'credited'
    if (!hash) {
      if (attempted) return 'unconfirmed'
      if (!await ready() || disposed) return 'blocked'
      const [handle, proof] = await ports.encrypt(intent)
      if (!word(handle) || !/^0x([0-9a-f]{2})+$/i.test(proof) || !await ready() || disposed) return 'blocked'
      // A timeout after handing the request to a wallet must never trigger another send.
      attempted = true
      const tx = await ports.transfer([vault, handle, proof, `0x474f414c${goal.slice(2)}`])
      if (!word(tx)) return 'unconfirmed'
      hash = tx
    }
    if (disposed) return 'cancelled'
    const current = await ports.current()
    if (disposed || !matches(current)) return 'unconfirmed'
    const evidence = await ports.inspect(hash)
    const {before, after} = evidence
    if (disposed || !matches(await ports.current()) || evidence.hash !== hash ||
        evidence.finalized !== true || evidence.isolated !== true || !valid(before) || !valid(after) ||
        before.wallet - after.wallet !== amount || after.flexible - before.flexible !== amount ||
        before.locked !== after.locked || before.unlockAt !== after.unlockAt) return 'unconfirmed'
    credited = true
    return 'credited'
  }
  return {
    dispose() { disposed = true },
    confirm() {
      if (disposed) return Promise.resolve('cancelled')
      return active ??= run().catch(() => 'unconfirmed')
        .then(state => disposed ? 'cancelled' : state).finally(() => { active = undefined })
    },
  }
}
