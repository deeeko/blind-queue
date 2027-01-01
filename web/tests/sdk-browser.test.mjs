import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { realpathSync } from 'node:fs'
import { checkEncryption } from '../../scripts/site.mjs'

// One spelling of the folder. With c: and C: mixed, the library is packaged twice and loses its setup.
const here = realpathSync.native(import.meta.dirname)

test('offline browser starts the encryption runtime but cannot submit without verified key settings', async t => {
  // Keep the diagnostic bundle in memory, entirely outside the production site.
  const entry = resolve(here, 'browser-probe.js')
  const bundle = await build({
    root: resolve(here, '..'),
    configFile: false, envFile: false, publicDir: false, logLevel: 'error',
    build: { write: false, minify: false, target: 'esnext', rollupOptions: { input: entry } },
    plugins: [{
      name: 'offline-runtime-probe',
      resolveId(id) { if (id === entry) return entry },
      load(id) {
        if (id !== entry) return
        return `
          import { bscTestnet } from '@fhevm/sdk/chains'
          import { createFhevmEncryptClient, initFhevmEncryptRuntime, setFhevmRuntimeConfig } from '@fhevm/sdk/viem'
          import { createPublicClient, custom } from 'viem'
          import { sepolia } from 'viem/chains'
          import { verificationOptions } from '../key-source.mjs'
          window.check = async () => {
            setFhevmRuntimeConfig({ singleThread: true })
            await initFhevmEncryptRuntime()
            const publicClient = createPublicClient({ transport: custom({
              request: async () => { throw Error('Offline test') }
            }) })
            try { createFhevmEncryptClient({ publicClient, chain: bscTestnet }) }
            catch (error) {
              let requests = 0
              const verifier = createPublicClient({ chain: sepolia, transport: custom({
                request: async () => { requests++; throw Error('Offline test') }
              }) })
              const options = verificationOptions(verifier)
              const configured = createFhevmEncryptClient({ publicClient, chain: bscTestnet, options })
              return { chain: bscTestnet.id, reason: error.message, configured: !!configured,
                authority: options.keyVerification.chain.id, requests }
            }
            throw Error('Unexpected client creation')
          }`
      },
    }],
  })
  const files = new Map(bundle.output.map(file => ['/' + file.fileName, file]))
  const main = bundle.output.find(file => file.isEntry)
  checkEncryption(main.code)
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ serviceWorkers: 'block' })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === 'http://localhost' && route.request().method() === 'GET') {
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html',
        body: '<script type="module" src="/' + main.fileName + '"></script>' })
      const file = files.get(url.pathname)
      if (file) return route.fulfill({
        contentType: url.pathname.endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
        body: file.type === 'chunk' ? file.code : Buffer.from(file.source),
      })
    }
    errors.push('Unexpected request ' + url.pathname)
    return route.abort()
  })
  await page.goto('http://localhost/')
  assert.deepEqual(errors, [])
  const result = await page.evaluate(() => window.check())
  assert.equal(result.chain, 97)
  assert.match(result.reason, /KMSGeneration/)
  assert.equal(result.configured, true)
  assert.equal(result.authority, 11155111)
  assert.equal(result.requests, 0)
  assert.deepEqual(errors, [])
})
