// Run on your own computer: node contracts/ops/deploy/server.mjs
// Serves one page on 127.0.0.1. Your wallet sends the transaction. This process never holds a key.
// Optional: add your wallet address after the command, and no other sender will be accepted.
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { network } from '../../../web/src/logic/network.ts'
import { checkBuild, loadBuild } from './build.mjs'
import { HASH, inspect, isRecord, publicReader } from './verify.mjs'

export const PORT = 4197
const HOST = '127.0.0.1'
const repo = resolve(import.meta.dirname, '../../..')
const LOST_AFTER = 10 * 60 * 1000
const FINISHED = ['failed', 'other'] // Final, and no Blintra vault came out of it.
export const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; " +
    "img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Cache-Control': 'no-store',
}

function save(file, value) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file + '.new', JSON.stringify(value, null, 2) + '\n')
  renameSync(file + '.new', file)
}
function load(file) {
  let text
  try { text = readFileSync(file, 'utf8') } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  return JSON.parse(text)
}

export function createSite({ build = loadBuild(), read = publicReader(), wallet, now = Date.now, automatic = true,
  recordFile = join(repo, 'web/src/deployment.json'), stateFile = join(import.meta.dirname, 'local/progress.json') } = {}) {
  const assets = new Map([
    ['/', ['page/index.html', 'text/html; charset=utf-8']],
    ['/page.css', ['page/page.css', 'text/css; charset=utf-8']],
    ['/page.js', ['page/page.js', 'text/javascript; charset=utf-8']],
    ['/flow.js', ['page/flow.js', 'text/javascript; charset=utf-8']],
    ['/mark.svg', ['../../../landing/img/mark.svg', 'image/svg+xml']],
    ['/rethink-sans.woff2', ['../../../landing/fonts/rethink-sans.woff2', 'font/woff2']],
  ].map(([path, [file, type]]) => [path, { type, body: readFileSync(join(import.meta.dirname, file)) }]))

  // The build used for a sent transaction is kept, so a later compile cannot confuse the check.
  let current = load(stateFile)
  if (current !== null) {
    if (!HASH.test(current?.hash) || !Number.isSafeInteger(current.at) || !Array.isArray(current.earlier))
      throw Error('The saved progress cannot be read: ' + stateFile)
    current.build = checkBuild(current.build)
  }
  let result = null // Last clear answer about the current transaction.
  let trouble = null
  let running = null
  let timer = null
  let stopped = false

  const record = () => {
    const value = load(recordFile)
    if (value !== null && !isRecord(value)) throw Error('web/src/deployment.json holds something unexpected.')
    return value
  }
  const lost = () => !!current && result?.state === 'unseen' && now() - current.at > LOST_AFTER

  function status() {
    let done
    try { done = record() } catch { return { phase: 'blocked', canSend: false,
      reason: 'web/src/deployment.json holds something unexpected. Nothing can be sent until it is a full record or null.' } }
    const facts = { creationHash: build.creationHash, hash: current?.hash ?? null, checking: !!running, trouble }
    if (done) return { ...facts, phase: 'done', canSend: false, record: done,
      depositsOpen: result?.state === 'verified' ? result.depositsOpen : null }
    if (!current) return { ...facts, phase: 'ready', canSend: true }
    const over = FINISHED.includes(result?.state)
    return { ...facts, phase: over ? 'over' : 'watching', canSend: over || lost(), lost: lost(),
      state: result?.state ?? 'checking', reason: result?.reason ?? null,
      deployer: result?.deployer ?? null, vault: result?.vault ?? null, block: result?.block ?? null }
  }

  async function check(hash, against) {
    const answer = await inspect(read, hash, against)
    if (wallet && answer.deployer && answer.deployer.toLowerCase() !== wallet.toLowerCase())
      return { state: 'other', reason: 'It came from a different wallet than the one named when this page was started.', deployer: answer.deployer }
    return answer
  }

  function tick() {
    if (running) return running
    clearTimeout(timer)
    if (!current || stopped) return Promise.resolve()
    running = (async () => {
      const watched = current
      try {
        if (record()) return
        const answer = await check(watched.hash, watched.build)
        trouble = null
        if (answer.state === 'verified') {
          if (record()) return
          save(recordFile, answer.record)
        }
        result = answer
      } catch (error) {
        trouble = 'The last check did not finish. It will be tried again.'
        if (automatic) console.error('Check not finished:', error.message)
      }
    })().finally(() => {
      running = null
      const { phase, state } = status()
      if (automatic && !stopped && phase === 'watching' && (trouble || state !== 'altered')) {
        const quiet = current && now() - current.at > LOST_AFTER
        timer = setTimeout(tick, quiet ? 30000 : trouble ? 8000 : 3000)
        timer.unref()
      }
    })
    return running
  }

  async function submit(hash) {
    if (running) await running
    if (status().phase === 'blocked' || record()) return [409, 'A vault is already recorded.']
    if (current?.hash !== hash) {
      // Never drop a transaction that may still create the vault.
      if (current && !status().canSend) {
        if (result?.state !== 'unseen') return [409, 'Another transaction is already being checked.']
        const answer = await check(hash, build).catch(() => null)
        if (!answer || ['unseen', ...FINISHED].includes(answer.state))
          return [409, 'That transaction is not visible yet, or it did not create this vault.']
      }
      const next = { hash, at: now(), earlier: current ? [current.hash, ...current.earlier].slice(0, 20) : [],
        build: { creation: build.creation, runtime: build.runtime, slots: build.slots } }
      save(stateFile, next)
      current = { ...next, build }
      result = null
    }
    void tick()
    return [202, null]
  }

  // Submissions run one at a time.
  let queue = Promise.resolve()
  const inOrder = work => (queue = queue.then(work, work))

  function send(response, code, body, type = 'application/json; charset=utf-8') {
    response.writeHead(code, { ...HEADERS, 'Content-Type': type })
    response.end(type.startsWith('application/json') ? JSON.stringify(body) : body)
  }
  async function smallBody(request) {
    let text = ''
    for await (const piece of request) {
      text += piece
      if (text.length > 200) return null
    }
    try { return JSON.parse(text) } catch { return null }
  }

  const server = createServer(async (request, response) => {
    try {
      const here = HOST + ':' + server.address().port
      const site = request.headers['sec-fetch-site']
      // A foreign name that points at this computer fails here, before anything is read.
      if (request.headers.host !== here) return send(response, 421, { error: 'Open http://' + here + '/ instead.' })
      if (request.url === '/transaction') {
        if (request.method !== 'POST') return send(response, 405, { error: 'Not allowed.' })
        if (request.headers.origin !== 'http://' + here || (site !== undefined && site !== 'same-origin') ||
            request.headers['content-type'] !== 'application/json') return send(response, 403, { error: 'Not allowed.' })
        const body = await smallBody(request)
        if (!body || typeof body !== 'object' || Object.keys(body).join() !== 'hash' ||
            typeof body.hash !== 'string' || !HASH.test(body.hash)) return send(response, 400, { error: 'Only a transaction hash is accepted.' })
        const [code, error] = await inOrder(() => submit(body.hash))
        return send(response, code, error ? { error } : status())
      }
      if (request.method !== 'GET') return send(response, 405, { error: 'Not allowed.' })
      if (request.url === '/status' || request.url === '/plan') {
        if (site !== undefined && site !== 'same-origin') return send(response, 403, { error: 'Not allowed.' })
        return send(response, 200, request.url === '/status' ? status() : { chainId: 97, rpc: network.rpc,
          scan: network.scan, creation: build.creation, creationHash: build.creationHash })
      }
      const asset = assets.get(request.url)
      if (!asset) return send(response, 404, { error: 'Not found.' })
      return send(response, 200, asset.body, asset.type)
    } catch (error) {
      if (automatic) console.error('Request failed:', error.message)
      if (!response.headersSent) send(response, 500, { error: 'This page could not save or read its progress.' })
      else response.end()
    }
  })
  server.requestTimeout = 10000

  return {
    server, status, tick,
    async start(port = PORT) {
      record()
      await new Promise((done, fail) => server.once('error', fail).listen(port, HOST, done))
      void tick()
      return 'http://' + HOST + ':' + server.address().port + '/'
    },
    async stop() {
      stopped = true
      clearTimeout(timer)
      server.closeAllConnections()
      await new Promise(done => server.close(done))
      await running
    },
  }
}

if (import.meta.main ?? import.meta.url === pathToFileURL(resolve(process.argv[1] ?? '')).href) {
  try {
    const [wallet, ...rest] = process.argv.slice(2)
    if (rest.length || (wallet !== undefined && !/^0x[0-9a-f]{40}$/i.test(wallet)))
      throw Error('Use no extra words, or only your public wallet address (0x and 40 characters). Never a key.')
    const site = createSite({ wallet })
    const address = await site.start()
    console.log('Open this page in the browser that has your wallet:\n\n  ' + address +
      '\n\nKeep this window open until the page says the vault is on. Press Ctrl+C to stop.')
  } catch (error) {
    console.error(error.code === 'EADDRINUSE'
      ? 'This page is already running, or port ' + PORT + ' is taken. Try http://' + HOST + ':' + PORT + '/' : error.message)
    process.exitCode = 1
  }
}
