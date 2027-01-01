// How much is the live vault used? Read only, no wallet. Prints totals and never an address.
//   node scripts/usage.mjs             reads what is new since the last time and prints the totals
//   node scripts/usage.mjs --publish   also writes them to contracts/results/testnet-use.json
//   node scripts/usage.mjs --add 0x…   counts one transaction from a part that could not be read
//   node scripts/usage.mjs --ours 0x…  remembers one more wallet of our own, so it never counts as a tester
// Public nodes drop old events, so run it at least once a day while people are testing. The addresses it has to
// remember to count people once stay in .usage/, which never leaves this computer.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { parseArgs } from 'node:util'

const root = resolve(import.meta.dirname, '..')
/** Counts wallets, not steps. `ours` are the builder's own wallets and never count as testers. In a round they count as one wallet together. */
export function tally(events, ours) {
  const own = user => ours.includes(user)
  const who = name => new Set(events.filter(e => e.name === name && !own(e.user)).map(e => e.user))
  const saved = who('Deposited'), asked = who('Requested'), collected = who('Withdrawn')
  const rounds = new Map()
  for (const e of events) if (e.name === 'Requested') rounds.set(e.round, (rounds.get(e.round) ?? new Set()).add(own(e.user) ? 'ours' : e.user))
  return {
    walletsThatSaved: saved.size,
    depositsByThem: events.filter(e => e.name === 'Deposited' && !own(e.user)).length,
    walletsThatAskedToWithdraw: asked.size,
    walletsThatCollected: collected.size,
    walletsThatDidBoth: [...saved].filter(u => collected.has(u)).length,
    roundsWithSeveralWallets: [...rounds.values()].filter(r => r.size > 1).length,
    mostWalletsInOneRound: Math.max(0, ...[...rounds.values()].map(r => r.size)),
  }
}

/** The same step can arrive twice, from a part that was tried again and from --add. */
export const once = events => [...new Map(events.map(e => [e.key, e])).values()]

/** Reads in pieces the node accepts. A gap is reported, never hidden. */
export async function collect(read, from, to, { step = 9000n, again = [], together = 3 } = {}) {
  const parts = again.map(([a, b]) => [BigInt(a), BigInt(b)])
  for (let a = from; a <= to; a += step) parts.push([a, a + step - 1n < to ? a + step - 1n : to])
  const events = [], missing = []
  for (let i = 0; i < parts.length; i += together) {
    const group = parts.slice(i, i + together)
    const results = await Promise.allSettled(group.map(([a, b]) => read(a, b)))
    results.forEach((r, n) => r.status === 'fulfilled' ? events.push(...r.value) : missing.push(group[n].map(String)))
  }
  return { events, missing }
}

if (import.meta.main) {
  const need = createRequire(resolve(root, 'contracts/package.json'))
  const { createPublicClient, http, parseAbi, parseEventLogs } = need('viem')
  const { bscTestnet } = need('viem/chains')
  const { values: want } = parseArgs({ options: { publish: { type: 'boolean' }, add: { type: 'string', multiple: true, default: [] }, ours: { type: 'string', multiple: true, default: [] } } })
  const record = JSON.parse(readFileSync(resolve(root, 'web/src/deployment.json'), 'utf8'))
  const abi = parseAbi(['event Deposited(address indexed user)', 'event Requested(uint256 indexed round, address indexed user)', 'event Withdrawn(address indexed user)', 'function depositCount() view returns (uint32)'])
  const row = l => ({ name: l.eventName, user: l.args.user.toLowerCase(), ...(l.args.round === undefined ? {} : { round: String(l.args.round) }), key: l.transactionHash + l.logIndex })
  const link = url => createPublicClient({ chain: bscTestnet, transport: http(url, { timeout: 15000, retryCount: 2 }) })
  const node = link('https://bsc-testnet-rpc.publicnode.com')
  if (await node.getChainId() !== 97) throw Error('Wrong network')
  const folder = resolve(root, '.usage'), file = resolve(folder, 'seen.json')
  const seen = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { block: String(record.block), events: [], missing: [] }
  // The demo saver is ours as well, so it must never look like a tester. Once known, our wallets stay known.
  for (const wallet of want.ours) if (!/^0x[\da-f]{40}$/i.test(wallet)) throw Error('Not a wallet address')
  const demo = JSON.parse(readFileSync(resolve(root, 'web/src/demo-lock.json'), 'utf8'))
  seen.ours = [...new Set([...(seen.ours ?? []), record.deployer, demo?.saver, ...want.ours].filter(Boolean).map(w => w.toLowerCase()))]
  const head = (await node.getBlock({ blockTag: 'finalized' })).number
  const { events, missing } = await collect(async (fromBlock, toBlock) =>
    (await node.getLogs({ address: record.vault, events: abi.filter(x => x.type === 'event'), fromBlock, toBlock, strict: true })).map(row),
    BigInt(seen.block) + 1n, head, { again: seen.missing })
  for (const hash of want.add) {
    const { logs } = await link('https://data-seed-prebsc-1-s1.bnbchain.org:8545').getTransactionReceipt({ hash })
    events.push(...parseEventLogs({ abi, logs: logs.filter(l => l.address.toLowerCase() === record.vault.toLowerCase()) }).map(row))
  }
  seen.events = once([...seen.events, ...events])
  seen.missing = missing // Parts that failed before were tried again.
  seen.block = String(head)
  // The vault counts every deposit itself. If both numbers are equal, no deposit is missing from the totals.
  const depositsCountedByTheVault = await node.readContract({ address: record.vault, abi, functionName: 'depositCount' })
  mkdirSync(folder, { recursive: true })
  writeFileSync(file, JSON.stringify(seen, null, 1))
  const result = { network: 'BSC Testnet (97)', vault: record.vault, upToBlock: seen.block, readAt: new Date().toISOString().slice(0, 16) + 'Z',
    note: 'Public events only. The builder’s own wallets are left out, except in the two lines about rounds, where they count as one wallet together. One person can use several wallets, so these are wallets, not people. Steps in blocksNotRead are missing, unless they were added by their number. If the two deposit counts are equal, no deposit is missing.',
    ...tally(seen.events, seen.ours), depositsCountedByTheVault,
    depositsCountedHere: seen.events.filter(e => e.name === 'Deposited').length, blocksNotRead: seen.missing }
  console.log(JSON.stringify(result, null, 2))
  if (want.publish) writeFileSync(resolve(root, 'contracts/results/testnet-use.json'), JSON.stringify(result, null, 2) + '\n')
}
