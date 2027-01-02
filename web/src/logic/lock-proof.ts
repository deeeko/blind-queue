import { keccak256 } from 'viem'
import record from '../lock-proof.json' with { type: 'json' }
import { deployment, network, rpcReader, type Address, type Target } from './network.ts'

/** The separate contract that compares a lock with a number. Null keeps the whole feature away. */
export type ProofTarget = { address: Address; runtimeHash: Address }
export function proofTarget(value: unknown, target: Target | null): ProofTarget | null {
  const r = value as Record<string, unknown> | null
  return r && target && r.chainId === network.id && typeof r.vault === 'string' && r.vault.toLowerCase() === target.queue.toLowerCase() &&
    typeof r.proof === 'string' && /^0x[\da-f]{40}$/i.test(r.proof) && BigInt(r.proof) !== 0n &&
    typeof r.runtimeHash === 'string' && /^0x[\da-f]{64}$/.test(r.runtimeHash)
    ? { address: r.proof as Address, runtimeHash: r.runtimeHash as Address } : null
}
export const lockProof = proofTarget(record, deployment)

/** What a link holds: whose lock it is about, and a key that was made for this one proof and never holds money.
 *  It stands after the #, and browsers do not send that part to a server. */
export type Card = { saver: Address; key: Address }
export const cardLink = (origin: string, { saver, key }: Card) => origin + '/proof#' + saver.slice(2).toLowerCase() + '.' + key.slice(2)
export function readCard(hash: string): Card | null {
  const found = /^#([\da-f]{40})\.([\da-f]{64})$/i.exec(hash)
  return found && BigInt('0x' + found[1]) && BigInt('0x' + found[2]) ? { saver: '0x' + found[1].toLowerCase() as Address, key: '0x' + found[2].toLowerCase() as Address } : null
}

/** The network answered, but not with a proof from our contract. Never shown as a result. */
export class Doubt extends Error {}
// proofs(address,address)
const call = '0x5d651796'
const arg = (v: string) => v.slice(2).toLowerCase().padStart(64, '0')
export type Found = { enough: Address; atLeast: Address; goal: Address; until: number; made: number; now: number }

/** Opens one proof with the key in its link. No wallet is involved, and nothing can be sent. */
export function openProof(card: Card, target = lockProof!, request: typeof fetch = fetch) {
  const read = rpcReader(request)
  // Loaded with the press, so a download that failed is tried again with the next one.
  const account = () => import('./link-key.ts').then(m => m.privateKeyToAccount(card.key))
  return {
    /** The public part, from the newest block that can no longer change, because an answer that was shown cannot be taken back.
     *  Null when this saver made no proof for this link. */
    async look(): Promise<Found | null> {
      const { address } = await account()
      if (await read('eth_chainId') !== '0x61' || keccak256(await read('eth_getCode', [target.address, 'latest'])) !== target.runtimeHash)
        throw new Doubt('Not our contract')
      // Asked by its number: the public node refuses contract questions about "finalized" by name.
      const block = await read('eth_getBlockByNumber', ['finalized', false])
      if (!/^0x[1-9a-f][\da-f]*$/.test(block.number)) throw new Doubt('Unexpected block')
      const answer = await read('eth_call', [{ to: target.address, data: call + arg(card.saver) + arg(address) }, block.number])
      if (!/^0x[\da-f]{320}$/.test(answer)) throw new Doubt('Unexpected answer')
      // The final block can be a while old. The newest one says better whether the lock still runs.
      const newest = await read('eth_getBlockByNumber', ['latest', false])
      const part = (i: number) => '0x' + answer.slice(2 + 64 * i, 66 + 64 * i) as Address
      const found = { enough: part(0), atLeast: part(1), goal: part(2), until: Number(part(3)), made: Number(part(4)), now: Math.max(Number(block.timestamp), Number(newest.timestamp)) }
      if (!found.made) return null
      if (![found.until, found.made, found.now].every(Number.isSafeInteger) || found.until <= found.made || found.now <= 0 ||
        BigInt(found.enough) === 0n || BigInt(found.atLeast) === 0n) throw new Doubt('Unexpected answer')
      return found
    },
    /** The private part: the number that was asked about, and yes or no. */
    async open(found: Found, wait = 45000): Promise<{ enough: boolean; atLeast: bigint }> {
      const reader = await account()
      const { openCipher } = await import('./cipher')
      const signer = { async request({ method, params }: { method: string; params: string[] }) {
        if (method === 'eth_signTypedData_v4') return reader.signTypedData(JSON.parse(params[1]))
        if (method === 'eth_chainId') return '0x61'
        if (method === 'eth_accounts') return [reader.address]
        throw Error('Not allowed')
      } } as unknown as Parameters<typeof openCipher>[2]
      const engine = openCipher(reader.address, [target.address], signer, false)
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        // Zama's service learns about a new proof a few seconds after the chain does, so a fresh one is asked for again.
        const ask = async () => { for (let turn = 1; ; turn++) {
          try { return await engine.reveal([found.enough, found.atLeast].map(handle => ({ handle, contract: target.address })), found.now) } catch (error) {
            if (turn === 4 || found.now - found.made > 300) throw error
            await new Promise(done => setTimeout(done, turn * 2000))
          }
        } }
        const [enough, atLeast] = await Promise.race([ask(),
          new Promise<never>((_, fail) => { timer = setTimeout(() => fail(Error('Too slow')), wait) })])
        if (enough !== 0n && enough !== 1n || typeof atLeast !== 'bigint') throw new Doubt('Unexpected answer')
        return { enough: enough === 1n, atLeast }
      } finally { clearTimeout(timer); engine.close() }
    },
  }
}
