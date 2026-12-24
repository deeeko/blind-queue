import example from '../../contracts-reference/results/worked-example.json' with { type: 'json' }

export { example }
export const amara = example.rows.find((row) => row.name === 'Amara')!
export const start = BigInt(amara.request)
export const otherRequests = example.rows
  .filter((row) => row !== amara)
  .map((row) => BigInt(row.request))
export const cash = BigInt(example.before.cash)
export const rows = [...example.rows].sort(
  (a, b) => Number(b.name === 'Whale') - Number(a.name === 'Whale'),
)
const J = 256n
export function calculate(available: bigint, requests: bigint[]) {
  const total = requests.reduce((a, b) => a + b, 0n)
  const share =
    total === 0n ? 0n : available >= total ? J : (available * J) / total
  const results = requests.map((request) => {
    const gross = (request * share) / J
    const fee = gross / 256n
    return { request, gross, fee, net: gross - fee, returned: request - gross }
  })
  return { share, results }
}
export type Result = ReturnType<typeof calculate>['results'][number]
export type Entry = { title: string; amount: bigint; round: number }
type Phase = 'Open' | 'Closed' | 'Checking time' | 'Ready' | 'Cancelled'
export type Round = {
  id: number
  asked: bigint
  phase: Phase
  collected?: boolean
  reserved?: bigint
  sampleShare?: bigint
  settled?: Result
}
export type PoolSource = {
  wallet: bigint
  balance: bigint
  owed: bigint
  rounds: Round[]
  entries: Entry[]
  liquidity: bigint
}
export function initial(returning = false): PoolSource {
  return {
    wallet: start,
    balance: returning ? start : 0n,
    owed: 0n,
    rounds: [{ id: 1, asked: 0n, phase: 'Open' }],
    entries: returning
      ? [{ title: 'In the pool at the start', amount: start, round: 1 }]
      : [],
    liquidity: cash,
  }
}
export type Action =
  | 'deposit'
  | 'fund'
  | 'ask'
  | 'close'
  | 'compute'
  | 'wait'
  | 'settle'
  | 'collect'
export function change(
  source: PoolSource,
  action: Action,
  amount = 0n,
  id = source.rounds.at(-1)!.id,
) {
  const pool = {
    ...source,
    rounds: source.rounds.map((r) => ({ ...r })),
    entries: [...source.entries],
  }
  const r = pool.rounds.find((r) => r.id === id)
  if (!r) return source
  function log(title: string, amount: bigint) {
    pool.entries.unshift({ title, amount, round: id })
  }
  switch (action) {
    case 'fund':
      if (pool.wallet !== 0n) return source
      pool.wallet += start
      log('Test dollars added to wallet', start)
      break
    case 'deposit':
      if (amount <= 0n || amount > pool.wallet) return source
      pool.wallet -= amount
      pool.balance += amount
      if (id > 1) pool.liquidity += amount
      log('Wallet to pool', amount)
      break
    case 'ask': {
      if (r.phase !== 'Open' || pool.balance === 0n || amount <= 0n)
        return source
      const used = amount > pool.balance ? pool.balance : amount
      pool.balance -= used
      r.asked += used
      log('Set aside for withdrawal', used)
      break
    }
    case 'close':
      if (r.phase !== 'Open' || !r.asked) return source
      r.phase = 'Closed'
      break
    case 'compute':
      if (r.phase !== 'Closed') return source
      r.reserved = pool.liquidity
      const allocation = calculate(pool.liquidity, [
        r.asked,
        ...(id === 1 ? otherRequests : []),
      ])
      r.sampleShare = allocation.share
      // Other sample savers settle automatically. Only the active saver waits for an explicit result.
      pool.liquidity -= allocation.results.reduce(
        (s, x, index) => s + (index === 0 ? x.gross : x.net),
        0n,
      )
      r.phase = 'Checking time'
      pool.rounds.push({ id: id + 1, phase: 'Open', asked: 0n })
      break
    case 'wait':
      if (r.phase !== 'Checking time') return source
      r.phase = 'Ready'
      break
    case 'settle': {
      if (
        !r.asked ||
        r.settled ||
        !(r.phase === 'Ready' || r.phase === 'Cancelled')
      )
        return source
      // Use the cash snapshot from closing, even if another round has opened.
      const { results } = calculate(r.reserved ?? 0n, [
        r.asked,
        ...(id === 1 ? otherRequests : []),
      ])
      const result = results[0]
      r.settled = result
      pool.liquidity += result.fee
      pool.balance += result.returned
      pool.owed += result.net
      if (result.returned) log('Returned to pool balance', result.returned)
      if (result.fee) log('Exit fee', result.fee)
      if (result.net) log('Ready to collect', result.net)
      if (r.phase === 'Cancelled')
        pool.rounds.push({ id: id + 1, phase: 'Open', asked: 0n })
      break
    }
    case 'collect':
      if (!pool.owed) return source
      log('Collected in wallet', pool.owed)
      for (const item of pool.rounds)
        if (item.settled?.net) item.collected = true
      pool.wallet += pool.owed
      pool.owed = 0n
  }
  return pool
}

// A hypothetical close with the sample cash and other requests. Never call with private chain data.
export function previewWithdrawal(
  pool: PoolSource,
  amount: bigint,
  mode: 'current' | 'full' | 'zero' = 'current',
) {
  const round = pool.rounds.at(-1)
  if (!round || round.phase !== 'Open' || amount <= 0n || pool.balance <= 0n)
    return null
  const added = amount > pool.balance ? pool.balance : amount
  const untouched = pool.balance - added
  const request = round.asked + added
  const amounts = [request, ...(round.id === 1 ? otherRequests : [])]
  const cash =
    mode === 'full'
      ? amounts.reduce((a, b) => a + b, 0n)
      : mode === 'zero'
        ? 0n
        : pool.liquidity
  const {
    share,
    results: [r],
  } = calculate(cash, amounts)
  return {
    ...r,
    added,
    untouched,
    previous: round.asked,
    share,
    savings: untouched + r.returned,
  }
}

export function historyTotals(pool: PoolSource) {
  const pending = pool.rounds.reduce(
    (sum, round) => sum + (round.settled ? 0n : round.asked),
    0n,
  )
  const fees = pool.rounds.reduce((sum, r) => sum + (r.settled?.fee ?? 0n), 0n)
  const sumEntries = (...titles: string[]) =>
    pool.entries.reduce(
      (sum, e) => sum + (titles.includes(e.title) ? e.amount : 0n),
      0n,
    )
  const saved = sumEntries('In the pool at the start', 'Wallet to pool')
  const collected = sumEntries('Collected in wallet')
  return {
    saved,
    fees,
    collected,
    pending,
    balanced: saved === pool.balance + pending + pool.owed + collected + fees,
  }
}

export function scenario(name: string | null, returning: boolean) {
  const pool = initial(returning)
  if (name === 'empty') return initial()
  if (name === 'no-funds') return { ...initial(), wallet: 0n }
  if (name === 'nothing-paid') pool.liquidity = 0n
  const steps: Record<string, number> = {
    'already-asked': 1,
    open: 1,
    closed: 2,
    checking: 3,
    ready: 4,
    cancelled: 1,
    locked: 5,
    'nothing-paid': 5,
    'nothing-moved': 5,
    'collect-declined': 5,
    collected: 6,
  }
  const count = name && Object.hasOwn(steps, name) ? steps[name] : 0
  if (!count) return pool
  pool.balance = start
  if (!pool.entries.length)
    pool.entries.push({
      title: 'In the pool at the start',
      amount: start,
      round: 1,
    })
  let current = pool
  for (const step of (
    ['ask', 'close', 'compute', 'wait', 'settle', 'collect'] as Action[]
  ).slice(0, count))
    current = change(
      current,
      step,
      name === 'already-asked' ? BigInt(example.rows[1].request) : start,
      1,
    )
  if (name === 'cancelled') current.rounds[0].phase = 'Cancelled'
  return current
}
