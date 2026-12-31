import { toEventSelector } from 'viem'
import { network } from './network.ts'

type Hex = `0x${string}`
// Conversion numbers, and conversions whose number is not known yet because the network had not answered.
export const waiting = 'blintra.conversions', sentOff = 'blintra.conversions.sent'
const word = (v: unknown): v is Hex => typeof v === 'string' && /^0x[\da-f]{64}$/i.test(v)
export function notes(list: string): Hex[] {
  try {
    const saved = JSON.parse(localStorage.getItem(list) ?? '[]')
    return Array.isArray(saved) ? saved.filter(word).slice(-20) : []
  } catch { return [] }
}
/** False when this browser refuses to keep it, for example in a private window. */
export function keep(list: string, ids: Hex[]) {
  try { localStorage.setItem(list, JSON.stringify([...new Set(ids)].slice(-20))); return true } catch { return false }
}

const started = toEventSelector('UnwrapRequested(address,bytes32,bytes32)')
/** The conversion that a finalized receipt started: its number and the wallet it pays. */
export function conversionIn(receipt: any): { id: Hex; pays: string } | undefined {
  if (receipt?.status !== '0x1' || !Array.isArray(receipt.logs)) return
  const found = receipt.logs.filter((log: any) => typeof log?.address === 'string' && Array.isArray(log.topics) &&
    log.address.toLowerCase() === network.token.toLowerCase() && log.topics[0] === started)
  const [log] = found
  if (found.length !== 1 || log.removed !== false || log.topics.length !== 3 || !word(log.topics[2]) || BigInt(log.topics[2]) === 0n ||
      log.transactionHash !== receipt.transactionHash || log.blockHash !== receipt.blockHash) return
  if (!/^0x0{24}[\da-f]{40}$/i.test(log.topics[1])) return
  return { id: log.topics[2], pays: '0x' + log.topics[1].slice(-40).toLowerCase() }
}
