import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import {
  initial,
  start,
  change,
  depositTerm,
  historyTotals,
  previewWithdrawal,
  scenario,
} from '../src/logic/pool.ts'
import {
  advanceTerm,
  checkSampleTerm,
  annualRate,
  forecast,
  priceScenario,
  startTerm,
} from '../src/logic/savings-options.ts'
import { limit } from '../src/logic/savings.ts'

test('one-off forecasts use signed millionths and reject invalid ranges', () => {
  for (const bad of [
    '',
    ' ',
    '.',
    '+5',
    '1e3',
    '4.123',
    '−2',
    '0x10',
    '100.01',
    '-100.01',
    '9'.repeat(5000),
  ]) {
    assert.equal(annualRate(bad), null)
  }
  assert.equal(annualRate('-0.01'), -1n)
  assert.equal(annualRate('5.5'), 550n)
  assert.equal(annualRate('0'), 0n)
  assert.deepEqual(forecast(start, 365, annualRate('5')), {
    difference: 5000000n,
    total: 105000000n,
  })
  assert.equal(forecast(start, 365, annualRate('-100')).total, 0n)
  assert.equal(forecast(80000000n, 90, 500n).total, 80986301n)
  assert.equal(forecast(80000000n, 90, -500n).total, 79013699n)
  assert.equal(forecast(1n, 1, 10000n).difference, 0n)
  assert.equal(forecast(limit, 365, 10000n).total, 2n * limit)
  for (const days of [0, -1, 366, 1.5, NaN, Infinity])
    assert.equal(forecast(start, days, 0n), null)
  for (const n of [-1n, 0n, limit + 1n]) assert.equal(forecast(n, 1, 0n), null)
  assert.equal(forecast(start, 365, 10001n), null)
})

test('more tokens can still mean fewer dollars and a zero price loses the starting value', () => {
  const { total } = forecast(start, 365, 500n)
  assert.deepEqual(priceScenario(start, total, 95), {
    value: 99750000n,
    difference: -250000n,
  })
  assert.equal(priceScenario(start, total, 0).difference, -start)
  assert.equal(priceScenario(start, total, 105).value, 110250000n)
  assert.equal(priceScenario(start, total, 100).value, total)
  assert.equal(priceScenario(start, total, -1), null)
  assert.equal(priceScenario(start, 1n, 80).value, 0n)
})

test('separate terms never fund early withdrawals or credit hypothetical interest', () => {
  const s = initial()
  assert.equal(startTerm(s, 'Earn', start, 90, false), s)
  assert.equal(startTerm(s, 'Other', start, 90, true), s)
  for (const n of [-1n, 0n, start + 1n])
    assert.equal(startTerm(s, 'Lock', n, 90, false), s)
  for (const kind of ['Earn', 'Lock']) {
    const held = startTerm(s, kind, start, 365, true)
    assert.equal(held.wallet, 0n)
    assert.equal(held.liquidity, s.liquidity)
    assert.equal(historyTotals(held).saved, 0n)
    assert.equal(previewWithdrawal(held, start), null)
    for (const a of ['ask', 'collect', 'deposit'])
      assert.equal(change(held, a, start), held)
    assert.equal(depositTerm(held), held)
    const mature = advanceTerm(held)
    assert.equal(advanceTerm(mature), mature)
    const broken = { ...mature, balance: 1n }
    assert.equal(depositTerm(broken), broken)
    const saved = depositTerm(mature)
    assert.equal(depositTerm(saved), saved)
    assert.equal(saved.wallet, 0n)
    assert.equal(saved.balance, start)
    assert.equal(saved.liquidity, s.liquidity)
    assert.equal(historyTotals(saved).balanced, true)
    assert.equal(saved.term, undefined)
    let next = saved
    for (const action of [
      'ask',
      'close',
      'compute',
      'wait',
      'settle',
      'collect',
    ]) {
      next = change(next, action, start, 1)
      assert.ok(historyTotals(next).balanced)
    }
    assert.equal(next.wallet, 42411805n)
    assert.equal(next.balance + next.wallet + historyTotals(next).fees, start)
  }
})

test('a simulated 90-day lock requires the full agreed duration before one deposit', () => {
  const locked = startTerm(initial(), 'Lock', start, 90, false)
  const duration = 90 * 24 * 60 * 60
  for (const elapsed of [-1, 0, duration - 1, NaN, Infinity, duration + 0.1]) {
    assert.equal(checkSampleTerm(locked, elapsed), locked)
    assert.equal(depositTerm(locked), locked)
  }
  const shorter = { ...locked, term: { ...locked.term, days: 1 } }
  assert.equal(advanceTerm(shorter), shorter)
  for (const elapsed of [duration, duration + 1]) {
    const ended = checkSampleTerm(locked, elapsed)
    assert.equal(ended.term.mature, true)
    assert.equal(ended.balance, 0n)
    assert.equal(checkSampleTerm(ended, elapsed + 1), ended)
    const early = { ...ended, entries: [
      { ...ended.entries[0], elapsedSeconds: duration - 1 }, ...ended.entries.slice(1),
    ] }
    assert.equal(depositTerm(early), early)
    const saved = depositTerm(ended)
    assert.equal(saved.balance, start)
    assert.equal(depositTerm(saved), saved)
  }
})

test('every supported sample term stays separate until the final second', () => {
  for (const kind of ['Lock', 'Earn']) {
    for (let days = 1; days <= 365; days++) {
      const held = startTerm(initial(), kind, start, days, true)
      const seconds = days * 86400
      const label = kind + ' for ' + days + ' days'
      assert.equal(held.wallet, 0n, label)
      assert.equal(checkSampleTerm(held, seconds - 1), held, label)
      assert.equal(depositTerm(held), held, label)
      assert.equal(previewWithdrawal(held, start), null, label)
      const ended = checkSampleTerm(held, seconds)
      assert.equal(ended.term.mature, true, label)
      assert.equal(ended.wallet + ended.balance + ended.owed, 0n, label)
      assert.equal(previewWithdrawal(ended, start), null, label)
      const saved = depositTerm(ended)
      assert.equal(saved.balance, start, label)
      assert.equal(saved.wallet, 0n, label)
      assert.equal(depositTerm(saved), saved, label)
      assert.equal(historyTotals(saved).balanced, true, label)
    }
  }
})

test('wallet, term and maturity records must agree before a deposit', () => {
  const locked = startTerm(initial(), 'Lock', 80000000n, 30, false)
  const ended = advanceTerm(locked)
  const tooEarly = { ...locked, term: { ...locked.term, mature: true } }
  const changed = { ...ended, term: { ...ended.term, amount: 80000001n } }
  const wrongWallet = { ...locked, wallet: locked.wallet + 1n }
  assert.equal(advanceTerm(wrongWallet), wrongWallet)
  for (const bad of [
    tooEarly,
    changed,
    wrongWallet,
    { ...ended, entries: ended.entries.slice(1) },
    { ...ended, entries: [ended.entries[0], ...ended.entries] },
    { ...ended, entries: [...ended.entries].reverse() },
  ]) {
    assert.equal(historyTotals(bad).balanced, false)
    assert.equal(depositTerm(bad), bad)
  }
  const saved = depositTerm(ended)
  assert.equal(historyTotals(saved).balanced, true)
  assert.equal(saved.wallet + saved.balance, start)
  const replay = { ...saved, term: ended.term }
  assert.equal(depositTerm(replay), replay)
  assert.equal(historyTotals(replay).balanced, false)
})

test('successive sample terms and wallet funding stay separate from pool cash', () => {
  let s = scenario('no-funds', true)
  assert.equal(historyTotals(s).balanced, true)
  for (const kind of ['Earn', 'Lock']) {
    s = change(s, 'fund')
    assert.equal(change(s, 'fund'), s)
    s = startTerm(s, kind, start, 365, true)
    assert.ok(historyTotals(s).balanced)
    s = depositTerm(advanceTerm(s))
    assert.equal(s.wallet, 0n)
    assert.ok(historyTotals(s).balanced)
  }
  assert.equal(s.balance, 2n * start)
  assert.equal(historyTotals(s).saved, 2n * start)
  assert.equal(s.liquidity, initial().liquidity)
})

test('a term beside an outstanding request does not change an earlier settlement', () => {
  let s = initial(true)
  s = startTerm(s, 'Lock', start / 2n, 30, false)
  assert.equal(startTerm(s, 'Earn', 1n, 30, true), s)
  for (const a of ['ask', 'close', 'compute']) s = change(s, a, start * 2n, 1)
  assert.equal(s.rounds[0].asked, start)
  const saved = depositTerm(advanceTerm(s))
  assert.equal(saved.liquidity - s.liquidity, start / 2n)
  assert.equal(saved.wallet, start / 2n)
  const settled = change(change(saved, 'wait', 0n, 1), 'settle', 0n, 1)
  assert.equal(settled.owed, 42411805n)
  assert.equal(settled.balance, 57421875n + start / 2n)
  assert.ok(historyTotals(settled).balanced)
})

test('optional planning from landing to withdrawal stays in the tab', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  for (const width of [320, 360, 1280])
    await t.test('Savings at ' + width, async (t) => {
      const p = await browser.newPage({
        viewport: { width, height: 800 },
        reducedMotion: 'reduce',
      })
      t.after(() => p.close())
      p.setDefaultTimeout(6000)
      const errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      await p.route('**/*', (route) => {
        const url = new URL(route.request().url())
        if (
          url.origin !== 'http://localhost' ||
          url.search ||
          !/^\/(?:savings|index\.html|risks\.html|terms\.html|main\.js|styles\.css|(?:assets|fonts|img)\/[\w.-]+)$/.test(
            url.pathname,
          )
        ) {
          errors.push(url.href)
          return route.abort()
        }
        return route.fulfill({
          path:
            'dist/site' +
            (url.pathname === '/savings' ? '/dashboard.html' : url.pathname),
        })
      })
      const button = (name, scope = 'main') =>
        p.locator(scope).getByRole('button', { name, exact: true })
      const press = async (name, scope) => {
        await button(name, scope).press('Enter')
        assert.equal(
          await p.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
          0,
          name,
        )
      }
      const text = () => p.locator('main').innerText()
      const field = (label) => p.getByLabel(label, { exact: true })
      const cover = () => press('Hide my numbers')
      const show = () => press('Show my numbers')
      const chooseWallet = async () => {
        await p.getByRole('checkbox').press('Space')
        await press('Agree and continue', 'dialog')
      }
      await p.goto('http://localhost/index.html#saving')
      if (width <= 360) {
        assert.ok(await p.locator('h1').evaluate(e => parseFloat(getComputedStyle(e).fontSize) <= 40))
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
        for (const selector of ['.hero .button.primary', '.saving-story .button.primary']) {
          assert.ok(await p.locator(selector).evaluate(e =>
            e.offsetHeight === 44 && e.offsetWidth < innerWidth * .6 &&
            e.clientWidth >= e.scrollWidth && e.clientHeight >= e.scrollHeight))
        }
      }
      await p.getByRole('link', { name: 'Currency risks' }).click()
      assert.match(await p.locator('#currency').innerText(), /lose value/)
      await p.goBack()
      await p.getByRole('link', { name: 'Plan my savings', exact: true }).press('Enter')
      await p.locator('.plan-intro').waitFor()
      if (width <= 360) {
        assert.ok(await p.locator('h1').evaluate(e => parseFloat(getComputedStyle(e).fontSize) <= 32))
        assert.ok(await p.locator('.planner button').evaluateAll(elements =>
          elements.every(e => e.offsetHeight >= 44 && e.offsetWidth >= 44)))
      }
      assert.equal(await p.locator('.rail nav button').count(), 7)
      assert.equal(
        await p.locator('.rail nav [aria-label="Savings"]').count(),
        1,
      )
      assert.ok(
        await p
          .locator('.plan-intro strong')
          .evaluateAll((items) => items.every((i) => i.offsetHeight < 40)),
      )
      await show()
      await press('Earn')
      const amount = field('Amount in test dollars')
      const days = field('Days to lock')
      const rate = field('Annual rate (%)')
      assert.ok(await p.locator('.planner input').evaluateAll(elements =>
        elements.every(e => parseFloat(getComputedStyle(e).fontSize) >= 16 && e.offsetHeight >= 44)))
      await amount.fill('100')
      await days.fill('365')
      for (const [example, total] of [['−5%', '95.00'], ['0%', '100.00'], ['+5%', '105.00']]) {
        await press(example)
        assert.equal(await p.locator('.projection').innerText(), total)
      }
      await rate.fill('7.25')
      assert.equal(await p.locator('.projection').innerText(), '107.25')
      await rate.fill('-12.75')
      assert.equal(await p.locator('.projection').innerText(), '87.25')
      assert.equal(await p.locator('.rate-examples [aria-pressed=true]').count(), 0)
      await rate.fill('20%')
      assert.equal(await p.locator('.projection').innerText(), '120.00')
      await days.fill('90')
      assert.equal(await p.locator('.projection').innerText(), '104.931506')
      assert.match(await p.locator('.plan-result').innerText(), /No guaranteed return.*pays no interest/)
      await days.fill('365')
      await rate.fill('5')
      assert.equal(await p.locator('.projection').innerText(), '105.00')
      await p.locator('.price-check summary').press('Enter')
      assert.match(await text(), /0.25 less than/)
      await p.locator('.price-check select').selectOption('0')
      assert.match(await text(), /100.00 less than/)
      await press('Try sample wallet')
      assert.match(
        await p.locator('dialog[open]').innerText(),
        /Encryption cannot prevent/,
      )
      assert.equal(await p.locator('.projection').count(), 0)
      await chooseWallet()
      await press('Use sample wallet', 'dialog')
      await show()
      assert.equal(await amount.inputValue(), '')
      await press('Lock')
      await amount.fill('100')
      await press('Review choice')
      assert.match(await text(), /entire sample wallet/)
      if (width <= 360) {
        assert.ok(await button('Start sample term').evaluate(e =>
          e.offsetHeight === 44 && e.offsetWidth < innerWidth * .6 &&
          e.clientWidth >= e.scrollWidth && e.clientHeight >= e.scrollHeight))
        assert.ok(await p.getByRole('checkbox').evaluate(e =>
          e.offsetHeight >= 44 && e.offsetWidth >= 44))
      }
      assert.match(await text(), /move money for safety/)
      assert.ok(await button('Start sample term').isDisabled())
      await p.getByRole('checkbox').check()
      assert.ok(await button('Start sample term').isEnabled())
      await press('Edit choice')
      await press('Review choice')
      assert.ok(await button('Start sample term').isDisabled())
      await press('Edit choice')
      await press('Earn')
      await rate.fill('5')
      await press('Review choice')
      assert.match(await text(), /the rate is hypothetical/)
      assert.equal(await p.getByRole('checkbox').count(), 2)
      await p.getByRole('checkbox').first().check()
      assert.ok(await button('Start sample term').isDisabled())
      await press('Edit choice')
      await press('Save')
      await press('Review choice')
      await press('Confirm sample deposit')
      await press('Sample wallet', 'header')
      await press('Close', 'dialog[open]')
      await p.waitForTimeout(800)
      assert.match(await text(), /Sample action cancelled/)
      await show()
      assert.match(await text(), /100.00 available/)
      await press('Earn')
      for (const invalid of ['', '0', '-5', '101', '9'.repeat(300)]) {
        await amount.fill(invalid)
        await rate.fill('5')
        assert.ok(await button('Review choice').isDisabled())
      }
      await amount.fill('80')
      await days.fill('366')
      assert.ok(await button('Review choice').isDisabled())
      await days.fill('90')
      await rate.fill('-5')
      assert.match(await text(), /Possible loss/)
      await rate.fill('5')
      await press('Review choice')
      assert.ok(await button('Start sample term').isDisabled())
      await p.getByRole('checkbox').check()
      await press('Edit choice')
      await press('Review choice')
      assert.ok(await button('Start sample term').isDisabled())
      await cover()
      assert.doesNotMatch(await text(), /80\.986301|80\.00|5%/)
      assert.equal(
        await p.locator('.projection-line, .planner input').count(),
        0,
      )
      await show()
      await press('Earn')
      await amount.fill('80')
      await rate.fill('5')
      await press('Review choice')
      await p.getByRole('checkbox').press('Space')
      await button('Start sample term').evaluate((b) => {
        b.click()
        b.click()
      })
      assert.match(await text(), /wallet has 20.00/)
      assert.doesNotMatch(await text(), /80\.986301/)
      if (width <= 360) {
        await press('Menu', 'header')
        await press('Close menu', 'dialog[open]')
        assert.doesNotMatch(await text(), /80\.00|20\.00/)
      }
      await press('Sample wallet', 'header')
      await press('Switch to wallet B', 'dialog[open]')
      await chooseWallet()
      await press('Plan my savings')
      await show()
      assert.equal(await button('Skip to end of term').count(), 0)
      await press('Sample wallet', 'header')
      await press('Switch to wallet A', 'dialog[open]')
      await chooseWallet()
      await press('Plan my savings')
      await show()
      await press('Skip to end of term')
      await button('Move to savings').evaluate((b) => {
        b.click()
        b.click()
      })
      assert.match(await text(), /80\.00 available/)
      await p.locator('.pool-breakdown summary').press('Enter')
      assert.match(await p.locator('.savings-map').innerText(), /80\.000000/)
      await press('Ask to withdraw')
      await show()
      await press('Use all')
      assert.equal(await p.locator('#amount').inputValue(), '80.000000')
      await p.goBack()
      await show()
      await amount.fill('20')
      await press('Review choice')
      await press('Confirm sample deposit')
      await p.locator('.note').waitFor()
      await show()
      assert.match(await text(), /100\.000000/)
      await press('Ask to withdraw')
      await press('Use all')
      await press('Ask to withdraw')
      await press('Track my request')
      for (const action of [
        'Skip to round close',
        'Calculate the share',
        'Skip sample wait',
        'Get my result',
      ]) await press(action)
      await show()
      await press('Details')
      assert.match(await text(), /42\.411805/)
      assert.match(await text(), /57\.421875/)
      await press('Collect')
      await press('Collect')
      await p.locator('.note').waitFor()
      await press('See the transaction')
      assert.doesNotMatch(await text(), /Wallet to term|Term ended|Term to pool|80\.00/)
      await show()
      const entries = p.locator('.entry')
      for (const title of ['Wallet to term', 'Term ended', 'Term to pool']) {
        const row = entries.filter({ hasText: title })
        assert.equal(await row.count(), 1)
        assert.match(await row.innerText(), /80\.00/)
      }
      assert.equal(await entries.filter({ hasText: 'Collected in wallet' }).count(), 1)
      assert.doesNotMatch(await text(), /80\.986301/)
      await cover()
      assert.doesNotMatch(await text(), /Wallet to term|Term ended|Term to pool|80\.00/)
      assert.equal(
        await p.evaluate(() => localStorage.length + sessionStorage.length),
        0,
      )
      assert.equal(p.url(), 'http://localhost/savings')
      await p.reload()
      await show()
      assert.equal(await amount.inputValue(), '')
      assert.equal(await button('Try sample wallet').count(), 1)
      assert.deepEqual(errors, [])
    })
})
