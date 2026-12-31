import type { PublicClient } from 'viem'
import type { FhevmChain } from '@fhevm/sdk/types'
export function keySource(): { chainId: number; address: string; recordsVerified: false }
export function verificationOptions(client: PublicClient): {
  batchRpcCalls: false
  keyVerification: { chain: FhevmChain; client: PublicClient }
}
