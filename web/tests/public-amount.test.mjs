import {test} from 'node:test'
import assert from 'node:assert/strict'
import {nearlyAll,roundUp,roundParts,shownAmount} from '../src/public-amount.ts'

const m=1_000_000n
test('a deposit is covered by a round public amount the wallet can afford',()=>{
  for(const [needed,available,shown] of [
    [20n*m,1000n*m,100n*m],[1n,1000n*m,100n*m],[100n*m,1000n*m,100n*m],[100n*m+1n,1000n*m,500n*m],
    [250_500_000n,1000n*m,500n*m],[501n*m,1000n*m,1000n*m],[1000n*m,1000n*m,1000n*m],
    // Without enough for the usual amount, the next full hundred still hides the exact one.
    [550n*m,980n*m,600n*m],[150n*m,300n*m,200n*m],
    [950n*m,980n*m,undefined],[20n*m,99_999_999n,undefined],[0n,1000n*m,undefined],[-5n,1000n*m,undefined]
  ]) assert.equal(roundUp(needed,available),shown,needed+' of '+available)
})
test('the round amount always covers the deposit, never exceeds the wallet and is a full hundred',()=>{
  let seed=7n
  const next=limit=>{seed=(seed*6364136223846793005n+1442695040888963407n)%(1n<<64n);return seed%limit}
  for(let i=0;i<5000;i++){
    const available=next(3000n*m),needed=1n+next(1000n*m),shown=roundUp(needed,available)
    if(shown===undefined){assert.ok((needed+100n*m-1n)/(100n*m)*(100n*m)>available);continue}
    assert.ok(shown>=needed && shown<=available && shown%(100n*m)===0n)
  }
})
test('the amount sent is the amount on screen: none, round or exact',()=>{
  const held={plain:1000n*m,wallet:100n*m}
  assert.equal(shownAmount(50n*m,held,false),0n)
  assert.equal(shownAmount(100n*m,held,true),0n)
  assert.equal(shownAmount(120n*m,held,false),100n*m)
  assert.equal(shownAmount(120n*m,held,true),20n*m)
  // No round amount fits, so the screen says the exact one is public and that is what is used.
  assert.equal(shownAmount(120n*m,{plain:60n*m,wallet:100n*m},false),20n*m)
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
