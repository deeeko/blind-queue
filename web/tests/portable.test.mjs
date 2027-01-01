import test from 'node:test'
import assert from 'node:assert/strict'
import {exportPlans,importPlans} from '../src/logic/portable.ts'
test('portable draft requires matching authenticator and wallet context, rejects edits and cancellation',async t=>{
  const secret=crypto.getRandomValues(new Uint8Array(32))
  const methods={
    async create(){return {rawId:new Uint8Array([1,2]).buffer}},
    async get({publicKey}){
      assert.equal(publicKey.userVerification,'required')
      return {getClientExtensionResults:()=>({prf:{results:{first:secret.slice().buffer}}})}
    }
  }
  Object.defineProperty(navigator,'credentials',{value:methods,configurable:true})
  t.after(()=>delete navigator.credentials)
  const signal=new AbortController().signal
  const text='Emergency fund'
  const encrypted=await exportPlans('A',text,signal)
  const restore=(wallet,blob=encrypted,s=signal)=>importPlans(wallet,new File([blob],'test.json'),s)
  assert.ok(!encrypted.includes(text))
  assert.equal(await restore('A'),text)
  await assert.rejects(restore('B'))
  const altered=JSON.parse(encrypted)
  altered.data=(altered.data[0]==='a'?'b':'a')+altered.data.slice(1)
  await assert.rejects(restore('A',JSON.stringify(altered)))
  await assert.rejects(restore('A',''))
  await assert.rejects(restore('A','x'.repeat(65537)))
  await assert.rejects(restore('A',encrypted,AbortSignal.abort()))
  secret[0]^=1
  await assert.rejects(restore('A'))
  methods.get=async()=>null
  await assert.rejects(restore('A'))
})
