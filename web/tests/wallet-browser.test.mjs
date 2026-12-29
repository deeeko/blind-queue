import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

async function offlinePage(t, width) {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'http://localhost' || url.search ||
      !/^\/(app|savings|assets\/[\w.-]+)$/.test(url.pathname)) {
      errors.push(url.href)
      return route.abort()
    }
    return route.fulfill({
      path: 'dist/site' + (url.pathname.startsWith('/assets/') ? url.pathname : '/dashboard.html'),
    })
  })
  t.after(() => assert.deepEqual(errors, []))
  return page
}

test('wallet picker requires consent, isolates three simulated providers and clears gas details', async t => {
  const page = await offlinePage(t, 320)
  const press = name => page.getByRole('button', { name, exact: true }).press('Enter')
  const open = async () => {
    await page.goto('http://localhost/app')
    await press('Connect wallet')
    assert.equal(await page.getByText('Check test gas', { exact: true }).count(), 0)
    await page.getByRole('checkbox').check()
    await press('Agree and continue')
    await press('Check test gas')
  }
  await open()
  await page.getByText(/No wallet detected/).waitFor()
  await press('Back to sample options')
  await page.addInitScript(() => {
    window.calls = []
    const providers = ['MetaMask', 'Rainbow', 'OKX Wallet'].map((name, i) => {
      const listeners = new Map()
      const account = '0x' + String(i + 1).repeat(40)
      return { info: { name }, provider: {
        on: (event, cb) => listeners.set(event, cb),
        removeListener: event => listeners.delete(event),
        async request({ method }) {
          window.calls.push([name, method])
          if (method === 'eth_chainId') return '0x61'
          if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [account]
          if (method === 'eth_getBalance') return i === 0 ? '0x0' : '0xde0b6b3a7640000'
          throw Error('Unexpected wallet action')
        }
      }}
    })
    window.addEventListener('eip6963:requestProvider', () => {
      for (const detail of providers) window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }))
    })
  })
  await open()
  assert.deepEqual(await page.evaluate(() => window.calls), [])
  for (const [index, name] of ['MetaMask', 'Rainbow', 'OKX Wallet'].entries()) {
    await page.setViewportSize({ width: [320, 390, 1280][index], height: 760 })
    await press(name)
    const status = page.locator('dialog [role=status]')
    await status.filter({ hasText: index ? '1 tBNB' : '0 tBNB' }).waitFor()
    assert.equal(await page.locator('dialog[open]').evaluate(el => el.scrollWidth <= el.clientWidth), true)
    assert.deepEqual(await page.evaluate(() => window.calls.splice(0)),
      ['eth_chainId', 'eth_requestAccounts', 'eth_chainId', 'eth_accounts', 'eth_getBalance',
        'eth_accounts', 'eth_chainId'].map(m => [name, m]))
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.getByRole('button', { name: 'Resume gas check' }).waitFor()
    assert.equal(await status.count(), 0)
    assert.deepEqual(await page.evaluate(() => window.calls), [])
    await press('Resume gas check')
    await status.filter({ hasText: index ? '0 tBNB' : '1 tBNB' }).waitFor({state:'hidden'})
    await status.filter({ hasText: index ? '1 tBNB' : '0 tBNB' }).waitFor()
    assert.deepEqual(await page.evaluate(() => window.calls.splice(0)),
      ['eth_chainId', 'eth_accounts', 'eth_chainId', 'eth_accounts', 'eth_getBalance',
        'eth_accounts', 'eth_chainId'].map(m => [name, m]))
    await press('Clear wallet details')
    assert.equal(await status.count(), 0)
  }
  await press('Back to sample options')
  await press('Use sample wallet')
  await page.getByRole('button', { name: 'Sample wallet', exact: true }).waitFor()
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0])
})
