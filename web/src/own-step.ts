import { toFunctionSelector } from 'viem'
import { deployment, network } from './network.ts'

const to = (contract: 'token' | 'plain' | 'vault', signature: string, kind: string, target?: 'token' | 'vault') =>
  ({ contract, selector: toFunctionSelector(signature), kind, target })
const known = [
  to('plain', 'mint(address,uint256)', 'mint'), to('plain', 'approve(address,uint256)', 'approve', 'token'),
  to('token', 'wrap(address,uint256)', 'wrap'),
  to('token', 'confidentialTransferAndCall(address,bytes32,bytes,bytes)', 'confidentialTransferAndCall', 'vault'),
  to('token', 'unwrap(address,address,bytes32,bytes)', 'unwrap'), to('token', 'finalizeUnwrap(bytes32,uint64,bytes)', 'finalizeUnwrap'),
  to('vault', 'requestGoal(bytes32,bytes32,bytes)', 'requestGoal'), to('vault', 'finishRound()', 'finishRound'),
  to('vault', 'collect(uint256)', 'collect'), to('vault', 'withdraw()', 'withdraw'),
  to('vault', 'lockGoal(bytes32,bytes32,uint16)', 'lockGoal'), to('vault', 'releaseGoal(bytes32)', 'releaseGoal'),
]
/** Which Blintra step this wallet took in a transaction, or undefined for anything else. */
export function stepIn(tx: any, owner: string | undefined, vault = deployment?.queue): string | undefined {
  if (!owner || !vault || typeof tx?.from !== 'string' || typeof tx.to !== 'string' || typeof tx.input !== 'string' ||
      tx.from.toLowerCase() !== owner.toLowerCase()) return
  const places = { token: network.token, plain: network.plain, vault }
  const first = '0x' + tx.input.slice(34, 74).toLowerCase()
  return known.find(k => tx.input.slice(0, 10).toLowerCase() === k.selector && tx.to.toLowerCase() === places[k.contract].toLowerCase() &&
    (!k.target || first === places[k.target].toLowerCase()))?.kind
}
