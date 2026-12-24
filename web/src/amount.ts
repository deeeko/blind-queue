const scale = 1_000_000n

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
