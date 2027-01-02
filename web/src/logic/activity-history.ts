import type {Lookup} from '../screens/Evidence'

// Every transaction the app can ask a wallet for, by contract function.
export const steps:Record<string,string>={
  mint:'Get test money',approve:'Allow USDCMock',wrap:'Make private',confidentialTransferAndCall:'Deposit',
  requestGoal:'Ask to withdraw',finishRound:'Finish round',collect:'Collect',withdraw:'Collect',
  lockGoal:'Start lock',releaseGoal:'Release lock',unwrap:'Convert to USDCMock',finalizeUnwrap:'Receive USDCMock',
  allow:'Allow a proof',prove:'Make a proof',
}
const states=['success','failed','replaced','pending','unknown','error']
/** A step that has its last result. */
export const ended=(state:string)=>['success','failed','replaced'].includes(state)
const same=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase()
const time=(row:Lookup)=>row.sent??row.checked
const moment=(v:unknown)=>Number.isSafeInteger(v)&&(v as number)>=0&&(v as number)<=8640000000000000

// Never turn a receipt into a balance credit. A hash that was only looked up is a session-only observation.
export function recordReceipt(items:Lookup[],item:Lookup):Lookup[] {
  if (!/^0x[0-9a-f]{64}$/i.test(item.hash) || !moment(item.checked)) return items
  const {was,...next}=item
  const previous=items.find(row=>same(row.hash,item.hash))
  if (previous && previous.checked>item.checked) return items
  // A step that is already settled stays settled when a later check cannot reach the network.
  if (previous?.own && ended(previous.state) && !ended(item.state)) return items
  const row=previous?.own?{...next,own:previous.own,kind:next.kind??previous.kind,sent:previous.sent,...previous.over && {over:previous.over}}:next
  const rest=items.filter(old=>!same(old.hash,item.hash) && !(was && same(old.hash,was)))
  let own=0,looked=0
  return [row,...rest].sort((a,b)=>time(b)-time(a)).filter(r=>r.own?own++<500:looked++<10)
}

/** Requests to withdraw that no look at this wallet has shown to be finished, newest first. A collection proves nothing here:
 *  it can belong to an older round, or have been made on another device. */
export const openRequests=(rows:Lookup[],owner?:string)=>
  rows.filter(r=>r.own && r.own===owner && r.state==='success' && r.kind==='requestGoal' && !r.over).sort((a,b)=>time(b)-time(a))
/** Whether the list still has this step, also under the hash it replaced. */
export const listed=(rows:Lookup[],item:Lookup)=>rows.some(row=>same(row.hash,item.hash) || !!item.was && same(row.hash,item.was))
/** Only complete, known rows come back from storage. The wallet they belong to is decided by the caller. */
export function kept(rows:unknown,owner:string):Lookup[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(r=>r && typeof r.hash==='string' && /^0x[0-9a-f]{64}$/i.test(r.hash) && states.includes(r.state) &&
    moment(r.checked) && moment(r.sent) && typeof r.kind==='string' && Object.hasOwn(steps,r.kind))
    .map(({hash,state,checked,sent,kind,over})=>({hash,state,checked,sent,kind,own:owner,...over===true && {over}}))
}
/** A connected wallet sees its own steps and anything looked up in this tab, never another wallet's. */
export const listFor=(owner:string,shown:Lookup[],rows:Lookup[])=>
  rows.reduce((list,row)=>recordReceipt(list,row),shown.filter(row=>!row.own||row.own===owner))
