import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {deployment,target} from '../src/logic/network.ts'

const row={chainId:97,vault:'0x'+'ab'.repeat(20),runtimeHash:'0x'+'cd'.repeat(32)}
test('only a complete testnet record can open deposits',()=>{
  assert.deepEqual(target(row),{queue:row.vault,runtimeHash:row.runtimeHash})
  for(const bad of [null,undefined,{},{...row,chainId:56},{...row,chainId:'97'},{...row,vault:'0x'+'00'.repeat(20)},
    {...row,vault:row.vault+'0'},{...row,vault:undefined},{...row,runtimeHash:'0x'},{...row,runtimeHash:undefined}])
    assert.equal(target(bad),null)
})
test('the published record is either empty or complete',()=>{
  const record=JSON.parse(readFileSync(new URL('../src/deployment.json',import.meta.url),'utf8'))
  if(record===null)assert.equal(deployment,null)
  else assert.ok(deployment,'A partial record must not be published')
})
