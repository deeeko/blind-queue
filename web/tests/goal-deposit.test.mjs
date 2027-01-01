import {test} from 'node:test'
import assert from 'node:assert/strict'
import {goalDeposit} from '../src/logic/goal-deposit.ts'

const addr = n => '0x'+n.repeat(40)
const word = n => '0x'+n.repeat(64)
const ctx = {chain:31337,owner:addr('1'),token:addr('2'),vault:addr('3'),goal:word('4')}
const intent = {...ctx, amount:10n}
const before = {...ctx,wallet:20n,flexible:1n,locked:7n,unlockAt:100n}
const after = {...before,wallet:10n,flexible:11n}
const receipt = {hash:word('5'),before,after,isolated:true,finalized:true}
function fixture(opts={}) {
  let sends=0
  const current={...ctx,paused:false}
  const task=goalDeposit(intent,{
    current:async()=>current,
    encrypt:async()=>{Object.assign(current,opts.switch);return [word('6'),'0xab']},
    transfer:async args=>{
      sends++
      assert.deepEqual(args,[ctx.vault,word('6'),'0xab','0x474f414c'+ctx.goal.slice(2)])
      if(opts.timeout)throw Error('unknown broadcast state')
      return receipt.hash
    },
    inspect:async()=>{await opts.wait;return {...receipt,...opts.evidence}},
  })
  return {...task,sends:()=>sends}
}
test('goal deposits accept only the testnet or a local chain, valid goals and amounts within the public limit',()=>{
  for(const change of [{chain:56},{chain:1},{goal:word('0')},{amount:0n},{amount:-1n},
    {amount:1_000_000_001n},{token:ctx.vault},{owner:addr('0')}])
    assert.throws(()=>goalDeposit({...intent,...change},{}),/Invalid deposit/)
})
test('the deployed testnet vault uses the same rules',()=>{
  assert.ok(goalDeposit({...intent,chain:97,amount:1_000_000_000n},{}))
})
test('changed wallet, chain, goal or pause during encryption prevents sending',async()=>{
  for(const change of [{owner:addr('7')},{vault:addr('8')},{chain:97},{goal:word('8')},{paused:true}]){
    const t=fixture({switch:change})
    assert.equal(await t.confirm(),'blocked')
    assert.equal(t.sends(),0)
  }
})
test('uncertain transfers never resend and a recovered receipt only credits the selected goal',async()=>{
  const lost=fixture({timeout:true})
  for(let i=0;i<2;i++)assert.equal(await lost.confirm(),'unconfirmed')
  assert.equal(lost.sends(),1)
  const opts={evidence:{finalized:false}}
  const t=fixture(opts)
  const pending=t.confirm()
  assert.equal(pending,t.confirm())
  assert.equal(await pending,'unconfirmed')
  opts.evidence={}
  assert.equal(await t.confirm(),'credited')
  assert.equal(await t.confirm(),'credited')
  assert.equal(t.sends(),1)
})
test('a successful receipt cannot substitute for matching isolated balance changes',async()=>{
  for(const evidence of [{isolated:false},{hash:word('7')},{after:before},
    ...[{wallet:9n},{flexible:12n},{goal:word('7')},{locked:0n},{unlockAt:0n},{owner:addr('a')}]
      .map(patch=>({after:{...after,...patch}}))])
    assert.equal(await fixture({evidence}).confirm(),'unconfirmed')
  const gate=Promise.withResolvers()
  const t=fixture({wait:gate.promise})
  const result=t.confirm()
  await new Promise(resolve=>setImmediate(resolve))
  t.dispose()
  gate.resolve()
  assert.equal(await result,'cancelled')
  assert.equal(t.sends(),1)
})
