export function pairedAddress(accounts: unknown): `0x${string}` {
  if (!Array.isArray(accounts) || accounts.length !== 1 ||
      typeof accounts[0] !== 'string' || !/^eip155:97:0x[0-9a-fA-F]{40}$/.test(accounts[0]))
    throw Error('Select one BSC Testnet account')
  const address = accounts[0].slice(10)
  if (BigInt(address) === 0n) throw Error('Invalid address')
  return address as `0x${string}`
}

export const permissions = {
  eip155: { chains: ['eip155:97'], methods: ['eth_accounts'], events: ['accountsChanged', 'chainChanged'] }
}

export function memoryStorage() {
  const entries = new Map<string, unknown>()
  return {
    async getKeys() { return [...entries.keys()] },
    async getEntries<T>() { return [...entries.entries()] as [string, T][] },
    async getItem<T>(key: string) { return entries.get(key) as T | undefined },
    async setItem<T>(key: string, value: T) { entries.set(key, value) },
    async removeItem(key: string) { entries.delete(key) },
  }
}
