export const maximumUnits = (1n << 64n) - 1n

export function reserveAmount(text: string): bigint | null {
  if (!/^\d{1,14}(?:\.\d{1,6})?$/.test(text)) return null
  const [whole, part = ''] = text.split('.')
  const value = BigInt(whole) * 1000000n + BigInt(part.padEnd(6, '0'))
  return value <= maximumUnits ? value : null
}

/** What a withdrawal pays out. The vault keeps 1/256. */
export const afterFee = (amount: bigint) => amount - (amount >> 8n)

/** What the emergency goals can release now. Money under a lock is left out. */
export const emergencyFund = (ids: (string | undefined)[], positions: { id: string; flexible: bigint }[]) =>
  positions.filter(p => ids.includes(p.id)).reduce((sum, p) => sum + p.flexible, 0n)

/** The planned contribution, never more than the goal still needs or than one deposit may hold. */
export const plannedDeposit = (contribution: bigint, needed: bigint, limit?: bigint) =>
  [contribution, needed, ...(limit === undefined ? [] : [limit])].reduce((a, b) => b < a ? b : a)

/** `fund` is what the emergency goals already hold and can release. `building` means the proposal goes into one of them. */
export function checkReserve(free: bigint, proposal: bigint, reserve: bigint, bills: bigint, shock: bigint,
  fund = 0n, building = false) {
  if ([free, proposal, reserve, bills, shock, fund].some(n => n < 0n || n > maximumUnits) || !proposal)
    throw new RangeError('Invalid reserve inputs')
  // Only the part the emergency goals do not cover has to stay in the wallet.
  const held = afterFee(fund)
  const keep = building || held >= reserve ? 0n : reserve - held
  const base = free - keep - bills
  const remaining = base - shock
  const maximum = remaining > 0n ? remaining : 0n
  const margin = remaining - proposal
  const emergency = afterFee(building ? fund + proposal : fund) + margin + keep
  return {
    keep, maximum, fits: margin >= 0n, margin,
    baseFits: base >= proposal,
    uncovered: remaining < 0n ? -remaining : 0n,
    missing: reserve > emergency ? reserve - emergency : 0n,
  }
}
