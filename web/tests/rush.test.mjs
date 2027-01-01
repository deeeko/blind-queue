import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { change, historyTotals, initial, previewWithdrawal, start } from '../src/logic/pool.ts'
import { compareRound, collectionTrial, orders, scenarios } from '../src/logic/rush.ts'
import { advanceTerm, startTerm } from '../src/logic/savings-options.ts'
import { depositTerm } from '../src/logic/pool.ts'

test('all 24 arrival orders preserve the sample share and reconcile every allocation', () => {
  assert.equal(new Set(orders.map(row => row.join())).size, 24)
  const gaps = {}
  for (const [i, order] of orders.entries()) {
    assert.deepEqual([...order].sort(), [0, 1, 2, 3])
    for (const available of scenarios) {
      const r = compareRound(i, available)
      const expected = available === 0n ? 0n : available === 300000000n ? 109n : 256n
      assert.equal(r.share, expected)
      assert.equal(r.commonGap, 0)
      let left = available
      for (const p of r.people) {
        assert.equal(p.first, p.request < left ? p.request : left)
        left -= p.first
        assert.equal(p.gross, p.request * expected / 256n)
        assert.equal(p.request, p.net + p.fee + p.returned)
      }
      if (expected === 109n) {
        gaps[r.firstGap] = (gaps[r.firstGap] ?? 0) + 1
        assert.equal(r.unallocated, 1953125n)
        assert.equal(r.amara.net, 42411805n)
      } else assert.equal(r.firstGap, 0)
    }
  }
  assert.deepEqual(gaps, { 60: 6, 80: 6, 100: 12 })
  assert.throws(() => compareRound(24, 0n))
  assert.throws(() => compareRound(0, -1n))
})

test('vault deposits add cash once, including a term moved after maturity', () => {
  let pool = initial(false, 'vault')
  const opening = pool.liquidity
  pool = change(pool, 'deposit', start / 2n)
  pool = startTerm(pool, 'Lock', start / 2n, 90, false)
  assert.equal(pool.liquidity, opening + start / 2n)
  assert.equal(depositTerm(pool), pool)
  pool = depositTerm(advanceTerm(pool))
  assert.equal(pool.liquidity, 1000000000n)
  assert.equal(depositTerm(pool), pool)
  assert.equal(previewWithdrawal(pool, start).share, 256n)
  for (const action of ['ask','close','compute','wait','settle','collect']) {
    pool = change(pool, action, start, 1)
    assert.ok(historyTotals(pool).balanced)
  }
  assert.equal(pool.wallet, 99609375n)
  assert.equal(pool.balance, 0n)
  assert.equal(change(pool, 'collect'), pool)
  assert.equal(change(pool, 'deposit', pool.wallet).liquidity, pool.liquidity + pool.wallet)
})

test('each demo receipt agrees with the saver ledger and a second collection pays zero', () => {
  for (const cash of scenarios) {
    const { amara } = compareRound(0, cash)
    assert.deepEqual(collectionTrial(cash), {
      earlyBlocked: true, first: amara.net, second: 0n,
      due: amara.net, remaining: 0n, savings: amara.returned,
    })
  }
})

test('phone comparison stays together and carries the selected pool through consent and settlement', async t => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const p = await browser.newPage({ viewport: {width:390,height:844}, reducedMotion:'reduce' })
  p.setDefaultTimeout(15000)
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.route('**/*', route => {
    const {origin,pathname} = new URL(route.request().url())
    if (origin !== 'http://localhost' || !/^\/(demo|assets\/[\w.-]+)$/.test(pathname)) {
      errors.push(pathname)
      return route.abort()
    }
    return route.fulfill({path:'dist/site' + (pathname === '/demo' ? '/dashboard.html' : pathname)})
  })
  const button = (name, root = 'main') => p.locator(root).getByRole('button',{name,exact:true})
  const press = (name, root) => button(name, root).press('Enter')
  const pair = () => p.locator('.rush-pair b').allTextContents()
  for (const pool of ['Savings vault', 'No cash']) {
    await p.goto('http://localhost/demo')
    await press('Start the rush')
    await button('Run it again').waitFor()
    await p.evaluate(() => document.fonts.ready)
    assert.deepEqual(await pair(), ['0.00','42.57'])
    await press('Reverse order')
    assert.deepEqual(await pair(), ['100.00','42.57'])
    await p.getByText('Who can see Amara’s receipt?').click()
    const viewer = p.locator('.visibility')
    assert.doesNotMatch(await viewer.innerText(), /42\.411805/)
    await press('Amara')
    assert.match(await viewer.innerText(), /42\.411805/)
    await press('Public observer')
    assert.equal(await viewer.getByText('42.411805').count(),0)
    await p.getByText('All four savers and the calculation').click()
    for (const width of [320,360,390,430,768,1280]) {
      await p.setViewportSize({width,height:844})
      const result = await p.locator('.rush-pair').evaluate(el=>({
        bottom: el.getBoundingClientRect().bottom + scrollY,
        overflow: document.documentElement.scrollWidth - innerWidth,
      }))
      assert.equal(result.overflow,0)
      assert.ok(result.bottom <= 844, 'Both results fit at ' + width)
    }
    await p.setViewportSize({width:390,height:844})
    await press(pool)
    const full = pool === 'Savings vault'
    assert.deepEqual(await pair(), full ? ['100.00','100.00'] : ['0.00','0.00'])
    await press('Collect twice')
    assert.match(await p.locator('.rush-checks').innerText(),full ? /99\.609375/ : /Nothing due/)
    await press('Try the saver journey')
    await p.getByRole('checkbox').check()
    await press('Agree and continue','dialog')
    assert.equal(await button(pool,'dialog').getAttribute('aria-pressed'),'true')
    await press('Use sample wallet','dialog')
    assert.ok((await p.locator('.sample').first().innerText()).includes(pool))
    for (const action of ['Show my numbers','Use all','Deposit']) await press(action)
    await p.locator('.note').waitFor()
    for (const action of ['Ask to withdraw','Show my numbers','Use all','Ask to withdraw',
      'Track my request','Skip to round close','Calculate the share','Skip sample wait',
      'Get my result','Show my numbers','Details']) await press(action)
    assert.match(await p.locator('.receipt').innerText(),full ? /99\.609375/ : /Returned to the pool\s+100\.000000/)
    await press('Check my result')
    assert.match(await p.locator('main').innerText(), /sample arithmetic matches/)
    if (full) {
      await press('Collect')
      await press('Collect')
      await p.locator('.note').waitFor()
      await press('Show my numbers')
      assert.match(await p.locator('main').innerText(),/99\.60 collected/)
    } else assert.equal(await button('Collect').count(),0)
  }
  assert.deepEqual(errors,[])
})
