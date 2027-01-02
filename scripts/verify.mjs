import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import assert from 'node:assert/strict'


const root = resolve(import.meta.dirname, '..')
const contracts = join(root, 'contracts')
const web = join(root, 'web')
const cache = join(contracts, 'cache')
mkdirSync(cache, { recursive: true })
const output = mkdtempSync(join(cache, 'verify-'))
const json = file => JSON.parse(readFileSync(file, 'utf8'))

function run(label, directory, ...args) {
  console.log('\nChecking', label)
  const result = spawnSync(process.execPath, args, {
    cwd: directory, stdio: 'inherit', timeout: 900000,
    env: { ...process.env, BLINTRA_RUN: basename(output), SEEDS: '1,2' },
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(label + ' failed: ' + (result.signal ?? result.status))
}

/** Parts that do not depend on each other run side by side. Their output is printed one after another. */
async function together(label, parts) {
  console.log('\nChecking', label)
  const results = await Promise.all(parts.map(([files, env]) => new Promise(done => {
    let text = ''
    const child = spawn(process.execPath, ['node_modules/hardhat/dist/src/cli.js', 'test', '--no-compile', ...files], {
      cwd: contracts, timeout: 900000, env: { ...process.env, SEEDS: '1,2', ...env },
    })
    for (const stream of [child.stdout, child.stderr]) stream.on('data', part => { text += part })
    child.on('error', error => done({ files, text, failed: error.message }))
    child.on('close', (code, signal) => done({ files, text, failed: code === 0 ? '' : String(signal ?? code) }))
  })))
  for (const { text } of results) console.log(text)
  for (const { files, failed } of results) if (failed) throw Error(files.join(' ') + ' failed: ' + failed)
}

for (const directory of [contracts, web]) {
  const sdk = json(join(directory, 'node_modules/@fhevm/sdk/package.json'))
  assert.equal(sdk.version, '0.14.10')
  assert.equal(json(join(directory, 'node_modules/viem/package.json')).version, '2.58.15')
}
run('site guard tests', root, '--test', 'scripts/verify.test.mjs')
run('offline testnet readiness checks', root, '--test', 'scripts/readiness.test.mjs', 'scripts/vault-monitor.test.mjs', 'scripts/usage.test.mjs')
// The freeze-cost test imports the compiled WithdrawalQueue JSON during type checking.
run('compile contracts', contracts, 'node_modules/hardhat/dist/src/cli.js', 'compile')
run('contract types', contracts, 'node_modules/typescript/bin/tsc', '--noEmit')
const files = readdirSync(join(contracts, 'test')).filter(f => f.endsWith('.test.ts')).sort()
const attacks = ['attack-money', 'attack-secrets', 'attack-doors'].map(name => 'test/' + name + '.test.ts')
run('local contract suite', contracts, 'node_modules/hardhat/dist/src/cli.js', 'test', '--no-compile',
  ...files.map(f => 'test/' + f).filter(f => !attacks.includes(f)))
await together('attacks on the vault', [[attacks.slice(0, 2), {}], [attacks.slice(2), { STATES: '0,1,2,3,4,5' }], [attacks.slice(2), { STATES: '6,7,8,9,10,11' }]])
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
for (const name of ['SavingsVault', 'VaultCouncil', 'GoalVault', 'BlintraVault', 'ReserveCheck', 'LockProof']) {
  const artifact = json(join(contracts, 'artifacts/contracts', name + '.sol', name + '.json'))
  const bytes = (artifact.deployedBytecode.length - 2) / 2
  assert.ok(bytes > 0 && bytes <= 24576, name + ' runtime size')
  console.log(name, 'runtime bytes', bytes)
}
run('web verification', root, 'scripts/verify-web.mjs')
console.log('Local verification complete. No publication. Measurements:', basename(output))
