import { test } from 'node:test'
import assert from 'node:assert/strict'
import { configuration, inspect, versions } from '../web/readiness.mjs'
import { keySource, verificationOptions } from '../web/key-source.mjs'

test('key authority is separate and configuration alone cannot certify records', () => {
  const source = configuration().externalKeySource
  assert.equal(source.chainId, 11155111)
  assert.equal(source.recordsVerified, false)
  for (const client of [null, {}, { chain: { id: 97 } }, { chain: { id: 1 } }])
    assert.throws(() => verificationOptions(client), /verification network/)
  const { chain } = verificationOptions({ chain: { id: source.chainId } }).keyVerification
  for (const change of [{ gateway: { id: 97 } }, { relayerUrl: '' }, { contracts: {} }])
    assert.throws(() => keySource(undefined, { ...chain, fhevm: { ...chain.fhevm, ...change } }), /key source/)
})

const block = { number: '0x2a', hash: '0x' + 'ab'.repeat(32) }
function fixture(change = () => {}) {
  const requests = []
  const call = async (url, options) => {
    assert.equal(url, 'https://data-seed-prebsc-1-s1.bnbchain.org:8545')
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, 'omit')
    const request = JSON.parse(options.body)
    requests.push(request)
    const { id, method } = request
    const result = { eth_chainId: '0x61', eth_getBlockByNumber: { ...block },
      eth_getCode: '0x6001', eth_call: '0x' + '2a'.padStart(64, '0') }[method]
    assert.ok(result, 'Only public reads permitted')
    const reply = { id, jsonrpc: '2.0', result }
    change(reply, request)
    return { ok: true, json: async () => reply }
  }
  return { call, requests }
}

test('matched app and contract pins never enable encrypted submission', () => {
  assert.deepEqual(versions(), { '@fhevm/sdk': '0.14.10', viem: '2.58.15' })
  assert.equal(configuration().chainId, 97)
  assert.equal(configuration().encryptedSubmission, 'disabled')
  assert.throws(() => configuration({ id: 1, fhevm: { contracts: {} } }), /configuration mismatch/)
})

test('only read configured contracts at one finalized block and check identity twice', async () => {
  const { call, requests } = fixture()
  const report = await inspect(call)
  assert.equal(report.block, '42')
  assert.equal(report.hash, block.hash)
  assert.deepEqual(requests.filter(r => r.method === 'eth_getBlockByNumber').map(r => r.params),
    [['finalized', false], [block.number, false]])
  assert.deepEqual(requests.filter(r => r.method === 'eth_getCode').map(r => r.params),
    Object.values(configuration().targets).map(a => [a, block.number]))
  assert.equal(requests.filter(r => r.method === 'eth_chainId').length, 2)
  assert.equal(Object.keys(report.codeHashes).length, 7)
  const calls = requests.filter(r => r.method === 'eth_call')
  assert.equal(new Set(calls.map(r => r.params[0].data)).size, 3)
  assert.ok(calls.every(r => r.params[0].to === configuration().targets.hcuLimit && r.params[1] === block.number))
  assert.deepEqual(report.limits, { hcu: 42, depth: 42, blockHcu: 42 })
})

test('invalid computation limits cannot authorize a benchmark', async () => {
  for (const value of ['0x', '0x1', '0x' + '00'.repeat(32), '0x' + 'ff'.repeat(32)]) {
    await assert.rejects(inspect(fixture((r,q) => {
      if (q.method === 'eth_call') r.result = value
    }).call), /Invalid computation limit/)
  }
})

test('stop on wrong chain before any code reads', async () => {
  const f = fixture(reply => { reply.result = '0x1' })
  await assert.rejects(inspect(f.call), /Wrong chain/)
  assert.equal(f.requests.length, 1)
})

test('malformed RPC, missing finality and missing runtime never produce a report', async () => {
  for (const mutate of [
    r => { r.id++ }, r => { r.error = {} }, r => { r.jsonrpc = '1.0' },
    r => { if (r.id === 2) r.result = null },
    r => { if (r.id === 2) r.result.number = 'latest' },
    r => { if (r.id === 2) r.result.hash = '0x' + '00'.repeat(32) },
    ...['0x', '0x00', '0x6', '0xzz', null].map(bad =>
      r => { if (r.id === 4) r.result = bad }),
  ]) await assert.rejects(inspect(fixture(mutate).call))
  await assert.rejects(inspect(async () => ({ ok: false })), /unavailable/)
})

test('discard the entire snapshot after a changed block or provider switch', async () => {
  await assert.rejects(inspect(fixture((r, q) => {
    if (q.params[0] === block.number) r.result.hash = '0x' + '12'.repeat(32)
  }).call), /Block changed/)
  await assert.rejects(inspect(fixture((r, q) => {
    if (q.method === 'eth_chainId' && r.id > 1) r.result = '0x38'
  }).call), /Wrong chain/)
})
