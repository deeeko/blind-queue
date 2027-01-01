import {test} from 'node:test'
import assert from 'node:assert/strict'
import {deleteDraft} from '../src/logic/goal-deletion.ts'
test('only the exact confirmed unfunded draft can be removed',()=>{
  const a={kind:'draft'},b={kind:'draft'}
  assert.deepEqual(deleteDraft([a,b],1,b),[a])
  assert.deepEqual(deleteDraft([a],0,a),[])
  assert.equal(deleteDraft([a,b],1,a),null)
  assert.equal(deleteDraft([a],0,{...a}),null)
  assert.equal(deleteDraft([],0,a),null)
  for(const kind of ['linked','pending','unknown',undefined]){
    const protectedGoal={kind}
    assert.equal(deleteDraft([protectedGoal],0,protectedGoal),null)
  }
})
