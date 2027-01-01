import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {fundingNotes, fundingSnapshot} from '../src/logic/funding.ts'
import {network} from '../src/logic/network.ts'

test('manual calculator has no market provider or pricing endpoint',()=>{
  assert.equal(existsSync(new URL('../../api/bnb-usd.mjs',import.meta.url)),false)
  assert.doesNotMatch(readFileSync(new URL('../src/screens/SavingsBoard.tsx',import.meta.url),'utf8'),/fetch\(|coinmarketcap|relay\.link|uniswap/i)
})
test('funding limits, missing funds and non-exact permissions stay separate',()=>{
  const s={balance:1234567n,allowance:0n,gas:0n,block:7n,room:1234568n}
  assert.match(fundingNotes('1.234567',{...s,room:1234566n})[0],/cannot accept/)
  for(const invalid of ['','0','-1','1e2','0.0000001','1000000000.000001','1'.repeat(50000)])
    assert.match(fundingNotes(invalid,s)[0],/positive/)
  assert.equal(fundingNotes('1.234568',s).length,3)
  assert.equal(fundingNotes('1.234567',s).length,2)
  for(const allowance of [1n,1234568n,2n**256n-1n])
    assert.match(fundingNotes('1.234567',{...s,gas:1n,allowance})[0],/revoke/)
  assert.match(fundingNotes('1.234567',{...s,gas:1n,allowance:s.balance})[0],/pending wrap/)
})
test('funding snapshot pins all reads and rejects inconsistent network evidence',async()=>{
  const owner='0x'+'ab'.repeat(20)
  const word=n=>'0x'+n.toString(16).padStart(64,'0')
  function fixture(fault){
    let checks=0
    return async(method,params)=>{
      if(method==='eth_chainId')return fault==='switch' && ++checks>1?'0x7a69':'0x61'
      if(method==='eth_getBlockByNumber')return {number:'0x7',hash:word(fault==='reorg'&&params[0]==='0x7'?3:2)}
      assert.equal(params[1],'0x7')
      if(method==='eth_getCode')return '0x12'
      if(method==='eth_getBalance')return fault==='badgas'?'0x00':'0x2'
      assert.equal(method,'eth_call')
      const {to,data}=params[0]
      if(data==='0x313ce567')return word(6)
      if(data==='0x6f307dc3')return word(BigInt(network.plain))
      if(data==='0x2c4e722e')return word(fault==='ratio'?2:1)
      if(data==='0xf89d30b1')return word(fault==='overflow'?2n**64n:0n)
      if(data==='0x2ab4d052')return word(fault==='limit'?0n:2n**64n-1n)
      assert.equal(to,network.plain)
      const suffix=word(BigInt(owner)).slice(2)
      if(data==='0x70a08231'+suffix)return word(5)
      assert.equal(data,'0xdd62ed3e'+suffix+word(BigInt(network.token)).slice(2))
      return fault==='badallowance'?'0x1':word(4)
    }
  }
  assert.deepEqual(await fundingSnapshot(fixture(),owner),{block:7n,balance:5n,allowance:4n,gas:2n,room:2n**64n-1n})
  for(const fault of ['switch','reorg','badgas','ratio','badallowance','overflow','limit'])
    await assert.rejects(fundingSnapshot(fixture(fault),owner))
})
