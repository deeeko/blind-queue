type Sealed = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
const text = new TextEncoder()

/** Fills up with spaces, which JSON ignores, so the stored size does not show how much is inside. */
export function padded(plain: string, block: number) {
  const bytes = text.encode(plain)
  const out = new Uint8Array(Math.max(1, Math.ceil(bytes.length / block)) * block).fill(32)
  out.set(bytes)
  return out
}

/** One encrypted note in this browser. The browser makes the key and never hands out its bytes, so copied text is useless
 *  without it. It cannot protect against someone who controls this browser or a harmful script on this page. */
export function sealedNote(database: string, block: number) {
  const table = 'notes', slot = 'all', label = text.encode('blintra:97:' + database + ':v1')
  async function use<T>(mode: IDBTransactionMode, job: (store: IDBObjectStore) => IDBRequest<T>) {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const ask = indexedDB.open(database, 1)
      ask.onupgradeneeded = () => ask.result.createObjectStore(table)
      ask.onsuccess = () => resolve(ask.result)
      ask.onerror = () => reject(Error('No storage'))
    })
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(table, mode), ask = job(tx.objectStore(table))
        tx.oncomplete = () => resolve(ask.result)
        tx.onabort = tx.onerror = () => reject(Error('No storage'))
      })
    } finally { db.close() }
  }
  return {
    /** Undefined when there is none, or when it does not open. */
    async read() {
      const row = await use<Sealed | undefined>('readonly', s => s.get(slot))
      if (!row) return
      try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: row.iv, additionalData: label }, row.key, row.data)) } catch { return }
    },
    /** Every write gets a new key, so an older copy of the storage opens nothing newer. */
    async write(plain: string) {
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: label }, key, padded(plain, block))
      await use('readwrite', s => s.put({ key, iv, data } satisfies Sealed, slot))
    },
    async erase() { await use('readwrite', s => s.delete(slot)) },
  }
}

/** Reading, changing and writing happen as one turn, also across tabs, so nothing is lost. */
export function turns(name: string) {
  let line: Promise<unknown> = Promise.resolve()
  return <T>(job: () => Promise<T>): Promise<T> => {
    const next = line.then(() => globalThis.navigator?.locks ? navigator.locks.request(name, job) as Promise<T> : job())
    line = next.catch(() => {})
    return next
  }
}
