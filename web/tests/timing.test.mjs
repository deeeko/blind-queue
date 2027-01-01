import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { change, initial, advanceRounds, historyTotals, countdown } from '../src/logic/pool.ts'

const fifty = 50_000_000n
function request(mode, auto = true) {
  const p = change(change(initial(false, mode), 'deposit', fifty), 'ask', fifty, 1, 0)
  p.rounds[0].autoCollect = auto
  return p
}

test('five minute cutoff, seven minute check, no early credit or repeated payout', () => {
  const p = request('vault')
  assert.equal(countdown(p.rounds[0], 0), 'Next round in 5:00')
  assert.equal(advanceRounds(p, 299999), p)
  const closed = advanceRounds(p, 300000)
  assert.equal(closed.rounds[1].phase, 'Open')
  assert.equal(countdown(closed.rounds[0], 300000), 'Checking ends in 7:00')
  assert.equal(advanceRounds(closed, 719999).wallet, fifty)
  const paid = advanceRounds(closed, 720000)
  assert.equal(paid.wallet, 99_804_688n)
  assert.equal(paid.owed, 0n)
  assert.equal(paid.balance, 0n)
  assert.equal(advanceRounds(paid, 9999999), paid)
  assert.equal(change(paid, 'collect'), paid)
  assert.deepEqual(advanceRounds(p, 900000), paid)
  assert.ok(historyTotals(paid).balanced)
})

test('adding a request cannot extend the window or join after cutoff', () => {
  const p = change(initial(false, 'vault'), 'deposit', fifty)
  const first = change(p, 'ask', 1n, 1, 0)
  const second = change(first, 'ask', 1n, 1, 299999)
  assert.equal(second.rounds[0].deadline, 300000)
  assert.equal(change(second, 'ask', 1n, 1, 300000), second)
})

test('two rounds of 50 explain partial and zero payouts and never resubmit automatically', () => {
  for (const mode of ['loan','delayed']) {
    const first = advanceRounds(request(mode), 720000)
    const partial = mode === 'loan'
    assert.equal(first.wallet, fifty + (partial ? 22_956_849n : 0n))
    assert.equal(first.balance, partial ? 26_953_125n : fifty)
    assert.equal(first.rounds[1].asked, 0n)
    const again = change(first, 'ask', first.balance, 2, 720000)
    const second = advanceRounds(again, 1440000)
    assert.equal(second.owed, partial ? 1_468_242n : 0n)
    assert.equal(second.wallet, first.wallet)
    assert.equal(second.balance, partial ? 25_479_126n : fifty)
    assert.ok(historyTotals(second).balanced)
  }
})

test('a new automatic instruction cannot sweep an earlier manual payout', () => {
  const first = advanceRounds(request('loan', false), 720000)
  const next = change(first, 'ask', first.balance, 2, 720000)
  next.rounds[1].autoCollect = true
  const ready = advanceRounds(next, 1440000)
  assert.equal(ready.wallet, fifty)
  assert.equal(ready.owed, 24_425_091n)
  assert.ok(historyTotals(change(ready, 'collect')).balanced)
})

test('500 deposits and requests conserve balances and cannot use set-aside money twice', () => {
  let pool = initial(false, 'vault')
  for (let i = 0; i < 500; i++) {
    pool = change(pool, 'deposit', 200_000n)
    pool = change(pool, 'ask', 100_000n, 1, i)
    assert.ok(historyTotals(pool).balanced)
  }
  assert.equal(pool.wallet, 0n)
  assert.equal(pool.balance, fifty)
  assert.equal(pool.rounds[0].asked, fifty)
  assert.equal(change(pool, 'deposit', 1n), pool)
  const capped = change(pool, 'ask', 10n ** 40n, 1, 500)
  assert.equal(capped.rounds[0].asked, fifty * 2n)
  assert.equal(change(capped, 'ask', 1n, 1, 501), capped)
  const paid = change(advanceRounds(capped, 720000), 'collect')
  assert.equal(paid.wallet, 99_609_375n)
  assert.ok(historyTotals(paid).balanced)
})

test('overlapping rounds produce identical balances on a sleeping and an active tab', () => {
  const cooling = advanceRounds(request('loan',false), 300000)
  const deposit = change(cooling, 'deposit', 1_000_000n)
  const pending = change(deposit, 'ask', 1_000_000n, 2, 300001)
  const closed = advanceRounds(pending,600001)
  const first = advanceRounds(closed,720000)
  const both = advanceRounds(first,1020001)
  assert.equal(closed.rounds[1].reserved, deposit.liquidity)
  assert.deepEqual(advanceRounds(pending,1020001), both)
  assert.ok(historyTotals(both).balanced)
  const paid = change(both,'collect')
  assert.equal(paid.wallet, both.wallet + both.owed)
  assert.equal(change(paid,'collect'), paid)
})

test('mobile flick settles, reduced motion stays still and 50 credits the dashboard automatically', async t => {
  const b = await chromium.launch({channel:'chrome'})
  t.after(() => b.close())
  const p = await b.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'no-preference'})
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.route('**/*', route => {
    const u = new URL(route.request().url())
    if (u.origin !== 'http://localhost') return route.abort()
    const file = u.pathname === '/' ? '/index.html' : u.pathname === '/app' ? '/dashboard.html' : u.pathname
    return route.fulfill({path:'dist/site' + file})
  })
  await p.goto('http://localhost/')
  await p.waitForTimeout(2100)
  const v = p.locator('.hero .vaults')
  const client = await p.context().newCDPSession(p)
  const touch = (type,x,y) => client.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]})
  const lean = () => v.evaluate(el => Number(el.style.getPropertyValue('--lean-x')))
  for(const reduced of [false,true]){
    if(reduced) await p.emulateMedia({reducedMotion:'reduce'})
    await touch('touchStart',150,590)
    await touch('touchMove',240,590)
    await p.waitForTimeout(120)
    assert.equal(await lean(), reduced ? 0 : .7)
    await touch('touchEnd')
    await p.waitForTimeout(400)
    assert.equal(await lean(), 0)
  }
  await touch('touchStart',150,590)
  await touch('touchMove',150,400)
  await touch('touchEnd')
  await p.waitForTimeout(400)
  assert.ok(await p.evaluate(() => scrollY > 0))
  await p.clock.install()
  await p.goto('http://localhost/app')
  const press = name => p.getByRole('button',{name,exact:true}).first().click()
  await press('Try sample wallet')
  await p.getByRole('checkbox').check()
  await press('Agree and continue')
  await press('Savings vault')
  await press('Use sample wallet')
  const action = name => p.locator('main').getByRole('button',{name,exact:true}).click()
  for(const step of ['Deposit','Ask to withdraw']){
    await action(step)
    await action('Show my numbers')
    await p.locator('#amount').fill('50')
    const submit = p.locator('main').getByRole('button',{name:step,exact:true})
    if (step === 'Deposit') {
      await submit.click()
      await action('Cancel')
      await action('Show my numbers')
      assert.match(await p.locator('.totals').innerText(), /100\.00/)
      await action('Hide my numbers')
      await action('Deposit')
      await action('Show my numbers')
      await p.locator('#amount').fill('50')
    }
    await submit.evaluate(button => {
      for (let i=0; i<20; i++) button.click()
    })
    await p.locator('.note').waitFor()
  }
  await p.getByRole('checkbox',{name:/Auto-collect round 1/}).check()
  await p.clock.fastForward(301000)
  await p.getByText(/Checking ends in/).waitFor()
  await p.clock.fastForward(420000)
  await p.getByText(/Credited to wallet/).waitFor()
  await action('Show my numbers')
  await action('Details')
  assert.match(await p.locator('.totals').innerText(),/99\.804688/)
  await p.getByText(/Credited to wallet/).click()
  await p.getByText('Payout collected',{exact:true}).waitFor()
  await p.goto('http://localhost/app')
  await press('Try sample wallet')
  await p.getByRole('checkbox').check()
  await press('Agree and continue')
  await press('No cash')
  await press('Use sample wallet')
  await action('Deposit')
  await action('Show my numbers')
  await p.locator('#amount').fill('50')
  await action('Deposit')
  await p.locator('.note').waitFor()
  for (const id of [1,2]) {
    await action('Ask to withdraw')
    await action('Show my numbers')
    await action('Use all')
    await action('Ask to withdraw')
    await p.getByText('Track my request').waitFor()
    await p.clock.fastForward(721000)
    await p.getByText('Round ' + id + ' · Returned to savings').click()
    await p.getByText(/No cash was available at close/).waitFor()
    await action('Show my numbers')
    assert.match(await p.locator('.receipt').innerText(), /Returned to the pool\s+50\.00/)
    await action('Back to dashboard')
    assert.match(await p.locator('.balance .amount').innerText(), /50\.00/)
    assert.match(await p.locator('.totals').innerText(), /Wallet balance\s+50\.00/)
    await action('Hide my numbers')
  }
  assert.deepEqual(errors, [])
})
