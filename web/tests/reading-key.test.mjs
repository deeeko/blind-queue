import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openedAmounts, readingKey, startsAt } from '../src/logic/reading-key.ts'

const half = 30 * 60_000
function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let time = 1_000_000, asked = 0
  const key = readingKey(async now => ({ number: ++asked, until: now + 86_400 }), half, () => time)
  return { key, asked: () => asked, later(ms) { time += ms; t.mock.timers.tick(ms) }, sleep(ms) { time += ms } }
}
test('one signature serves everything while the numbers are in use', async t => {
  const { key, asked, later } = setup(t)
  const [a, b] = await Promise.all([key.get(0), key.get(0)])
  assert.equal(a, b, 'two readings at once ask once')
  for (let i = 0; i < 10; i++) { later(half - 1); await key.get(0) }
  assert.equal(asked(), 1)
})
test('the key is gone after half an hour without use, also when the computer slept', async t => {
  const { key, asked, later, sleep } = setup(t)
  await key.get(0)
  later(half)
  await key.get(0)
  assert.equal(asked(), 2)
  sleep(half)
  await key.get(0)
  assert.equal(asked(), 3, 'timers stand still during sleep, the clock does not')
})
test('a permission that runs out soon is replaced, and a refusal leaves nothing behind', async t => {
  const { key, asked } = setup(t)
  await key.get(0)
  const [a, b] = await Promise.all([key.get(86_400 - 299), key.get(86_400 - 299)])
  assert.equal(a, b, 'two readings at the end of a permission also ask once')
  assert.equal(asked(), 2)
  let refuse = true, tries = 0
  const other = readingKey(async () => { tries++; if (refuse) throw Error('declined'); return { until: 9e9 } })
  const both = await Promise.allSettled([other.get(0), other.get(0)])
  assert.deepEqual(both.map(r => r.reason?.message), ['declined', 'declined'])
  assert.equal(tries, 1, 'one refusal is enough')
  refuse = false
  assert.ok(await other.get(0))
  other.forget()
})
test('opened amounts go together with the key, and a reading under way keeps its own', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let time = 1_000_000
  const opened = openedAmounts(half, () => time)
  const reading = opened.get()
  reading.set('a', 5n)
  time += half - 1; t.mock.timers.tick(half - 1)
  assert.equal(opened.get().get('a'), 5n)
  time += half; t.mock.timers.tick(half)
  assert.equal(opened.get().size, 0, 'gone after half an hour without use')
  assert.equal(reading.get('a'), 5n)
  opened.get().set('b', 7n)
  time += half
  assert.equal(opened.get().size, 0, 'also when the computer slept')
  opened.get().set('c', 9n)
  opened.forget()
  assert.equal(opened.get().size, 0)
  opened.forget()
})
test('a permission never starts in the future, for the chain or for a device whose clock is slow or fast', () => {
  const chain = 1_800_000_000
  for (const off of [0, -30, -180, -3600, 180, 3600]) {
    const start = startsAt(chain, (chain + off) * 1000)
    assert.ok(start < chain && start < chain + off, 'a clock that is ' + off + ' seconds off')
    assert.ok(start + 86_400 > Math.max(chain, chain + off) + 3600, 'and it still lasts')
  }
})
