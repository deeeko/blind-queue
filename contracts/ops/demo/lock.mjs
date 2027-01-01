// Reads the goals of one demo saver and decides whether its lock can be shown to visitors. Sends nothing.
import { encodeFunctionData, keccak256, parseAbi } from 'viem'

export const abi = parseAbi([
  'function goalCount() view returns (uint256)',
  'function goalAt(uint256) view returns (bytes32 id, bytes32 flexible, bytes32 locked, uint48 unlockAt)',
])
export const listAbi = parseAbi([
  'function allowForDecryption(bytes32[] handles)',
  'function isAllowedForDecryption(bytes32) view returns (bool)',
  'function persistAllowed(bytes32, address) view returns (bool)',
])
const none = handle => BigInt(handle) === 0n
const DAY = 86400n

/** `own` are wallets whose amounts must stay closed, so they are never offered. `old` is the record of an earlier visit. */
export async function inspectSaver(client, { vault, runtimeHash, list, own = [] }, saver, old = null) {
  const no = reason => ({ ready: false, reason })
  if (own.some(w => w.toLowerCase() === saver.toLowerCase()))
    return no('This is the wallet that created the vault. Its amounts must stay closed. Choose the separate demo wallet.')
  const code = await client.getCode({ address: vault })
  if (!code || keccak256(code) !== runtimeHash) return no('The vault could not be verified.')
  const { number: blockNumber, timestamp } = await client.getBlock()
  const at = { address: vault, abi, account: saver, blockNumber }
  const count = Number(await client.readContract({ ...at, functionName: 'goalCount' }))
  if (count > 50) return no('This wallet has too many goals for a demo.')
  const goals = await Promise.all([...Array(count).keys()].map(async i => {
    const [id, flexible, locked, until] = await client.readContract({ ...at, functionName: 'goalAt', args: [BigInt(i)] })
    return { id, flexible, locked, until: BigInt(until) }
  }))
  const ask = (functionName, args) => client.readContract({ address: list, abi: listAbi, functionName, args, blockNumber })
  // It must outlast the judging, so a short lock is never offered.
  const long = []
  for (const g of goals) if (g.until > timestamp + 30n * DAY && !none(g.locked)) long.push({ ...g, open: await ask('isAllowedForDecryption', [g.locked]) })
  // A lock that is public already comes first. This page never leads to a second public amount by itself.
  const shown = long.filter(g => g.open), choice = old ? shown.filter(g => g.id === old.lock && g.locked === old.amount) : shown.length ? shown : long
  if (old && !choice.length) return no('The recorded demo lock was not found in this wallet.')
  if (!choice.length) return no('No lock of more than 30 days was found in this wallet. Start one in the app first.')
  if (choice.length > 1) return no('This wallet has more than one long lock, so it is not clear which one to show. Use a demo wallet with only one.')
  const lock = choice[0]
  let closed
  for (const g of goals) if (!closed && g.id !== lock.id && (!old || g.id === old.closed) && g.until === 0n && !none(g.flexible) && !await ask('isAllowedForDecryption', [g.flexible])) closed = g
  if (!closed) return no(old ? 'The recorded second goal was changed: it needs money, no lock, and an amount that is not public.' :
    'A second goal with money and without a lock is needed. Add one in the app first.')
  for (const [handle, who] of [[lock.locked, saver], [lock.locked, vault], [closed.flexible, saver], [closed.flexible, vault]])
    if (!await ask('persistAllowed', [handle, who])) return no('The network’s list does not match these goals yet. Try again in a minute.')
  return { ready: true, open: lock.open,
    request: { to: list, data: encodeFunctionData({ abi: listAbi, functionName: 'allowForDecryption', args: [[lock.locked]] }) },
    record: { chainId: 97, vault, saver: saver.toLowerCase(), lock: lock.id, amount: lock.locked, until: Number(lock.until), closed: closed.id, saved: null } }
}
