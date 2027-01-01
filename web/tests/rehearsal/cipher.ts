import type { Cipher, Pair } from '../../src/logic/cipher'
import type { Address } from '../../src/logic/network'

// Never part of the published site. The test page answers with the local simulator's encryption.
const ask = (name: string, ...args: string[]): Promise<any> => (window as any).rehearse(name, args)
export function openCipher(owner: Address, _scope: readonly Address[], signer: any): Cipher {
  let signed = false
  return {
    encrypt: (contract, amount) => ask('encrypt', contract, owner, String(amount)),
    async reveal(pairs: readonly Pair[]) {
      if (!signed) {
        await signer.signTypedData({ account: owner, domain: { name: 'Rehearsal', chainId: 97 },
          types: { Read: [{ name: 'owner', type: 'address' }] }, primaryType: 'Read', message: { owner } })
        signed = true
      }
      return Promise.all(pairs.map(async p => BigInt(await ask('reveal', p.contract, owner, p.handle))))
    },
    async publish(handle) {
      const { value, proof } = await ask('publish', handle)
      return { value: BigInt(value), proof }
    },
    close() {},
  }
}
