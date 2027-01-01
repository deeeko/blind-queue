import {useEffect,useRef,useState} from 'react'
import type {Goal} from './AccountTools'
import {progress} from '../logic/savings'
import {exportPlans,importPlans} from '../logic/portable'

const bytes = new TextEncoder()
const store = 'drafts'
function decode(text:string): Goal[] {
  const rows = JSON.parse(text)
  if (!Array.isArray(rows) || !rows.length || rows.length>100) throw Error()
  const names = new Set()
  const ids = new Set()
  return rows.map(({kind,days,id,plan:{label,target,contribution,cadence}})=>{
    // A funded goal keeps only its public number. Its balance is always read again from the vault.
    const funded = kind==='linked'||kind==='pending'
    if (funded?!/^0x[0-9a-f]{64}$/.test(id)||ids.has(id):kind!=='draft'||id!==undefined) throw Error()
    if (funded) ids.add(id)
    if (typeof label!=='string'||!label.trim()||label.length>36||
      /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(label)||
      names.has(label.trim().toLowerCase())||!Number.isInteger(days)||days<0||days>365||
      !['week','month'].includes(cadence)||![target,contribution].every(v=>typeof v==='string'&&/^[1-9]\d{0,15}$/.test(v))) throw Error()
    names.add(label.trim().toLowerCase())
    const plan={label,target:BigInt(target),contribution:BigInt(contribution),cadence}
    progress(0n,plan)
    return funded?{kind,id,days,plan}:{kind:'draft',days,plan}
  })
}
type Action='Save copy'|'Restore copy'|'Erase copy'
async function backup(account:string,action:Action,goals:Goal[],signal:AbortSignal) {
  if(!/^0x[0-9a-f]{40}$/.test(account))throw Error()
  const slot=await crypto.subtle.digest('SHA-256',bytes.encode('blintra:97:v1:'+account))
  type Snapshot = {key:CryptoKey;iv:Uint8Array<ArrayBuffer>;data:ArrayBuffer}
  let record:Snapshot|undefined
  if(action==='Save copy'){
    const text=JSON.stringify(goals,(_,v)=>typeof v==='bigint'?String(v):v)
    decode(text)
    const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:slot},key,bytes.encode(text))
    record={key,iv,data}
  }
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('blintra-plans',1)
    req.onupgradeneeded=()=>req.result.createObjectStore(store)
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(Error())
  })
  try{
    signal.throwIfAborted()
    const row=await new Promise<Snapshot|undefined>((resolve,reject)=>{
      const tx=db.transaction(store,action==='Restore copy'?'readonly':'readwrite')
      const table=tx.objectStore(store)
      const read=action==='Restore copy'?table.get(slot):undefined
      if(record)table.put(record,slot)
      if(action==='Erase copy')table.delete(slot)
      const cancel=()=>{try{tx.abort()}catch{}}
      signal.addEventListener('abort',cancel,{once:true})
      tx.oncomplete=()=>resolve(read?.result)
      tx.onabort=()=>reject(Error())
    })
    if(action==='Restore copy'&&row){
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:slot},row.key,row.data)
      return decode(new TextDecoder().decode(plain))
    }
  }finally{db.close()}
}

export function PlanCopy({account,goals,restore}:{account:string;goals:Goal[];restore:(plans:Goal[])=>void}){
  const [message,tell]=useState('')
  const active=useRef<AbortController|null>(null)
  useEffect(()=>()=>{active.current?.abort()},[account,goals])
  async function transfer(file?:File){
    if(active.current)return
    const job=active.current=new AbortController()
    tell('Follow the passkey prompt…')
    try{
      if(file){
        const plans=decode(await importPlans(account,file,job.signal))
        if(job.signal.aborted)return
        restore(plans)
        tell('Private plans restored. No funds moved.')
      }else{
        const text=JSON.stringify(goals,(_,v)=>typeof v==='bigint'?String(v):v)
        decode(text)
        const output=await exportPlans(account,text,job.signal)
        if(job.signal.aborted)return
        const link=document.createElement('a')
        link.href=URL.createObjectURL(new Blob([output],{type:'application/json'}))
        link.download='blintra-plans.json'
        link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),30000)
        tell('Download requested. Keep the file and its passkey.')
      }
    }catch{if(!job.signal.aborted)tell('Transfer unavailable. Check the file, wallet and passkey support. Your plans are unchanged.')}
    finally{active.current=null}
  }
  async function run(action:Action){
    if(active.current)return
    if(action!=='Restore copy'&&!window.confirm(action==='Erase copy'?'Erase the saved copy on this device? Your open plans stay unchanged.':'Save these drafts and replace any previous copy for this wallet?'))return
    const job=active.current=new AbortController()
    tell('Working…')
    try{
      const saved=await backup(account,action,goals,job.signal)
      if(job.signal.aborted)return
      if(saved)restore(saved)
      tell(saved?'Drafts restored.':action==='Restore copy'?'No copy for this wallet.':action==='Save copy'?'Encrypted copy saved.':'Saved copy erased.')
    }catch{if(!job.signal.aborted)tell('Copy unavailable. Check browser storage. Your open plans are unchanged.')}
    finally{active.current=null}
  }
  return <details className="price-check"><summary>Keep plans on this device</summary>
    <p>Optional encrypted snapshot for this wallet. This browser holds the key. Use a personal device. Clearing site data removes the copy. Edits and deletions do not update it automatically.</p>
    <div className="plan-links">
      {goals.length?<button onClick={()=>run('Save copy')}>Save copy</button>:<button onClick={()=>run('Restore copy')}>Restore copy</button>}
      <button onClick={()=>run('Erase copy')}>Erase copy</button>
    </div>
    <details className="price-check"><summary>Move plans to another device</summary>
      <p>Download an encrypted file using a new passkey. Restore on the same site with the same wallet and synced passkey. Both devices need passkey PRF support. Losing the file or passkey can prevent recovery.</p>
      {goals.length?<button className="earn-shortcut" onClick={()=>transfer()}>Create passkey and export</button>:
        <label>Restore encrypted file<input type="file" accept=".json" onChange={e=>{
          const file=e.target.files?.[0];e.target.value='';if(file)void transfer(file)
        }}/></label>}
    </details><p role="status">{message}</p>
  </details>
}
