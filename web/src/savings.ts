export type Plan = {
  label: string
  target: bigint
  contribution: bigint
  cadence: 'week' | 'month'
}
export const limit = 1_000_000_000_000_000n
/** Goals named as emergency money. Saving into one never uses the emergency money up. */
export const isEmergency = (label: string) => label.trim().toLowerCase().startsWith('emergency')
export function progress(balance: bigint, plan: Plan) {
  const { target, contribution } = plan
  if (
    balance < 0n ||
    target <= 0n ||
    target > limit ||
    contribution <= 0n ||
    contribution > target
  )
    throw RangeError('Invalid savings plan')
  const remaining = balance < target ? target - balance : 0n
  const excess = balance > target ? balance - target : 0n
  return {
    remaining,
    excess,
    percent: Number(((target - remaining) * 10000n) / target) / 100,
    periods: (remaining + contribution - 1n) / contribution,
    next: remaining < contribution ? remaining : contribution,
  }
}
