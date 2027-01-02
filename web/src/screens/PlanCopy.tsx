import {useEffect,useRef,useState} from 'react'
import {liveReading} from '../logic/private-account'
import type {Goal} from './AccountTools'
import {Icon} from './ui'
import {deployment} from '../logic/network'
import {progress} from '../logic/savings'
import {exportPlans,importPlans} from '../logic/portable'
import {padded} from '../logic/sealed'
import {walletKey} from '../logic/wallet-key'

const bytes = new TextEncoder()
const store = 'drafts'
function decode(text:string): Goal[] {
  const rows = JSON.parse(text)
  if (!Array.isArray(rows) || !rows.length || rows.length>100) throw Error()
  const names = new Set()
  const ids = new Set()
  return rows.map(({kind,days,id,released,plan:{label,target,contribution,cadence}})=>{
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
    return funded?{kind,id,days,plan,...(released===true?{released}:{})}:{kind:'draft',days,plan}
  })
}
type Action='Save copy'|'Restore copy'|'Erase copy'
type Wallet=Parameters<typeof walletKey>[0]
const slotOf=(account:string)=>crypto.subtle.digest('SHA-256',bytes.encode('blintra:97:v1:'+account))
const openStore=()=>new Promise<IDBDatabase>((resolve,reject)=>{
  const req=indexedDB.open('blintra-plans',1)
  req.onupgradeneeded=()=>req.result.createObjectStore(store)
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(Error())
})
/** Whether this wallet kept a copy on this device. It opens nothing and asks for no signature. */
export async function hasCopy(account:string){
  try{
    const slot=await slotOf(account), db=await openStore()
    try{
      return await new Promise<boolean>((resolve,reject)=>{
        const ask=db.transaction(store,'readonly').objectStore(store).count(slot)
        ask.onsuccess=()=>resolve(ask.result>0)
        ask.onerror=()=>reject(Error())
      })
    }finally{db.close()}
  }catch{return false}
}
async function backup(wallet:Wallet,account:string,action:Action,goals:Goal[],signal:AbortSignal,say:Say) {
  if(!/^0x[0-9a-f]{40}$/.test(account))throw Error()
  const slot=await slotOf(account)
  // Copies from before the wallet signature have their key beside them. They still open, and saving again locks them with the wallet.
  type Snapshot = {key?:CryptoKey;salt?:Uint8Array<ArrayBuffer>;iv:Uint8Array<ArrayBuffer>;data:ArrayBuffer}
  const db=await openStore()
  const use=<T,>(mode:IDBTransactionMode,job:(table:IDBObjectStore)=>IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{
    signal.throwIfAborted()
    const tx=db.transaction(store,mode)
    const ask=job(tx.objectStore(store))
    const cancel=()=>{try{tx.abort()}catch{}}
    signal.addEventListener('abort',cancel,{once:true})
    tx.oncomplete=()=>resolve(ask.result)
    tx.onabort=()=>reject(Error())
  })
  const open=(key:CryptoKey,row:Snapshot)=>crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:slot},key,row.data)
  try{
    if(action==='Erase copy'){await use('readwrite',table=>table.delete(slot));return}
    if(action==='Save copy'){
      const text=JSON.stringify(goals,(_,v)=>typeof v==='bigint'?String(v):v)
      decode(text)
      const salt=crypto.getRandomValues(new Uint8Array(32))
      const key=await walletKey(wallet,account,salt)
      signal.throwIfAborted()
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:slot},key,padded(text,32768))
      const record={salt,iv,data}
      // Some wallets sign differently each time, and their copy would never open. So it is opened once before it replaces the last one.
      say('One more free signature, to check that this copy will open again.')
      await open(await walletKey(wallet,account,salt),record)
      await use('readwrite',table=>table.put(record,slot))
      return
    }
    const row=await use<Snapshot|undefined>('readonly',table=>table.get(slot))
    if(row){
      const key=row.key??await walletKey(wallet,account,row.salt!)
      signal.throwIfAborted()
      return {goals:decode(new TextDecoder().decode(await open(key,row))),old:!!row.key}
    }
  }finally{db.close()}
}

type Say=(text:string,busy?:boolean)=>void
type Done={plans?:Goal[];text:string}
/** The job lives in the dashboard and not in the panel. A wallet that covers the page closes the panel, and must lose neither
 *  the answer nor the message. Only a changed wallet stops it. */
export function usePlanCopies(goals:Goal[],restore:(plans:Goal[])=>void){
  const [note,show]=useState<{account:string;text:string;busy:boolean}>()
  const active=useRef<AbortController|null>(null)
  const read=useRef<unknown>(undefined)
  const latest=useRef({goals,restore})
  latest.current={goals,restore}
  async function job(account:string,first:string,work:(signal:AbortSignal,say:Say)=>Promise<Done>,failed:(error:unknown)=>string){
    if(active.current)return
    const mine=active.current=new AbortController()
    const say:Say=(text,busy=true)=>{if(!mine.signal.aborted)show({account,text,busy})}
    say(first)
    let timer:ReturnType<typeof setTimeout>|undefined
    try{
      // A wallet may never answer. Then the buttons must come back, and a late answer must change nothing.
      const {plans,text}=await Promise.race([work(mine.signal,say),new Promise<never>((_,no)=>{
        timer=setTimeout(()=>no(Object.assign(Error(),{name:'NoAnswer'})),liveReading.timeout)
      })])
      if(mine.signal.aborted)return
      // A goal made while the wallet or the passkey was asking is never overwritten.
      if(plans&&latest.current.goals.length)return say('You created a goal meanwhile, so nothing was restored.',false)
      if(plans)latest.current.restore(plans)
      say(text,false)
    }catch(error){say((error as Error|undefined)?.name==='NoAnswer'?'No answer came, so nothing changed. Try again when you are ready.':failed(error),false)}
    finally{clearTimeout(timer);mine.abort();if(active.current===mine)active.current=null}
  }
  return {note,
    /** For a changed wallet. */
    stop(){active.current?.abort();active.current=null;show(undefined)},
    /** A result goes when the page is left, but only if it was on the screen before. */
    seen(shown:unknown){read.current=shown},
    left(){show(old=>old&&!old.busy&&old===read.current?undefined:old)},
    transfer(account:string,file?:File){
      return job(account,'Follow the passkey prompt…',async signal=>{
        if(file)return {plans:decode(await importPlans(account,file,signal)),text:'Private plans restored. No funds moved.'}
        const text=JSON.stringify(goals,(_,v)=>typeof v==='bigint'?String(v):v)
        decode(text)
        const output=await exportPlans(account,text,signal)
        signal.throwIfAborted()
        const link=document.createElement('a')
        link.href=URL.createObjectURL(new Blob([output],{type:'application/json'}))
        link.download='blintra-plans.json'
        link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),30000)
        return {text:'Download requested. Keep the file and its passkey.'}
      },()=>'Transfer unavailable. Check the file, wallet and passkey support. Your plans are unchanged.')
    },
    run(action:Action,wallet:Wallet,account:string){
      if(active.current)return
      if(action!=='Restore copy'&&!window.confirm(action==='Erase copy'?'Erase the saved copy on this device? Your open plans stay unchanged.':'Save these drafts and replace any previous copy for this wallet?'))return
      return job(account,action==='Erase copy'?'Working…':'Confirm in your wallet. The signature is free and moves nothing.',async(signal,say)=>{
        const saved=await backup(wallet,account,action,goals,signal,say)
        if(saved)return {plans:saved.goals,text:saved.old?'Drafts restored. Save a copy again to lock it with your wallet.':'Drafts restored.'}
        return {text:action==='Restore copy'?'No copy for this wallet.':action==='Save copy'?'Encrypted copy saved.':'Saved copy erased.'}
      },error=>(error as {code?:number}|undefined)?.code===4001?'You declined in your wallet. Nothing changed.':
        (error as Error|undefined)?.name==='OperationError'?action==='Save copy'?'Nothing was saved. This wallet signs differently each time, so the copy would not open again. Use the encrypted file below.':'This copy did not open with this wallet. Nothing changed.':
        'Copy unavailable. Check your wallet and browser storage. Your open plans are unchanged.')
    }}
}

export function PlanCopy({copies,wallet,account,goals}:{copies:ReturnType<typeof usePlanCopies>;wallet:Wallet;account:string;goals:Goal[]}){
  const note=copies.note?.account===account?copies.note:undefined
  useEffect(()=>{if(note)copies.seen(note)},[note])
  const busy=!!copies.note?.busy
  const button=(action:Action)=><button disabled={busy} onClick={()=>void copies.run(action,wallet,account)}>{action}</button>
  return <details className="price-check" open={note?true:undefined}><summary>Keep plans on this device{deployment && <> <Icon name="down"/></>}</summary>
    <p>Optional encrypted snapshot. Only a free signature from this wallet opens a new copy, so this browser alone is not enough. Clearing site data removes the copy. Edits and deletions do not update it automatically.</p>
    <div className="plan-links">
      {button(goals.length?'Save copy':'Restore copy')}
      {button('Erase copy')}
    </div>
    <details className="price-check"><summary>Move plans to another device</summary>
      <p>Download an encrypted file using a new passkey. Restore on the same site with the same wallet and synced passkey. Both devices need passkey PRF support. Losing the file or passkey can prevent recovery.</p>
      {goals.length?<button className="earn-shortcut" disabled={busy} onClick={()=>void copies.transfer(account)}>Create passkey and export</button>:
        <label>Restore encrypted file<input type="file" accept=".json" disabled={busy} onChange={e=>{
          const file=e.target.files?.[0];e.target.value='';if(file)void copies.transfer(account,file)
        }}/></label>}
    </details><p role="status">{note?.text}</p>
  </details>
}
