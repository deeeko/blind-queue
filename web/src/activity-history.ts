import type {Lookup} from './Evidence'

// Receipt lookups are session-only observations. Never turn a lookup into a balance credit.
export function recordReceipt(items:Lookup[],item:Lookup):Lookup[] {
  if (!/^0x[0-9a-f]{64}$/i.test(item.hash) || !Number.isSafeInteger(item.checked) ||
      item.checked<0 || item.checked>8640000000000000) return items
  const hash=item.hash.toLowerCase()
  const previous=items.find(row=>row.hash.toLowerCase()===hash)
  if (previous && previous.checked>item.checked) return items
  return [item,...items.filter(row=>row.hash.toLowerCase()!==hash)].slice(0,10)
}
