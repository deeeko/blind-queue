import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

test('local draft edits leave no activity until one combined request', async t => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  for (const width of [360,1280]) {
    const page = await browser.newPage({viewport:{width,height:820},reducedMotion:'reduce'})
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin !== 'http://localhost' || !/^\/(request|assets\/[\w.-]+)$/.test(url.pathname)) {
        errors.push(url.origin)
        return route.abort()
      }
      return route.fulfill({path: url.pathname === '/request' ? 'dist/index.html' : 'dist'+url.pathname})
    })
    await page.goto('http://localhost/request?state=success')
    const main=page.locator('main')
    const button=name=>main.getByRole('button',{name,exact:true})
    const press=name=>button(name).press('Enter')
    const input=page.locator('#amount')
    const add=async amount=>{await input.fill(amount);await press('Add to draft')}
    await press('Show my numbers')
    await add('20')
    await add('30')
    await press('Remove part 1')
    await input.fill('71')
    assert.ok(await button('Add to draft').isDisabled())
    assert.ok(await button('Submit one sample request').isDisabled())
    await press('Discard draft')
    await add('10')
    await press('Hide my numbers')
    assert.equal(await main.locator('.local-plan').count(),0)
    await press('Show my numbers')
    assert.equal(await input.inputValue(),'')
    await add('10')
    await add('30')
    assert.match(await main.innerText(),/Draft total · 40\.000000/)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0)
    assert.equal(page.url(),'http://localhost/request?state=success')
    await press('Submit one sample request')
    await page.locator('.note').waitFor()
    await press('Show my numbers')
    assert.match(await main.locator('.totals').innerText(),/40\.00/)
    assert.equal(await main.getByText('Set aside for withdrawal',{exact:false}).count(),1)
    assert.deepEqual(errors,[])
    await page.close()
  }
})
