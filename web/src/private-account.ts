export type Display<T> = T | 'hidden' | 'loading' | 'error'
/** A private reading waits for a signature, so it gets three minutes. It stays up for fifteen, because a withdrawal
 *  round takes six and its buttons must not disappear while the saver is waiting for them. */
export const liveReading = { timeout: 180000, lifetime: 900000 }
export function balanceSession<T>(display:(v:Display<T>)=>void, timeout=15000, lifetime=30000) {
  let active: AbortController | undefined
  let timer: ReturnType<typeof setTimeout>
  function discard() {
    clearTimeout(timer)
    active?.abort()
    active = undefined
  }
  function hide() { discard(); display('hidden') }
  function fail() { discard(); display('error') }
  return {hide, discard, async reveal(read:(signal:AbortSignal)=>Promise<T>) {
    if (active) return
    const controller = active = new AbortController()
    display('loading')
    timer = setTimeout(fail,timeout)
    try {
      const result = await read(controller.signal)
      if (active !== controller) return
      clearTimeout(timer)
      timer = setTimeout(hide,lifetime)
      display(result)
    } catch {
      if (active === controller) fail()
    }
  }}
}
