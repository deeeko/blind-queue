import { test } from 'node:test'
import assert from 'node:assert/strict'
import fixture from '../../contracts-reference/results/worked-example.json' with { type: 'json' }
import { validSample } from '../src/statement.ts'
// The final balance includes funds that the saver never requested.
const opening = [100n, 60n, 140n, 500n].map((n) => n * 1_000_000n)
const records = fixture.rows.map((r, i) => {
  const returned = BigInt(r.left) - (opening[i] - BigInt(r.request))
  return [r.request, fixture.j, r.gross, r.fee, r.net, returned].map(BigInt)
})
test('receipt statement checks every sample and rejects changed outputs', () => {
  for (const record of records) {
    assert.ok(validSample(record))
    for (const index of [0, 1, 2, 3, 4, 5])
      assert.equal(
        validSample(record.map((n, i) => (index === i ? n + 1n : n))),
        false,
      )
  }
  assert.equal(validSample([0n, 257n, 0n, 0n, 0n, 0n]), false)
  assert.equal(
    validSample([10n ** 15n + 1n, 0n, 0n, 0n, 0n, 10n ** 15n + 1n]),
    false,
  )
})
test('negative control: another valid record still passes unauthenticated arithmetic', () => {
  assert.notDeepEqual(records[1], records[0])
  assert.equal(validSample(records[1]), true)
  assert.equal(validSample(records[0]), true)
})
