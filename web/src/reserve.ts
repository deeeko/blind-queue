export const maximumUnits = (1n << 64n) - 1n

export function reserveAmount(text: string): bigint | null {
  if (!/^\d{1,14}(?:\.\d{1,6})?$/.test(text)) return null
  const [whole, part = ''] = text.split('.')
  const value = BigInt(whole) * 1000000n + BigInt(part.padEnd(6, '0'))
  return value <= maximumUnits ? value : null
}

export function checkReserve(free: bigint, proposal: bigint, reserve: bigint, bills: bigint, shock: bigint) {
  if ([free, proposal, reserve, bills, shock].some(n => n < 0n || n > maximumUnits) || !proposal)
    throw new RangeError('Invalid reserve inputs')
  const base = free - reserve - bills
  const remaining = base - shock
  const maximum = remaining > 0n ? remaining : 0n
  const margin = remaining - proposal
  return {
    maximum, fits: margin >= 0n, margin,
    baseFits: base >= proposal,
    uncovered: remaining < 0n ? -remaining : 0n,
  }
}
