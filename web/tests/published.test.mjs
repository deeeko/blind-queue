import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

// The exact files that go online. Deposits open only with a recorded vault, and opening a page contacts nobody.
test('the published build matches the recorded vault', async t => {
  const record = JSON.parse(readFileSync('src/deployment.json', 'utf8'))
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 360, height: 760 } })
  const errors = [], outside = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.protocol === 'data:') return route.continue()
    if (url.origin !== 'https://review.invalid') { outside.push(url.href); return route.abort() }
    return route.fulfill({ path: 'dist/site' + (url.pathname.startsWith('/assets/') ? url.pathname : '/dashboard.html') })
  })
  await page.goto('https://review.invalid/deposit')
  await page.locator('h2').getByText(record ? 'Deposit' : 'Preview a deposit', { exact: true }).waitFor()
  assert.equal(await page.getByText('Deposits are closed until the vault is verified.').count(), record ? 0 : 1)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  // Judges open these two pages. They must agree with the vault record as well.
  await page.goto('https://review.invalid/demo')
  await page.getByText('Try a sample withdrawal round').waitFor()
  assert.equal(await page.getByText(/No verified (vault|round)/).count() > 0, !record)
  await page.goto('https://review.invalid/network')
  await page.getByText('Check the infrastructure').waitFor()
  assert.equal(await page.getByRole('link', { name: 'Blintra vault' }).count(), record ? 1 : 0)
  if (record) assert.ok((await page.getByRole('link', { name: 'Blintra vault' }).getAttribute('href')).endsWith(record.vault))
  assert.deepEqual(errors, [])
  assert.deepEqual(outside, [])
})

// Encryption once ran on the page itself and froze it for over half a minute.
test('encryption runs beside the page with its own cores and stops when it is closed', async t => {
  const config = JSON.parse(readFileSync('../vercel.json', 'utf8'))
  const headers = Object.fromEntries(config.headers[0].headers.map(h => [h.key, h.value]))
  const file = readdirSync('dist/site/assets').find(name => /^cipher-(?!worker)[\w-]+\.js$/.test(name))
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage()
  const outside = [], errors = []
  let started = 0
  page.on('worker', worker => { if (/cipher-worker/.test(worker.url())) started++ })
  page.on('console', m => { if (/Content Security Policy|Embedder/.test(m.text())) errors.push(m.text()) })
  await page.context().route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'http://localhost') { outside.push(url.host); return route.abort() }
    return route.fulfill({ path: 'dist/site' + (url.pathname.startsWith('/assets/') ? url.pathname : '/dashboard.html'), headers,
      contentType: /\.m?js$/.test(url.pathname) ? 'text/javascript' : /\.css$/.test(url.pathname) ? 'text/css' :
        /\.svg$/.test(url.pathname) ? 'image/svg+xml' : /\.woff2$/.test(url.pathname) ? 'font/woff2' : 'text/html' })
  })
  await page.goto('http://localhost/app')
  assert.equal(await page.evaluate(() => crossOriginIsolated), true, 'several cores need both isolation headers')
  const result = await page.evaluate(async file => {
    const open = Object.values(await import('/assets/' + file)).find(x => typeof x === 'function')
    const me = '0x' + 'a'.repeat(40), to = '0x' + 'b'.repeat(40)
    const cipher = open(me, [to], { request: async () => { throw Error('No signature expected') } })
    let worst = 0, last = performance.now()
    const timer = setInterval(() => { const now = performance.now(); worst = Math.max(worst, now - last); last = now }, 10)
    const first = await cipher.encrypt(to, 5n).then(() => 'done', () => 'failed')
    window.pending = cipher.encrypt(to, 5n).then(() => 'done', error => error.message)
    clearInterval(timer)
    window.cipher = cipher
    return { first, worst }
  }, file)
  assert.equal(result.first, 'failed', 'without a network it reports a failure')
  assert.ok(result.worst < 1000, 'the page paused for ' + result.worst + ' ms')
  for (let i = 0; i < 100 && started < 2; i++) await page.waitForTimeout(50)
  assert.equal(page.workers().length, 1)
  assert.equal(started, 2, 'a try after a failure gets a fresh engine')
  assert.match(page.workers()[0].url(), /\/assets\/cipher-worker-/)
  assert.deepEqual(await page.evaluate(async () => { window.cipher.close(); return [await window.pending, await window.cipher.encrypt('0x', 1n).catch(e => e.message)] }), ['Closed', 'Closed'])
  assert.ok(outside.length > 0)
  assert.deepEqual(errors, [])
})
