import { test } from 'node:test'
import assert from 'node:assert/strict'
import { kept, listed, listFor, openRequests, recordReceipt, steps } from '../src/logic/activity-history.ts'
import { stepIn } from '../src/logic/own-step.ts'
import { network } from '../src/logic/network.ts'

const hash = n => '0x' + BigInt(n).toString(16).padStart(64, '0')
const me = '0x' + 'a'.repeat(40), other = '0x' + 'b'.repeat(40), vault = '0x' + 'c'.repeat(40)
const step = (n, more = {}) => ({ hash: hash(n), state: 'success', checked: 1000 + n, sent: 1000 + n, kind: 'collect', own: me, ...more })

test('every step a wallet sent stays listed, while looked-up hashes stay at ten', () => {
  let list = []
  for (let n = 1; n <= 60; n++) list = recordReceipt(list, step(n))
  for (let n = 101; n <= 130; n++) list = recordReceipt(list, { hash: hash(n), state: 'success', checked: 5000 + n })
  assert.equal(list.filter(r => r.own).length, 60)
  assert.equal(list.filter(r => !r.own).length, 10)
  assert.deepEqual(list.filter(r => r.own).map(r => r.sent), Array.from({ length: 60 }, (_, i) => 1060 - i))
})
test('a step keeps its name, time and result when it is checked again', () => {
  const [row] = recordReceipt([step(1, { state: 'pending' })], { hash: hash(1), state: 'success', checked: 9000 })
  assert.deepEqual(row, step(1, { checked: 9000 }))
  for (const state of ['error', 'unknown', 'pending'])
    assert.deepEqual(recordReceipt([row], { hash: hash(1), state, checked: 9999 }), [row])
})
test('a request is remembered until a look at the wallet shows that it is finished', () => {
  const ask = (n, more) => step(n, { kind: 'requestGoal', ...more }), open = (rows, who = me) => openRequests(rows, who).map(r => r.sent)
  assert.deepEqual(open([ask(5), step(6), ask(7)]), [1007, 1005], 'a collection can belong to an older round')
  assert.deepEqual(open([ask(5, { over: true }), ask(7)]), [1007])
  for (const state of ['failed', 'pending', 'unknown', 'replaced']) assert.deepEqual(open([ask(5, { state })]), [])
  assert.deepEqual(open([ask(5, { own: other })]), [], 'another wallet on this browser')
  assert.deepEqual(open([ask(5, { own: undefined })], undefined), [], 'a hash that was only looked up')
})
test('a finished request stays finished when it is stored, or checked again', () => {
  const done = step(1, { kind: 'requestGoal', over: true })
  assert.deepEqual(recordReceipt([step(1, { kind: 'requestGoal' })], done), [done])
  assert.deepEqual(recordReceipt([done], { hash: hash(1), state: 'success', checked: 9000 }), [{ ...done, checked: 9000 }])
  assert.deepEqual(kept(JSON.parse(JSON.stringify([done, { ...done, over: 'yes' }])), me), [done, step(1, { kind: 'requestGoal' })])
})
test('a step sent again with a higher fee replaces the first one', () => {
  const list = recordReceipt([step(1, { state: 'pending' })], step(2, { was: hash(1) }))
  assert.deepEqual(list, [step(2)])
})
test('a cancelled step ends as replaced and never goes back to waiting', () => {
  const [row] = recordReceipt([step(1, { state: 'pending' })], { hash: hash(1), state: 'replaced', checked: 9000 })
  assert.equal(row.state, 'replaced')
  assert.deepEqual(recordReceipt([row], { hash: hash(1), state: 'unknown', checked: 9999 }), [row])
})
test('a result only counts as listed while its step is there, also after a higher fee', () => {
  const rows = [step(1, { state: 'pending' })]
  assert.equal(listed(rows, step(1)), true)
  assert.equal(listed(rows, step(2, { was: hash(1) })), true)
  assert.equal(listed(rows, step(2)), false)
  assert.equal(listed([], step(1)), false)
})
test('the longest possible list fits the one stored size', () => {
  let list = []
  const kind = Object.keys(steps).sort((a, b) => b.length - a.length)[0]
  for (let n = 1; n <= 600; n++) list = recordReceipt(list, step(n, { kind, state: 'replaced', checked: 1e13 + n, sent: 1e13 + n, over: true }))
  assert.equal(list.length, 500)
  const text = JSON.stringify(list.map(({ hash, state, checked, sent, kind, over }) => ({ hash, state, checked, sent, kind, over })))
  assert.ok(text.length <= 131072, String(text.length))
})
test('one wallet never sees the steps of another, and damaged records are dropped', () => {
  const looked = { hash: hash(9), state: 'success', checked: 1 }
  assert.deepEqual(listFor(me, [step(5, { own: other }), looked], [step(3)]).map(r => r.hash), [hash(3), hash(9)])
  const good = { hash: hash(1), state: 'success', checked: 1, sent: 1, kind: 'wrap' }
  assert.deepEqual(kept([good, null, {}, { ...good, hash: '0x1' }, { ...good, state: 'paid' }, { ...good, kind: 'toString' },
    { ...good, sent: 'now' }, { ...good, amount: '5', own: other }], me), [{ ...good, own: me }, { ...good, own: me }])
  assert.deepEqual(kept({ length: 1 }, me), [])
})
test('only this wallet and these contracts count as a Blintra step', () => {
  const word = a => a.slice(2).padStart(64, '0')
  const tx = (to, input, from = me) => ({ from, to, input })
  const deposit = '0x' + '00'.repeat(4)
  assert.equal(stepIn(tx(vault, deposit), me, vault), undefined)
  const selectors = { wrap: ['0xbf376c7a', network.token], approve: ['0x095ea7b3', network.plain], withdraw: ['0x3ccfd60b', vault], allow: ['0xb9496b62', network.acl], prove: ['0x342edf7b', null] }
  assert.equal(stepIn(tx(network.token, selectors.wrap[0] + word(me)), me, vault), 'wrap')
  assert.equal(stepIn(tx(vault, selectors.withdraw[0]), me, vault), 'withdraw')
  assert.equal(stepIn(tx(network.plain, selectors.approve[0] + word(network.token)), me, vault), 'approve')
  assert.equal(stepIn(tx(network.plain, selectors.approve[0] + word(other)), me, vault), undefined)
  assert.equal(stepIn(tx(other, selectors.withdraw[0]), me, vault), undefined)
  assert.equal(stepIn(tx(vault, selectors.withdraw[0], other), me, vault), undefined)
  assert.equal(stepIn(tx(vault, selectors.withdraw[0]), undefined, vault), undefined)
  const proof = '0x' + '7'.repeat(40), step = (to, name, rest) => stepIn(tx(to, selectors[name][0] + rest), me, vault, proof)
  assert.equal(step(network.acl, 'allow', word('0x01') + word(proof)), 'allow')
  assert.equal(step(network.acl, 'allow', word('0x01') + word(other)), undefined, 'A permission for somebody else is not our step')
  assert.equal(step(proof, 'prove', ''), 'prove')
  assert.equal(stepIn(tx(proof, selectors.prove[0]), me, vault, undefined), undefined)
  for (const bad of [null, undefined, {}, tx(null, '0x'), tx(vault, null)]) assert.equal(stepIn(bad, me, vault), undefined)
})
test('every named step has a plain label', () => {
  assert.ok(Object.values(steps).every(label => /^[A-Z][A-Za-z ]+$/.test(label)))
})
