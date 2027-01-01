import {padded} from './sealed.ts'

const bytes=new TextEncoder()
const random=()=>crypto.getRandomValues(new Uint8Array(32))
const encode=(data:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(data)))
function decode(value:string,max:number){
  if(typeof value!=='string'||!value||value.length>max*2)throw Error()
  const data=Uint8Array.from(atob(value),x=>x.charCodeAt(0))
  if(!data.length||data.length>max||encode(data.buffer)!==value)throw Error()
  return data
}
async function unlock(account:string,id:Uint8Array<ArrayBuffer>,signal:AbortSignal){
  const context=bytes.encode('blintra:plans:97:v1:'+account)
  const assertion=await navigator.credentials.get({signal,publicKey:{
    challenge:random(),userVerification:'required',timeout:60000,
    allowCredentials:[{type:'public-key',id}],
    extensions:{prf:{eval:{first:context}}} as AuthenticationExtensionsClientInputs
  }}) as PublicKeyCredential|null
  const ext=assertion?.getClientExtensionResults() as {prf?:{results?:{first?:ArrayBuffer}}}|undefined
  const raw=ext?.prf?.results?.first
  if(!raw||raw.byteLength!==32)throw Error()
  try{
    const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
    signal.throwIfAborted()
    return {key,context}
  }finally{new Uint8Array(raw).fill(0)}
}
export async function exportPlans(account:string,text:string,signal:AbortSignal){
  const credential=await navigator.credentials.create({signal,publicKey:{
    rp:{name:'Blintra'},user:{id:random(),name:'Blintra plans',displayName:'Blintra savings plans'},
    challenge:random(),timeout:60000,pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
    authenticatorSelection:{residentKey:'required',userVerification:'required'},
    extensions:{prf:{}} as AuthenticationExtensionsClientInputs
  }}) as PublicKeyCredential|null
  if(!credential)throw Error()
  const id=credential.rawId
  const {key,context}=await unlock(account,new Uint8Array(id),signal)
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:context},key,padded(text,8192))
  signal.throwIfAborted()
  return JSON.stringify({version:1,id:encode(id),iv:encode(iv.buffer),data:encode(data)})
}
export async function importPlans(account:string,file:File,signal:AbortSignal){
  if(!file.size||file.size>65536)throw Error()
  const row=JSON.parse(await file.text())
  if(row.version!==1)throw Error()
  const id=decode(row.id,1024),iv=decode(row.iv,12),data=decode(row.data,45072)
  if(iv.length!==12||data.length<17)throw Error()
  signal.throwIfAborted()
  const {key,context}=await unlock(account,id,signal)
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:context},key,data)
  signal.throwIfAborted()
  return new TextDecoder('utf-8',{fatal:true}).decode(plain).replace(/ +$/,'')
}
