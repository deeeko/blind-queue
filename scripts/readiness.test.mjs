import { test } from 'node:test'
import assert from 'node:assert/strict'
import { configuration, inspect as read, versions } from '../web/readiness.mjs'
import { keySource, verificationOptions } from '../web/key-source.mjs'
import {createRequire} from 'node:module'
const {encodeAbiParameters,keccak256,toFunctionSelector}=createRequire(new URL('../web/package.json',import.meta.url))('viem')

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

// A stand-in vault, so these offline checks do not depend on the published record.
const vault = { queue: '0x' + 'cd'.repeat(20), runtimeHash: keccak256('0x6001') }
const inspect = (call, target = vault) => read(call, target)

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
    let result = { eth_chainId: '0x61', eth_getBlockByNumber: { ...block }, eth_getStorageAt:'0x'+'0'.repeat(64),
      eth_getCode: '0x6001', eth_call: '0x' + '2a'.padStart(64, '0') }[method]
    if (method === 'eth_call') {
      const value = { '0x6f307dc3': configuration().targets.underlying.slice(2),
        '0x313ce567': '6', '0x2c4e722e': '1' }[request.params[0].data]
      if (value) result = '0x' + value.padStart(64, '0')
    }
    if(method==='eth_call' && request.params[0].data===toFunctionSelector('getVersion()')){
      const {acl,inputVerifier,kmsVerifier}=configuration().targets
      const name={[acl]:'ACL',[inputVerifier]:'InputVerifier',[kmsVerifier]:'KMSVerifier'}[request.params[0].to]
      assert.ok(name)
      result=encodeAbiParameters([{type:'string'}],[name+' v1.2.3'])
    }
    assert.ok(result, 'Only public reads permitted')
    const reply = { id, jsonrpc: '2.0', result }
    change(reply, request)
    return { ok: true, json: async () => reply }
  }
  return { call, requests }
}

test('implementation addresses and runtime code are bound to the same finalized block', async () => {
  const address = '0x'+'ab'.repeat(20)
  const proxy = configuration().targets.acl
  const mock = (value,code='0x6001')=>fixture((reply,request)=>{
    if(request.method==='eth_getStorageAt' && request.params[0]===proxy) reply.result=value
    if(request.method==='eth_getCode' && request.params[0]===address) reply.result=code
  })
  const word='0x'+'0'.repeat(24)+address.slice(2)
  const f=mock(word)
  const report=await inspect(f.call)
  assert.equal(report.implementations.acl,address)
  assert.equal(report.codeHashes.aclImplementation,report.codeHashes.acl)
  assert.ok(f.requests.filter(q=>q.method==='eth_getStorageAt').every(q=>q.params[2]===block.number))
  assert.ok(f.requests.some(q=>q.params[0]===address && q.params[1]===block.number))
  await assert.rejects(inspect(mock(word,'0x').call),/Missing implementation/)
  await assert.rejects(inspect(mock('0x'+'f'.repeat(64)).call),/Malformed implementation/)
  await assert.rejects(inspect(mock('0x'+'0'.repeat(24)+proxy.slice(2)).call),/Self-referencing/)
})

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
    Object.values(configuration(undefined, vault).targets).map(a => [a, block.number]))
  assert.equal(requests.filter(r => r.method === 'eth_chainId').length, 2)
  assert.equal(Object.keys(report.codeHashes).length, 8)
  const reads = requests.filter(r => r.method === 'eth_call')
  assert.equal(reads.length, 10)
  assert.ok(reads.every(r => r.params[1] === block.number))
  const { token, underlying } = configuration().targets
  assert.deepEqual(reads.slice(3,7).map(r => r.params[0].to), [token, token, underlying, token])
  assert.deepEqual(report.contractVersions,{acl:'ACL v1.2.3',inputVerifier:'InputVerifier v1.2.3',kmsVerifier:'KMSVerifier v1.2.3'})
  assert.deepEqual(report.tokenUnits, { decimals: 6, underlyingDecimals: 6, underlyingUnitsPerWrappedUnit: '1' })
  const calls = reads.slice(0, 3)
  assert.equal(new Set(calls.map(r => r.params[0].data)).size, 3)
  assert.ok(calls.every(r => r.params[0].to === configuration().targets.hcuLimit && r.params[1] === block.number))
  assert.deepEqual(report.limits, { hcu: 42, depth: 42, blockHcu: 42 })
})

test('a recorded vault must hold the reviewed code, and no record means no vault is read', async () => {
  await assert.rejects(inspect(fixture().call, { ...vault, runtimeHash: '0x' + '12'.repeat(32) }), /Queue runtime mismatch/)
  const f = fixture()
  const report = await inspect(f.call, null)
  assert.equal(report.targets.queue, undefined)
  assert.equal(Object.keys(report.codeHashes).length, 7)
  assert.equal(configuration(undefined, null).queueConfigured, false)
  assert.equal(configuration(undefined, vault).queueConfigured, true)
})

test('reject malformed, swapped and padded contract versions',async()=>{
  for(const bad of ['0x',encodeAbiParameters([{type:'string'}],['KMSVerifier v1.0.0']),
    encodeAbiParameters([{type:'string'}],['ACL v1.2.3']).slice(0,-1)+'1']){
    await assert.rejects(inspect(fixture((r,q)=>{
      if(q.method==='eth_call' && q.params[0].data===toFunctionSelector('getVersion()'))r.result=bad
    }).call),/version/)
  }
})

test('reject mismatched underlying, incorrect decimals, bad rates and malformed token data', async () => {
  for (const selector of ['0x6f307dc3', '0x313ce567', '0x2c4e722e']) {
    for (const value of ['0x', '0x' + 'f'.repeat(64)]) {
      const { call } = fixture((r, q) => {
        if (q.params[0]?.data === selector) r.result = value
      })
      await assert.rejects(inspect(call), /token/)
    }
  }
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
