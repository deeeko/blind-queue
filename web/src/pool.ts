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
    requests.length === 0 ? 0n : available >= total ? J : (available * J) / total
  const results = requests.map((request) => {
    const gross = (request * share) / J
    const fee = gross / 256n
    return { request, gross, fee, net: gross - fee, returned: request - gross }
  })
  return { share, results }
}
export type Result = ReturnType<typeof calculate>['results'][number]
export type Entry = {
  title: string
  amount: bigint
  round?: number
  termDays?: number
  elapsedSeconds?: number
}
export const secondsPerDay = 86400
type Phase = 'Open' | 'Closed' | 'Checking time' | 'Ready' | 'Cancelled'
export type Round = {
  id: number
  asked: bigint
  phase: Phase
  deadline?: number
  autoCollect?: boolean
  collected?: boolean
  reserved?: bigint
  sampleShare?: bigint
  settled?: Result
}
// The loan fixture fixes the first round's cash. The separate vault
// includes every deposit in liquidity and never lends out its principal.
export const fullCash = cash + BigInt(example.before.lent)
export type SamplePool = 'loan' | 'vault' | 'delayed'
export const poolNames = {
  loan: 'Loan example',
  vault: 'Savings vault',
  delayed: 'No cash',
}
export type PoolSource = {
  mode: SamplePool
  openingWallet: bigint
  term?: {
    kind: 'Lock' | 'Earn'
    amount: bigint
    days: number
    mature: boolean
  }
  wallet: bigint
  balance: bigint
  owed: bigint
  rounds: Round[]
  entries: Entry[]
  liquidity: bigint
}
export function initial(returning = false, mode: SamplePool = 'loan'): PoolSource {
  return {
    mode,
    openingWallet: start,
    wallet: start,
    balance: returning ? start : 0n,
    owed: 0n,
    rounds: [{ id: 1, asked: 0n, phase: 'Open' }],
    entries: returning
      ? [{ title: 'In the pool at the start', amount: start, round: 1 }]
      : [],
    liquidity: mode === 'vault' ? fullCash - (returning ? 0n : start)
      : mode === 'delayed' ? 0n : cash,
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

// Only credit the pool when the corresponding funding source is debited.
function creditPool(source: PoolSource, amount: bigint, round: number, title: string): PoolSource {
  return {
    ...source,
    balance: source.balance + amount,
    liquidity: source.liquidity + (round > 1 || source.mode === 'vault' ? amount : 0n),
    entries: [{title, amount, round}, ...source.entries],
  }
}

export function depositTerm(source: PoolSource): PoolSource {
  const {term, ...rest} = source
  if (!term?.mature || term.amount <= 0n || !historyTotals(source).balanced) return source
  const next = creditPool(rest, term.amount, source.rounds.at(-1)!.id, 'Term to pool')
  return historyTotals(next).balanced ? next : source
}
export function change(
  source: PoolSource,
  action: Action,
  amount = 0n,
  id = source.rounds.at(-1)!.id,
  now = performance.now(),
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
      return creditPool(pool, amount, id, 'Wallet to pool')
    case 'ask': {
      if (r.phase !== 'Open' || pool.balance === 0n || amount <= 0n)
        return source
      if (r.deadline !== undefined && now >= r.deadline) return source
      r.deadline ??= now + requestMs
      const used = amount > pool.balance ? pool.balance : amount
      pool.balance -= used
      r.asked += used
      log('Set aside for withdrawal', used)
      break
    }
    case 'close':
      if (r.phase !== 'Open' || !r.asked) return source
      delete r.deadline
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
      // The contract reserves the aggregate before rounding individual payouts.
      const total = allocation.results.reduce((sum, x) => sum + x.request, 0n)
      pool.liquidity -= (total * allocation.share) / J
      r.deadline = now + checkingMs
      r.phase = 'Checking time'
      pool.rounds.push({ id: id + 1, phase: 'Open', asked: 0n })
      break
    case 'wait':
      if (r.phase !== 'Checking time' || r.reserved === undefined) return source
      // Other sample savers settle as cooling ends. Their fees become cash here.
      if (id === 1) {
        const round = calculate(r.reserved, [r.asked, ...otherRequests])
        pool.liquidity += round.results
          .slice(1)
          .reduce((sum, x) => sum + x.fee, 0n)
      }
      delete r.deadline
      r.phase = 'Ready'
      break
    case 'settle': {
      if (
        !r.asked ||
        r.settled ||
        !(r.phase === 'Ready' || r.phase === 'Cancelled')
      )
        return source
      // Use the computation snapshot even if another round has opened.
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

// Elapsed sample time only. The live protocol uses chain timestamps.
export const requestMs = 5 * 60_000
export const checkingMs = 7 * 60_000

export function countdown(r: Round, now: number) {
  if (r.deadline === undefined) return r.phase === 'Open' ? '5 min from the first sample request' : ''
  const left = Math.max(0, Math.ceil((r.deadline - now) / 1000))
  return (r.phase === 'Open' ? 'Next round in ' : 'Checking ends in ') +
    Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')
}

// Use the same settlement and collection path as the buttons. Collect sweeps
// all outstanding payouts, so a single-round instruction cannot cover old debt.
export function advanceRounds(source: PoolSource, now: number): PoolSource {
  let pool = source
  // If a tab slept through several deadlines, replay in time order.
  // A later fee must never fund an earlier close.
  const events: { at: number; id: number; close: boolean }[] = []
  for (const r of source.rounds) {
    if (r.settled || !r.asked) continue
    const id = r.id
    if (r.phase === 'Ready' && r.autoCollect)
      events.push({ at: now, id, close: false })
    if (r.deadline === undefined || r.deadline > now) continue
    if (r.phase === 'Open') {
      events.push({ at: r.deadline, id, close: true })
      if (r.deadline + checkingMs <= now)
        events.push({ at: r.deadline + checkingMs, id, close: false })
    } else if (r.phase === 'Checking time') {
      events.push({ at: r.deadline, id, close: false })
    }
  }
  for (const { id, at, close } of events.sort((a,b) => a.at - b.at || a.id - b.id)) {
    const current = () => pool.rounds.find(r => r.id === id)!
    const r = current()
    if (close) {
      pool = change(pool, 'close', 0n, id)
      pool = change(pool, 'compute', 0n, id, at)
      continue
    }
    if (r.phase === 'Checking time') pool = change(pool, 'wait', 0n, id)
    if (current().phase !== 'Ready') continue
    const earlier = pool.owed
    pool = change(pool, 'settle', 0n, id)
    const due = current().settled?.net
    if (r.autoCollect && due && !earlier && pool.owed === due) {
      const paid = change(pool, 'collect', 0n, id)
      if (!paid.owed && paid.wallet - pool.wallet === due &&
          paid.balance === pool.balance && historyTotals(paid).balanced) pool = paid
    }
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

// Replay the separate sample terms in order. An equal grand total alone could
// hide a missing debit, premature deposit or mismatched credit between terms.
function termsMatch(pool: PoolSource) {
  let held = 0n
  let days = 0
  let mature = false
  for (let i = pool.entries.length - 1; i >= 0; i--) {
    const { title, amount, termDays, elapsedSeconds } = pool.entries[i]
    if (title === 'Wallet to term') {
      if (held || amount <= 0n) return false
      if (!termDays || !Number.isInteger(termDays) || termDays < 1 || termDays > 365)
        return false
      days = termDays
      held = amount
    } else if (title === 'Term ended') {
      if (!held || mature || amount !== held) return false
      if (!elapsedSeconds || !Number.isSafeInteger(elapsedSeconds) ||
          elapsedSeconds < days * secondsPerDay) return false
      mature = true
    } else if (title === 'Term to pool') {
      if (!mature || amount !== held) return false
      held = 0n
      mature = false
    }
  }
  return pool.term
    ? held > 0n && held === pool.term.amount && days === pool.term.days &&
      mature === pool.term.mature
    : held === 0n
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
  const saved = sumEntries('In the pool at the start', 'Wallet to pool', 'Term to pool')
  const collected = sumEntries('Collected in wallet')
  const funded = pool.openingWallet + sumEntries('Test dollars added to wallet') + collected
  const spent = sumEntries('Wallet to pool', 'Wallet to term')
  return {
    saved,
    fees,
    collected,
    pending,
    balanced:
      pool.wallet >= 0n && pool.balance >= 0n && pool.liquidity >= 0n &&
      pool.owed === pool.rounds.reduce((sum, r) =>
        sum + (r.collected ? 0n : r.settled?.net ?? 0n), 0n) &&
      funded === pool.wallet + spent &&
      termsMatch(pool) &&
      saved === pool.balance + pending + pool.owed + collected + fees,
  }
}

export function scenario(name: string | null, returning: boolean) {
  const pool = initial(returning)
  if (name === 'empty') return initial()
  if (name === 'no-funds') return { ...initial(), openingWallet: 0n, wallet: 0n }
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
