import { test } from 'node:test'
import assert from 'node:assert/strict'
import { privateKeyToAccount } from 'viem/accounts'
import { walletKey } from '../src/logic/wallet-key.ts'

// Well-known local test keys. They hold nothing anywhere.
const mine = privateKeyToAccount('0x' + '11'.repeat(32)), other = privateKeyToAccount('0x' + '22'.repeat(32))
const calls = []
const wallet = (signer, change = s => s) => ({ async request({ method, params }) {
  calls.push(method)
  const { domain, types, primaryType, message } = JSON.parse(params[1])
  delete types.EIP712Domain
  return change(await signer.signTypedData({ domain, types, primaryType, message }))
} })
const salt = new Uint8Array(32).fill(7), iv = new Uint8Array(12), secret = new TextEncoder().encode('School fees')
const lock = key => crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, secret)
const open = async (key, data) => new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data))

test('only the same wallet makes the key again', async () => {
  const key = await walletKey(wallet(mine), mine.address, salt)
  assert.equal(key.extractable, false)
  const data = await lock(key)
  assert.equal(await open(await walletKey(wallet(mine), mine.address, salt), data), 'School fees')
  await assert.rejects(open(await walletKey(wallet(other), other.address, salt), data))
  await assert.rejects(open(await walletKey(wallet(other), mine.address, salt), data), 'another wallet that claims to be this one')
  await assert.rejects(open(await walletKey(wallet(mine), mine.address, new Uint8Array(32).fill(8)), data), 'another copy')
  assert.deepEqual([...new Set(calls)], ['eth_signTypedData_v4'])
})
test('both ways to write a signature make the same key', async () => {
  const data = await lock(await walletKey(wallet(mine), mine.address, salt))
  const short = s => s.slice(0, 130) + (parseInt(s.slice(130), 16) - 27).toString(16).padStart(2, '0')
  assert.equal(await open(await walletKey(wallet(mine, s => short(s).toUpperCase().replace('0X', '0x')), mine.address.toLowerCase(), salt), data), 'School fees')
})
test('an odd signature or a refusal makes no key', async () => {
  for (const odd of ['0x', '0x' + '11'.repeat(64), '0x' + '11'.repeat(96), null])
    await assert.rejects(walletKey({ request: async () => odd }, mine.address, salt), /Unsupported signature/)
  await assert.rejects(walletKey({ request: async () => { throw Object.assign(Error('no'), { code: 4001 }) } }, mine.address, salt), { code: 4001 })
})
