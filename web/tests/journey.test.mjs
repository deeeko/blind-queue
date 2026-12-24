import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import {
  initial,
  calculate,
  change,
  start,
  cash,
  scenario,
} from '../src/pool.ts'
import example from '../../contracts-reference/results/worked-example.json' with { type: 'json' }

test('reference round reproduces all four payouts and remaining balances', () => {
  const { share, results } = calculate(
    cash,
    example.rows.map((row) => BigInt(row.request)),
  )
  assert.equal(share, BigInt(example.j))
  const balances = [100n, 60n, 140n, 500n]
  results.forEach((result, i) => {
    for (const key of ['gross', 'net', 'fee', 'request'])
      assert.equal(result[key], BigInt(example.rows[i][key]))
    assert.equal(
      balances[i] * 1000000n - result.gross,
      BigInt(example.rows[i].left),
    )
  })
  assert.equal(calculate(0n, [start]).results[0].returned, start)
  assert.equal(calculate(start, [start]).share, 256n)
})
test('wallet cannot collect before settlement or collect twice', () => {
  let s = initial()
  for (const a of ['deposit', 'ask', 'close', 'compute', 'wait']) {
    s = change(s, a, start, 1)
    assert.equal(change(s, 'collect'), s)
    assert.equal(s.rounds[0].settled, undefined)
  }
  s = change(s, 'settle', 0n, 1)
  assert.equal(change(s, 'settle', 0n, 1), s)
  assert.equal(s.owed, 42411805n)
  assert.equal(s.balance, 57421875n)
  s = change(s, 'collect', 0n, 1)
  assert.equal(s.wallet, 42411805n)
  assert.equal(change(s, 'collect'), s)
  assert.equal(s.wallet + s.balance + 166320n, start)
})
test('repeat requests, second round, a cancelled round and zero cash', () => {
  let s = initial(true)
  s = change(s, 'ask', 1n)
  s = change(s, 'ask', start)
  assert.equal(s.rounds[0].asked, start)
  assert.equal(s.balance, 0n)
  s = change(change(s, 'close'), 'compute')
  s = change(s, 'deposit', start)
  s = change(s, 'ask', start)
  assert.equal(s.rounds[1].asked, start)
  for (const a of ['wait', 'settle']) s = change(s, a, 0n, 1)
  assert.equal(s.owed, 42411805n)
  for (const a of ['close', 'compute', 'wait', 'settle'])
    s = change(s, a, 0n, 2)
  assert.ok(s.owed > 42411805n)
  const owing = s.owed
  s = change(s, 'collect')
  assert.equal(s.wallet, owing)
  assert.ok(s.rounds.slice(0, 2).every((r) => r.collected))
  assert.equal(change(scenario('cancelled', true), 'settle').balance, start)
  assert.equal(scenario('nothing-paid', true).balance, start)
})
test('offline sample wallet through collection and comparison', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  for (const width of [360, 1280]) {
    await t.test('saver at ' + width, async (t) => {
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
      await p.goto('http://localhost/app')
      const press = async (name, scope = 'main') => {
        await p
          .locator(scope)
          .getByRole('button', { name, exact: true })
          .press('Enter')
        assert.equal(
          await p.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
          0,
        )
      }
      const body = () => p.locator('body').innerText()
      if (width === 1280) {
        await press('Collapse sidebar', 'header')
        await press('Expand sidebar', 'header')
      }
      await press('Connect wallet', 'header')
      const accept = p.getByRole('button', { name: 'Agree and continue' })
      assert.equal(await accept.isDisabled(), true)
      await p.getByText('See a sample withdrawal').click()
      for (const amt of ['42.411805', '57.421875', '0.166320'])
        assert.match(
          await p.locator('dialog[open]').innerText(),
          new RegExp(amt.replace('.', '[.]')),
        )
      await p.getByRole('checkbox').press('Space')
      assert.equal(await accept.isEnabled(), true)
      await press('Decline', 'dialog')
      assert.equal(await p.locator('dialog[open]').count(), 0)
      await press('Connect wallet', 'header')
      assert.equal(await accept.isDisabled(), true)
      await p.getByRole('checkbox').press('Space')
      await accept.press('Enter')
      await press('Use sample wallet', 'dialog')
      await press('Deposit')
      await p.goBack()
      await p.getByRole('heading', { name: 'Dashboard' }).waitFor()
      await p.goForward()
      await p.getByRole('heading', { name: 'Deposit' }).waitFor()
      await press('Show my numbers')
      await press('Use all')
      await press('Deposit')
      await p.locator('.note').waitFor()
      await press('Ask to withdraw')
      await press('Show my numbers')
      await press('Use all')
      await press('Ask to withdraw')
      await press('Track my request')
      for (const action of [
        'Skip to round close',
        'Calculate the share',
        'Skip sample wait',
        'Get my result',
      ]) {
        assert.doesNotMatch(await body(), /42\.41|57\.42/)
        await press(action)
      }
      await press('Show my numbers')
      assert.match(await body(), /42\.41 is ready/)
      await press('Details')
      for (const amt of ['42.411805', '57.421875', '0.166320'])
        assert.ok((await body()).includes(amt))
      await press('Collect')
      await press('Collect')
      await p.locator('.note').waitFor()
      assert.doesNotMatch(await body(), /42\.41/)
      const remaining = p.getByRole('button', { name: 'Request remaining balance' })
      assert.ok(
        await remaining.evaluate((button) =>
          button.scrollWidth <= button.clientWidth &&
          button.scrollHeight <= button.clientHeight &&
          button.offsetWidth >= 44 &&
          button.offsetHeight >= 44,
        ),
        'The remaining balance label must fit inside its button',
      )
      await press('Show my numbers')
      assert.match(await body(), /42\.41 collected/)
      assert.equal(
        await p
          .getByRole('button', { name: 'Request remaining balance' })
          .count(),
        1,
      )
      await press('See the transaction')
      assert.match(await body(), /Collected in wallet/)
      await press('Hide my numbers')
      assert.doesNotMatch(await body(), /42\.41/)
      await press('Sample wallet', 'header')
      await press('Disconnect and reset', 'dialog')
      await press('Watch the demo')
      await press('Start the rush')
      await p.getByText('Run it again').waitFor()
      assert.match(await body(), /60 points/)
      assert.match(await body(), /0 points/)
      await press('Collect twice')
      assert.match(await body(), /already worked out/)
      await press('Run it again')
      assert.doesNotMatch(await body(), /already worked out/)
      assert.deepEqual(errors, [])
    })
  }
})
