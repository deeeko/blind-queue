// Everything the page decides, without any drawing. Used by the page and by its tests.
export const CHAIN = '0x61'
const HASH = /^0x[0-9a-f]{64}$/i
const QUANTITY = /^0x(0|[1-9a-f][0-9a-f]{0,63})$/i
const ADDRESS = /^0x[0-9a-f]{40}$/i
const KEY = 'blintra-deployment'
export const cleanHash = text => {
  const found = String(text).trim().match(/^(?:https:\/\/testnet\.bscscan\.com\/tx\/)?(0x[0-9a-f]{64})\/?$/i)
  return found ? found[1].toLowerCase() : null
}

// Wallets announce themselves (EIP-6963). Older ones only fill window.ethereum.
export function findWallets(host, update) {
  const found = []
  let announced = false
  function add(provider, label, icon) {
    if (!provider || typeof provider.request !== 'function' || found.length >= 20 ||
        found.some(w => w.provider === provider)) return
    const name = typeof label === 'string' && /^[a-zA-Z0-9 ._-]{1,32}$/.test(label.trim()) ? label.trim() : 'Browser wallet'
    found.push({ provider, name, icon: typeof icon === 'string' && icon.length <= 131072 &&
      /^data:image\/(png|webp|svg\+xml);base64,[a-z0-9+/=]+$/i.test(icon) ? icon : null })
    update([...found])
  }
  function heard(event) {
    try {
      const { provider, info } = event.detail
      if (!announced) found.length = 0 // The same wallet may also be in window.ethereum.
      announced = true
      add(provider, info?.name, info?.icon)
    } catch { /* Ignore a broken extension. */ }
  }
  function older() {
    try {
      if (announced) return
      const many = host.ethereum?.providers
      for (const provider of Array.isArray(many) && many.length ? many.slice(0, 20) : [host.ethereum])
        add(provider, provider?.isOkxWallet || provider?.isOKExWallet ? 'OKX Wallet' : provider?.isRainbow ? 'Rainbow' :
          provider?.isCoinbaseWallet ? 'Coinbase Wallet' : provider?.isMetaMask ? 'MetaMask' : 'Browser wallet')
    } catch { /* Announcements still work. */ }
  }
  host.addEventListener('eip6963:announceProvider', heard)
  host.addEventListener('ethereum#initialized', older)
  host.dispatchEvent(new Event('eip6963:requestProvider'))
  older()
}

export function codeOf(error) {
  for (let e = error, depth = 0; e && depth < 5; e = e.cause ?? e.data?.originalError, depth++)
    if (typeof e.code === 'number') return e.code
  return error?.code
}
// The wallet's own words, short and shown as plain text only.
export function reasonOf(error) {
  let words = ''
  for (let e = error, depth = 0; e && depth < 5 && !words; e = e.cause ?? e.data?.originalError, depth++)
    if (typeof e.message === 'string') words = e.message.replace(/\s+/g, ' ').trim().slice(0, 160)
  const code = codeOf(error)
  return [words, code === undefined ? '' : '(' + String(code).slice(0, 24) + ')'].filter(Boolean).join(' ')
}

async function quantity(provider, method, params) {
  const value = await provider.request(params ? { method, params } : { method })
  if (typeof value !== 'string' || !QUANTITY.test(value)) throw Error('Unexpected answer from the wallet')
  return BigInt(value)
}
async function selected(provider, method = 'eth_accounts') {
  const list = await provider.request({ method })
  if (!Array.isArray(list) || !list.length) return null
  if (!ADDRESS.test(list[0]) || BigInt(list[0]) === 0n) throw Error('Unexpected answer from the wallet')
  return list[0].toLowerCase()
}
const chainOf = async provider => {
  const value = await quantity(provider, 'eth_chainId')
  return '0x' + value.toString(16)
}

export const connect = provider => selected(provider, 'eth_requestAccounts')

// Read what the person should know before deciding. Sends nothing.
export async function survey(provider, plan) {
  const account = await selected(provider)
  if (!account) return { state: 'locked' }
  const chain = await chainOf(provider)
  if (chain !== CHAIN) return { state: 'wrong', account, chain }
  const balance = await quantity(provider, 'eth_getBalance', [account, 'latest'])
  const price = await quantity(provider, 'eth_gasPrice')
  let gas
  try { gas = await quantity(provider, 'eth_estimateGas', [{ from: account, data: plan.creation, value: '0x0' }]) } catch {
    return balance === 0n ? { state: 'poor', account, balance, fee: null, most: null } : { state: 'noFee', account, balance }
  }
  const limit = gas + gas / 5n
  if (gas < 1_000_000n || limit > 16_000_000n) return { state: 'noFee', account, balance }
  const view = { account, balance, limit, fee: gas * price, most: limit * price }
  if (await selected(provider) !== account || await chainOf(provider) !== CHAIN) return { state: 'changed' }
  return { state: balance < view.most ? 'poor' : 'ready', ...view }
}

export async function switchNetwork(provider, plan, wait = ms => new Promise(done => setTimeout(done, ms))) {
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN }] })
  } catch (error) {
    if (codeOf(error) !== 4902) throw error
    await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CHAIN,
      chainName: 'BNB Smart Chain Testnet', nativeCurrency: { name: 'Test BNB', symbol: 'tBNB', decimals: 18 },
      rpcUrls: [plan.rpc], blockExplorerUrls: [plan.scan] }] })
  }
  for (const delay of [0, 100, 200, 400, 800, 1500]) {
    await wait(delay)
    if (await chainOf(provider) === CHAIN) return true
  }
  return false
}

// A note kept in this browser. It is written before the wallet opens and removed only when the outcome is known.
export function notebook(storage) {
  return {
    read() {
      const text = storage.getItem(KEY)
      if (text === null) return null
      try {
        const note = JSON.parse(text)
        if (note?.step === 'sent' && HASH.test(note.hash)) return note
        if (note?.step === 'asking') return note
      } catch { /* Unreadable means unknown. */ }
      return { step: 'asking', from: null }
    },
    write(note) {
      const text = JSON.stringify(note)
      storage.setItem(KEY, text)
      if (storage.getItem(KEY) !== text) throw Error('This browser cannot keep a note')
    },
    clear() { storage.removeItem(KEY) },
  }
}

// Only helps to settle an unclear outcome later. Some wallets refuse this or never answer, and that must not stop a deployment.
async function transactions(provider, account, limit = 4000) {
  const count = tag => quantity(provider, 'eth_getTransactionCount', [account, tag])
  let timer
  const late = new Promise(done => { timer = setTimeout(done, limit, null) })
  const both = Promise.all([count('latest'), count('pending')])
    .then(([latest, pending]) => String(latest > pending ? latest : pending)).catch(() => null)
  return Promise.race([both, late]).finally(() => clearTimeout(timer))
}

// These answers mean the wallet refused before it signed anything.
const REFUSED = [4001, 4100, 4200, -32601, -32602, 'ACTION_REJECTED']

/** The only place that asks the wallet to send. It asks once and never repeats itself. */
export function sendOnce({ provider, account, plan, notes, api, locks }) {
  return locks.request('blintra-deployment', { ifAvailable: true }, async lock => {
    if (!lock) return { outcome: 'busy' }
    if (notes.read()) return { outcome: 'unknown' }
    const status = await api.status()
    if (!status.canSend) return { outcome: 'known' }
    if (status.creationHash !== plan.creationHash) return { outcome: 'newPlan' }
    const view = await survey(provider, plan)
    if (view.state !== 'ready' || view.account !== account) return { outcome: 'changed' }
    const count = await transactions(provider, account)
    notes.write({ step: 'asking', from: account, count, at: Date.now() })
    let hash
    try {
      hash = await provider.request({ method: 'eth_sendTransaction', params: [{ from: account, data: plan.creation,
        value: '0x0', gas: '0x' + view.limit.toString(16), chainId: CHAIN }] })
    } catch (error) {
      if (!REFUSED.includes(codeOf(error))) return { outcome: 'unknown' }
      notes.clear()
      return codeOf(error) === 4001 || codeOf(error) === 'ACTION_REJECTED' ? { outcome: 'declined' } : { outcome: 'refused', reason: reasonOf(error) }
    }
    if (typeof hash !== 'string' || !HASH.test(hash)) return { outcome: 'unknown' }
    hash = hash.toLowerCase()
    // Even without a note, the hash goes on to the checker.
    try { notes.write({ step: 'sent', hash, from: account }) } catch { /* The earlier note still blocks a second try. */ }
    return { outcome: 'sent', hash }
  })
}

// Hand a hash to the local checker. The note goes only once the checker has it.
export async function report({ hash, notes, api }) {
  const answer = await api.submit(hash)
  if (answer.ok) notes.clear()
  return answer
}

// Before accepting a pasted hash, make sure this wallet sent it.
export async function sentByMe(provider, hash) {
  const account = await selected(provider)
  if (!account) return 'locked'
  if (await chainOf(provider) !== CHAIN) return 'wrong'
  const tx = await provider.request({ method: 'eth_getTransactionByHash', params: [hash] })
  if (!tx) return 'missing'
  return typeof tx.from === 'string' && tx.from.toLowerCase() === account ? 'yes' : 'no'
}

// Has the address sent anything since the unanswered request?
export async function movedSince(provider, note) {
  if (!note?.from || !/^\d+$/.test(note.count ?? '')) return 'unclear'
  if (await chainOf(provider) !== CHAIN) return 'wrong'
  const count = await transactions(provider, note.from)
  return count === null ? 'unclear' : BigInt(count) > BigInt(note.count) ? 'yes' : 'no'
}

export function amount(wei) {
  if (wei > 0n && wei < 10n ** 12n) return 'under 0.000001'
  const text = (wei / 10n ** 12n).toString().padStart(7, '0')
  return text.slice(0, -6) + '.' + (text.slice(-6).replace(/0+$/, '') || '0')
}
