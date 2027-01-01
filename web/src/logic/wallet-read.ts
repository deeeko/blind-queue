import { requestProviders } from 'mipd'
import { createWalletClient, custom } from 'viem'
import { network } from './network.ts'
import { fundingSnapshot, type Funding } from './funding.ts'

type Listener = () => void
export type Provider = {
  request(args: { method: string; params?: (string | boolean | {to:string;data:string})[] }): Promise<unknown>
  on(event: string, listener: Listener): void
  removeListener(event: string, listener: Listener): void
}
export type Choice = { provider: Provider; name: string; icon?: string }
export function discover(host: Window, update: (choices: Choice[]) => void) {
  const choices: Choice[] = []
  const announced = new Set<Provider>()
  function add(provider: any, label: unknown, icon?: unknown, modern = false) {
    const index = choices.findIndex(c => c.provider === provider)
    if (!provider || (index < 0 && choices.length >= 20) || (index >= 0 && (!modern || announced.has(provider))) ||
        ['request', 'on', 'removeListener'].some(key => typeof provider[key] !== 'function')) return
    const name = typeof label === 'string' && /^[a-zA-Z0-9 ._-]{1,32}$/.test(label)
      ? label.trim() : 'Browser wallet'
    if (modern) announced.add(provider)
    choices[index < 0 ? choices.length : index] = { provider, name: name || 'Browser wallet',
      icon: typeof icon === 'string' && icon.length <= 131072 &&
        /^data:image\/(png|webp|svg\+xml);base64,[a-z0-9+/=]+$/i.test(icon) ? icon : undefined }
    update([...choices])
  }
  const unwatch = requestProviders(detail => {
    let icon
    try { icon = detail?.info?.icon } catch { /* Optional metadata */ }
    try { add(detail?.provider, detail?.info?.name, icon, true) } catch { /* Ignore broken extensions. */ }
  })
  function scan() {
    try {
    const legacy = (host as Window & { ethereum?: Provider & { providers?: Provider[] } }).ethereum
    for (const provider of (Array.isArray(legacy?.providers) && legacy.providers.length
      ? legacy.providers.slice(0, 20) : announced.size ? [] : [legacy])) {
      try {
      const flags = provider as any
      add(provider, flags?.isOkxWallet || flags?.isOKExWallet ? 'OKX Wallet' :
        flags?.isRainbow ? 'Rainbow' : flags?.isCoinbaseWallet ? 'Coinbase Wallet' :
        flags?.isMetaMask ? 'MetaMask' : 'Browser wallet')
      } catch { /* Continue with the next provider. */ }
    }
    } catch { /* Discovery events still work without window.ethereum. */ }
  }
  host.addEventListener('ethereum#initialized', scan)
  scan()
  return () => {
    host.removeEventListener('ethereum#initialized', scan)
    unwatch?.()
  }
}

export type Status = { state: 'pending' | 'changed' | 'wrong' | 'declined' | 'error' | 'timeout' | 'locked' | 'busy' } |
  { state: 'ready'; account: string; gas: string; publicBalance: (signal:AbortSignal) => Promise<bigint>
    funding: (signal:AbortSignal) => Promise<Funding> }

function account(value: unknown) {
  if (!Array.isArray(value) || typeof value[0] !== 'string' ||
      !/^0x[a-f0-9]{40}$/i.test(value[0]) || BigInt(value[0]) === 0n) throw Error()
  return value[0].toLowerCase()
}

// One explicitly requested read. Never reuse a result after provider state changes.
export function checkWallet(provider: Provider, update: (value: Status) => void, timeout = 60000, resume = false, connectFirst = false,
  session?: { expected?: string; verified: (account:string)=>void }) {
  let active = true
  let prompting = false
  const events = ['chainChanged', 'disconnect', 'accountsChanged']
  const changed = () => finish({ state: 'changed' })
  const accounts = () => { if (!prompting) changed() }
  const timer = setTimeout(() => finish({ state: 'timeout' }), timeout)
  function finish(value?: Status) {
    if (!active) return
    active = false
    clearTimeout(timer)
    for (const event of events) {
      try { provider.removeListener(event, event === 'accountsChanged' ? accounts : changed) } catch {}
    }
    if (value) update(value)
  }
  async function read(method: string, params?: (string | boolean | {to:string;data:string})[]) {
    if (!active) throw Error()
    const result = await provider.request(params ? { method, params } : { method })
    if (!active) throw Error()
    return result
  }
  async function run() {
    update({ state: 'pending' })
    for (const event of events) provider.on(event, event === 'accountsChanged' ? accounts : changed)
    if (!connectFirst && await read('eth_chainId') !== '0x61') return finish({ state: 'wrong' })
    prompting = !resume
    const wallet = createWalletClient({ transport: custom(provider, { retryCount: 0 }) })
    const available = await (resume ? wallet.getAddresses() : wallet.requestAddresses())
    if (!active) return
    prompting = false
    if (Array.isArray(available) && !available.length && resume) return finish({ state: 'locked' })
    const selected = account(available)
    if (session?.expected && selected !== session.expected) return changed()
    if (await read('eth_chainId') !== '0x61') return finish({state: 'wrong'})
    if (account(await read('eth_accounts')) !== selected)
      return changed()
    const amount = await read('eth_getBalance', [selected, 'latest'])
    if (typeof amount !== 'string' || !/^0x(0|[1-9a-f][0-9a-f]{0,63})$/i.test(amount)) throw Error()
    if (account(await read('eth_accounts')) !== selected || await read('eth_chainId') !== '0x61')
      return changed()
    clearTimeout(timer)
    const units = BigInt(amount).toString().padStart(19, '0')
    const fraction = units.slice(-18).replace(/0+$/, '')
    if (active) session?.verified(selected)
    if (active) update({ state: 'ready', account: selected.slice(0, 6) + '…' + selected.slice(-4),
      gas: units.slice(0, -18) + (fraction ? '.' + fraction : ''),
      async funding(signal) {
        const verify = async () => {
          signal.throwIfAborted()
          if (account(await read('eth_accounts')) !== selected || await read('eth_chainId') !== '0x61') {
            changed()
            throw Error('Wallet changed')
          }
          signal.throwIfAborted()
        }
        await verify()
        const result = await fundingSnapshot(async (method,params)=>{
          signal.throwIfAborted()
          return read(method,params)
        },selected)
        await verify()
        return result
      },
      async publicBalance(signal) {
        async function verify() {
          signal.throwIfAborted()
          if (account(await read('eth_accounts')) !== selected || await read('eth_chainId') !== '0x61') {
            changed()
            throw Error('Wallet changed')
          }
          signal.throwIfAborted()
        }
        await verify()
        const balance = await read('eth_call', [{
          to: network.plain, data: '0x70a08231' + selected.slice(2).padStart(64,'0')
        }, 'latest'])
        await verify()
        if (typeof balance !== 'string' || !/^0x[0-9a-f]{64}$/i.test(balance)) throw Error('Bad response')
        return BigInt(balance)
      } })
  }
  run().catch(e => finish({ state: e?.code === 4001 ? 'declined' : e?.code === -32002 ? 'busy' : 'error' }))
  return () => finish()
}

export async function selectTestnet(provider: Provider, signal: AbortSignal,
  add?: { rpc: string; scan: string }) {
  signal.throwIfAborted()
  if (add && (add.rpc !== network.rpc || add.scan !== network.scan)) throw Error('Unexpected testnet settings')
  const client = createWalletClient({ transport: custom(provider, { retryCount: 0 }) })
  if (add) {
    await client.addChain({ chain: {
      id: 97, name: 'BNB Smart Chain Testnet',
      nativeCurrency: { name: 'Test BNB', symbol: 'tBNB', decimals: 18 },
      rpcUrls: { default: { http: [add.rpc] } },
      blockExplorers: { default: { name: 'BscScan', url: add.scan } },
      testnet: true,
    } })
  } else await client.switchChain({ id: 97 })
  // Wallets may resolve the prompt before their RPC endpoint changes.
  for (const delay of [0, 100, 200, 400, 800, 1000, 1500]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay))
    signal.throwIfAborted()
    const chain = await provider.request({method: 'eth_chainId'})
    signal.throwIfAborted()
    if (chain === '0x61') return true
  }
  return false
}
