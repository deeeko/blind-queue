import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { drop, keep, notes, waiting } from '../src/logic/conversions.ts'

const id = n => '0x' + BigInt(n).toString(16).padStart(64, '0')
const me = '0x' + 'a'.repeat(40), other = '0x' + 'b'.repeat(40)
let box
beforeEach(() => {
  box = new Map()
  globalThis.localStorage = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }
})

test('a conversion belongs to one wallet, and finishing it leaves the others alone', () => {
  assert.equal(keep(waiting, me, id(1)), true)
  keep(waiting, other, id(2))
  keep(waiting, me.toUpperCase().replace('0X', '0x'), id(3))
  keep(waiting, me, id(1))
  assert.deepEqual(notes(waiting, me).sort(), [id(1), id(3)])
  assert.deepEqual(notes(waiting, other), [id(2)])
  drop(waiting, id(1))
  assert.deepEqual([notes(waiting, me), notes(waiting, other)], [[id(3)], [id(2)]])
})
test('a conversion saved by the earlier version can still be finished', () => {
  box.set(waiting, JSON.stringify([id(7)]))
  assert.deepEqual(notes(waiting, me), [id(7)])
  keep(waiting, other, id(8))
  assert.deepEqual(notes(waiting, me), [id(7)])
  drop(waiting, id(7))
  assert.deepEqual(notes(waiting, me), [])
})
test('damaged or refused storage never breaks the page', () => {
  for (const bad of ['{', '5', 'null', '[null,5,{},{"id":"0x1"},{"id":"' + id(1) + '","owner":4}]']) {
    box.set(waiting, bad)
    assert.deepEqual(notes(waiting, me), [])
  }
  globalThis.localStorage.setItem = () => { throw Error('full') }
  assert.equal(keep(waiting, me, id(1)), false)
})
