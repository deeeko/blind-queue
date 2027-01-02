import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextUp, oldestFirst, roundKey, stage } from '../src/logic/next-step.ts'

const now = 1_800_000_000
const round = (id, phase, more = {}) => ({ id, phase, closesAt: now + 250, payableAt: now + 40, people: 1, ...more })
const ask = (id, phase, more) => ({ round: round(id, phase, more), goal: '0x1', amount: 100n })
const empty = { asks: [], owed: 0n, conversions: [], positions: [] }
const open = ask(3n, 'Open'), over = ask(3n, 'Open', { closesAt: now }), checking = ask(2n, 'Computed'), ready = ask(1n, 'Computed', { payableAt: now }), gone = ask(1n, 'Void')
const ended = { id: '0xlock', handle: '0x0', flexible: 0n, locked: 5n, unlockAt: now }
const clock = seconds => new Date(seconds * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

test('money that can move comes before steps, and steps before waiting', () => {
  const all = { asks: [open, ready], owed: 5n, conversions: ['0xconvert'], positions: [ended] }
  const key = account => nextUp({ ...empty, ...account }, now)?.key
  assert.equal(key(all), roundKey(1n))
  assert.equal(key({ ...all, asks: [over, checking] }), 'owed')
  assert.equal(key({ ...all, asks: [over, checking], owed: 0n }), roundKey(3n))
  assert.equal(key({ ...all, asks: [open], owed: 0n }), '0xconvert')
  assert.equal(key({ ...all, asks: [open], owed: 0n, conversions: [] }), '0xlock')
  assert.equal(key({ asks: [open] }), undefined)
  assert.equal(nextUp(empty, now), undefined)
  assert.equal(nextUp({ ...empty, positions: [{ ...ended, unlockAt: now + 1 }, { ...ended, unlockAt: 0 }] }, now), undefined, 'a running lock asks for nothing')
})
test('the sentence says what really happens to the money', () => {
  const text = ask => nextUp({ ...empty, asks: [ask] }, now).text
  assert.match(text(ready), /^A payout is ready\./)
  assert.match(text(gone), /return the full amount to your goal/)
  assert.match(text(over), /^Your round is over\./)
  assert.match(text(open), /Then open Withdrawals to finish it\.$/)
  assert.match(text(checking), /Then open Withdrawals to collect it\.$/)
})
test('the time to come back is never too early', () => {
  const full = Math.ceil(now / 60) * 60
  assert.ok(stage(round(1n, 'Open', { closesAt: full }), now - 60).help.includes('until ' + clock(full) + '.'))
  assert.ok(stage(round(1n, 'Open', { closesAt: full + 1 }), now).help.includes('until ' + clock(full + 60) + '.'))
  assert.ok(stage(round(1n, 'Open', { closesAt: full + 59 }), now).help.includes('until ' + clock(full + 60) + '.'))
})
test('the oldest round stands first, and the list it came from stays as it was', () => {
  const asks = [open, checking, gone]
  assert.deepEqual(oldestFirst(asks).map(a => a.round.id), [1n, 2n, 3n])
  assert.deepEqual(asks.map(a => a.round.id), [3n, 2n, 1n])
})
