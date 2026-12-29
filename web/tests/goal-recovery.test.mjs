import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encodeFunctionData,parseAbi } from 'viem'
import { goalRecovery } from '../src/goal-recovery.ts'

const word=c=>'0x'+c.repeat(64)
const ctx={owner:'0x'+'1'.repeat(40),vault:'0x'+'2'.repeat(40),goal:word('3'),chain:97}
const review={...ctx,tx:word('4'),action:'lock',handle:word('5'),amount:50n,term:90n}
const before={...ctx,blockHash:word('6'),flexible:50n,locked:0n,wallet:10n,unlockAt:0n}
const after={...before,blockHash:word('7'),locked:50n,flexible:0n,unlockAt:7776100n}
const abi=parseAbi(['function lockGoal(bytes32,bytes32,uint16)','function releaseGoal(bytes32)'])
function fixture(opts={}) {
  const i=opts.intent??review
  const input=encodeFunctionData({abi,functionName:i.action==='lock'?'lockGoal':'releaseGoal',
    args:i.action==='lock'?[ctx.goal,i.handle,90]:[ctx.goal]})
  let reads=0, passes=0
  const methods=[]
  const rpc=async (_,options)=>{
    const {method,id,params}=JSON.parse(options.body)
    methods.push(method)
    const hash=opts.reorg && passes>0?word('8'):after.blockHash
    const common={from:ctx.owner,to:ctx.vault,blockHash:hash,blockNumber:'0x9'}
    let result
    switch(method){
      case 'eth_chainId': result='0x61';break
      case 'eth_getTransactionReceipt':
        result=opts.missing?null:{...common,status:opts.status??'0x1',transactionHash:i.tx};break
      case 'eth_getBlockByNumber':
        if(params[0]==='finalized') result={number:opts.pending?'0x8':'0x9'}
        else { passes++;result={number:'0x9',hash,parentHash:before.blockHash,transactions:[i.tx],timestamp:opts.timestamp??'0x64'} }
        break
      case 'eth_getTransactionByHash': result={...common,hash:i.tx,input,value:'0x0',...opts.override};break
      default:throw Error('Unexpected call')
    }
    return Response.json({jsonrpc:'2.0',id,result})
  }
  const task=goalRecovery(i,ctx.vault,rpc,async()=>{
    reads++
    if(opts.interrupt) throw Error('offline')
    await opts.wait
    return {before,after,isolated:true,handle:i.handle,...opts.reading}
  })
  return {...task,methods,reads:()=>reads}
}
test('unknown, pending, interrupted and resumed checks never submit a transaction',async()=>{
  const opts={missing:true}
  const task=fixture(opts)
  assert.equal(await task.resume(),'unknown')
  Object.assign(opts,{missing:false,pending:true})
  assert.equal(await task.resume(),'pending')
  assert.equal(task.reads(),0)
  Object.assign(opts,{pending:false,interrupt:true})
  assert.equal(await task.resume(),'unconfirmed')
  opts.interrupt=false
  const a=task.resume()
  assert.equal(a,task.resume())
  assert.equal(await a,'locked')
  assert.equal(task.reads(),2)
  assert.ok(task.methods.every(x=>x==='eth_chainId'||x.startsWith('eth_get')))
})
test('reject changed goal, sender, block, value and conflicting snapshots',async()=>{
  for(const opts of [{intent:{...review,goal:word('a')}},{override:{from:ctx.vault}},{override:{to:ctx.owner}},
    {override:{value:'0x1'}},{override:{blockHash:word('c')}},{reorg:true},{reading:{isolated:false}},
    {reading:{handle:word('f')}},{reading:{after:{...after,goal:word('b')}}}]){
    assert.equal(await fixture(opts).resume(),'unconfirmed')
  }
  const failed=fixture({status:'0x0'})
  assert.equal(await failed.resume(),'failed')
  assert.equal(failed.reads(),0)
})
test('a disposed session ignores a late private response',async()=>{
  const gate=Promise.withResolvers()
  const task=fixture({wait:gate.promise})
  const result=task.resume()
  await new Promise(r=>setImmediate(r))
  assert.equal(task.reads(),1)
  task.dispose()
  gate.resolve()
  assert.equal(await result,'cancelled')
  assert.equal(await task.resume(),'cancelled')
})
test('maturity restores the selected goal without increasing wallet funds',async()=>{
  const opts={intent:{...review,action:'release',term:after.unlockAt},timestamp:'0x'+after.unlockAt.toString(16),
    reading:{before:{...after,blockHash:before.blockHash},after:{...before,blockHash:after.blockHash}}}
  assert.equal(await fixture(opts).resume(),'released')
})
