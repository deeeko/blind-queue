import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
  assert.deepEqual(errors, [])
  assert.deepEqual(outside, [])
})
