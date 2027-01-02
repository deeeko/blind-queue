// The code of the proof contract for the live vault, and what the network must hold after it was created.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { concatHex, getContractAddress, keccak256, pad } from 'viem'

const HASH = /^0x[0-9a-f]{64}$/

export function proofBuild(vault, root = resolve(import.meta.dirname, '../..')) {
  const artifact = JSON.parse(readFileSync(join(root, 'artifacts/contracts/LockProof.sol/LockProof.json'), 'utf8'))
  const places = Object.values(artifact.immutableReferences ?? {}), word = pad(vault.toLowerCase(), { size: 32 })
  // The contract fixes one value for good, and that is the vault.
  if (places.length !== 1 || !places[0].length) throw Error('Unexpected build. Compile the contracts, then start again.')
  let runtime = artifact.deployedBytecode
  for (const { start, length } of places[0]) {
    const from = 2 + start * 2, to = from + length * 2
    if (length !== 32 || runtime.slice(from, to) !== '0'.repeat(64)) throw Error('Unexpected build. Compile the contracts, then start again.')
    runtime = runtime.slice(0, from) + word.slice(2) + runtime.slice(to)
  }
  return { vault, creation: concatHex([artifact.bytecode, word]), runtime, runtimeHash: keccak256(runtime) }
}

/** Decides from public network data alone. "waiting" can still change, "other" cannot. */
export async function inspectProof(read, hash, build) {
  if (!HASH.test(hash)) throw Error('Invalid transaction')
  if (await read('eth_chainId') !== '0x61') throw Error('Wrong network')
  const other = reason => ({ state: 'other', reason })
  const tx = await read('eth_getTransactionByHash', [hash])
  if (!tx) return { state: 'waiting' }
  if (tx.to) return other('This transaction did not create a contract.')
  if (tx.input.toLowerCase() !== build.creation.toLowerCase()) return other('It created a different contract.')
  const receipt = await read('eth_getTransactionReceipt', [hash])
  if (!receipt) return { state: 'waiting' }
  const last = await read('eth_getBlockByNumber', ['finalized', false])
  if (BigInt(receipt.blockNumber) > BigInt(last.number)) return { state: 'waiting' }
  if (receipt.status !== '0x1') return other('The network rejected it. Nothing was created. The fee was spent.')
  const proof = getContractAddress({ from: tx.from, nonce: BigInt(tx.nonce) })
  // Asked by number, because the public node refuses such questions about "finalized" by name.
  const code = await read('eth_getCode', [proof, last.number])
  if (code?.toLowerCase() !== build.runtime.toLowerCase()) return other('The code on the network is not the code built on this computer.')
  return { state: 'done', record: { chainId: 97, vault: build.vault, proof, runtimeHash: build.runtimeHash } }
}
