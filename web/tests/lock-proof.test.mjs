import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { keccak256 } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { cardLink, Doubt, lockProof, openProof, proofTarget, readCard } from '../src/logic/lock-proof.ts'
import { network } from '../src/logic/network.ts'

const hex = (c, n) => '0x' + c.repeat(n), word = v => BigInt(v).toString(16).padStart(64, '0')
const code = '0x6001', vault = { queue: hex('1', 40), runtimeHash: hex('2', 64) }
const row = { chainId: 97, vault: vault.queue, proof: hex('7', 40), runtimeHash: keccak256(code) }
const key = generatePrivateKey(), card = { saver: hex('3', 40), key }

test('only a complete record for this vault opens proofs', () => {
  assert.deepEqual(proofTarget(row, vault), { address: row.proof, runtimeHash: row.runtimeHash })
  assert.equal(proofTarget(row, null), null)
  for (const bad of [null, undefined, {}, { ...row, chainId: 56 }, { ...row, vault: hex('2', 40) }, { ...row, proof: hex('0', 40) }, { ...row, proof: undefined },
    { ...row, proof: row.proof + '7' }, { ...row, runtimeHash: '0x' }, { ...row, runtimeHash: undefined }]) assert.equal(proofTarget(bad, vault), null, JSON.stringify(bad))
  const record = JSON.parse(readFileSync(new URL('../src/lock-proof.json', import.meta.url), 'utf8'))
  if (record === null) assert.equal(lockProof, null)
  else assert.ok(lockProof, 'A partial record must not be published')
})
test('a link holds the saver and the key after the #, and anything else is refused', () => {
  const url = new URL(cardLink('https://blintra.vercel.app', card))
  assert.equal(url.pathname + url.search, '/proof', 'Nothing in the part that is sent to a server')
  assert.deepEqual(readCard(url.hash), card)
  for (const bad of ['', '#', url.hash.slice(0, -1), url.hash + '0', url.hash.replace('.', ''), '#' + '0'.repeat(40) + url.hash.slice(41), url.hash.slice(0, 42) + '0'.repeat(64), '#<b>' + url.hash]) assert.equal(readCard(bad), null, bad)
})

/** A network that answers as told. */
function chain(change = {}) {
  const at = { id: '0x61', code, now: 1000, row: [hex('5', 64), hex('6', 64), hex('4', 64), 2000, 900], ...change }, asked = []
  const call = async (url, { body }) => {
    assert.equal(url, network.rpc)
    const { id, method, params } = JSON.parse(body)
    asked.push(method)
    if (method === 'eth_getBlockByNumber') assert.match(params[0], /^(finalized|latest)$/)
    const newest = params?.[0] === 'latest'
    if (method === 'eth_call') {
      assert.equal(params[0].to, row.proof)
      assert.equal(params[1], '0x64', 'Only what can no longer change is shown, asked by the number that the public node accepts')
      assert.equal(params[0].data, '0x5d651796' + word(card.saver) + word(privateKeyToAccount(key).address))
      assert.ok(!body.includes(key.slice(2)), 'The key never leaves the page')
    }
    const result = { eth_chainId: at.id, eth_getCode: at.code, eth_getBlockByNumber: newest ? { number: '0x65', timestamp: '0x' + (at.newest ?? at.now).toString(16) } : { number: at.block ?? '0x64', timestamp: '0x' + at.now.toString(16) },
      eth_call: at.raw ?? '0x' + at.row.map(word).join('') }[method]
    return { ok: !at.down, json: async () => ({ jsonrpc: '2.0', id, result }) }
  }
  return { proof: openProof(card, { address: row.proof, runtimeHash: row.runtimeHash }, call), asked }
}
test('the public part of a proof is read as it is, and only read', async () => {
  const { proof, asked } = chain()
  assert.deepEqual(await proof.look(), { enough: hex('5', 64), atLeast: hex('6', 64), goal: hex('4', 64), until: 2000, made: 900, now: 1000 })
  assert.equal((await chain({ newest: 2500 }).proof.look()).now, 2500, 'A final block from before the end of a lock must not make it look alive')
  assert.ok(asked.every(m => /^eth_(chainId|getCode|getBlockByNumber|call)$/.test(m)))
  assert.equal(await chain({ row: [0, 0, 0, 0, 0] }).proof.look(), null, 'No proof is not an answer')
})
test('another network, other code or a strange answer is never shown as a proof', async () => {
  for (const change of [{ id: '0x38' }, { code: '0x6002' }, { raw: '0x' }, { raw: '0x' + word(1) }, { row: [0, hex('6', 64), 1, 2000, 900] }, { row: [hex('5', 64), 0, 1, 2000, 900] },
    { row: [hex('5', 64), hex('6', 64), 1, 800, 900] }, { now: 0 }, { block: 'pending' }]) await assert.rejects(chain(change).proof.look(), Doubt, JSON.stringify(change))
  await assert.rejects(chain({ down: true }).proof.look(), e => !(e instanceof Doubt), 'A network that is down says nothing about the proof')
})
