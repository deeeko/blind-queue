import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { scenario, otherRequests } from '../src/logic/pool.ts'
import { checkReceipt } from '../src/logic/receipt.ts'

test('receipt check is gated and uses exact units for both bounds', () => {
  const verify = (r) => checkReceipt(r, otherRequests)
  for (const s of ['open', 'closed', 'checking', 'ready', 'cancelled'])
    assert.equal(verify(scenario(s, true).rounds[0]), null)
  const round = scenario('locked', true).rounds[0]
  const ok = { share: true, allocation: true, fee: true, balance: true }
  assert.deepEqual(verify(round), ok)
  const s = round.settled
  const changed = { ...s, fee: s.fee + 1n, net: s.net - 1n }
  assert.deepEqual(verify({ ...round, settled: changed }), {
    ...ok,
    fee: false,
  })
  assert.equal(
    verify({ ...round, settled: { ...s, gross: s.gross - 1n } }).allocation,
    false,
  )
  assert.equal(
    verify({ ...round, settled: { ...s, returned: s.returned + 1n } }).balance,
    false,
  )
  for (const adjust of [1n, -1n])
    assert.equal(
      verify({ ...round, sampleShare: round.sampleShare + adjust }).share,
      false,
    )
  assert.deepEqual(verify(scenario('nothing-paid', true).rounds[0]), ok)
  assert.equal(verify({ ...round, reserved: undefined }), null)
})

test('viewer changes, one-unit edit, reset and locking work without external calls', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  for (const width of [360, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 800 },
      reducedMotion: 'reduce',
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (
        url.origin !== 'http://localhost' ||
        !/^\/(privacy|round\/1|assets\/[\w.-]+)$/.test(url.pathname)
      ) {
        errors.push(url.pathname)
        return route.abort()
      }
      return route.fulfill({
        path: url.pathname.startsWith('/assets/')
          ? 'dist' + url.pathname
          : 'dist/index.html',
      })
    })
    const press = (name) =>
      page.getByRole('button', { name, exact: true }).press('Enter')
    await page.goto('http://localhost/privacy')
    const view = page.locator('.perspective')
    assert.doesNotMatch(await view.innerText(), /42\.411805/)
    await press('Saver')
    assert.match(await view.innerText(), /42\.411805/)
    await press('Reviewer')
    assert.doesNotMatch(await view.innerText(), /42\.411805/)
    assert.match(await view.innerText(), /No proof generated/)
    await press('Change the fee by one unit')
    assert.match(
      await page.locator('.check-summary').innerText(),
      /Total matches. Fee mismatch/,
    )
    await press('Restore sample')
    assert.match(
      await page.locator('.check-summary').innerText(),
      /Fee matches/,
    )
    await page.goto('http://localhost/round/1?state=locked')
    await page.locator('h1').waitFor()
    assert.equal(await page.locator('.receipt-check').count(), 0)
    await press('Show my numbers')
    await press('Check my result')
    assert.match(
      await page.locator('.receipt-check').innerText(),
      /arithmetic matches/,
    )
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
      0,
    )
    await press('Hide my numbers')
    assert.equal(await page.locator('.receipt-check').count(), 0)
    assert.doesNotMatch(await page.locator('main').innerText(), /42\.41|57\.42/)
    assert.deepEqual(errors, [])
    await page.close()
  }
})
