import { toFunctionSelector } from 'viem'
import { deployment, network } from './network.ts'
import { lockProof } from './lock-proof.ts'

// `target` is an address the step has to name, and `place` says which of its values that is.
const to = (contract: 'token' | 'plain' | 'vault' | 'acl' | 'proof', signature: string, kind: string, target?: 'token' | 'vault' | 'proof', place = 0) =>
  ({ contract, selector: toFunctionSelector(signature), kind, target, place })
const known = [
  to('plain', 'mint(address,uint256)', 'mint'), to('plain', 'approve(address,uint256)', 'approve', 'token'),
  to('token', 'wrap(address,uint256)', 'wrap'),
  to('token', 'confidentialTransferAndCall(address,bytes32,bytes,bytes)', 'confidentialTransferAndCall', 'vault'),
  to('token', 'unwrap(address,address,bytes32,bytes)', 'unwrap'), to('token', 'finalizeUnwrap(bytes32,uint64,bytes)', 'finalizeUnwrap'),
  to('vault', 'requestGoal(bytes32,bytes32,bytes)', 'requestGoal'), to('vault', 'finishRound()', 'finishRound'),
  to('vault', 'collect(uint256)', 'collect'), to('vault', 'withdraw()', 'withdraw'),
  to('vault', 'lockGoal(bytes32,bytes32,uint16)', 'lockGoal'), to('vault', 'releaseGoal(bytes32)', 'releaseGoal'),
  to('acl', 'allow(bytes32,address)', 'allow', 'proof', 1), to('proof', 'prove(bytes32,bytes32,bytes,address)', 'prove'),
]
/** Which Blintra step this wallet took in a transaction, or undefined for anything else. */
export function stepIn(tx: any, owner: string | undefined, vault = deployment?.queue, proof = lockProof?.address): string | undefined {
  if (!owner || !vault || typeof tx?.from !== 'string' || typeof tx.to !== 'string' || typeof tx.input !== 'string' ||
      tx.from.toLowerCase() !== owner.toLowerCase()) return
  const places = { token: network.token, plain: network.plain, vault, acl: network.acl, proof: proof ?? '' }
  const named = (place: number) => '0x' + tx.input.slice(34 + 64 * place, 74 + 64 * place).toLowerCase()
  return known.find(k => tx.input.slice(0, 10).toLowerCase() === k.selector && tx.to.toLowerCase() === places[k.contract].toLowerCase() &&
    (!k.target || named(k.place) === places[k.target].toLowerCase()))?.kind
}
