import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const pages = ['index.html', 'terms.html', 'risks.html', 'privacy.html', '404.html',
  'styles.css', 'main.js', 'fonts/rethink-sans.woff2', 'fonts/OFL.txt',
  'img/mark.svg', 'img/rail.svg', 'img/share.png', 'img/touch-icon.png']

export function checkPolicy(config) {
  assert.equal(config.outputDirectory, 'web/dist/site')
  const routes = ['/app', '/savings', '/demo', '/privacy', '/network', '/deposit',
    '/request', '/round/1', '/withdraw', '/activity', '/dashboard']
  assert.deepEqual(config.rewrites.map(r => r.source).sort(), routes.sort())
  for (const rule of config.rewrites) assert.equal(rule.destination, '/dashboard.html')
  assert.equal(config.headers.length, 1)
  assert.equal(config.headers[0].source, '/(.*)')
  const headers = new Map(config.headers[0].headers.map(({key, value}) => [key.toLowerCase(), value]))
  assert.equal(headers.size, config.headers[0].headers.length)
  assert.equal(headers.get('referrer-policy'), 'no-referrer')
  assert.equal(headers.get('x-frame-options'), 'DENY')
  assert.equal(headers.get('x-content-type-options'), 'nosniff')
  const csp = headers.get('content-security-policy').split(';').map(s => s.trim())
  for (const directive of ["frame-src 'none'", "default-src 'self'", "script-src 'self'", "object-src 'none'",
    "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'",
    "connect-src 'self' https://data-seed-prebsc-1-s1.bnbchain.org:8545"]) {
    assert.ok(csp.includes(directive), 'Missing ' + directive)
  }
  assert.equal(new Set(csp.map(v => v.split(' ')[0])).size, csp.length)
}

export function checkFiles(names) {
  const files = new Set(names)
  for (const file of [...pages, 'dashboard.html']) assert.ok(files.has(file), 'Missing ' + file)
  for (const name of names) {
    assert.ok(pages.includes(name) || name === 'dashboard.html' ||
      /^assets\/(?:index-[\w-]+\.(?:css|js)|(?:react-runtime|SavingsBoard|Demo|ccip|Testnet|bscTestnet|withTimeout|secp256k1)-[\w-]+\.js|mark-[\w-]+\.svg|rethink-sans-[\w-]+\.woff2)$/.test(name),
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
    assert.ok(readFileSync(join(site, file)).length <= 500_000, 'Over 500 kB: ' + file)
  }
  for (const file of pages) {
    assert.ok(readFileSync(join(root, 'landing', file)).equals(readFileSync(join(site, file))), 'Changed ' + file)
  }
  const html = readFileSync(join(site, 'dashboard.html'), 'utf8')
  assert.match(html, /src="\/assets\/index-[\w-]+\.js"/)
  for (const [, asset] of html.matchAll(/(?:src|href)="\/([^"]+)"/g)) assert.ok(files.includes(asset))
  assert.match(readFileSync(join(site, 'index.html'), 'utf8'), /Sample preview.*Not audited/i)
  console.log('Verified public files, landing assets, routes and security headers:', files.length)
}
