import { test } from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
import {readFileSync} from 'node:fs'
import {balanceSession,liveReading} from '../src/private-account.ts'

test('numbers stay up for longer than a whole withdrawal round',()=>{
  const code=readFileSync('../contracts-reference/contracts/BlintraVault.sol','utf8')
  const [,round,check]=code.match(/return \[uint48\((\d+) minutes\), (\d+) minutes,/)
  assert.ok(liveReading.lifetime>=2*(Number(round)+Number(check))*60000)
})

test('hide cancels reads, blocks duplicate prompts and discards late amounts', async()=>{
  const states=[]
  const s=balanceSession(v=>states.push(v))
  let resolve
  const request=s.reveal(()=>new Promise(done=>{resolve=done}))
  await s.reveal(async()=>123n)
  s.hide()
  resolve(200n)
  await request
  assert.deepEqual(states,['loading','hidden'])
})
test('expired, interrupted and refused reads recover only by explicit retry', async()=>{
  const states=[]
  const s=balanceSession(v=>states.push(v),10,10)
  let late
  const first=s.reveal(()=>new Promise(done=>{late=done}))
  await wait(30)
  assert.equal(states.at(-1),'error')
  await s.reveal(async()=>{throw Error('denied')})
  assert.equal(states.at(-1),'error')
  await s.reveal(async()=>0n)
  late(99n)
  await first
  assert.equal(states.at(-1),0n)
  await wait(30)
  assert.equal(states.at(-1),'hidden')
  assert.ok(!states.includes(99n))
})
