import type {Lookup} from '../screens/Evidence'
import {kept,listed,recordReceipt} from './activity-history'

// One encrypted list per wallet. The browser makes the key and never hands out its bytes, so copied text is useless
// without this browser. It cannot protect against someone who controls this browser or a harmful script on this page.
type Sealed={key:CryptoKey;iv:Uint8Array<ArrayBuffer>;data:ArrayBuffer}
const text=new TextEncoder(), table='steps', block=131072
const slotOf=(owner:string)=>crypto.subtle.digest('SHA-256',text.encode('blintra:97:activity:v1:'+owner.toLowerCase()))

function open() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const ask=indexedDB.open('blintra-activity',1)
    ask.onupgradeneeded=()=>ask.result.createObjectStore(table)
    ask.onsuccess=()=>resolve(ask.result)
    ask.onerror=()=>reject(Error('No storage'))
  })
}
async function use<T>(mode:IDBTransactionMode,job:(store:IDBObjectStore)=>IDBRequest<T>) {
  const db=await open()
  try {
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction(table,mode), ask=job(tx.objectStore(table))
      tx.oncomplete=()=>resolve(ask.result)
      tx.onabort=tx.onerror=()=>reject(Error('No storage'))
    })
  } finally { db.close() }
}
async function load(owner:string) {
  const slot=await slotOf(owner)
  const row=await use<Sealed|undefined>('readonly',s=>s.get(slot))
  if (!row) return {slot,rows:[] as Lookup[]}
  try {
    // The wallet is part of the lock, so a list moved under another wallet does not open.
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:slot},row.key,row.data)
    return {slot,key:row.key,rows:kept(JSON.parse(new TextDecoder().decode(plain)),owner)}
  } catch { return {slot,rows:[] as Lookup[]} }
}
// Reading, changing and writing happen as one turn, also across tabs, so no step is lost.
let line:Promise<unknown>=Promise.resolve()
function turn<T>(job:()=>Promise<T>):Promise<T> {
  const next=line.then(()=>navigator.locks?navigator.locks.request('blintra-activity',job) as Promise<T>:job())
  line=next.catch(()=>{})
  return next
}
export const recall=(owner:string)=>turn(async()=>(await load(owner)).rows).catch(()=>[] as Lookup[])
/** `known` only updates a step that is still listed, so a late answer cannot bring back a cleared list. */
export const remember=(owner:string,item:Lookup,known=false)=>turn(async()=>{
  const {slot,key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),rows}=await load(owner)
  if (known && !listed(rows,item)) return
  const list=JSON.stringify(recordReceipt(rows,item).map(({hash,state,checked,sent,kind,over})=>({hash,state,checked,sent,kind,over})))
  // One fixed size holds the longest list, so the stored size does not show how many steps there are.
  const padded=text.encode(list.padEnd(Math.ceil(list.length/block)*block))
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:slot},key,padded)
  await use('readwrite',s=>s.put({key,iv,data} satisfies Sealed,slot))
}).catch(()=>{ /* A browser that refuses storage keeps the list until the page closes. */ })
/** False when the browser could not delete it. */
export const forget=(owner:string)=>turn(async()=>{
  const slot=await slotOf(owner)
  await use('readwrite',s=>s.delete(slot))
  return true
}).catch(()=>false)
