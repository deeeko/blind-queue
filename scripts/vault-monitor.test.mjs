import {test} from 'node:test'
import assert from 'node:assert/strict'
import {changes,monitor} from './vault-monitor.mjs'
import reference from './observed-97.json' with {type:'json'}
import {configuration} from '../web/readiness.mjs'
import {deployment} from '../web/src/logic/network.ts'

// Otherwise every healthy reading looks changed and hides a real change.
test('the comparison snapshot covers exactly the configured contracts', () => {
  assert.deepEqual(reference.observed.targets, configuration().targets)
  assert.equal(reference.observed.codeHashes.queue, deployment?.runtimeHash)
})

test('interrupted or incomplete readings fail closed and omit provider details', async t => {
  const log = t.mock.method(console, 'error', () => {})
  for (const sample of [
    async () => { throw new Error('sample provider details') },
    async () => ({ block: '101' }),
  ]) {
    log.mock.resetCalls()
    assert.equal(await monitor(sample), 2)
    assert.equal(log.mock.callCount(), 1)
    const [message] = log.mock.calls[0].arguments
    const { at, ...result } = JSON.parse(message)
    assert.ok(Number.isFinite(Date.parse(at)))
    assert.deepEqual(result, { chain: 97, alerts: ['inspection-incomplete'] })
    assert.equal(log.mock.calls[0].arguments.length, 1)
  }
})
const observation={block:'100',codeHashes:{acl:'sample'},limits:{depth:10},implementations:{acl:'sample'},
  targets:{},contractVersions:{},tokenUnits:{decimals:6,underlyingDecimals:6,underlyingUnitsPerWrappedUnit:'1'}}
test('restart never adopts a changed first observation as trusted',async t=>{
  const log=t.mock.method(console,'error',()=>{})
  const current=structuredClone(reference.observed)
  current.block=String(BigInt(current.block)+1n)
  current.contractVersions.acl='ACL v99.0.0'
  delete current.targets.inputVerifier
  for(let i=0;i<2;i++){
    assert.equal(await monitor(async()=>current),2)
    const row=JSON.parse(log.mock.calls[i].arguments[0])
    assert.equal(row.referenceBlock,reference.observed.block)
    assert.ok(row.alerts.includes('contractVersions-changed'))
    assert.ok(row.alerts.includes('targets-changed'))
    assert.ok(row.alerts.includes('private-reconciliation-unverified'))
  }
})
test('monitor compares runtime and limits and rejects non-advancing finality',()=>{
  assert.deepEqual(changes(observation,{...observation,block:'101'}),[])
  assert.deepEqual(changes(observation,{...observation,block:'101',implementations:{acl:'new'}}),['implementations-changed'])
  for(const block of ['100','99'])assert.deepEqual(changes(observation,{...observation,block,
    codeHashes:{},limits:{depth:11}}),['finality-not-advancing','codeHashes-changed','limits-changed'])
  assert.deepEqual(changes(undefined,{...observation,tokenUnits:{}}),['unexpected-token-units'])
})
