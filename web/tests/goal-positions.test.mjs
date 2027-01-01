import {test} from 'node:test'
import assert from 'node:assert/strict'
import {positions} from '../src/logic/goal-positions.ts'
import {recordReceipt} from '../src/logic/activity-history.ts'

const word=n=>'0x'+BigInt(n).toString(16).padStart(64,'0')
const vault='0x'+'1'.repeat(40),owner='0x'+'2'.repeat(40)
function fixture(count=2n){
  const controller=new AbortController()
  const state={account:owner,chain:31337,hash:word(13),ids:[]}
  const client={
    getChainId:async()=>state.chain,
    getBlock:async()=>({number:4n,hash:state.hash}),
    readContract:async call=>{
      assert.equal(call.address,vault)
      assert.equal(call.account,owner)
      assert.equal(call.blockNumber,4n)
      if(call.functionName==='goalCount')return count
      const i=call.args[0]
      state.ids.push(i)
      state.onRead?.(i)
      return state.row??[word(i+1n),word(17),word(i===0n?18:0),i===0n?100:0]
    }
  }
  return {state,controller,open:()=>positions(client,vault,owner,()=>state.account,controller.signal)}
}
test('empty, multi-page and oversized position sets use bounded snapshot reads',async()=>{
  const empty=await fixture(0n).open()
  assert.deepEqual((await empty()).rows,[])
  const f=fixture(11n),next=await f.open()
  const first=next()
  await assert.rejects(next(),/in progress/)
  const page=await first
  assert.equal(page.rows.length,10)
  assert.equal(page.rows[0].unlockAt,100)
  assert.equal(page.more,true)
  const last=await next()
  assert.equal(last.rows[0].id,word(11))
  assert.equal(last.more,false)
  const huge=await fixture(2n**255n).open()
  assert.equal((await huge()).rows.length,10)
})
test('interruption retries the entire page and rejects mixed accounts, networks and blocks',async()=>{
  const {state,open,controller}=fixture()
  const next=await open()
  state.onRead=()=>{state.account=vault}
  await assert.rejects(next(),/Account changed/)
  state.account=owner
  state.onRead=undefined
  state.chain=97
  await assert.rejects(next(),/Wrong network/)
  state.chain=31337
  state.hash=word(99)
  await assert.rejects(next(),/Snapshot changed/)
  state.hash=word(13)
  assert.deepEqual((await next()).rows.map(x=>x.id),[word(1),word(2)])
  controller.abort()
  await assert.rejects(next(),{name:'AbortError'})
})
test('duplicate goals and inconsistent lock metadata do not advance recovery',async()=>{
  const {state,open}=fixture()
  const next=await open()
  for (const row of [[word(1),word(2),word(0),0],[word(1),word(2),word(0),23],[word(0),word(2),word(0),0]]) {
    state.row=row
    await assert.rejects(next(),/Inconsistent/)
  }
  delete state.row
  assert.equal((await next()).rows.length,2)
})
test('rechecking a receipt updates one row and rejects older responses',()=>{
  const pending={hash:word(10),state:'pending',checked:1}
  const done={...pending,hash:word(10).replace('a','A'),state:'success',checked:2}
  const rows=recordReceipt(recordReceipt([],pending),done)
  assert.deepEqual(rows,[done])
  assert.deepEqual(recordReceipt(rows,pending),[done])
  assert.deepEqual(recordReceipt(rows,{...done,hash:'bad'}),rows)
  let history=rows
  for(let i=11;i<=26;i++)history=recordReceipt(history,{...done,hash:word(i)})
  assert.equal(history.length,10)
})
