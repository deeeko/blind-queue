import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { drop, dropOld, keep, notes, sentOff, waiting } from '../src/logic/conversions.ts'

const id = n => '0x' + BigInt(n).toString(16).padStart(64, '0')
const me = '0x' + 'a'.repeat(40), other = '0x' + 'b'.repeat(40)
let box, rows, broken
// Just enough of the browser's database for one record. The encryption is real.
const later = (ask, result) => queueMicrotask(() => { ask.result = result; ask.onsuccess?.() })
globalThis.indexedDB = { open() {
  const ask = {}
  const store = { get: k => ({ result: rows.get(k) }), put: (v, k) => { rows.set(k, v); return {} }, delete: k => { rows.delete(k); return {} } }
  const db = { createObjectStore() {}, close() {}, transaction() {
    const tx = { objectStore: () => store }
    queueMicrotask(() => tx.oncomplete())
    return tx
  } }
  if (broken) queueMicrotask(() => ask.onerror())
  else later(ask, db)
  return ask
} }
beforeEach(() => {
  box = new Map()
  rows = new Map()
  broken = false
  globalThis.localStorage = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) }
})

test('a conversion belongs to one wallet, and finishing it leaves the others alone', async () => {
  assert.equal(await keep(waiting, me, id(1)), true)
  await keep(waiting, other, id(2))
  await keep(waiting, me.toUpperCase().replace('0X', '0x'), id(3))
  await keep(waiting, me, id(1))
  assert.deepEqual((await notes(waiting, me)).sort(), [id(1), id(3)])
  assert.deepEqual(await notes(waiting, other), [id(2)])
  await drop(waiting, id(1))
  assert.deepEqual([await notes(waiting, me), await notes(waiting, other)], [[id(3)], [id(2)]])
})
test('nothing readable is stored: no wallet, no number, and the size says nothing', async () => {
  await keep(waiting, me, id(1))
  const one = rows.get('all')
  const text = new TextDecoder('latin1').decode(one.data)
  assert.ok(!text.includes(me) && !text.includes(id(1)))
  assert.equal(one.key.extractable, false)
  for (let n = 2; n < 40; n++) await keep(n % 2 ? waiting : sentOff, me, id(n))
  const many = rows.get('all')
  assert.equal(many.data.byteLength, one.data.byteLength)
  assert.notEqual(many.key, one.key)
  assert.equal(box.size, 0)
})
test('readable notes from the earlier version move into the encrypted one and can still be finished', async () => {
  box.set(waiting, JSON.stringify([id(7)]))
  box.set(sentOff, JSON.stringify([{ id: id(9), owner: me }]))
  assert.deepEqual(await notes(waiting, me), [id(7)])
  assert.equal(box.size, 0, 'the readable text is gone')
  await keep(waiting, other, id(8))
  assert.deepEqual([await notes(waiting, me), await notes(sentOff, me)], [[id(7)], [id(9)]])
  await drop(waiting, id(7))
  assert.deepEqual(await notes(waiting, me), [])
})
test('a conversion is forgotten only when a block at or after its start no longer lists it', async () => {
  const now = Date.now()
  await keep(waiting, me, id(1), 500n)
  await dropOld(waiting, id(1), { block: 499n, time: now + 9e6 })
  assert.deepEqual(await notes(waiting, me), [id(1)], 'a node that is behind proves nothing')
  await dropOld(waiting, id(1), { block: 500n, time: now })
  assert.deepEqual(await notes(waiting, me), [])
  // Notes from before blocks were kept: old by this computer's clock and by the clock of the chain.
  box.set(waiting, JSON.stringify([id(2), { id: id(3), owner: me, at: now - 700_000 }, { id: id(4), owner: me, at: now - 700_000 }]))
  await keep(waiting, me, id(5))
  for (const n of [2, 3, 5]) await dropOld(waiting, id(n), { block: 900n, time: now })
  await dropOld(waiting, id(4), { block: 900n, time: now - 690_000 })
  assert.deepEqual((await notes(waiting, me)).sort(), [id(4), id(5)])
})
test('damaged or refused storage never breaks the page and never erases a note', async () => {
  for (const bad of ['{', '5', 'null', '[null,5,{},{"id":"0x1"},{"id":"' + id(1) + '","owner":4}]']) {
    box.set(waiting, bad)
    assert.deepEqual(await notes(waiting, me), [])
  }
  await keep(waiting, me, id(1))
  broken = true
  assert.equal(await keep(waiting, me, id(2)), false)
  assert.deepEqual(await notes(waiting, me), [])
  box.set(waiting, JSON.stringify([id(5)]))
  assert.deepEqual(await notes(waiting, me), [id(5)], 'an older readable note still counts when storage fails')
  broken = false
  assert.deepEqual((await notes(waiting, me)).sort(), [id(1), id(5)])
  rows.get('all').data = new ArrayBuffer(40)
  assert.deepEqual(await notes(waiting, me), [], 'a damaged record opens nothing')
  assert.equal(await keep(waiting, me, id(6)), true)
  assert.deepEqual(await notes(waiting, me), [id(6)])
})
