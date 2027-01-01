import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import {
  change,
  initial,
  previewWithdrawal,
  historyTotals,
  scenario,
  start,
} from '../src/logic/pool.ts'
import { progress, limit } from '../src/logic/savings.ts'
import fixture from '../../contracts/results/worked-example.json' with { type: 'json' }

test('goal rounds up the remaining number of manual contributions, never progress', () => {
  const plan = { target: 100000000n, contribution: 30000000n }
  assert.equal(progress(0n, plan).periods, 4n)
  assert.equal(progress(99999999n, plan).percent, 99.99)
  assert.equal(progress(99999999n, plan).next, 1n)
  assert.equal(progress(100000001n, plan).excess, 1n)
  for (const bad of [0n, -1n, limit + 1n])
    assert.throws(() => progress(0n, { ...plan, target: bad }))
  assert.throws(() => progress(0n, { ...plan, contribution: 0n }))
})
test('sample estimate matches settlement, including repeated, capped and delayed requests', () => {
  for (const previous of [0n, 1n, 20000000n]) {
    for (const amount of [1n, 40000000n, start, start * 10000n]) {
      let s = initial(true)
      if (previous) s = change(s, 'ask', previous)
      const before = structuredClone(s)
      const r = previewWithdrawal(s, amount)
      assert.deepEqual(s, before)
      assert.equal(r.request, r.added + previous)
      assert.equal(r.net + r.fee + r.returned + r.untouched, start)
      assert.equal(previewWithdrawal(s, amount, 'zero').savings, start)
      assert.equal(previewWithdrawal(s, amount, 'full').returned, 0n)
      s = change(s, 'ask', amount)
      for (const a of ['close', 'compute', 'wait', 'settle', 'collect']) {
        s = change(s, a, 0n, 1)
        assert.equal(historyTotals(s).balanced, true)
      }
      assert.equal(s.balance, r.savings)
      assert.equal(s.wallet, start + r.net)
    }
  }
  for (const state of [
    'cancelled',
    'nothing-moved',
    'collected',
    'nothing-paid',
  ])
    assert.equal(historyTotals(scenario(state, true)).balanced, true)
  assert.equal(previewWithdrawal(initial(), 1n), null)
  assert.equal(previewWithdrawal(initial(true), 0n), null)
  assert.equal(previewWithdrawal(scenario('closed', true), 1n), null)
  assert.equal(historyTotals({ ...initial(), owed: 1n }).balanced, false)
})
test('private savings plan, nickname, history, partial estimate and reset on phone and laptop', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  for (const width of [360, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 820 },
      reducedMotion: 'reduce',
    })
    t.after(() => page.close())
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (
        url.origin !== 'http://localhost' ||
        !/^\/(app|assets\/[\w.-]+)$/.test(url.pathname)
      ) {
        errors.push(url.href)
        return route.abort()
      }
      return route.fulfill({
        path:
          url.pathname === '/app' ? 'dist/index.html' : 'dist' + url.pathname,
      })
    })
    await page.goto('http://localhost/app')
    const press = async (name, scope = 'main') => {
      await page
        .locator(scope)
        .getByRole('button', { name, exact: typeof name === 'string' })
        .press('Enter')
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
        0,
      )
    }
    const text = () => page.locator('main').innerText()
    await press('Connect wallet', 'header')
    await page.getByRole('checkbox').check()
    await press('Agree and continue', 'dialog')
    await press('Use sample wallet', 'dialog')
    await press('Show my numbers')
    await press('Personalize')
    const nickname = 'Sample ' + fixture.rows[0].name
    await page.locator('#nickname').fill(nickname)
    await press('Save name')
    assert.ok((await text()).includes(nickname))
    await press('Set a savings goal')
    await press('Create goal')
    assert.match(await text(), /short name/)
    await page.locator('#purpose').fill('Sample laptop')
    await page.locator('#target').fill('9'.repeat(200))
    // A wrong form goes to the field that needs work. A grey button would look frozen.
    await press('Create goal')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'target')
    assert.ok(await page.getByText(/Enter a positive target/).isVisible())
    assert.ok(await page.getByRole('button', { name: 'Create goal' }).isEnabled())
    await page.locator('#target').fill('100')
    await page.locator('#pace').fill('100')
    await press('Monthly')
    await press('Create goal')
    await press('Edit goal')
    await page.locator('#target').fill('80')
    await page.locator('#pace').fill('40')
    await press('Save changes')
    await press('Make a deposit')
    await press(/Use planned deposit/)
    assert.equal(await page.locator('#amount').inputValue(), '40.00')
    await press('Use all')
    await press('Deposit')
    await page.locator('.note').waitFor()
    assert.doesNotMatch(await text(), /Sample laptop|Amara|100\.000000/)
    await press('Show my numbers')
    assert.match(await text(), /Goal reached/)
    assert.match(await page.locator('.savings-map').innerText(), /100.000000/)
    const switchTo = async (target) => {
      await press('Sample wallet', 'header')
      await press('Switch to wallet ' + target, 'dialog')
      assert.equal(await page.getByRole('checkbox').isChecked(), false)
      await page.getByRole('checkbox').check()
      await press('Agree and continue', 'dialog')
      assert.match(await text(), new RegExp('Wallet ' + target))
      assert.doesNotMatch(await text(), /Sample laptop|Amara|Other saver/)
      await press('Show my numbers')
    }
    await switchTo('B')
    assert.doesNotMatch(await text(), /Amara|Sample laptop|Goal reached/)
    assert.match(await text(), /first deposit will start/)
    await press('Personalize')
    await page.locator('#nickname').fill('Other saver')
    await press('Save name')
    await switchTo('A')
    assert.ok((await text()).includes(nickname))
    assert.doesNotMatch(await text(), /Other saver/)
    assert.match(await text(), /Goal reached/)
    assert.match(await page.locator('.savings-map').innerText(), /100.000000/)
    await press('Ask to withdraw')
    await press(/Use amount above goal/)
    assert.equal(await page.locator('#amount').inputValue(), '20.00')
    await page.locator('#amount').fill('40')
    await press('No cash')
    assert.match(await page.locator('.estimate').innerText(), /100.000000/)
    await press('Full share')
    assert.match(await page.locator('.estimate').innerText(), /39.843750/)
    await press('Current')
    const pending = previewWithdrawal(initial(true), 40000000n)
    const expected =
      String(pending.net / 1000000n) +
      '.' +
      String(pending.net % 1000000n).padStart(6, '0')
    assert.ok((await page.locator('.estimate').innerText()).includes(expected))
    await page.locator('#amount').fill('101')
    await page.locator('#amount').press('Enter')
    await page.getByRole('button', { name: 'Request full balance' }).waitFor()
    await page.waitForTimeout(900)
    assert.match(await text(), /Nothing has moved/)
    await press('Edit amount')
    await page.locator('#amount').fill('40')
    await press('Hide my numbers')
    assert.doesNotMatch(await text(), /Sample laptop|60\.000000/)
    await press('Back to dashboard')
    await press('Show my numbers')
    await press('View savings goal')
    await press('Remove goal')
    await press('Yes, remove goal')
    await press('Cancel')
    assert.match(await text(), /100.00/)
    await press('Sample wallet', 'header')
    await press('Disconnect and reset', 'dialog')
    assert.equal(
      await page.evaluate(() => localStorage.length + sessionStorage.length),
      0,
    )
    assert.doesNotMatch(await text(), /Sample Amara|Sample laptop/)
    await press('Connect wallet', 'header')
    assert.equal(await page.getByRole('checkbox').isChecked(), false)
    await page.getByRole('checkbox').check()
    await press('Agree and continue', 'dialog')
    await press('Use sample wallet', 'dialog')
    await press('Show my numbers')
    assert.doesNotMatch(await text(), /Amara|Sample laptop/)
    assert.match(await text(), /first deposit will start/)
    assert.deepEqual(errors, [])
    await page.close()
  }
})
