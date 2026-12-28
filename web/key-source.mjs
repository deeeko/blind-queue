import { bscTestnet, sepolia } from '@fhevm/sdk/chains'

// Offline configuration checks only. No provider or network access is created here.
export function keySource(host = bscTestnet, authority = sepolia) {
  const address = authority?.fhevm?.contracts?.kmsGeneration?.address
  if (host?.id !== 97 || authority?.id !== 11155111 ||
      address !== '0x77389113d7000EcBCfc2bDed57202f5f46109934' ||
      [host, authority].some(chain =>
        chain.fhevm?.gateway?.id !== 10901 ||
        chain.fhevm?.relayerUrl !== 'https://relayer.testnet.zama.org'))
    throw Error('Unexpected key source')
  return { chainId: authority.id, address, recordsVerified: false }
}

export function verificationOptions(client) {
  if (client?.chain?.id !== keySource().chainId)
    throw Error('Missing or incorrect verification network')
  return { batchRpcCalls: false, keyVerification: { chain: sepolia, client } }
}
