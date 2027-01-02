import type { WalletClient } from 'viem'
import type { Address } from './network'

export type Pair = { handle: Address; contract: Address }
export type Cipher = {
  encrypt(contract: Address, amount: bigint): Promise<readonly [Address, Address]>
  reveal(pairs: readonly Pair[], now: number): Promise<bigint[]>
  publish(handle: Address): Promise<{ value: bigint; proof: Address }>
  /** Forgets the reading key and stops any work. */
  close(): void
}
// The worker may only ask the wallet for these. It can never ask for a transaction.
const allowed = ['eth_signTypedData_v4', 'eth_chainId', 'eth_accounts']

/** One background worker. It starts with its first job. */
function lane(owner: Address, scope: readonly Address[], signer: WalletClient) {
  const jobs = new Map<number, { done(value: any): void; fail(error: unknown): void }>()
  let count = 0
  let signed = false
  let worker: Worker | undefined
  function stop(reason: string) {
    worker?.terminate()
    worker = undefined
    signed = false
    for (const job of jobs.values()) job.fail(Error(reason))
    jobs.clear()
  }
  function begin() {
    const next = worker = new Worker(new URL('./cipher-worker.ts', import.meta.url), { type: 'module' })
    next.onerror = () => { if (worker === next) stop('Encryption stopped') }
    next.onmessage = async ({ data }) => {
      if (data.type === 'result') {
        const job = jobs.get(data.id)
        jobs.delete(data.id)
        if (!data.error) return job?.done(data.value)
        job?.fail(Object.assign(Error(data.error.message), { code: data.error.code }))
        // An engine that failed to load stays broken, so the next try gets a new worker. A worker that holds the
        // saver's reading permission is kept, because a new one would have to ask for the signature again.
        if (worker === next && !signed && !jobs.size) stop('Encryption stopped')
        return
      }
      if (data.type !== 'wallet') return
      const answer = (more: object) => { if (worker === next) next.postMessage({ type: 'answer', id: data.id, ...more }) }
      if (!allowed.includes(data.method)) return answer({ error: { message: 'Not allowed' } })
      try {
        const value = await signer.request({ method: data.method, params: data.params } as any)
        if (worker === next && data.method === 'eth_signTypedData_v4') signed = true
        answer({ value })
      } catch (error: any) {
        let code
        for (let e = error, i = 0; e && i < 8 && code === undefined; e = e.cause, i++) if (typeof e.code === 'number') code = e.code
        answer({ error: { message: 'The wallet did not sign', code } })
      }
    }
    next.postMessage({ type: 'open', owner, scope })
    return next
  }
  return { stop, run<T>(type: string, ...input: unknown[]): Promise<T> {
    return new Promise((done, fail) => {
      const id = ++count
      jobs.set(id, { done, fail })
      ;(worker ?? begin()).postMessage({ type, id, input })
    })
  } }
}

/** Loaded only when a saver acts. The work and the reading key live in workers, so the page never freezes.
 *  `both` is false for somebody who only reads, so Zama's large public key is not fetched for nothing. */
export function openCipher(owner: Address, scope: readonly Address[], signer: WalletClient, both = true): Cipher {
  // Reading and encrypting are apart, so a failure in one never costs the other.
  const reader = lane(owner, scope, signer), locker = lane(owner, scope, signer)
  let closed = false
  let warmed = !both
  const run = <T>(where: typeof reader, type: string, ...input: unknown[]) =>
    closed ? Promise.reject<T>(Error('Closed')) : where.run<T>(type, ...input)
  return {
    encrypt: (contract, amount) => run(locker, 'encrypt', contract, amount),
    async reveal(pairs, now) {
      const values = await run<bigint[]>(reader, 'reveal', pairs, now)
      // Zama's public key is large. It is fetched after the numbers are shown, so neither waits for the other.
      if (!warmed && !closed) { warmed = true; run(locker, 'warm').catch(() => { /* The first encryption tries again and reports a failure. */ }) }
      return values
    },
    publish: handle => run(reader, 'publish', handle),
    close() { closed = true; reader.stop('Closed'); locker.stop('Closed') },
  }
}
