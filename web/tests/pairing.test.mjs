import { test } from 'node:test'
import assert from 'node:assert/strict'
import { permissions, pairedAddress, memoryStorage } from '../src/logic/pairing.ts'

test('WalletConnect requests one test chain and no signing methods', () => {
  assert.deepEqual(permissions.eip155.chains, ['eip155:97'])
  assert.deepEqual(permissions.eip155.methods, ['eth_accounts'])
  const user = '0x' + 'ef'.repeat(20)
  const valid = 'eip155:97:' + user
  assert.equal(pairedAddress([valid]), user)
  for (const accounts of [[], undefined, [valid,valid], ['eip155:56:'+user], ['eip155:97:0x'+'0'.repeat(40)], [valid+'a']])
    assert.throws(() => pairedAddress(accounts))
})

test('WalletConnect storage adapter does not survive a new instance', async () => {
  const store = memoryStorage()
  await store.setItem('test', 'example')
  assert.equal(await store.getItem('test'), 'example')
  assert.equal(await memoryStorage().getItem('test'), undefined)
  await store.removeItem('test')
  assert.deepEqual(await store.getEntries(), [])
})
