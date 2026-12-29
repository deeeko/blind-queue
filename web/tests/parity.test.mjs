import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { formatAmount, parseAmount } from '../src/amount.ts'
import { calculate, cash, change, initial, start, example } from '../src/pool.ts'

test('landing savings steps match all six decimals of the local contract example', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(6000)
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== 'http://localhost' ||
        !/^\/(index\.html|main\.js|styles\.css|(?:fonts|img)\/[\w.-]+)$/.test(url.pathname))
      return route.abort()
    return route.fulfill({ path: 'dist/site' + url.pathname })
  })
  await page.goto('http://localhost/index.html')
  await page.getByRole('button',{name:'50 a week'}).click()
  assert.equal(await page.locator('#pace-total').innerText(),'200.00')
  assert.equal(await page.locator('#pace-left').innerText(),'400.00')
  await page.locator('#compare summary').click()
  const chen = example.rows.find((row) => row.name === 'Chen')
  const saved = BigInt(chen.left) + BigInt(chen.gross)
  const request = BigInt(chen.request)
  const total = async () => parseAmount(await page.locator('#saved-total').innerText())
  const amounts = () => page.locator('#saved-split dd').allTextContents()
  const exact = (...values) => values.map((v) => formatAmount(v, true))
  assert.equal(await total(), saved)
  await page.locator('.saving-switch').getByText('Requested').click()
  assert.equal(await total(), saved - request)
  assert.deepEqual(await amounts(), exact(saved - request, request))
  await page.locator('.saving-switch').getByText('Settled').click()
  assert.equal(await total(), BigInt(chen.left))
  assert.deepEqual(await amounts(), exact(request - BigInt(chen.gross), BigInt(chen.net), BigInt(chen.fee)))
  await page.locator('.saving-switch').getByText('Saved', { exact: true }).click()
  assert.equal(await total(), saved)
})

test('overlapping rounds cannot use fees before the original round finishes cooling', () => {
  let s = change(initial(true), 'ask', start)
  s = change(change(s, 'close'), 'compute')
  assert.equal(s.liquidity, BigInt(example.after.cash))
  const before = s.liquidity
  s = change(s, 'wait', 0n, 1)
  assert.equal(change(s, 'wait', 0n, 1), s)
  assert.equal(s.liquidity - before, example.rows.slice(1).reduce((sum, r) => sum + BigInt(r.fee), 0n))
  s = change(s, 'settle', 0n, 1)
  assert.equal(s.liquidity, BigInt(example.end.cash))
  assert.equal(change(s, 'collect').liquidity, s.liquidity)
})

test('reversing request order preserves all shares, fees and returns', () => {
  const requests = example.rows.map(row => BigInt(row.request))
  for (const available of [0n, 1n, cash, 10n ** 15n]) {
    const forward = calculate(available, requests)
    const reverse = calculate(available, requests.toReversed())
    assert.equal(forward.share, reverse.share)
    assert.deepEqual(forward.results, reverse.results.toReversed())
  }
  assert.equal(calculate(0n, []).share, 0n)
  assert.equal(calculate(0n, [0n]).share, 256n)
})
