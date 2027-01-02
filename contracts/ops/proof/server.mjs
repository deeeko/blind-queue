// Run on your own computer: node contracts/ops/proof/server.mjs
// Creates the small contract that proves a lock without showing the amount. It holds no money and nobody controls it.
// Your wallet sends the transaction. This process never holds a key.
import { createServer } from 'node:http'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { network } from '../../../web/src/logic/network.ts'
import { HEADERS } from '../deploy/server.mjs'
import { publicReader } from '../deploy/verify.mjs'
import { inspectProof, proofBuild } from './proof.mjs'

const PORT = 4199, HOST = '127.0.0.1'
const repo = resolve(import.meta.dirname, '../../..')

export function createProofSite({ read = publicReader(), build, recordFile = join(repo, 'web/src/lock-proof.json') }) {
  const assets = new Map([
    ['/', ['page/index.html', 'text/html; charset=utf-8']],
    ['/page.js', ['page/page.js', 'text/javascript; charset=utf-8']],
    ['/page.css', ['../deploy/page/page.css', 'text/css; charset=utf-8']],
    ['/flow.js', ['../deploy/page/flow.js', 'text/javascript; charset=utf-8']],
    ['/mark.svg', ['../../../landing/img/mark.svg', 'image/svg+xml']],
    ['/rethink-sans.woff2', ['../../../landing/fonts/rethink-sans.woff2', 'font/woff2']],
  ].map(([path, [file, type]]) => [path, { type, body: readFileSync(join(import.meta.dirname, file)) }]))
  const saved = () => JSON.parse(readFileSync(recordFile, 'utf8'))

  /** The record is written only from what the network says, never from what the page says, and never a second time. */
  async function look(hash) {
    const found = await inspectProof(read, hash, build)
    if (found.state === 'done' && !saved()) {
      writeFileSync(recordFile + '.new', JSON.stringify(found.record, null, 2) + '\n')
      renameSync(recordFile + '.new', recordFile)
    }
    return found
  }
  const server = createServer(async (request, response) => {
    const send = (code, body, type = 'application/json; charset=utf-8') => {
      response.writeHead(code, { ...HEADERS, 'Content-Type': type })
      response.end(type.startsWith('application/json') ? JSON.stringify(body) : body)
    }
    try {
      const here = HOST + ':' + server.address().port, site = request.headers['sec-fetch-site']
      // A foreign name that points at this computer fails here, before anything is read.
      if (request.headers.host !== here) return send(421, { error: 'Open http://' + here + '/ instead.' })
      const hash = request.url.match(/^\/made\/(0x[0-9a-f]{64})$/)?.[1]
      if (hash) {
        // It may write the record, so another website must not be able to call it.
        if (request.method !== 'POST' || request.headers.origin !== 'http://' + here || (site !== undefined && site !== 'same-origin'))
          return send(403, { error: 'Not allowed.' })
        return send(200, await look(hash))
      }
      if (request.method !== 'GET') return send(405, { error: 'Not allowed.' })
      if (request.url === '/plan') return send(200, { rpc: network.rpc, scan: network.scan, creation: build.creation, vault: build.vault, record: saved() })
      const asset = assets.get(request.url)
      return asset ? send(200, asset.body, asset.type) : send(404, { error: 'Not found.' })
    } catch (error) {
      if (!response.headersSent) send(502, { error: 'The test network did not answer. Try again in a minute.' })
      else response.end()
    }
  })
  server.requestTimeout = 10000
  return {
    async start(port = PORT) {
      await new Promise((done, fail) => server.once('error', fail).listen(port, HOST, done))
      return 'http://' + HOST + ':' + server.address().port + '/'
    },
    async stop() { server.closeAllConnections(); await new Promise(done => server.close(done)) },
  }
}

if (import.meta.main ?? import.meta.url === pathToFileURL(resolve(process.argv[1] ?? '')).href) {
  const { vault } = JSON.parse(readFileSync(join(repo, 'web/src/deployment.json'), 'utf8'))
  const address = await createProofSite({ build: proofBuild(vault) }).start()
  console.log('Open this page in the browser that has your wallet:\n\n  ' + address + '\n\nPress Ctrl+C when the page says it is done.')
}
