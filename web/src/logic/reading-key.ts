const IDLE = 30 * 60_000

/** A permission that starts in the future opens nothing. The chain's clock and this device's clock both have to have passed its start. */
export const startsAt = (chain: number, device = Date.now()) => Math.min(chain, Math.floor(device / 1000)) - 60

/** Holds one reading permission for as long as it is used. Somebody who finds this page open later has to ask the wallet again. */
export function readingKey<T extends { until: number }>(make: (now: number) => Promise<T>, idle = IDLE, clock = () => Date.now()) {
  let held: Promise<T> | undefined
  let used = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function forget() { held = undefined; clearTimeout(timer) }
  /** The timer frees the memory. The comparison with the clock also holds after the computer was asleep. */
  function touch() {
    used = clock()
    clearTimeout(timer)
    timer = setTimeout(forget, idle)
  }
  async function get(now: number): Promise<T> {
    if (held && clock() - used >= idle) forget()
    const first = held
    if (first) {
      // A reading that started first is waited for. If the wallet declines it, that answer counts for both.
      const known = await first
      if (known.until > now + 300) { touch(); return known }
      if (held !== first) return get(now)
    }
    // Counted as used from here, so a second reading meanwhile waits for the same signature.
    used = clock()
    const next = held = make(now)
    try { const made = await next; touch(); return made } catch (error) { if (held === next) forget(); throw error }
  }
  return { get, forget }
}

/** Amounts that were opened. They go as soon as the key that opened them would, so no old number stays readable without it. */
export function openedAmounts<K, V>(idle = IDLE, clock = () => Date.now()) {
  let held = new Map<K, V>()
  let used = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function forget() { held = new Map(); clearTimeout(timer) }
  return { forget,
    /** Counts as use. A reading keeps the map it started with, also when it takes long. */
    get() {
      if (clock() - used >= idle) forget()
      used = clock()
      clearTimeout(timer)
      timer = setTimeout(forget, idle)
      return held
    } }
}
