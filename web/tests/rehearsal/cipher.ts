import type { Cipher, Pair } from '../../src/logic/cipher'
import type { Address } from '../../src/logic/network'
import { verifyTypedData } from 'viem'

// Never part of the published site. The test page answers with the local simulator's encryption.
const ask = (name: string, ...args: string[]): Promise<any> => (window as any).rehearse(name, args)
export function openCipher(owner: Address, _scope: readonly Address[], signer: any, _both = true): Cipher {
  let signed = false
  return {
    encrypt: (contract, amount) => ask('encrypt', contract, owner, String(amount)),
    async reveal(pairs: readonly Pair[]) {
      if (!signed) {
        const note = { domain: { name: 'Rehearsal', chainId: 97 }, types: { Read: [{ name: 'owner', type: 'address' }] }, primaryType: 'Read', message: { owner } } as const
        if (signer.signTypedData) await signer.signTypedData({ account: owner, ...note })
        else {
          // A link that opens a proof signs by itself, so here the signature is real and can be checked.
          const signature = await signer.request({ method: 'eth_signTypedData_v4', params: [owner, JSON.stringify(note)] })
          if (!await verifyTypedData({ address: owner, ...note, signature })) throw Error('Wrong signature')
        }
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
