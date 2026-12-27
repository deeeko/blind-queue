import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { verifySite } from './site.mjs'

const root = resolve(import.meta.dirname, '..')
const contracts = join(root, 'contracts-reference')
const web = join(root, 'web')
const cache = join(contracts, 'cache')
mkdirSync(cache, { recursive: true })
const output = mkdtempSync(join(cache, 'verify-'))
const json = file => JSON.parse(readFileSync(file, 'utf8'))

function run(label, directory, ...args) {
  console.log('\nChecking', label)
  const result = spawnSync(process.execPath, args, {
    cwd: directory, stdio: 'inherit', timeout: 900000,
    env: { ...process.env, BLIND_QUEUE_RUN: basename(output), SEEDS: '1,2' },
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(label + ' failed: ' + (result.signal ?? result.status))
}

for (const directory of [contracts, web]) {
  const sdk = json(join(directory, 'node_modules/@fhevm/sdk/package.json'))
  assert.equal(sdk.version, '0.14.10')
  assert.equal(json(join(directory, 'node_modules/viem/package.json')).version, '2.58.15')
}
run('site guard tests', root, '--test', 'scripts/verify.test.mjs')
run('offline testnet readiness checks', root, '--test', 'scripts/readiness.test.mjs')
// The freeze-cost test imports the compiled BlindQueue JSON during type checking.
run('compile contracts', contracts, 'node_modules/hardhat/dist/src/cli.js', 'compile')
run('contract types', contracts, 'node_modules/typescript/bin/tsc', '--noEmit')
run('local contract suite', contracts, 'node_modules/hardhat/dist/src/cli.js', 'test')
const rehearsal = json(join(output, 'share-rehearsal.json'))
assert.equal(rehearsal.mode, 'simulation')
assert.equal(rehearsal.chainId, 31337)
assert.equal(rehearsal.liveDecryptionMs, null)
assert.equal(rehearsal.rows.length, 10)
const example = json(join(output, 'worked-example.json'))
const expected = json(join(contracts, 'results/worked-example.json'))
// Execution gas varies. Compare every financial field independently of the cost report.
for (const field of ['before', 'after', 'end', 'j', 'rows']) assert.deepEqual(example[field], expected[field])
for (const seed of [1, 2]) assert.ok(json(join(output, 'random-' + seed + '.json')).checks > 0)
for (const name of ['SavingsVault', 'VaultCouncil']) {
  const artifact = json(join(contracts, 'artifacts/contracts', name + '.sol', name + '.json'))
  const bytes = (artifact.deployedBytecode.length - 2) / 2
  assert.ok(bytes > 0 && bytes <= 24576, name + ' runtime size')
  console.log(name, 'runtime bytes', bytes)
}
run('web types', web, 'node_modules/typescript/bin/tsc', '--noEmit')
run('production build', web, 'node_modules/vite/bin/vite.js', 'build')
verifySite(root)
const tests = readdirSync(join(web, 'tests')).filter(n => n.endsWith('.test.mjs')).sort()
assert.ok(tests.includes('controls.test.mjs') && tests.includes('parity.test.mjs'))
run('browser and accounting tests', web, '--test', '--test-concurrency=1', ...tests.map(t => 'tests/' + t))
console.log('Local verification complete. No publication. Measurements:', basename(output))
