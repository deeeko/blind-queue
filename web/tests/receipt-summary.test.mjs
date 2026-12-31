import test from 'node:test'
import assert from 'node:assert/strict'
import {toEventSelector} from 'viem'
import {network} from '../src/network.ts'
import {describeReceipt} from '../src/receipt-summary.ts'
const tx={transactionHash:'0x'+'ab'.repeat(32),blockHash:'0x'+'bc'.repeat(32),blockNumber:'0x1'}
const addr=value=>'0x'+value.padStart(64,'0')
const event={...tx,address:network.plain,removed:false,data:addr('3b9aca00'),
 topics:[toEventSelector('Transfer(address,address,uint256)'),addr('0'),addr('ca'.repeat(20))]}
const show=(...logs)=>describeReceipt({...tx,status:'0x1',logs})
test('public token events identify a mint, an approval and a wrapper transfer separately',()=>{
 assert.match(show(event),/1000.000000 USDCMock minted to 0xcaca/)
 assert.match(show({...event,topics:[toEventSelector('Approval(address,address,uint256)'),...event.topics.slice(1)]}),/Approval alone/)
 assert.match(show({...event,topics:[event.topics[0],addr('1'),addr(network.token.slice(2))]}),/sent to the wrapper/)
 assert.match(show(event,event),/Multiple/)
 assert.match(show({...event,data:addr('0')}),/No net/)
})
test('invalid, foreign and removed logs cannot establish a public credit',()=>{
 for(const change of [{address:network.token},{removed:true},{blockHash:'0x0'},{transactionHash:'0x0'},
   {blockNumber:'0x2'},{topics:[event.topics[0]]},{data:'0x1'}])
   assert.match(show({...event,...change}),/No verified/)
})
