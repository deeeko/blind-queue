import { network, verifiedBlock, type Read } from './network.ts'
import { parseAmount } from './amount.ts'
import { limit } from './savings.ts'

export type Funding = {block:bigint; balance:bigint; allowance:bigint; gas:bigint; room:bigint}

export async function fundingSnapshot(read: Read, owner: string): Promise<Funding> {
  if (!/^0x[0-9a-f]{40}$/i.test(owner) || BigInt(owner) === 0n) throw Error('Invalid address')
  const word = (address:string) => address.slice(2).toLowerCase().padStart(64,'0')
  let values: Omit<Funding,'block'> | undefined
  const block = await verifiedBlock(read, async height => {
    async function uint(to:typeof network.plain | typeof network.token, data:string) {
      const result = await read('eth_call',[{to,data},height])
      if (typeof result !== 'string' || !/^0x[0-9a-f]{64}$/i.test(result)) throw Error('Invalid amount')
      return BigInt(result)
    }
    const [balance,allowance,supply,maximum,gas] = await Promise.all([
      uint(network.plain,'0x70a08231'+word(owner)),
      uint(network.plain,'0xdd62ed3e'+word(owner)+word(network.token)),
      uint(network.token,'0xf89d30b1'), // inferredTotalSupply()
      uint(network.token,'0x2ab4d052'), // maxTotalSupply()
      read('eth_getBalance',[owner,height]),
    ])
    if (typeof gas !== 'string' || !/^0x(0|[1-9a-f][0-9a-f]{0,63})$/i.test(gas)) throw Error('Invalid gas')
    if (maximum !== (1n << 64n) - 1n || supply > maximum) throw Error('Invalid wrapper capacity')
    values = {balance,allowance,gas:BigInt(gas),room:maximum-supply}
  })
  if (!values) throw Error('Incomplete funding check')
  return {block,...values}
}

// Planning only. Never generates an approval or a transaction.
export function fundingNotes(text:string, snapshot:Funding) {
  const amount = parseAmount(text)
  if (!amount || amount > limit) return ['Enter a positive amount up to 1,000,000,000 with at most six decimals.']
  const notes:string[] = []
  if (snapshot.balance < amount) notes.push('Insufficient USDCMock.')
  if (amount > snapshot.room) notes.push('The wrapper cannot accept this amount at this block.')
  if (!snapshot.gas) notes.push('You need tBNB for fees.')
  if (!snapshot.allowance) notes.push('Wrapping would require approval for exactly this amount.')
  else if (snapshot.allowance !== amount)
    notes.push('Existing permission differs. Review and revoke it before approving a different amount.')
  else notes.push('Permission matches. Check for a pending wrap before repeating it.')
  return notes
}
