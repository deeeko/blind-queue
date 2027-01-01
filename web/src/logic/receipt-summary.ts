import { toEventSelector } from 'viem'
import { network } from './network.ts'
import { formatAmount } from './amount.ts'

const transfer=toEventSelector('Transfer(address,address,uint256)')
const approval=toEventSelector('Approval(address,address,uint256)')
const zero='0x'+'0'.repeat(40)

// Summarize only the public token. Never infer a private credit from a log.
export function describeReceipt(receipt:any) {
  const fallback='No verified USDCMock transfer found. A successful call alone does not confirm payment.'
  if(receipt?.status!=='0x1'||!Array.isArray(receipt.logs))return fallback
  const logs=receipt.logs.filter((log:any)=>typeof log?.address==='string' &&
    log.address.toLowerCase()===network.plain && [transfer,approval].includes(log.topics?.[0]))
  if(!logs.length)return fallback
  for(const log of logs){
    if(log.removed!==false || !Array.isArray(log.topics)||log.topics.length!==3||
       log.transactionHash!==receipt.transactionHash||log.blockHash!==receipt.blockHash||
       log.blockNumber!==receipt.blockNumber||typeof log.data!=='string'||!/^0x[\da-f]{64}$/i.test(log.data)||
       !log.topics.slice(1).every((v:unknown)=>typeof v==='string'&&/^0x0{24}[\da-f]{40}$/i.test(v)))return fallback
  }
  const moves=logs.filter((log:any)=>log.topics[0]===transfer)
  if(!moves.length)return 'USDCMock allowance updated. Approval alone moves no tokens.'
  if(moves.length!==1)return 'Multiple USDCMock transfers recorded. Review the individual transfers on BscScan before counting a payment.'
  const log=moves[0]
  const from='0x'+log.topics[1].slice(-40).toLowerCase()
  const to='0x'+log.topics[2].slice(-40).toLowerCase()
  const amount=BigInt(log.data)
  if(!amount||from===to)return 'No net USDCMock transferred by this event.'
  const value=formatAmount(amount,true)+' USDCMock'
  if(to===zero)return value+' burned. No wallet payout.'
  const recipient=to.slice(0,6)+'…'+to.slice(-4)
  if(to===network.token.toLowerCase())return value+' sent to the wrapper. Check the confidential balance separately.'
  return value+(from===zero?' minted to ':' transferred to ')+recipient+'. Public token event only. No private savings credit verified.'
}
