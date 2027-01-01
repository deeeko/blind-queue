// The local build, and what the network must hold after a correct deployment.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { concatHex, keccak256, pad, toHex } from 'viem'
import { network } from '../../../web/src/logic/network.ts'

// Written here on purpose, not read from the build or the network.
const TIMES = { roundLength: 300, cooling: 60, stuckAfter: 3600, freezeTtl: 86400, lendDelay: 86400 }
const NAMES = ['token', 'adapter', ...Object.keys(TIMES), 'steward']
const BYTES = /^0x([0-9a-f]{2})+$/

function need(ok, what) {
  if (!ok) throw Error('Build problem: ' + what + '. Compile the contracts, then start again.')
}

// Values the constructor fixes for good. Every one is worked out here.
export function fixedValues(deployer, vault) {
  return { token: network.token, adapter: vault, steward: deployer, ...TIMES }
}

export function checkBuild({ creation, runtime, slots }) {
  need(BYTES.test(creation ?? ''), 'creation code')
  need(BYTES.test(runtime ?? ''), 'runtime code')
  need(slots && Object.keys(slots).sort().join() === [...NAMES].sort().join(), 'fixed value names')
  const starts = Object.values(slots).flat()
  need(Object.values(slots).every(list => Array.isArray(list) && list.length) &&
    new Set(starts).size === starts.length, 'fixed value places')
  for (const start of starts)
    need(Number.isSafeInteger(start) && start >= 0 &&
      runtime.slice(2 + start * 2, 66 + start * 2) === '0'.repeat(64), 'fixed value place')
  return { creation, runtime, slots, creationHash: keccak256(creation) }
}

export function loadBuild(root = resolve(import.meta.dirname, '../..')) {
  const read = path => {
    try { return JSON.parse(readFileSync(join(root, 'artifacts', path), 'utf8')) }
    catch { return need(false, 'missing ' + path) }
  }
  const artifact = read('contracts/BlintraVault.sol/BlintraVault.json')
  need(artifact.contractName === 'BlintraVault' && !Object.keys(artifact.linkReferences ?? {}).length &&
    /^[\w-]+$/.test(artifact.buildInfoId ?? ''), 'artifact')
  // The compiler numbers its fixed values. The matching build record gives their names.
  const names = {}
  const visit = node => {
    if (!node || typeof node !== 'object') return
    if (node.nodeType === 'VariableDeclaration' && node.mutability === 'immutable') names[node.id] = node.name
    for (const child of Object.values(node)) visit(child)
  }
  visit(read('build-info/' + artifact.buildInfoId + '.output.json').output?.sources)
  const slots = {}
  for (const [id, places] of Object.entries(artifact.immutableReferences ?? {})) {
    need(names[id] && !slots[names[id]] && places.every(p => p.length === 32), 'fixed value names')
    slots[names[id]] = places.map(p => p.start)
  }
  return checkBuild({ creation: artifact.bytecode, runtime: artifact.deployedBytecode, slots })
}

export function expectedRuntime(build, deployer, vault) {
  const values = fixedValues(deployer, vault)
  const places = Object.entries(build.slots)
    .flatMap(([name, starts]) => starts.map(start => [start, values[name]]))
    .sort((a, b) => a[0] - b[0])
  const parts = []
  let from = 0
  for (const [start, value] of places) {
    parts.push('0x' + build.runtime.slice(2 + from * 2, 2 + start * 2),
      pad(typeof value === 'number' ? toHex(value) : value.toLowerCase(), { size: 32 }))
    from = start + 32
  }
  return concatHex([...parts, '0x' + build.runtime.slice(2 + from * 2)])
}
