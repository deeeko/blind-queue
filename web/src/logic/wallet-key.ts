const text = new TextEncoder()
type Provider = { request(call: { method: string; params?: any }): Promise<unknown> }

/** A key that only this wallet can make, made again each time and never stored.
 *  The wallet signs a fixed text with a random number in it. Somebody who copies this browser has the number, not the wallet. */
export async function walletKey(provider: Provider, account: string, salt: Uint8Array<ArrayBuffer>) {
  const copy = '0x' + Array.from(salt, b => b.toString(16).padStart(2, '0')).join('')
  const signature = await provider.request({ method: 'eth_signTypedData_v4', params: [account, JSON.stringify({
    domain: { name: 'Blintra saved plans', version: '1', chainId: 97 },
    types: {
      EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }],
      SavedPlans: [{ name: 'purpose', type: 'string' }, { name: 'wallet', type: 'address' }, { name: 'copy', type: 'bytes32' }],
    },
    primaryType: 'SavedPlans',
    message: { purpose: 'Lock or open the goal names saved in this browser. This moves no money.', wallet: account, copy },
  })] })
  if (typeof signature !== 'string' || !/^0x[\da-f]{130}$/i.test(signature)) throw Error('Unsupported signature')
  // Wallets write the last byte in two ways, so only the 64 bytes that never differ are used.
  const secret = Uint8Array.from(signature.slice(2, 130).match(/../g)!, pair => parseInt(pair, 16))
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey'])
  secret.fill(0)
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: text.encode('blintra:plans:97:v2:' + account.toLowerCase()) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
