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

test('phone welcome keeps artwork clear of the headline and paragraph', async t => {
  const page = await offlinePage(t, 390)
  await page.goto('http://localhost/app')
  await page.locator('.intro .vaults').evaluate(async image => {
    await image.decode()
    await document.fonts.ready
  })
  for (const width of [320, 360, 375, 390, 393, 414, 430, 640]) {
    await page.setViewportSize({ width, height: 844 })
    const layout = await page.locator('.intro').evaluate(intro => {
      const rect = selector => intro.querySelector(selector).getBoundingClientRect()
      const image = rect('.vaults')
      const heading = rect('h2')
      return {
        gapBelow: rect('p').top - Math.max(image.bottom, heading.bottom),
        gapBeside: image.left - heading.right,
        imageWidth: image.width,
        overflow: document.documentElement.scrollWidth - innerWidth,
      }
    })
    assert.ok(layout.imageWidth >= 70, 'Artwork visible at ' + width)
    assert.ok(layout.gapBelow >= 15, 'Paragraph gap at ' + width)
    assert.ok(layout.gapBeside >= 11, 'Heading gap at ' + width)
    assert.equal(layout.overflow, 0)
  }
})

test('welcome actions stay aligned and follow keyboard order across breakpoints', async t => {
  const page = await offlinePage(t, 390)
  await page.goto('http://localhost/app')
  await page.locator('.welcome .choices').waitFor()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 350, 360, 375, 390, 430, 640, 641, 768, 830, 831, 834, 912, 1000, 1001, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    if (width <= 1000) {
      const expected = width <= 830 ? Math.min(width, 720) : width
      assert.equal(await page.locator('main').evaluate(el => el.clientWidth), expected)
    }
    const [a, b] = await page.locator('.welcome .choices button').evaluateAll(buttons =>
      buttons.map(button => {
        const {x,y,width,height} = button.getBoundingClientRect()
        return {x,y,width,height,clipped:button.scrollWidth > button.clientWidth + 1}
      }))
    assert.ok(a.height >= 44 && b.height >= 44)
    assert.ok(!a.clipped && !b.clipped)
    assert.ok(Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1, String(width))
    assert.equal(a.y, b.y, 'One row at ' + width)
    assert.ok(b.x - a.x - a.width >= 10, 'Button gap at ' + width)
  }
  await page.getByRole('button', {name:'Try sample wallet'}).focus()
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.innerText.trim()), 'Watch the demo')
})

test('dashboard planner opens directly without wallet data or an investment action', async t => {
  const page = await offlinePage(t, 390)
  await page.goto('http://localhost/app')
  const press = name => page.getByRole('button', { name, exact: true }).press('Enter')
  for (const connected of [false, true]) {
    if (connected) {
      await press('Try sample wallet')
      await page.getByRole('checkbox').check()
      await press('Agree and continue')
      await press('Use sample wallet')
    }
    await press('Savings Planner')
    const amount = page.getByLabel('Target in USDCMock')
    assert.equal(await amount.inputValue(), '')
    await amount.fill('100')
    await page.getByLabel('Number of months').fill('4')
    assert.equal(await page.getByText('25.00 USDCMock per month for 4 months').count(),1)
    assert.equal(await page.getByLabel('Annual rate (%)').count(),0)
    assert.match(await page.locator('main').innerText(), /Blintra pays no interest/)
    assert.deepEqual(await page.evaluate(() => [
      location.search, location.hash, localStorage.length, sessionStorage.length
    ]), ['', '', 0, 0])
    assert.equal(await page.locator('dialog[open], .planner-progress, .pool-breakdown').count(), 0)
    assert.equal(await page.getByRole('button', { name: /Review choice|Start sample term/ }).count(), 0)
    await press('Back to dashboard')
    if (connected) {
      assert.doesNotMatch(await page.locator('main').innerText(), /100\.00|25\.00/)
      await press('Show my numbers')
      assert.match(await page.locator('.totals').innerText(), /100\.00/)
    }
  }
})

test('a goal is discoverable before consent and a planned contribution is always manual', async t => {
  const page = await offlinePage(t, 390)
  await page.goto('http://localhost/savings')
  const press = (name, scope = 'main') =>
    page.locator(scope).getByRole('button', { name, exact: true }).press('Enter')
  const hidden = async () => {
    assert.equal(await page.locator('.planner-progress, .goal-fill').count(), 0)
    assert.doesNotMatch(await page.locator('main').innerText(), /Sample course|25%/)
  }
  await press('Set a savings goal')
  await press('Decline', 'dialog[open]')
  await hidden()
  await press('Set a savings goal')
  await page.getByRole('checkbox').check()
  await press('Agree and continue', 'dialog[open]')
  await press('Use sample wallet', 'dialog[open]')
  await press('Show my numbers')
  await page.locator('#purpose').fill('Sample course')
  await page.locator('#target').fill('80')
  await page.locator('#pace').fill('20')
  await press('Monthly')
  await press('Create goal')
  assert.match(await page.locator('main').innerText(), /4 more months/)
  await press('Back to savings')
  await hidden()
  await press('Show my numbers')
  const progress = page.getByRole('progressbar', { name: 'Savings goal progress' })
  assert.equal(await progress.getAttribute('aria-valuenow'), '0')
  await press('Earn')
  assert.equal(await page.locator('.goal-fill').count(), 0)
  await press('Save')
  await press('Use planned deposit · 20.00')
  assert.equal(await page.getByLabel('Amount in test dollars').inputValue(), '20.00')
  assert.equal(await progress.getAttribute('aria-valuenow'), '0')
  await press('Review choice')
  await press('Confirm sample deposit')
  await page.locator('.note').waitFor()
  await press('Plan my savings')
  await hidden()
  await press('Show my numbers')
  assert.equal(await progress.getAttribute('aria-valuenow'), '25')
  assert.match(await page.locator('.planner-progress').innerText(), /Sample course/)
  await press('Hide my numbers')
  await hidden()
  await press('Show my numbers')
  await press('View savings goal')
  await press('Show my numbers')
  assert.match(await page.locator('main').innerText(), /3 more months/)
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0)
  assert.equal(page.url(), 'http://localhost/savings')
  await press('Back to dashboard')
  const card = page.locator('.goal-card')
  await card.locator('strong').waitFor()
  assert.equal(await card.locator('strong').innerText(), '60.00 to go')
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 360, 390, 430, 640, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    const layout = await card.evaluate(el => {
      const amount = el.querySelector('strong').getBoundingClientRect()
      const button = el.querySelector('button').getBoundingClientRect()
      const bounds = el.getBoundingClientRect()
      return {
        gap: button.top - amount.bottom,
        height: button.height,
        fits: button.left >= bounds.left && button.right <= bounds.right &&
          button.bottom <= bounds.bottom && bounds.right <= innerWidth,
      }
    })
    assert.ok(layout.gap >= 12, 'Goal action gap at ' + width)
    assert.ok(layout.height >= 44 && layout.fits, 'Goal action usable at ' + width)
  }
})
