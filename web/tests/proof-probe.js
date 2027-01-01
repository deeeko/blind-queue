import { bscTestnet as host } from '@fhevm/sdk/chains'
import { createFhevmEncryptClient, initFhevmEncryptRuntime, setFhevmRuntimeConfig } from '@fhevm/sdk/viem'
import { fetchFheEncryptionKeyBytes } from '@fhevm/sdk/actions/chain'
import { generateZkProof } from '@fhevm/sdk/actions/encrypt'
import { createPublicClient, custom } from 'viem'
import { bscTestnet, sepolia } from 'viem/chains'
import { verificationOptions } from '../key-source.mjs'
import { network } from '../src/logic/network.ts'

window.probe = async ({ records, material }) => {
  setFhevmRuntimeConfig({ singleThread: true })
  await initFhevmEncryptRuntime()
  function replay(chain) {
    return createPublicClient({ chain, ccipRead: false, transport: custom({
      async request({ method, params }) {
        const call = params?.[0]
        const match = records.find(r => r.id === chain.id && r.method === method &&
          r.to === call?.to?.toLowerCase() && r.data === call?.data)
        if (!match) throw Error('Missing public read ' + method)
        return match.result
      }
    }, { retryCount: 0 }) })
  }
  for (const part of [material.crsBytes, material.publicKeyBytes])
    part.bytes = Uint8Array.from(atob(part.bytes), c => c.charCodeAt(0))
  const client = createFhevmEncryptClient({
    chain: host, publicClient: replay(bscTestnet),
    options: { ...verificationOptions(replay(sepolia)), fheEncryptionKey: material }
  })
  await fetchFheEncryptionKeyBytes(client)
  const userAddress = '0x0000000000000000000000000000000000000001'
  const sizes = []
  for (const value of [0n, 50123456n, (1n << 64n) - 1n]) {
    const proof = await generateZkProof(client, {
      contractAddress: network.token, userAddress, values: [{ type: 'uint64', value }]
    })
    if (proof.chainId !== 97n || proof.userAddress.toLowerCase() !== userAddress ||
        proof.contractAddress.toLowerCase() !== network.token.toLowerCase() ||
        proof.aclContractAddress.toLowerCase() !== network.acl.toLowerCase() ||
        proof.encryptionBits.length !== 1 || proof.encryptionBits[0] !== 64 ||
        !(proof.ciphertextWithZkProof instanceof Uint8Array) ||
        !proof.ciphertextWithZkProof.length || proof.getInputHandles().length !== 1)
      throw Error('Unexpected proof binding')
    sizes.push(proof.ciphertextWithZkProof.length)
  }
  return sizes
}
