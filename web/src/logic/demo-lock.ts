import { keccak256 } from 'viem'
import record from '../demo-lock.json' with { type: 'json' }
import { deployment, network, rpcReader, type Address, type Target } from './network.ts'

// Two goals of a saver that we set up with test money, so that a visitor without a wallet can check a real lock.
// Everything here reads. It cannot sign or send, and it runs only after a press.
export type Shown = {
  saver: Address
  /** The locked goal, the encrypted amount inside the lock, and its end. */
  lock: Address; amount: Address; until: number
  /** A second goal that the saver kept closed. */
  closed: Address
  /** What the page showed when it was last checked by hand. */
  saved: { value: bigint; on: string } | null
}
const word = (v: unknown): v is Address => typeof v === 'string' && /^0x[\da-f]{64}$/.test(v) && BigInt(v) !== 0n
/** Anything incomplete, or meant for another vault, keeps the whole panel away. */
export function shown(value: unknown, target: Target | null): Shown | null {
  const r = value as Record<string, any> | null
  if (!r || !target || r.chainId !== network.id || typeof r.vault !== 'string' || r.vault.toLowerCase() !== target.queue.toLowerCase() ||
    typeof r.saver !== 'string' || !/^0x[\da-f]{40}$/.test(r.saver) || BigInt(r.saver) === 0n ||
    ![r.lock, r.amount, r.closed].every(word) || r.lock === r.closed || !Number.isSafeInteger(r.until) || r.until <= 0) return null
  const s = r.saved
  const good = s && typeof s.value === 'string' && /^[1-9]\d{0,18}$/.test(s.value) && typeof s.on === 'string' && /^\d{4}-\d\d-\d\d$/.test(s.on)
  if (s != null && !good) return null
  return { saver: r.saver as Address, lock: r.lock, amount: r.amount, until: r.until, closed: r.closed,
    saved: good ? { value: BigInt(s.value), on: s.on } : null }
}
export const demoLock = shown(record, deployment)

/** The network answered, but not with what we set up. Never shown as a live result. */
export class Mismatch extends Error {}
// goalTerms(address,bytes32), releaseGoal(bytes32), goalBalance(bytes32), persistAllowed(bytes32,address), isAllowedForDecryption(bytes32)
const call = { terms: '0x87ae3697', release: '0xd649dce4', balance: '0xc631f09a', reader: '0x1e2f86ba', open: '0xc0d02943' }
/** TermUnavailable(): a lock is still running, or there is none. So the lock is always read first. */
const TOO_EARLY = '0xdc205176'
const arg = (v: string) => v.slice(2).toLowerCase().padStart(64, '0')
const yes = (v: unknown) => {
  if (v === '0x' + '1'.padStart(64, '0')) return true
  if (v === '0x' + '0'.repeat(64)) return false
  throw new Mismatch('Unexpected answer')
}

export type Seen = { block: bigint; now: number; state: 'locked' | 'over' | 'released'; closed: Address }
export function openDemo(s: Shown, target = deployment!, request: typeof fetch = fetch) {
  const read = rpcReader(request), vault = target.queue
  const ask = (to: Address, data: string, block = 'latest', from?: Address) => read('eth_call', [{ to, data, ...(from && { from }) }, block])
  const list = async (code: Address, who: Address) => yes(await ask(network.acl, call.reader + arg(code) + arg(who)))
  const open = async (code: Address) => yes(await ask(network.acl, call.open + arg(code)))
  const head = async () => {
    const block = await read('eth_getBlockByNumber', ['latest', false]), now = Number(block.timestamp)
    if (!/^0x[1-9a-f][\da-f]*$/.test(block.number) || !Number.isSafeInteger(now) || now <= 0) throw new Mismatch('Unexpected block')
    return { block: BigInt(block.number), now }
  }
  return {
    /** What everybody can see about the two goals. */
    async look(): Promise<Seen> {
      if (await read('eth_chainId') !== '0x61' || keccak256(await read('eth_getCode', [vault, 'latest'])) !== target.runtimeHash)
        throw new Mismatch('Not our vault')
      const term = (goal: Address) => ask(vault, call.terms + arg(s.saver) + arg(goal))
      const [{ block, now }, terms, other, closed] = await Promise.all([head(), term(s.lock), term(s.closed),
        ask(vault, call.balance + arg(s.closed), 'latest', s.saver)])
      // The second goal is shown as one without a lock, so that is read as well.
      if (!/^0x[\da-f]{128}$/.test(terms) || other !== '0x' + '0'.repeat(128) || !word(closed)) throw new Mismatch('Unexpected answer')
      const amount = terms.slice(0, 66), until = Number(BigInt('0x' + terms.slice(66)))
      if (until === 0 && BigInt(amount) === 0n) {
        // The vault cannot empty a lock before its end, so this would be another goal or a node that is behind.
        if (now < s.until) throw new Mismatch('No lock')
        return { block, now, state: 'released', closed }
      }
      if (amount !== s.amount || until !== s.until) throw new Mismatch('Another lock')
      return { block, now, state: now < until ? 'locked' : 'over', closed }
    },
    /** Asks the vault, as the saver, to release the lock now. A question only: nothing is signed or sent. */
    async early(): Promise<{ seen: Seen; refused: boolean }> {
      const seen = await this.look()
      if (seen.state !== 'locked') return { seen, refused: false }
      try { await ask(vault, call.release + arg(s.lock), 'latest', s.saver) } catch (error) {
        if ((error as { refusal?: unknown }).refusal === TOO_EARLY) return { seen, refused: true }
        throw error
      }
      // No refusal is possible only if the lock ended between the two questions.
      const after = await this.look()
      if (after.state === 'locked') throw new Mismatch('No refusal')
      return { seen: after, refused: false }
    },
    /** May a new random address read the closed goal? Counts as closed only when the saver and the vault may, and the amount is not public. */
    async stranger(closed: Address): Promise<'closed'> {
      const who = ('0x' + [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join('')) as Address
      const [visitor, saver, contract, everybody] = await Promise.all([list(closed, who), list(closed, s.saver), list(closed, vault), open(closed)])
      if (visitor || everybody || !saver || !contract) throw new Mismatch('Unexpected permissions')
      return 'closed'
    },
    /** Opens the one amount that the saver made public. The engine loads only now, and no wallet is involved. */
    async amount(wait = 30000): Promise<bigint> {
      if (!await open(s.amount)) throw new Mismatch('Not public')
      const { openCipher } = await import('./cipher')
      const nobody = { request: () => Promise.reject(Error('There is no wallet here')) } as unknown as Parameters<typeof openCipher>[2]
      const engine = openCipher(s.saver, [], nobody)
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const { value } = await Promise.race([engine.publish(s.amount),
          new Promise<never>((_, fail) => { timer = setTimeout(() => fail(Error('Too slow')), wait) })])
        if (s.saved && value !== s.saved.value) throw new Mismatch('Another amount')
        return value
      } finally { clearTimeout(timer); engine.close() }
    },
  }
}
