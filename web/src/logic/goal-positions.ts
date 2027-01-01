import {parseAbi, type Address, type PublicClient, type Hex} from 'viem'

const abi = parseAbi([
  'function goalCount() view returns (uint256)',
  'function goalAt(uint256 index) view returns (bytes32,bytes32,bytes32,uint48)',
])
const word = (s: string) => typeof s === 'string' && /^0x[0-9a-fA-F]{64}$/.test(s)
const address = (s: string) => /^0x[0-9a-fA-F]{40}$/.test(s) && BigInt(s) !== 0n

// A ciphertext handle is neither a decrypted balance nor evidence of funding.
// Keep the cursor in memory and discard the whole session on a wallet or network change.
export async function positions(client: PublicClient, vault: Address, owner: Address,
  current: () => string | undefined, signal: AbortSignal, chain = 31337) {
  function active() {
    signal.throwIfAborted()
    if (current()?.toLowerCase() !== owner.toLowerCase()) throw Error('Account changed')
  }
  async function network() {
    active()
    if (await client.getChainId() !== chain) throw Error('Wrong network')
    active()
  }
  if (!address(vault) || !address(owner)) throw Error('Invalid context')
  await network()
  const block = await client.getBlock({blockTag:'latest'})
  const {number:blockNumber,hash} = block
  if (!word(hash) || BigInt(hash) === 0n || typeof blockNumber !== 'bigint' || blockNumber < 0n)
    throw Error('Invalid snapshot')
  const scope = {account:owner,address:vault,abi,blockNumber}
  active()
  const count = await client.readContract({...scope,functionName:'goalCount'})
  if (typeof count !== 'bigint' || count < 0n || count >= 2n**256n) throw Error('Invalid count')
  let cursor = 0n
  let busy = false
  const seen = new Set<string>()
  return async function next() {
    if (busy) throw Error('Read in progress')
    busy = true
    try {
      await network()
      const rows: {id:Hex;flexible:Hex;locked:Hex;unlockAt:number}[] = []
      const ids = new Set<string>()
      for (let i=cursor;i<count && rows.length<10;i++) {
        active()
        const [id,flexible,locked,unlockAt] = await client.readContract({...scope,functionName:'goalAt',args:[i]})
        if (!word(id) || BigInt(id)===0n || !word(flexible) || BigInt(flexible)===0n ||
            !word(locked) || !Number.isSafeInteger(unlockAt) || unlockAt<0 || unlockAt>=2**48 ||
            (unlockAt===0) !== (BigInt(locked)===0n) || seen.has(id.toLowerCase()) || ids.has(id.toLowerCase()))
          throw Error('Inconsistent position')
        ids.add(id.toLowerCase())
        rows.push({id,flexible,locked,unlockAt})
      }
      const check = await client.getBlock({blockNumber})
      if (check.hash!==hash || check.number!==blockNumber) throw Error('Snapshot changed')
      await network()
      active()
      for (const id of ids) seen.add(id)
      cursor += BigInt(rows.length)
      return {rows,more:cursor<count,blockNumber,hash}
    } finally { busy=false }
  }
}
