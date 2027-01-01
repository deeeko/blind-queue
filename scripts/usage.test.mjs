import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collect, once, tally } from './usage.mjs'

const step = (name, user, round) => ({ name, user, ...(round ? { round } : {}) })
test('usage counts a wallet once, leaves the builder out and shows no address', () => {
  const t = tally([step('Deposited', 'us'), step('Deposited', 'a'), step('Deposited', 'a'), step('Deposited', 'b'), step('Requested', 'us', '5'),
    step('Requested', 'a', '5'), step('Requested', 'a', '5'), step('Requested', 'b', '6'), step('Withdrawn', 'a'), step('Withdrawn', 'us')], 'us')
  assert.deepEqual(t, { walletsThatSaved: 2, depositsByThem: 3, walletsThatAskedToWithdraw: 2, walletsThatCollected: 1, walletsThatDidBoth: 1, roundsWithSeveralWallets: 1, mostWalletsInOneRound: 2 })
  assert.deepEqual(Object.values(tally([step('Deposited', 'us')], 'us')), [0, 0, 0, 0, 0, 0, 0])
  // Two wallets of our own in one round are not two savers.
  const both = tally([step('Deposited', 'us'), step('Deposited', 'demo'), step('Requested', 'us', '5'), step('Requested', 'demo', '5'), step('Requested', 'demo', '6'), step('Requested', 'a', '6')], ['us', 'demo'])
  assert.deepEqual(both, { walletsThatSaved: 0, depositsByThem: 0, walletsThatAskedToWithdraw: 1, walletsThatCollected: 0, walletsThatDidBoth: 0, roundsWithSeveralWallets: 1, mostWalletsInOneRound: 2 })
})
test('one step that arrives twice counts once', () => {
  const e = { ...step('Deposited', 'a'), key: '0x1' }
  assert.deepEqual(once([e, { ...step('Deposited', 'b'), key: '0x2' }, { ...e }]).map(x => x.key), ['0x1', '0x2'])
})
test('a part of the chain that cannot be read is reported, and tried again the next time', async () => {
  const asked = []
  const r = await collect(async (a, b) => { asked.push([a, b]); if (a === 11n) throw Error('pruned'); return [String(a)] }, 1n, 25n, { step: 10n })
  assert.deepEqual(asked, [[1n, 10n], [11n, 20n], [21n, 25n]])
  assert.deepEqual(r, { events: ['1', '21'], missing: [['11', '20']] })
  assert.deepEqual(await collect(async a => [String(a)], 26n, 25n, { again: r.missing }), { events: ['11'], missing: [] })
  assert.deepEqual(await collect(async () => { throw Error('never') }, 5n, 4n), { events: [], missing: [] })
})
