// Read only: does the vault on BSC Testnet run the code in this repository? Compile the contracts first, then run
//   node contracts-reference/ops/deploy/match.mjs
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { keccak256 } from 'viem'
import { network } from '../../../web/src/network.ts'
import { expectedRuntime, loadBuild } from './build.mjs'
import { publicReader } from './verify.mjs'

// The compiler ends each contract with a record of its source text. It never runs. It changes with any name or comment.
const RECORD = /^a264697066735822[0-9a-f]{68}64736f6c6343[0-9a-f]{6}0033$/
function split(code) {
  const at = code.length - 106
  if (!/^0x([0-9a-f]{2})+$/.test(code) || !RECORD.test(code.slice(at))) throw Error('This code has no readable source record.')
  return { program: code.slice(0, at), source: code.slice(at) }
}

/** 'exact', 'program' when only the record of the source text differs, or 'different'. */
export function compare(live, local) {
  const a = split(live.toLowerCase()), b = split(local.toLowerCase())
  return a.program !== b.program ? 'different' : a.source === b.source ? 'exact' : 'program'
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const record = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../web/src/deployment.json'), 'utf8'))
  const read = publicReader()
  if (await read('eth_chainId') !== '0x61') throw Error('Wrong network')
  const live = await read('eth_getCode', [record.vault, 'latest'])
  const result = compare(live, expectedRuntime(loadBuild(), record.deployer, record.vault))
  console.log('Vault', record.vault, 'on chain', network.id)
  console.log('Same code as the deployment record:', keccak256(live) === record.runtimeHash ? 'yes' : 'NO')
  console.log('Same code as this repository:', { exact: 'yes, every byte', different: 'NO',
    program: 'yes, every instruction. Only the record of the source text differs, because names or comments changed since.' }[result])
  if (result === 'different' || keccak256(live) !== record.runtimeHash) process.exitCode = 1
}
