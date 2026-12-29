import { encodeFunctionData, parseAbi, type Hex } from 'viem'
import { receiptRecord } from './network.ts'
import { goalReceipt, type Intent, type Snapshot } from './goal-receipt.ts'

const abi = parseAbi([
  'function lockGoal(bytes32 goal, bytes32 expected, uint16 daysLocked)',
  'function releaseGoal(bytes32 goal)',
])
type Review = Intent & { handle: Hex }
type Reading = {
  before: Snapshot
  after: Snapshot
  handle: Hex
  isolated: boolean
}
type Read = (parent: string, block: string, signal: AbortSignal) => Promise<Reading>
const word = (s: string) => typeof s === 'string' && /^0x[0-9a-f]{64}$/i.test(s) && BigInt(s) !== 0n

// One instance per reviewed operation. Dispose on concealment, wallet or goal change.
// The caller supplies the approved vault, transport and authorized snapshot reader.
export function goalRecovery(review: Review, vault: string, call: typeof fetch, read: Read) {
  const intent = {...review}
  const controller = new AbortController()
  const {signal} = controller
  const transport: typeof fetch = (url, options) => {
    signal.throwIfAborted()
    return call(url,{...options,signal:AbortSignal.any([signal,options?.signal ?? signal])})
  }
  async function check() {
    const {owner,goal,chain,action,handle,tx,term} = intent
    if (chain !== 97 || intent.vault !== vault || !word(goal) || !word(handle) || !word(tx) ||
        ![owner,vault].every(s=>/^0x[0-9a-f]{40}$/i.test(s) && BigInt(s)!==0n) ||
        !['lock','release'].includes(action) || typeof term !== 'bigint' || term < 1n ||
        (action === 'lock' && term > 365n)) return 'unconfirmed'
    const record = await receiptRecord(tx,transport)
    if (record.state === 'unknown' || record.state === 'pending') return record.state
    const {receipt:r,canonical:c} = record
    const data = action === 'lock'
      ? encodeFunctionData({abi,functionName:'lockGoal',args:[goal as Hex,handle,Number(term)]})
      : encodeFunctionData({abi,functionName:'releaseGoal',args:[goal as Hex]})
    const transaction = await record.transaction()
    if (!word(c.parentHash) || !word(c.hash) || !/^0x[1-9a-f][0-9a-f]{0,11}$/i.test(c.timestamp) ||
        transaction.hash !== tx || transaction.blockHash !== c.hash || transaction.blockNumber !== c.number ||
        transaction.value !== '0x0' || transaction.input.toLowerCase() !== data.toLowerCase() ||
        ![r,transaction].every(x=>x.from.toLowerCase()===owner.toLowerCase() &&
          x.to.toLowerCase()===vault.toLowerCase())) return 'unconfirmed'
    if (record.state === 'failed') return 'failed'
    signal.throwIfAborted()
    const reading = await read(c.parentHash,c.hash,signal)
    if (reading.handle !== handle || reading.isolated !== true) return 'unconfirmed'
    // Recheck after a potentially slow authorization or an interrupted RPC connection.
    const again = await receiptRecord(tx,transport)
    if (again.state !== 'success' || again.canonical.hash !== c.hash ||
        again.canonical.parentHash !== c.parentHash || again.canonical.timestamp !== c.timestamp ||
        again.canonical.number !== c.number) return 'unconfirmed'
    return goalReceipt(intent,{...intent,confirmed:true,isolated:true,before:reading.before,
      after:reading.after,parentHash:c.parentHash,blockHash:c.hash,timestamp:BigInt(c.timestamp)})
  }
  let pending: Promise<string> | undefined
  return {
    dispose:()=>controller.abort(),
    resume() {
      if (signal.aborted) return Promise.resolve('cancelled')
      return pending ??= check().catch(()=>'unconfirmed')
        .then(value=>signal.aborted?'cancelled':value).finally(()=>{pending=undefined})
    },
  }
}
