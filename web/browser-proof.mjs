// Explicit local diagnostic. Only public records cross into the isolated browser.
import { build } from 'vite'
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { createPublicClient, custom, http, toFunctionSelector } from 'viem'
import { bscTestnet, sepolia } from 'viem/chains'
import { bscTestnet as host } from '@fhevm/sdk/chains'
import { createFhevmEncryptClient, initFhevmEncryptRuntime, setFhevmRuntimeConfig } from '@fhevm/sdk/viem'
import { fetchFheEncryptionKeyBytes } from '@fhevm/sdk/actions/chain'
import { keySource, verificationOptions } from './key-source.mjs'
import { configuration, versions } from './readiness.mjs'
import { network } from './src/logic/network.ts'

async function snapshot() {
  versions()
  configuration()
  const records = []
  function reader(chain, url) {
    const rpc = http(url, { retryCount: 0, timeout: 15000,
      fetchOptions: { redirect: 'error', credentials: 'omit' } })({})
    const authority = chain === sepolia
    const allowed = authority ? [keySource().address] :
      Object.values(host.fhevm.contracts).map(c => c.address)
    const getters = ['getVersion()']
    if (authority) getters.push('getActiveKeyId()', 'getActiveCrsId()',
      'getKeyMaterials(uint256)', 'getCrsMaterials(uint256)')
    return createPublicClient({ chain, ccipRead: false, transport: custom({
      async request({ method, params }) {
        const id = chain.id
        const to = params?.[0]?.to?.toLowerCase()
        const data = params?.[0]?.data
        if (method === 'eth_chainId') {
          const result = await rpc.request({ method })
          assert.equal(result, '0x' + id.toString(16))
          records.push({ id, method, result })
          return result
        }
        if (method !== 'eth_call' || !allowed.some(a => a.toLowerCase() === to) ||
            !getters.some(g => data?.startsWith(toFunctionSelector(g)) &&
              data.length === (g.includes('uint256') ? 74 : 10)))
          throw Error('Outside public read scope')
        const result = await rpc.request({ method, params: [{ to, data }, 'latest'] })
        records.push({ id, method, to, data, result })
        return result
      }
    }, { retryCount: 0 }) })
  }
  const publicClient = reader(bscTestnet, network.rpc)
  const verifier = reader(sepolia, 'https://ethereum-sepolia-rpc.publicnode.com')
  await Promise.all([publicClient.getChainId(), verifier.getChainId()])
  setFhevmRuntimeConfig({ singleThread: true })
  await initFhevmEncryptRuntime()
  const client = createFhevmEncryptClient({ publicClient, chain: host, options: verificationOptions(verifier) })
  const params = await fetchFheEncryptionKeyBytes(client, {
    options: { signal: AbortSignal.timeout(90000), fetchRetries: 0 }
  })
  await Promise.all([verifier, publicClient].map(async reader => {
    const targets = reader === verifier ? [keySource().address] :
      [network.acl, network.verifier, host.fhevm.contracts.kmsVerifier.address]
    for (const to of targets) {
      const data = toFunctionSelector('getVersion()')
      if (!records.some(r => r.to === to.toLowerCase() && r.data === data))
        await reader.request({ method: 'eth_call', params: [{ to, data }, 'latest'] })
    }
  }))
  assert.equal(params.metadata.chainId, 97)
  assert.equal(params.metadata.relayerUrl, host.fhevm.relayerUrl)
  const encode = part => ({ ...part, bytes: Buffer.from(part.bytes).toString('base64') })
  return { records, material: { metadata: params.metadata,
    publicKeyBytes: encode(params.publicKeyBytes), crsBytes: encode(params.crsBytes) } }
}

async function run() {
  if (process.argv.length !== 3 || !['--offline', '--read-sepolia'].includes(process.argv[2]))
    throw Error('Separate read-only Sepolia permission required')
  const root = import.meta.dirname
  const { output } = await build({ root, configFile: false, envFile: false,
    publicDir: false, logLevel: 'error', build: { write: false, target: 'esnext',
      rollupOptions: { input: resolve(root, 'tests/proof-probe.js') } } })
  const entry = output.find(f => f.isEntry)
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    let unexpected = 0
    page.on('console', msg => { if (/50123456|18446744073709551615/.test(msg.text())) unexpected++ })
    page.on('pageerror', () => unexpected++)
    await page.route('**/*', route => {
      const url = route.request().url()
      if (route.request().method() === 'GET') {
        if (url === 'http://localhost/') return route.fulfill({ contentType: 'text/html',
          body: '<script type="module" src="/' + entry.fileName + '"></script>' })
        const file = output.find(f => url === 'http://localhost/' + f.fileName)
        if (file) return route.fulfill({ contentType: url.endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
          body: file.type === 'chunk' ? file.code : Buffer.from(file.source) })
      }
      unexpected++
      return route.abort()
    })
    await page.goto('http://localhost/')
    await page.context().setOffline(true)
    assert.equal(await page.evaluate(() => typeof window.probe), 'function')
    if (process.argv[2] === '--offline') {
      assert.equal(unexpected, 0)
      console.log('Offline proof bundle loaded. No key lookup or proof generation.')
      return
    }
    const data = await snapshot()
    const sizes = await page.evaluate(input => window.probe(input), data)
    assert.equal(sizes.length, 3)
    assert.deepEqual(await page.evaluate(async () => [localStorage.length, sessionStorage.length,
      (await indexedDB.databases()).length, (await caches.keys()).length, document.cookie]), [0, 0, 0, 0, ''])
    assert.equal(unexpected, 0)
    console.log('Offline browser sample proof sizes', sizes, 'No submission.')
  } finally { await browser.close() }
}

await run()
