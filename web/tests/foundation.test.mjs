import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { parseAmount, formatAmount } from '../src/amount.ts'
import { readFile } from 'node:fs/promises'

const fixture = JSON.parse(
  await readFile('../contracts-reference/results/worked-example.json', 'utf8'),
)

test('six decimals are preserved and display never rounds up', () => {
  for (const input of [
    '',
    '0',
    '0.000000',
    '-1',
    '+100',
    '100 USD',
    '0.0000001',
    '1e9',
    '9'.repeat(10000),
    '1,00',
    '1.2.3',
  ]) {
    assert.equal(parseAmount(input), null)
  }
  assert.equal(parseAmount('0.000001'), 1n)
  assert.equal(parseAmount('100.1'), 100100000n)
  assert.equal(formatAmount(999999n), '0.99')
  const { rows } = fixture
  for (const row of rows)
    for (const key of ['net', 'request', 'left']) {
      assert.equal(
        parseAmount(formatAmount(BigInt(row[key]), true)),
        BigInt(row[key]),
      )
    }
  assert.equal(formatAmount(BigInt(rows[0].net)), '42.41')
})

test('production app, isolated browser', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  for (const width of [360, 1280]) {
    await t.test('dashboard at ' + width, async (t) => {
      const page = await browser.newPage({
        viewport: { width, height: 800 },
        reducedMotion: 'reduce',
      })
      t.after(() => page.close())
      page.setDefaultTimeout(4000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url())
        if (
          url.origin !== 'http://localhost' ||
          !/^\/(?:components|assets\/[\w.-]+)?$/.test(url.pathname)
        ) {
          errors.push('Unexpected resource ' + url.pathname)
          return route.abort()
        }
        return route.fulfill({
          path:
            'dist' +
            (url.pathname.startsWith('/assets/')
              ? url.pathname
              : '/index.html'),
        })
      })
      const open = async (path) => {
        await page.goto('http://localhost' + path)
        await page.locator('h1').waitFor()
        await page.evaluate(() => document.fonts.ready)
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
          0,
        )
      }
      const button = (name) => page.getByRole('button', { name, exact: true })
      const press = async (name) => button(name).press('Enter')
      const text = () => page.locator('body').innerText()
      const input = page.locator('input')
      await open('/')
      assert.match(await text(), /Example with sample numbers/)
      assert.doesNotMatch(await text(), /100\.00/)
      if (width === 360) {
        await press('Menu')
        await page.keyboard.press('Escape')
        assert.equal(
          await button('Menu').getAttribute('aria-expanded'),
          'false',
        )
      }
      await press('Show my numbers')
      assert.match(await text(), /100\.00/)
      await press('Details')
      assert.match(await text(), /100\.000000/)
      await page.locator('.actions .secondary').press('Enter')
      await input.press('Enter')
      assert.equal(await input.getAttribute('aria-invalid'), 'true')
      for (const v of [
        '0',
        'not money',
        '-1',
        '9'.repeat(300),
        '101',
        '1.1234567',
      ]) {
        await input.fill(v)
        assert.equal(
          await page.locator('form button[type=submit]').isDisabled(),
          true,
        )
      }
      await press('Use all')
      assert.equal(await input.inputValue(), '100.000000')
      await input.fill('5')
      await page.locator('form button[type=submit]').dblclick()
      await page.getByText('Deposited.', { exact: false }).waitFor()
      assert.doesNotMatch(await text(), /105\.00/)
      await press('Show my numbers')
      assert.match(await text(), /105\.00/)
      await page.locator('.actions .primary').press('Enter')
      await input.fill('800')
      assert.match(await text(), /We will ask for all/)
      await input.press('Enter')
      const warning = page.locator('.notice')
      await warning.getByText('You asked for more than you have').waitFor()
      assert.match(await warning.innerText(), /105\.000000/)
      assert.equal(
        await warning
          .getByRole('button', { name: 'Request full balance' })
          .isEnabled(),
        true,
      )
      assert.equal(
        await warning.getByRole('button', { name: 'Edit amount' }).isEnabled(),
        true,
      )
      await warning.getByRole('button', { name: 'Cancel', exact: true }).click()
      await page.waitForTimeout(800)
      await press('Show my numbers')
      assert.match(await text(), /105\.00/)
      await page.locator('.actions .primary').press('Enter')
      await press('Use all')
      await input.press('Enter')
      await page.locator('.note').waitFor()
      assert.doesNotMatch(await text(), /105\.00/)
      await press('Show my numbers')
      assert.match(await page.locator('.totals').innerText(), /105\.00/)
      assert.match(await text(), /4 people have asked/)
      assert.equal(
        await page.evaluate(() => localStorage.length + sessionStorage.length),
        0,
      )
      await page.reload()
      assert.doesNotMatch(await text(), /105\.00|100\.00/)
      await open('/components?state=error')
      await press('Try again')
      assert.equal(await page.locator('.account').count(), 1)
      for (const [key, msg] of [
        ['empty', 'no money'],
        ['success', 'Deposited'],
        ['loading', 'Loading'],
      ]) {
        await open('/components?state=' + key)
        assert.ok((await text()).includes(msg))
        assert.equal(await page.locator('.review .status').count(), 5)
      }
      assert.deepEqual(errors, [])
    })
  }
})
