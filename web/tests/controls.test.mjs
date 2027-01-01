import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bscTestnet } from '@fhevm/sdk/chains'
import { createFhevmEncryptClient, initFhevmEncryptRuntime, setFhevmRuntimeConfig } from '@fhevm/sdk/viem'
import { createPublicClient, custom } from 'viem'
import { network, reconcile } from '../src/logic/network.ts'

test('pinned Zama host matches chain 97 and fails closed without verified key configuration', async () => {
  setFhevmRuntimeConfig({ singleThread: true })
  await initFhevmEncryptRuntime()
  assert.equal(bscTestnet.id, 97)
  assert.equal(network.id, bscTestnet.id)
  assert.equal(bscTestnet.fhevm.contracts.acl.address, network.acl)
  assert.equal(bscTestnet.fhevm.contracts.inputVerifier.address, network.verifier)
  const publicClient = createPublicClient({
    transport: custom({ request: async () => assert.fail('Offline check') }),
  })
  assert.throws(() => createFhevmEncryptClient({ publicClient, chain: bscTestnet }), /KMSGeneration/)
})

test('matched changes alone cannot verify a different amount or missing evidence', () => {
  const before = { wallet: 8n, balance: 9n, asked: 0n, owed: 7n }
  const after = { ...before, wallet: 6n, balance: 11n }
  const evidence = { before, after, requested: 2n, isolated: true, confirmed: true }
  const deposit = (override) => reconcile('deposit', { ...evidence, ...override })
  assert.equal(deposit({}), 'moved')
  for (const requested of [1n, 3n, 0n, -1n, 2n ** 64n, '2']) {
    assert.equal(deposit({ requested }), 'unresolved')
  }
  for (const gap of [{ after: null }, { before: {} }, { isolated: 1 }, { confirmed: 'yes' },
    { before: { ...before, owed: undefined }, after: { ...after, owed: undefined } }]) {
    assert.equal(deposit(gap), 'unresolved')
  }
  assert.equal(reconcile('ask', { ...evidence, requested: 12n,
    after: { ...before, balance: 0n, asked: 9n } }), 'moved')
  const partial = { ...evidence, after: { ...before, owed: 5n, wallet: 10n } }
  assert.equal(reconcile('collect', partial), 'unresolved')
  assert.equal(reconcile('collect', { ...partial, requested: 7n }), 'partial')
  assert.equal(reconcile('collect', { ...partial, requested: 7n, after: before }), 'unchanged')
})
