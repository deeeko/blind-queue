import {test} from 'node:test'
import assert from 'node:assert/strict'
import {goalReceipt} from '../src/goal-receipt.ts'

const word = c => '0x'+c.repeat(64)
const context={chain:31337,owner:'0x'+'1'.repeat(40),vault:'0x'+'2'.repeat(40),goal:word('3')}
const lock={...context,tx:word('4'),action:'lock',amount:50n,term:90n}
const before={...context,blockHash:word('5'),wallet:7n,flexible:50n,locked:0n,unlockAt:0n}
const after={...before,blockHash:word('6'),flexible:0n,locked:50n,unlockAt:7776100n}
const row={...lock,confirmed:true,isolated:true,timestamp:100n,parentHash:before.blockHash,blockHash:after.blockHash,before,after}
test('goal receipt requires an exact reviewed lock and unchanged token wallet',()=>{
  assert.equal(goalReceipt(lock,row),'locked')
  for(const patch of [{locked:49n},{flexible:1n},{unlockAt:7776099n},{wallet:57n},{locked:2n**64n},{locked:-1n},{locked:50}]){
    assert.equal(goalReceipt(lock,{...row,after:{...after,...patch}}),'unconfirmed')
  }
})
test('interruption, overlapping activity and identity changes fail closed',()=>{
  assert.equal(goalReceipt(lock),'unconfirmed')
  for(const patch of [{confirmed:false},{isolated:false},{before:null},{after:null},{tx:word('9')},{chain:97},{term:1n},{parentHash:word('8')},{blockHash:word('7')},{amount:0n}]){
    assert.equal(goalReceipt(lock,{...row,...patch}),'unconfirmed')
  }
  for(const side of ['before','after']) for(const key of ['owner','vault','goal','chain','blockHash']){
    assert.equal(goalReceipt(lock,{...row,[side]:{...row[side],[key]:key==='chain'?97:word('a').slice(0,row[side][key].length)}}),'unconfirmed')
  }
})
test('maturity restores only the goal and preserves later flexible credits',()=>{
  const release={...lock,action:'release',tx:word('7'),term:after.unlockAt}
  const e={...row,...release,timestamp:release.term,parentHash:word('8'),blockHash:word('9'),
    before:{...after,blockHash:word('8'),flexible:3n},after:{...before,blockHash:word('9'),flexible:53n}}
  assert.equal(goalReceipt(release,e),'released')
  assert.equal(goalReceipt(release,{...e,timestamp:e.timestamp-1n}),'unconfirmed')
  for(const patch of [{flexible:50n},{wallet:57n},{locked:50n},{unlockAt:1n}]){
    assert.equal(goalReceipt(release,{...e,after:{...e.after,...patch}}),'unconfirmed')
  }
})
