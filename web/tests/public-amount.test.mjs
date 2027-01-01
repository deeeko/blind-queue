import {test} from 'node:test'
import assert from 'node:assert/strict'
import {above,nearlyAll,roundUp,roundParts,shownAmount} from '../src/logic/public-amount.ts'

const m=1_000_000n
test('a deposit is covered by a round public amount, or by the whole balance when no full hundred hides it',()=>{
  for(const [needed,available,shown] of [
    [20n*m,1000n*m,100n*m],[1n,1000n*m,100n*m],[100n*m,1000n*m,100n*m],[100n*m+1n,1000n*m,500n*m],
    [250_500_000n,1000n*m,500n*m],[501n*m,1000n*m,1000n*m],[1000n*m,1000n*m,1000n*m],[1000n*m,5000n*m,1000n*m],
    // Without enough for the usual amount, the next full hundred still hides the exact one.
    [550n*m,980n*m,600n*m],[150n*m,300n*m,200n*m],
    // Saving 3, 10 or everything looks the same from a small wallet.
    [3n*m,30n*m,30n*m],[10n*m,30n*m,30n*m],[30n*m,30n*m,30n*m],[20n*m,99_999_999n,99_999_999n],[500_000n,900_000n,900_000n],
    // Just above a full hundred the last few units would stand out, so the step below joins them.
    [10n*m,103n*m,103n*m],[102n*m,103n*m,103n*m],[300n*m,504n*m,504n*m],[502n*m,504n*m,504n*m],[50n*m,504n*m,100n*m],[950n*m,980n*m,980n*m],
    [0n,1000n*m,undefined],[-5n,1000n*m,undefined],[31n*m,30n*m,undefined]
  ]) assert.equal(roundUp(needed,available),shown,needed+' of '+available)
})
test('the public amount always covers the deposit and never exceeds the wallet',()=>{
  let seed=7n
  const next=limit=>{seed=(seed*6364136223846793005n+1442695040888963407n)%(1n<<64n);return seed%limit}
  for(let i=0;i<5000;i++){
    const available=1n+next(3000n*m),most=available<1000n*m?available:1000n*m,needed=1n+next(most),shown=roundUp(needed,available)
    assert.ok(shown>=needed && shown<=available && (shown===available || shown%(100n*m)===0n))
    assert.ok(above(shown,available)<needed,'the range on screen holds the real amount')
  }
})
test('nobody is singled out: every public amount fits all of a small balance, or at least 50 whole amounts',()=>{
  for(let balance=1n;balance<=1200n;balance++){
    const same=new Map()
    for(let n=1n;n<=balance && n<=1000n;n++){const shown=roundUp(n*m,balance*m);same.set(shown,[...same.get(shown)??[],n])}
    for(const [shown,amounts] of same){
      assert.ok(balance<100n?amounts.length===Number(balance):amounts.length>=50,balance+' shows '+shown+' for only '+amounts.length)
      // The range named on screen is exactly the set of amounts that look alike.
      assert.equal(above(shown,balance*m),(amounts[0]-1n)*m)
      assert.equal(BigInt(amounts.length),amounts.at(-1)-amounts[0]+1n)
    }
  }
})
test('the amount sent is the amount on screen: none, recommended or exact',()=>{
  const held={plain:1000n*m,wallet:100n*m}
  assert.equal(shownAmount(50n*m,held,false),0n)
  assert.equal(shownAmount(100n*m,held,true),0n)
  assert.equal(shownAmount(120n*m,held,false),100n*m)
  assert.equal(shownAmount(120n*m,held,true),20n*m)
  assert.equal(shownAmount(120n*m,{plain:60n*m,wallet:100n*m},false),60n*m)
  assert.equal(shownAmount(120n*m,{plain:60n*m,wallet:100n*m},true),20n*m)
})
test('leaving less than a tenth private counts as converting nearly everything',()=>{
  const held=249_500_000n
  assert.ok(nearlyAll(held,held) && nearlyAll(249n*m,held) && nearlyAll(225n*m,held))
  assert.ok(!nearlyAll(224n*m,held) && !nearlyAll(100n*m,held) && !nearlyAll(90n*m,100n*m))
})
test('suggested conversions are round and always leave something private',()=>{
  assert.deepEqual(roundParts(19_921_875n),[10n*m,5n*m,1n*m])
  assert.deepEqual(roundParts(880n*m),[500n*m,100n*m,50n*m])
  assert.deepEqual(roundParts(100n*m),[50n*m,10n*m,5n*m])
  assert.deepEqual(roundParts(1n*m),[])
  assert.deepEqual(roundParts(0n),[])
})
/** What everyone can read when somebody gets 500 every four weeks and saves `save` each week, for twelve weeks. */
function record(save,order){
  let plain=0n,wallet=0n
  const seen=[]
  const hide=(part=plain)=>{seen.push('made private '+part/m);wallet+=part;plain-=part}
  for(let week=0;week<12;week++){
    if(week%4===0){
      // Whoever spends the rest has to convert it back first, and that amount is public.
      if(order==='spends the rest'&&wallet){seen.push('converted '+wallet/m);wallet=0n}
      plain+=500n*m
      seen.push('received 500')
      // Four weeks of savings and nothing more, or the same with room up to the next full hundred. The rest is spent from public money.
      if(order==='only the plan'||order==='the plan with room'){hide(order==='only the plan'?4n*save:(4n*save+99n*m)/(100n*m)*100n*m);plain=0n}
      else if(order!=='today'&&order!=='late')hide()
    }
    if(order==='late'&&save>wallet)hide()
    const shown=shownAmount(save,{plain,wallet},false)
    plain-=shown;wallet+=shown-save
    seen.push(shown?'deposit and '+shown/m+' made private':'deposit')
  }
  return seen.join(', ')
}
test('the table in guide/the-maths.md: how many weekly amounts stay possible after twelve weeks',()=>{
  const left=order=>{
    const same=new Map()
    for(let n=1n;n<=125n;n++){const seen=record(n*m,order);same.set(seen,(same.get(seen)??0)+1)}
    const sizes=[...same.values()]
    return [sizes.length,(sizes.reduce((sum,n)=>sum+n*n,0)/125).toFixed(1),Math.min(...sizes)]
  }
  assert.deepEqual(left('today'),[56,'3.5',1],'made private when a deposit needs it')
  assert.deepEqual(left('on arrival'),[1,'125.0',125],'all of it made private when it arrives')
  assert.deepEqual(left('late'),[11,'19.9',4],'all of it, but only when a deposit no longer fits')
  assert.deepEqual(left('only the plan'),[125,'1.0',1],'only what will be saved made private')
  assert.deepEqual(left('the plan with room'),[5,'25.0',25],'the same, up to the next full hundred')
  assert.deepEqual(left('spends the rest'),[125,'1.0',1],'the unsaved rest converted back before each payday')
})
