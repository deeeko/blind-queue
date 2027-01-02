import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const pages = ['index.html', 'terms.html', 'risks.html', 'privacy.html', '404.html', 'notices.txt',
  'styles.css', 'main.js', 'fonts/rethink-sans.woff2', 'fonts/OFL.txt',
  'img/mark.svg', 'img/rail.svg', 'img/share.png', 'img/touch-icon.png']

export function checkPolicy(config) {
  assert.equal(config.outputDirectory, 'web/dist/site')
  const routes = ['/app', '/savings', '/demo', '/privacy', '/network', '/deposit',
    '/request', '/round/1', '/withdraw', '/activity', '/dashboard', '/proof']
  assert.deepEqual(config.rewrites.map(r => r.source).sort(), routes.sort())
  for (const rule of config.rewrites) assert.equal(rule.destination, '/dashboard.html')
  // One public address. Every other address of this project forwards here, so add a new domain to the rule before using it.
  // '/:path*' would miss the front page.
  assert.deepEqual(config.redirects, [{ source: '/(.*)', missing: [{ type: 'host', value: 'blintra.vercel.app' }],
    destination: 'https://blintra.vercel.app/$1', permanent: true }])
  assert.equal(config.headers.length, 1)
  assert.equal(config.headers[0].source, '/(.*)')
  const headers = new Map(config.headers[0].headers.map(({key, value}) => [key.toLowerCase(), value]))
  assert.equal(headers.size, config.headers[0].headers.length)
  assert.equal(headers.get('referrer-policy'), 'no-referrer')
  assert.equal(headers.get('x-frame-options'), 'DENY')
  assert.equal(headers.get('x-content-type-options'), 'nosniff')
  // Together these let encryption use several processor cores. Without them it takes about four times as long.
  assert.equal(headers.get('cross-origin-opener-policy'), 'same-origin')
  assert.equal(headers.get('cross-origin-embedder-policy'), 'credentialless')
  const csp = headers.get('content-security-policy').split(';').map(s => s.trim())
  for (const directive of ["frame-src 'none'", "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "object-src 'none'",
    "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'",
    // The chain, then Zama's service, its public key files, and the chain that records those keys.
    "connect-src 'self' https://data-seed-prebsc-1-s1.bnbchain.org:8545 https://relayer.testnet.zama.org " +
    "https://zama-mpc-testnet-public-efd88e2b.s3.eu-west-1.amazonaws.com https://ethereum-sepolia-rpc.publicnode.com"]) {
    assert.ok(csp.includes(directive), 'Missing ' + directive)
  }
  assert.equal(new Set(csp.map(v => v.split(' ')[0])).size, csp.length)
}

// When the packaging tool meets one library under two paths it may decide that the encryption setup never ran,
// and then replaces the setup check with a step that always fails. Such a build looks normal until somebody deposits.
export function checkEncryption(code) {
  const message = 'Call setFhevmRuntimeConfig first.'
  for (let at = code.indexOf(message); at >= 0; at = code.indexOf(message, at + 1))
    assert.match(code.slice(Math.max(0, at - 120), at), /if\s*\(!(?:\(0,\s*)?[\w$.]+\)?\(\)\)\s*\{?\s*throw (?:new )?Error\(["'`]$/,
      'The encryption setup is missing from this build')
}

export function checkFiles(names) {
  const files = new Set(names)
  for (const file of [...pages, 'dashboard.html']) assert.ok(files.has(file), 'Missing ' + file)
  for (const name of names) {
    assert.ok(pages.includes(name) || name === 'dashboard.html' ||
      /^assets\/(?:index-[\w-]+\.(?:css|js)|(?:react-runtime|SavingsBoard|Demo|ccip|Testnet|bscTestnet|withTimeout|secp256k1|vault-client|link-key|serializeSignature|cipher|cipher-worker|worker-chain|wasmBaseUrl|(?:kms_lib|tfhe)(?:_bg\.wasm\.base64)?)-[\w-]+\.js|tfhe_bg-[\w-]+\.wasm|tfhe-worker-[\w-]+\.mjs|mark-[\w-]+\.svg|rethink-sans-[\w-]+\.woff2)$/.test(name),
    'Unexpected public file')
  }
}

export function verifySite(root) {
  const config = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))
  checkPolicy(config)
  const site = join(root, config.outputDirectory)
  const files = []
  function visit(prefix) {
    for (const entry of readdirSync(join(site, prefix), { withFileTypes: true })) {
      assert.ok(!entry.isSymbolicLink(), 'Unexpected link in output')
      if (entry.isDirectory()) visit(prefix + entry.name + '/')
      else {
        assert.ok(entry.isFile())
        files.push(prefix + entry.name)
      }
    }
  }
  visit('')
  checkFiles(files)
  for (const file of files.filter(name => name.endsWith('.js'))) {
    // The encryption engine loads only when a saver acts, so it alone may be larger.
    const engine = /_bg\.wasm\.base64-/.test(file)
    const code = readFileSync(join(site, file))
    assert.ok(code.length <= (engine ? 2_000_000 : 500_000), 'Too large: ' + file)
    checkEncryption(code.toString())
  }
  for (const file of pages) {
    assert.ok(readFileSync(join(root, 'landing', file)).equals(readFileSync(join(site, file))), 'Changed ' + file)
  }
  const html = readFileSync(join(site, 'dashboard.html'), 'utf8')
  assert.doesNotMatch(html, /cipher|tfhe|kms_lib|vault-client/, 'The first view must not load the encryption engine')
  assert.match(html, /src="\/assets\/index-[\w-]+\.js"/)
  for (const [, asset] of html.matchAll(/(?:src|href)="\/([^"]+)"/g)) assert.ok(files.includes(asset))
  assert.match(readFileSync(join(site, 'index.html'), 'utf8'), /Test money only.*Not audited/i)
  // X and chat apps cannot follow a relative picture address, so a shared link would show no picture.
  for (const page of ['index.html', 'dashboard.html'])
    assert.match(readFileSync(join(site, page), 'utf8'), /property="og:image" content="https:\/\/blintra\.vercel\.app\/img\/share\.png"/)
  console.log('Verified public files, landing assets, routes and security headers:', files.length)
}
