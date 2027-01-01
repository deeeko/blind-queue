// All encryption and decryption runs here, away from the page, because one proof can take many seconds.
import { createFhevmDecryptClient, createFhevmEncryptClient, setFhevmRuntimeConfig } from '@fhevm/sdk/viem'
import { fetchFheEncryptionKeyBytes } from '@fhevm/sdk/actions/chain'
import { bscTestnet as host } from '@fhevm/sdk/chains'
import { createPublicClient, createWalletClient, custom, http, type PublicClient, type WalletClient } from 'viem'
import { bscTestnet, sepolia } from 'viem/chains'
import { verificationOptions } from '../../key-source.mjs'
import engine from '../../node_modules/@fhevm/sdk/_esm/wasm/tfhe/v1.6.2/tfhe_bg.wasm?url'
import helper from '../../node_modules/@fhevm/sdk/_esm/wasm/tfhe/v1.6.2/tfhe-worker.mjs?url'
import { network, type Address } from './network'
import type { Cipher } from './cipher'

type Work = Pick<Cipher, 'encrypt' | 'reveal' | 'publish'> & { warm(): Promise<void> }
const DAY = 86400
// Zama opens at most 2,048 encrypted bits in one request: 32 amounts of 64 bits.
const BATCH = 30

/** The reading key lives in this worker and is never stored. */
function start(owner: Address, scope: readonly Address[], signer: WalletClient): Work {
  // Several cores share the work when the browser allows it. More than four measured no faster.
  const cores = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
  const files: Record<string, string> = { 'tfhe_bg.v1.6.2.wasm': engine, 'tfhe-worker.v1.6.2.mjs': helper }
  // Only the parts that need several cores load by address. For the rest, no address means the copy inside the bundle.
  setFhevmRuntimeConfig(cores > 1 ? { numberOfThreads: cores, wasmAssetLoadMode: 'precheck-direct-url',
    locateFile: (file => files[file] && new URL(files[file], self.location.origin)) as (file: string) => URL } : { singleThread: true })
  const publicClient = createPublicClient({ chain: bscTestnet, transport: http(network.rpc, { timeout: 15000,
    fetchOptions: { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' } }) }) as PublicClient
  // Zama publishes the record of its public key on Ethereum Sepolia. The SDK checks the key against it.
  const verifier = createPublicClient({ chain: sepolia, ccipRead: false,
    transport: http('https://ethereum-sepolia-rpc.publicnode.com', { retryCount: 2, timeout: 20000,
      fetchOptions: { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' } }) })
  const options = verificationOptions(verifier as PublicClient)
  // Reading never needs Zama's 4.6 MB public key, so only the encrypting client fetches it.
  const client = createFhevmDecryptClient({ publicClient, chain: host, options })
  const locker = createFhevmEncryptClient({ publicClient, chain: host, options })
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
    // Fetches Zama's public key files early, so the first encryption does not wait for the download.
    async warm() { await fetchFheEncryptionKeyBytes(locker) },
    async encrypt(contractAddress, value) {
      const { encryptedValues, inputProof } = await locker.encryptValues({ contractAddress, userAddress: owner,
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

// The page is asked for signatures. Nothing else crosses back except results.
let work: Work | undefined
let count = 0
const signatures = new Map<number, { done(value: unknown): void; fail(error: unknown): void }>()
const plain = (error: any) => {
  let code: number | undefined
  for (let e = error, i = 0; e && i < 8 && code === undefined; e = e.cause, i++) if (typeof e.code === 'number') code = e.code
  return { message: String(error?.message ?? 'Encryption failed').slice(0, 200), code }
}
self.onmessage = async ({ data }: MessageEvent) => {
  if (data.type === 'answer') {
    const waiting = signatures.get(data.id)
    signatures.delete(data.id)
    return data.error ? waiting?.fail(Object.assign(Error(data.error.message), { code: data.error.code })) : waiting?.done(data.value)
  }
  if (data.type === 'open') {
    const signer = createWalletClient({ account: data.owner, chain: bscTestnet, transport: custom({
      request: ({ method, params }) => new Promise((done, fail) => {
        signatures.set(++count, { done, fail })
        self.postMessage({ type: 'wallet', id: count, method, params })
      }) }, { retryCount: 0 }) })
    work = start(data.owner, data.scope, signer)
    return
  }
  try {
    const job = work![data.type as keyof Work] as (...input: unknown[]) => Promise<unknown>
    self.postMessage({ type: 'result', id: data.id, value: await job(...data.input) })
  } catch (error) { self.postMessage({ type: 'result', id: data.id, error: plain(error) }) }
}
