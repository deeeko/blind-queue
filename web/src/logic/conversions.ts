import { toEventSelector } from 'viem'
import { network } from './network.ts'

type Hex = `0x${string}`
// Conversion numbers, and conversions whose number is not known yet because the network had not answered.
export const waiting = 'blintra.conversions', sentOff = 'blintra.conversions.sent'
const word = (v: unknown): v is Hex => typeof v === 'string' && /^0x[\da-f]{64}$/i.test(v)
type Note = { id: Hex; owner?: string }
function saved(list: string): Note[] {
  try {
    const rows = JSON.parse(localStorage.getItem(list) ?? '[]')
    // Entries from before wallets were recorded are a bare number. Every wallet may still finish those.
    return Array.isArray(rows) ? rows.map(row => typeof row === 'string' ? { id: row } : row)
      .filter(row => row && word(row.id) && (row.owner === undefined || typeof row.owner === 'string')) : []
  } catch { return [] }
}
function save(list: string, rows: Note[]) {
  try { localStorage.setItem(list, JSON.stringify(rows.slice(-100))); return true } catch { return false }
}
/** Only this wallet's own entries, so the network is never asked about two wallets together. */
export const notes = (list: string, owner: string) =>
  saved(list).filter(row => row.owner === undefined || row.owner === owner.toLowerCase()).slice(-20).map(row => row.id)
/** False when this browser refuses to keep it, for example in a private window. */
export const keep = (list: string, owner: string, id: Hex) =>
  save(list, [...saved(list).filter(row => row.id !== id), { id, owner: owner.toLowerCase() }])
export const drop = (list: string, id: Hex) => save(list, saved(list).filter(row => row.id !== id))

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
