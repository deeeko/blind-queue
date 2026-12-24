import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  network,
  explorer,
  checkInfrastructure,
  reconcile,
  deployment,
} from '../src/network.ts'

test('explorer accepts only BSC testnet addresses and hashes, without side effects', () => {
  assert.equal(deployment, null)
  assert.equal(
    explorer('address', network.token),
    'https://testnet.bscscan.com/address/' + network.token,
  )
  assert.equal(explorer('tx', network.token), null)
  const hash = '0x' + 'ff'.repeat(32)
  assert.equal(explorer('tx', hash), network.scan + '/tx/' + hash)
  for (const bad of [
    '',
    'https://other.example',
    hash + '?x',
    hash + 'ff',
    'x'.repeat(50000),
  ])
    assert.equal(explorer('tx', bad), null)
})
test('network checks require chain 97, a common block and code at every address', async () => {
  const requests = []
  const mock =
    (id = '0x61', code = '0x1234') =>
    async (url, options) => {
      assert.equal(url, network.rpc)
      const { method, params } = JSON.parse(options.body)
      requests.push(method)
      if (method === 'eth_getCode') {
        assert.equal(params[1], '0x7')
        assert.ok(
          [network.token, network.acl, network.verifier].includes(params[0]),
        )
      }
      return Response.json({
        id: 1,
        result:
          method === 'eth_chainId'
            ? id
            : method === 'eth_blockNumber'
              ? '0x7'
              : code,
      })
    }
  await assert.rejects(checkInfrastructure(mock('0x38')))
  assert.deepEqual(requests, ['eth_chainId'])
  await assert.rejects(checkInfrastructure(mock('0x61', '0x')))
  await assert.rejects(
    checkInfrastructure(async () => {
      throw Error('offline')
    }),
  )
  assert.equal(await checkInfrastructure(mock()), 7n)
})
test('reconcile only isolated matching changes, including zero and partial transfers', () => {
  const b = { balance: 5n, asked: 1n, wallet: 3n, owed: 2n }
  const check = (action, changes, flags = {}) =>
    reconcile(action, {
      before: b,
      after: { ...b, ...changes },
      confirmed: true,
      isolated: true,
      ...flags,
    })
  assert.equal(check('ask', { balance: 3n, asked: 3n }), 'moved')
  assert.equal(check('deposit', { balance: 8n, wallet: 0n }), 'moved')
  assert.equal(check('collect', {}), 'unchanged')
  assert.equal(check('collect', { wallet: 4n, owed: 1n }), 'partial')
  const paid = { wallet: 5n, owed: 0n }
  assert.equal(check('collect', paid), 'moved')
  for (const conflict of [
    { wallet: 5n },
    { ...paid, balance: 6n },
    { wallet: 6n, owed: -1n },
    { wallet: 4n, owed: 0n },
  ])
    assert.equal(check('collect', conflict), 'unresolved')
  for (const flags of [{ confirmed: false }, { isolated: false }])
    assert.equal(check('collect', paid, flags), 'unresolved')
})
