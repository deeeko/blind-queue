import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { verifySite } from './site.mjs'

const root = resolve(import.meta.dirname, '..')
const web = join(root, 'web')
function run(label, directory, ...args) {
  console.log('Checking', label)
  const result = spawnSync(process.execPath, args, { cwd: directory, stdio: 'inherit', timeout: 900000 })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(label + ' failed')
}

run('web types', web, 'node_modules/typescript/bin/tsc', '--noEmit')
run('isolated simulation fixtures', web, 'node_modules/vite/bin/vite.js', 'build', '--mode', 'simulation')
verifySite(root)
const tests = readdirSync(join(web, 'tests')).filter(n => n.endsWith('.test.mjs')).sort()
assert.ok(tests.includes('controls.test.mjs') && tests.includes('parity.test.mjs'))
const releaseTests = ['testnet-entry.test.mjs','reserve.test.mjs']
const published = 'published.test.mjs'
assert.ok([...releaseTests, published].every(t => tests.includes(t)))
try {
  run('browser and accounting tests', web, '--test', '--test-concurrency=1',
    ...tests.filter(t => !releaseTests.includes(t) && t !== published).map(t => 'tests/' + t))
  // The same production screens without a vault record, so these checks stay valid after a deployment.
  run('read-only build', web, 'node_modules/vite/bin/vite.js', 'build', '--mode', 'closed')
  verifySite(root)
  run('read-only wallet entry', web, '--test', ...releaseTests.map(t => 'tests/' + t))
} finally {
  run('production build', web, 'node_modules/vite/bin/vite.js', 'build')
}
verifySite(root)
run('published build', web, '--test', 'tests/' + published)
