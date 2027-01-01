const scale = 1_000_000n

// Both inputs are millionths of a dollar. Round once to eight BNB decimals.
export function sampleBnb(usd: bigint, price: bigint) {
  if (price <= 0n || usd < 0n) throw RangeError('Invalid conversion')
  const value = (usd * 100000000n + price / 2n) / price
  if (!value && usd) return '< 0.00000001'
  return String(value / 100000000n) + '.' + String(value % 100000000n).padStart(8, '0')
}

export function parseAmount(text: string) {
  if (!/^\d{1,14}(?:\.\d{1,6})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  const amount = BigInt(whole) * scale + BigInt(fraction.padEnd(6, '0'))
  return amount > 0n ? amount : null
}

export function formatAmount(amount: bigint, exact = false) {
  const fraction = String(amount % scale).padStart(6, '0')
  return (
    String(amount / scale) + '.' + (exact ? fraction : fraction.slice(0, 2))
  )
}
