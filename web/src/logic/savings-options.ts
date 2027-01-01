import { limit } from './savings.ts'
import { historyTotals, secondsPerDay, type PoolSource } from './pool.ts'

export type Option = 'Save' | 'Lock' | 'Earn'

export const prices = [0, 80, 95, 100, 105] as const
export function priceScenario(start: bigint, total: bigint, cents: number) {
  if (start <= 0n || total < 0n || !prices.some((price) => price === cents))
    return null
  const value = (total * BigInt(cents)) / 100n
  return { value, difference: value - start }
}

export function annualRate(raw: string) {
  if (!/^-?\d{1,3}(?:\.\d{1,2})?$/.test(raw)) return null
  const [whole, fraction = ''] = raw.replace('-', '').split('.')
  const points = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  if (points > 10000n) return null
  return raw.startsWith('-') ? -points : points
}

export function forecast(amount: bigint, days: number, rate: bigint) {
  if (
    amount <= 0n ||
    amount > limit ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 365 ||
    rate < -10000n ||
    rate > 10000n
  )
    return null
  const difference = (amount * rate * BigInt(days)) / 3650000n
  return { difference, total: amount + difference }
}

// Separate from pool deposits and withdrawable cash. No rate or projection is booked.
export function startTerm(
  source: PoolSource,
  kind: Exclude<Option, 'Save'>,
  amount: bigint,
  days: number,
  riskAccepted: boolean,
): PoolSource {
  if (
    source.term ||
    amount > source.wallet ||
    !forecast(amount, days, 0n) ||
    !(kind === 'Lock' || (kind === 'Earn' && riskAccepted === true)) ||
    !historyTotals(source).balanced
  )
    return source
  return {
    ...source,
    wallet: source.wallet - amount,
    entries: [{ title: 'Wallet to term', amount, termDays: days }, ...source.entries],
    term: { kind, amount, days, mature: false },
  }
}

// The sample skip button simulates exactly the agreed duration.
export function advanceTerm(source: PoolSource): PoolSource {
  return source.term ? checkSampleTerm(source, source.term.days * secondsPerDay) : source
}

export function checkSampleTerm(source: PoolSource, elapsedSeconds: number): PoolSource {
  if (!source.term || source.term.mature ||
      !Number.isSafeInteger(elapsedSeconds) ||
      elapsedSeconds < source.term.days * secondsPerDay ||
      !historyTotals(source).balanced)
    return source
  return {
    ...source,
    entries: [{ title: 'Term ended', amount: source.term.amount, elapsedSeconds }, ...source.entries],
    term: { ...source.term, mature: true },
  }
}
