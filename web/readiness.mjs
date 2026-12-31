// Read-only infrastructure evidence. No account, signing client or parameter download.
import { bscTestnet } from '@fhevm/sdk/chains'
import { decodeAbiParameters, encodeAbiParameters, keccak256, toFunctionSelector } from 'viem'
import { readFileSync } from 'node:fs'
import { network, deployment } from './src/network.ts'
import { keySource } from './key-source.mjs'

const pins = { '@fhevm/sdk': '0.14.10', viem: '2.58.15' }
const address = /^0x[0-9a-f]{40}$/i
const quantity = /^0x[1-9a-f][0-9a-f]*$/i
const hash = /^0x[0-9a-f]{64}$/i

export function configuration(host = bscTestnet, vault = deployment) {
  const contracts = host.fhevm.contracts
  if (host.id !== 97 || network.id !== 97 ||
      network.rpc !== 'https://data-seed-prebsc-1-s1.bnbchain.org:8545' ||
      contracts.acl.address !== network.acl ||
      contracts.inputVerifier.address !== network.verifier) throw Error('Chain 97 configuration mismatch')
  const targets = {
    token: network.token, underlying: network.plain, acl: network.acl,
    inputVerifier: network.verifier, kmsVerifier: contracts.kmsVerifier.address,
    protocolConfig: contracts.protocolConfig.address,
    hcuLimit: '0x7bDfa66E82659de3e47C6bc69E97B82f7142441E',
  }
  if (vault) targets.queue = vault.queue
  const values = Object.values(targets)
  if (values.some(a => !address.test(a) || BigInt(a) === 0n) ||
      new Set(values.map(a => a.toLowerCase())).size !== values.length)
    throw Error('Invalid or duplicate infrastructure address')
  return {
    chainId: 97, targets, queueConfigured: !!vault,
    externalKeySource: keySource(host),
    keyRecord: contracts.kmsGeneration?.address ? 'configured, unverified' : 'missing on host',
    encryptedSubmission: 'disabled',
  }
}

export function versions() {
  for (const dir of ['.', '../contracts-reference']) {
    for (const [name, pin] of Object.entries(pins)) {
      const file = new URL(dir + '/node_modules/' + name + '/package.json', import.meta.url)
      if (JSON.parse(readFileSync(file, 'utf8')).version !== pin) throw Error('Unexpected version of ' + name)
    }
  }
  return pins
}

export async function inspect(call = fetch, vault = deployment) {
  const { targets } = configuration(undefined, vault)
  let sequence = 0
  async function rpc(method, params = []) {
    const id = ++sequence
    const response = await call(network.rpc, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) throw Error(method + ' unavailable')
    const body = await response.json()
    if (body?.jsonrpc !== '2.0' || body.id !== id || 'error' in body || body.result == null)
      throw Error('Unverified RPC response for ' + method)
    return body.result
  }
  async function chain() {
    if (await rpc('eth_chainId') !== '0x61') throw Error('Wrong chain')
  }
  await chain()
  const first = await rpc('eth_getBlockByNumber', ['finalized', false])
  if (typeof first.number !== 'string' || !quantity.test(first.number) ||
      typeof first.hash !== 'string' || !hash.test(first.hash) || BigInt(first.hash) === 0n)
    throw Error('Invalid finalized block')
  const codeHashes = {}
  for (const [name, target] of Object.entries(targets)) {
    const code = await rpc('eth_getCode', [target, first.number])
    if (typeof code !== 'string' || !/^0x(?:[a-f0-9]{2})+$/i.test(code) || /^0x0+$/i.test(code))
      throw Error('Missing or invalid runtime for ' + name)
    codeHashes[name] = keccak256(code)
  }
  if (vault && codeHashes.queue !== vault.runtimeHash.toLowerCase())
    throw Error('Queue runtime mismatch')
  // Identical proxy bytecode can delegate to different implementations.
  // An empty ERC-1967 slot does not establish that the contract is immutable.
  const slot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc'
  const implementations = {}
  for (const [name, target] of Object.entries(targets)) {
    const word = await rpc('eth_getStorageAt', [target, slot, first.number])
    if (typeof word !== 'string' || !/^0x0{24}[0-9a-f]{40}$/i.test(word))
      throw Error('Malformed implementation slot for ' + name)
    if (BigInt(word) === 0n) continue
    const implementation = '0x' + word.slice(-40).toLowerCase()
    if (implementation === target.toLowerCase()) throw Error('Self-referencing proxy')
    const runtime = await rpc('eth_getCode', [implementation, first.number])
    if (typeof runtime !== 'string' || !/^0x([0-9a-f]{2})+$/i.test(runtime) || /^0x0+$/i.test(runtime))
      throw Error('Missing implementation code for ' + name)
    implementations[name] = implementation
    codeHashes[name + 'Implementation'] = keccak256(runtime)
  }
  const limits = {}
  for (const [label, getter] of [
    ['hcu', 'getMaxHCUPerTx()'],
    ['depth', 'getMaxHCUDepthPerTx()'],
    ['blockHcu', 'getGlobalHCUCapPerBlock()'],
  ]) {
    const value = await rpc('eth_call', [
      { to: targets.hcuLimit, data: toFunctionSelector(getter) }, first.number,
    ])
    if (typeof value !== 'string' || !hash.test(value) || BigInt(value) === 0n || BigInt(value) >= 2n ** 48n)
      throw Error('Invalid computation limit for ' + label)
    limits[label] = Number(BigInt(value))
  }
  async function word(to, getter) {
    const value = await rpc('eth_call', [{ to, data: toFunctionSelector(getter) }, first.number])
    if (typeof value !== 'string' || !hash.test(value)) throw Error('Malformed token response')
    return BigInt(value)
  }
  const underlying = await word(targets.token, 'underlying()')
  if (underlying !== BigInt(targets.underlying)) throw Error('Unexpected underlying token')
  const decimals = await word(targets.token, 'decimals()')
  const plainDecimals = await word(targets.underlying, 'decimals()')
  const rate = await word(targets.token, 'rate()')
  if (decimals !== 6n || plainDecimals < decimals || plainDecimals > 83n ||
      rate !== 10n ** (plainDecimals - decimals)) throw Error('Unsupported token units')
  const tokenUnits = { decimals: Number(decimals), underlyingDecimals: Number(plainDecimals),
    underlyingUnitsPerWrappedUnit: String(rate) }
  const contractVersions = {}
  for (const [name, label] of Object.entries({acl:'ACL',inputVerifier:'InputVerifier',kmsVerifier:'KMSVerifier'})) {
    const raw = await rpc('eth_call', [{to:targets[name],data:toFunctionSelector('getVersion()')},first.number])
    if (typeof raw !== 'string' || !/^0x[0-9a-f]{192}$/i.test(raw)) throw Error('Malformed version for '+name)
    const abi = [{type:'string'}]
    const [version] = decodeAbiParameters(abi,raw)
    if (encodeAbiParameters(abi,[version]) !== raw.toLowerCase() ||
        !version.startsWith(label+' v') || !/^\d+\.\d+\.\d+$/.test(version.slice(label.length+2)))
      throw Error('Unexpected version for '+name)
    contractVersions[name]=version
  }
  const last = await rpc('eth_getBlockByNumber', [first.number, false])
  if (last.number !== first.number || last.hash !== first.hash) throw Error('Block changed during inspection')
  await chain()
  return { block: BigInt(first.number).toString(), hash: first.hash, targets, contractVersions, codeHashes, implementations, limits, tokenUnits }
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2)
    if (args.length > 1 || (args.length && args[0] !== '--chain97'))
      throw Error('Use no argument for offline checks or --chain97 for public reads')
    const report = { ...configuration(), versions: versions() }
    if (args.length) report.observed = await inspect()
    console.log(JSON.stringify(report, null, 2))
  } catch (error) {
    console.error('Inspection incomplete:', error.message)
    process.exitCode = 1
  }
}
