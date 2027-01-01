import { toEventSelector } from 'viem'
import { network } from './network.ts'
import { sealedNote, turns } from './sealed.ts'

type Hex = `0x${string}`
// Conversion numbers, and conversions whose number is not known yet because the network had not answered.
export const waiting = 'blintra.conversions', sentOff = 'blintra.conversions.sent'
const word = (v: unknown): v is Hex => typeof v === 'string' && /^0x[\da-f]{64}$/i.test(v)
/** `block` is the one in which the conversion started. */
type Note = { id: Hex; owner?: string; at?: number; block?: string }
type Book = Record<string, Note[]>
const lists = [waiting, sentOff]
const box = sealedNote('blintra-conversions', 65536), turn = turns('blintra-conversions')
function entries(text: string | null | undefined): Note[] {
  try {
    const rows = JSON.parse(text ?? '[]')
    // Entries from before wallets were recorded are a bare number. Every wallet may still finish those.
    return Array.isArray(rows) ? rows.map(row => typeof row === 'string' ? { id: row } : row)
      .filter(row => row && word(row.id) && (row.owner === undefined || typeof row.owner === 'string')) : []
  } catch { return [] }
}
/** Notes from an earlier version were readable text. They move into the encrypted note, and only then does the text go. */
const older = () => { try { return lists.map(list => localStorage.getItem(list)) } catch { return [] } }
/** Throws when the storage cannot be read. Treating that as empty would let the next write erase somebody's way back to their money. */
async function load(): Promise<{ book: Book; moved: boolean }> {
  const text = older(), plain = await box.read()
  const book: Book = {}
  let kept: any
  try { kept = JSON.parse(plain ?? '{}') } catch { /* Damaged. */ }
  lists.forEach((list, i) => {
    const rows = entries(JSON.stringify(kept?.[list] ?? []))
    book[list] = [...entries(text[i]).filter(row => !rows.some(r => r.id === row.id)), ...rows]
  })
  return { book, moved: text.some(t => t !== null) }
}
async function save(book: Book) {
  await box.write(JSON.stringify(book))
  try { for (const list of lists) localStorage.removeItem(list) } catch { /* Nothing was there. */ }
}
/** False when this browser refuses to keep it, for example in a private window. */
const change = (list: string, edit: (rows: Note[]) => Note[]) => turn(async () => {
  const { book, moved } = await load()
  const next = edit(book[list]).slice(-100)
  if (!moved && JSON.stringify(next) === JSON.stringify(book[list])) return true
  await save({ ...book, [list]: next })
  return true
}).catch(() => false)
/** Only this wallet's own entries, so the network is never asked about two wallets together. */
export const notes = (list: string, owner: string) => turn(async () => {
  let rows = entries(older()[lists.indexOf(list)])
  try {
    const { book, moved } = await load()
    rows = book[list]
    // The readable notes stay until this works, because they lead to money.
    if (moved) await save(book)
  } catch { /* Whatever could be read still counts. */ }
  return rows.filter(row => row.owner === undefined || row.owner === owner.toLowerCase()).slice(-20).map(row => row.id)
}).catch(() => [] as Hex[])
export const keep = (list: string, owner: string, id: Hex, block?: bigint) =>
  change(list, rows => [...rows.filter(row => row.id !== id), { id, owner: owner.toLowerCase(), at: Date.now(), ...(block === undefined ? {} : { block: String(block) }) }])
export const drop = (list: string, id: Hex) => change(list, rows => rows.filter(row => row.id !== id))
/** For a conversion the network no longer lists. That proves something only from the block in which it started, because a node
 *  that lags behind says the same about a new one. Older notes have no block, so for them both clocks must be well past it. */
export const dropOld = (list: string, id: Hex, seen: { block: bigint; time: number }) => change(list, rows => rows.filter(row => row.id !== id ||
  (/^\d+$/.test(row.block ?? '') ? seen.block < BigInt(row.block!) : Math.min(Date.now(), seen.time) - (row.at ?? 0) < 600_000)))

const started = toEventSelector('UnwrapRequested(address,bytes32,bytes32)')
/** The conversion that a finalized receipt started: its number, the wallet it pays and the block it started in. */
export function conversionIn(receipt: any): { id: Hex; pays: string; block: bigint } | undefined {
  if (receipt?.status !== '0x1' || !Array.isArray(receipt.logs) || !/^0x[\da-f]+$/i.test(receipt.blockNumber)) return
  const found = receipt.logs.filter((log: any) => typeof log?.address === 'string' && Array.isArray(log.topics) &&
    log.address.toLowerCase() === network.token.toLowerCase() && log.topics[0] === started)
  const [log] = found
  if (found.length !== 1 || log.removed !== false || log.topics.length !== 3 || !word(log.topics[2]) || BigInt(log.topics[2]) === 0n ||
      log.transactionHash !== receipt.transactionHash || log.blockHash !== receipt.blockHash) return
  if (!/^0x0{24}[\da-f]{40}$/i.test(log.topics[1])) return
  return { id: log.topics[2], pays: '0x' + log.topics[1].slice(-40).toLowerCase(), block: BigInt(receipt.blockNumber) }
}
