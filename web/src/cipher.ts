import { createFhevmClient, setFhevmRuntimeConfig } from '@fhevm/sdk/viem'
import { bscTestnet as host } from '@fhevm/sdk/chains'
import { createPublicClient, http, type PublicClient, type WalletClient } from 'viem'
import { sepolia } from 'viem/chains'
import { verificationOptions } from '../key-source.mjs'
import type { Address } from './network'

export type Pair = { handle: Address; contract: Address }
export type Cipher = {
  encrypt(contract: Address, amount: bigint): Promise<readonly [Address, Address]>
  reveal(pairs: readonly Pair[], now: number): Promise<bigint[]>
  publish(handle: Address): Promise<{ value: bigint; proof: Address }>
}
const DAY = 86400
// Zama opens at most 2,048 encrypted bits in one request: 32 amounts of 64 bits.
const BATCH = 30

/** Loaded only when a saver acts. The reading key lives in this object and is never stored. */
export function openCipher(owner: Address, scope: readonly Address[], publicClient: PublicClient, signer: WalletClient): Cipher {
  setFhevmRuntimeConfig({ singleThread: true })
  // Zama publishes the record of its public key on Ethereum Sepolia. The SDK checks the key against it.
  const verifier = createPublicClient({ chain: sepolia, ccipRead: false,
    transport: http('https://ethereum-sepolia-rpc.publicnode.com', { retryCount: 2, timeout: 20000,
      fetchOptions: { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' } }) })
  const client = createFhevmClient({ publicClient, chain: host, options: verificationOptions(verifier as PublicClient) })
  let access: Promise<{ transportKeyPair: any; signedPermit: any; until: number }> | undefined

  async function permit(now: number) {
    const known = await access?.catch(() => undefined)
    if (known && known.until > now + 300) return known
    access = (async () => {
      const transportKeyPair = await client.generateTransportKeyPair()
      const startTimestamp = now - 60
      const signedPermit = await client.signLegacyDecryptionPermit({ contractAddresses: scope, startTimestamp,
        durationSeconds: DAY, signerAddress: owner, signer, transportKeyPair })
      return { transportKeyPair, signedPermit, until: startTimestamp + DAY }
    })()
    try { return await access } catch (error) { access = undefined; throw error }
  }
  return {
    async encrypt(contractAddress, value) {
      const { encryptedValues, inputProof } = await client.encryptValues({ contractAddress, userAddress: owner,
        values: [{ type: 'uint64', value }] })
      return [encryptedValues[0] as unknown as Address, inputProof as Address]
    },
    async reveal(pairs, now) {
      const { transportKeyPair, signedPermit } = await permit(now)
      const values: bigint[] = []
      for (let i = 0; i < pairs.length; i += BATCH) {
        const part = pairs.slice(i, i + BATCH)
        const clear = await client.decryptValuesFromPairs({ transportKeyPair, signedPermit,
          pairs: part.map(p => ({ encryptedValue: p.handle, contractAddress: p.contract })) })
        if (clear.length !== part.length) throw Error('Incomplete private balances')
        values.push(...clear.map(v => BigInt(v.value as bigint)))
      }
      return values
    },
    async publish(handle) {
      const { clearValues, checkSignaturesArgs } = await client.decryptPublicValuesWithSignatures({ encryptedValues: [handle] })
      return { value: BigInt(clearValues[0].value as bigint), proof: checkSignaturesArgs.decryptionProof as Address }
    },
  }
}
