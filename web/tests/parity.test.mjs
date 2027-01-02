import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { formatAmount, parseAmount } from '../src/logic/amount.ts'
import { calculate, cash, change, initial, start, example } from '../src/logic/pool.ts'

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
  // What a stranger sees: the same address twice, and no readable amount or goal name on the Blintra side.
  const [ordinary, goal] = await page.locator('.two-views .saving-example').allInnerTexts()
  assert.match(ordinary, /1,250\.00/)
  assert.equal(ordinary.match(/0x4f2a…81bc/g)?.length, 1)
  assert.equal(goal.match(/0x4f2a…81bc/g)?.length, 1)
  assert.doesNotMatch(goal, /\d[.,]\d|laptop|rent/i)
  // The proof links lead to the vault the app really uses.
  const { vault } = JSON.parse(readFileSync('src/deployment.json', 'utf8'))
  const links = await page.locator('#proof a').evaluateAll(all => all.map(a => a.getAttribute('href')))
  for (const link of ['/demo', 'https://github.com/deeeko/blintra', 'https://testnet.bscscan.com/address/' + vault,
    'https://repo.sourcify.dev/97/' + vault]) assert.ok(links.includes(link), 'Missing ' + link)
  assert.match(await page.locator('#proof').innerText(), /Not yet independently audited/)
  await page.getByRole('button',{name:'50 a week'}).click()
  assert.equal(await page.locator('#pace-total').innerText(),'200.00')
  assert.equal(await page.locator('#pace-left').innerText(),'400.00')
  await page.locator('#compare summary').click()
  const saved = 100_000000n
  const other = 400_000000n
  const request = 40_000000n
  const [payout] = calculate(saved, [request]).results
  assert.equal(payout.net, 39_843750n)
  assert.equal(payout.fee, 156250n)
  const total = async () => parseAmount(await page.locator('#saved-total').innerText())
  const amounts = () => page.locator('#saved-split dd').allTextContents()
  const exact = (...values) => values.map((v) => formatAmount(v, true))
  assert.equal(await total(), saved)
  await page.locator('.saving-switch').getByText('Requested').click()
  assert.equal(await total(), saved - request)
  assert.deepEqual(await amounts(), exact(other, request))
  await page.locator('.saving-switch').getByText('Settled').click()
  assert.equal(await total(), saved - payout.gross)
  assert.deepEqual(await amounts(), exact(other, payout.net, payout.fee))
  assert.equal(await total() + payout.net + payout.fee, saved)
  await page.locator('.saving-switch').getByText('Saved', { exact: true }).click()
  assert.equal(await total(), saved)
})

test('reference settlement matches every six-decimal contract allocation including Chen', () => {
  const { results } = calculate(cash, example.rows.map(row => BigInt(row.request)))
  assert.ok(example.rows.some(row => row.name === 'Chen'))
  example.rows.forEach((row, i) => {
    const actual = results[i]
    assert.equal(actual.gross, BigInt(row.gross))
    assert.equal(actual.net, BigInt(row.net))
    assert.equal(actual.fee, BigInt(row.fee))
    assert.equal(actual.returned, BigInt(row.request) - BigInt(row.gross))
    const retained = row.name === 'Chen' ? 100_000000n : 0n
    assert.equal(retained + actual.returned, BigInt(row.left))
  })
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
