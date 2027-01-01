import {test} from 'node:test'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {reserveAmount,checkReserve,maximumUnits,afterFee,emergencyFund,plannedDeposit} from '../src/logic/reserve.ts'
import {isEmergency} from '../src/logic/savings.ts'

test('reserve inputs reject malformed, fractional dust and oversized amounts',()=>{
  for(const value of ['','-1','+2','1e7',' 2','0.0000001','1.','18446744073709.551616','9'.repeat(5000)])
    assert.equal(reserveAmount(value),null)
  assert.equal(reserveAmount('18446744073709.551615'),maximumUnits)
  assert.equal(reserveAmount('0'),0n)
  assert.throws(()=>checkReserve(1n,0n,0n,0n,0n))
})
test('reserve headroom matches encrypted boundary, existing deficit and shock scenarios',()=>{
  const m=1000000n
  const values=[2000n*m,900n*m,500n*m,600n*m]
  assert.equal(checkReserve(...values,0n).margin,0n)
  assert.equal(checkReserve(...values,1n).fits,false)
  assert.equal(checkReserve(...values,1n).baseFits,true)
  assert.equal(checkReserve(...values,1n).maximum,900n*m-1n)
  assert.equal(checkReserve(0n,1n,maximumUnits,maximumUnits,maximumUnits).uncovered,3n*maximumUnits)
  for(let i=0n;i<2000n;i++){
    const result=checkReserve(i,1n+i%93n,i%543n,i%101n,i%211n)
    assert.equal(result.fits,result.maximum>=1n+i%93n)
    assert.equal(result.fits,(1n+i%93n)+i%543n+i%101n+i%211n<=i)
  }
})
test('an emergency goal counts toward the reserve and saving into it is never refused for using it up',()=>{
  const m=1000000n
  // 600 in the wallet, a reserve of 500 and nothing saved yet.
  assert.equal(checkReserve(600n*m,500n*m,500n*m,0n,0n).fits,false)
  const into=checkReserve(600n*m,500n*m,500n*m,0n,0n,0n,true)
  assert.deepEqual([into.fits,into.maximum,into.missing],[true,600n*m,0n])
  // Getting the money back costs 1/256, so a reserve equal to everything is just out of reach.
  assert.equal(checkReserve(1000n*m,360n*m,1000n*m,0n,0n,0n,true).missing,1406250n)
  // Bills still come first, and a reserve that is not reached yet is reported.
  const bills=checkReserve(600n*m,500n*m,500n*m,150n*m,0n,0n,true)
  assert.deepEqual([bills.fits,bills.margin,bills.missing],[false,-50n*m,51953125n])
  // What the emergency goal already holds does not have to stay in the wallet as well.
  assert.equal(checkReserve(600n*m,500n*m,500n*m,0n,0n,300n*m).maximum,398828125n)
  assert.equal(checkReserve(600n*m,500n*m,500n*m,0n,0n,900n*m).maximum,600n*m)
  assert.equal(checkReserve(600n*m,700n*m,500n*m,650n*m,0n,900n*m).uncovered,50n*m)
  assert.throws(()=>checkReserve(1n,1n,0n,0n,0n,-1n))
  for(let i=0n;i<3000n;i++){
    const [free,ask,reserve,due,shock,fund]=[i%701n,1n+i%93n,i%543n,i%101n,i%67n,i%389n]
    for(const building of [false,true]){
      const r=checkReserve(free,ask,reserve,due,shock,fund,building)
      const wallet=free-ask-due-shock, held=afterFee(fund), emergency=wallet+afterFee(fund+(building?ask:0n))
      // A fit never leaves a bill unpaid. Outside the emergency goal it never leaves the reserve short either.
      assert.equal(r.fits,wallet>=0n && (building || wallet+(held<reserve?held:reserve)>=reserve))
      if(building)assert.equal(r.missing,emergency<reserve?reserve-emergency:0n)
      assert.equal(r.fits,ask<=r.maximum)
    }
  }
  for(const name of ['Emergency fund',' emergency ','EMERGENCY savings'])assert.ok(isEmergency(name))
  for(const name of ['','Laptop','My emergency'])assert.equal(isEmergency(name),false)
})
test('locked emergency money is left out and a planned deposit stays within the goal and the limit',()=>{
  const held=[{id:'a',flexible:5n,locked:90n},{id:'b',flexible:7n,locked:0n},{id:'c',flexible:11n,locked:0n}]
  assert.equal(emergencyFund(['a','b',undefined],held),12n)
  assert.equal(emergencyFund([],held),0n)
  assert.equal(plannedDeposit(50n,400n,1000n),50n)
  assert.equal(plannedDeposit(50n,40n,1000n),40n)
  assert.equal(plannedDeposit(1500n,1500n,1000n),1000n)
  assert.equal(plannedDeposit(1500n,1500n),1500n)
  assert.equal(plannedDeposit(50n,0n,1000n),0n)
})
test('savings reserve preview is local, keyboard accessible and cleared on concealment',async t=>{
  const browser=await chromium.launch({channel:'chrome'})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:320,height:800},reducedMotion:'reduce'})
  const external=[]
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!=='https://review.invalid'){external.push(url.origin);return r.abort()}
    return r.fulfill({path:'dist/site'+(url.pathname.startsWith('/assets/')?url.pathname:'/dashboard.html')})
  })
  await page.goto('https://review.invalid/savings')
  const open=()=>page.locator('.reserve-check summary').press('Enter')
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await open()
  await click('Try sample numbers')
  await page.getByText('Fits your reserve').waitFor()
  await page.getByLabel('Unexpected expense').fill('0.000001')
  await page.getByText('The unexpected expense puts you over').waitFor()
  await click('Use limit in preview')
  assert.equal(await page.getByLabel('Proposed contribution').inputValue(),'899.999999')
  await page.getByLabel('Upcoming bills').fill('1900')
  await page.getByText(/Even without this contribution/).waitFor()
  assert.equal(await page.getByText('Use limit in preview').count(),0)
  await page.getByLabel('Emergency reserve').fill('1e9')
  assert.equal(await page.getByText('Contribution limit').count(),0)
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:860})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  await open()
  await page.waitForFunction(()=>document.querySelector('.reserve-fields input').value==='')
  await open()
  await click('Try sample numbers')
  await click('Hide plan')
  assert.equal(await page.locator('.reserve-fields').count(),0)
  await click('Show plan')
  await open()
  assert.equal(await page.getByLabel('Available funds').inputValue(),'')
  assert.deepEqual(external,[])
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0)
})
