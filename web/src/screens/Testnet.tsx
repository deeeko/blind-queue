import { useState } from 'react'
import { createPublicClient, http, keccak256, parseAbi } from 'viem'
import { bscTestnet } from 'viem/chains'
import { explorer, network, type Target } from '../logic/network'
import { Button, Panel } from './ui'

const abi = parseAbi([
  'function token() view returns (address)',
  'function J() view returns (uint16)',
  'function CAP() view returns (uint64)',
  'function FEE_SHIFT() view returns (uint8)',
  'function currentRound() view returns (uint256)',
  'function rounds(uint256) view returns (uint8,uint48,uint48,uint48,uint32,bytes32,bytes32)',
])

export async function inspect(target: Target) {
  const client = createPublicClient({
    chain: bscTestnet,
    ccipRead: false,
    transport: http(network.rpc, { retryCount: 1, timeout: 12000,
      fetchOptions: { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' } }),
  })
  if ((await client.getChainId()) !== 97) throw Error('Unexpected chain')
  const block = await client.getBlock({ blockTag: 'finalized' })
  const blockNumber = block.number
  if (!blockNumber || !block.hash || BigInt(block.hash) === 0n) throw Error('Missing finality')
  const address = target.queue
  const code = await client.getCode({ address, blockNumber })
  if (!code || keccak256(code) !== target.runtimeHash)
    throw Error('Unexpected code')
  const params = { address, abi, blockNumber }
  const [token, grid, cap, shift, id] = await Promise.all([
    client.readContract({ ...params, functionName: 'token' }),
    client.readContract({ ...params, functionName: 'J' }),
    client.readContract({ ...params, functionName: 'CAP' }),
    client.readContract({ ...params, functionName: 'FEE_SHIFT' }),
    client.readContract({ ...params, functionName: 'currentRound' }),
  ])
  if (
    token.toLowerCase() !== network.token.toLowerCase() ||
    grid !== 256 ||
    cap !== 10n ** 15n ||
    shift !== 8 ||
    id < 1n
  )
    throw Error('Unexpected configuration')
  const [phase, closesAt, , , count] = await client.readContract({
    ...params,
    functionName: 'rounds',
    args: [id],
  })
  if (phase !== 1 && phase !== 2) throw Error('Unexpected round')
  const last = await client.getBlock({ blockNumber })
  if (last.hash !== block.hash || last.number !== blockNumber || await client.getChainId() !== 97)
    throw Error('Network changed')
  return (
    'Round ' +
    id +
    ' · ' +
    (phase === 1
      ? 'Open until ' + new Date(closesAt * 1000).toUTCString()
      : 'Closed') +
    ' · ' +
    count +
    ' requesting wallets at block ' +
    blockNumber
  )
}
export default function Testnet({ target }: { target: Target }) {
  const [status, setStatus] = useState('')
  async function check() {
    setStatus('Checking…')
    try {
      setStatus(await inspect(target))
    } catch {
      setStatus('Could not verify the pool configuration. Try again later.')
    }
  }
  return (
    <Panel>
      <h2>Public round</h2>
      <p>
        Read the pool settings and current round from the testnet RPC. No wallet
        needed.
      </p>
      <div className="withdraw-actions">
        <a
          href={explorer('address', target.queue)!}
          target="_blank"
          rel="noreferrer"
        >
          Pool on BscScan
        </a>
        <Button disabled={status === 'Checking…'} onClick={check}>
          Read round
        </Button>
      </div>
      <p role="status">{status}</p>
    </Panel>
  )
}
