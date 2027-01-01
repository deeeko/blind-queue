// Decide from public network data alone whether one transaction created the reviewed vault.
import { decodeAbiParameters, encodeFunctionData, getAddress, getContractAddress, keccak256,
  parseAbi, stringToHex, zeroHash } from 'viem'
import { network } from '../../../web/src/logic/network.ts'
import { expectedRuntime, fixedValues } from './build.mjs'

export const HASH = /^0x[0-9a-f]{64}$/
const QUANTITY = /^0x(0|[1-9a-f][0-9a-f]{0,15})$/
const ADDRESS = /^0x[0-9a-f]{40}$/i
const abi = parseAbi([
  'function steward() view returns (address)',
  'function token() view returns (address)',
  'function adapter() view returns (address)',
  'function roundLength() view returns (uint48)',
  'function cooling() view returns (uint48)',
  'function pausedUntil() view returns (uint48)',
  'function depositsOpen() view returns (bool)',
  'function currentRound() view returns (uint256)',
  'function hasRole(bytes32,address) view returns (bool)',
])
const ROLES = { administrator: zeroHash, operator: keccak256(stringToHex('OPERATOR_ROLE')),
  guardian: keccak256(stringToHex('GUARDIAN_ROLE')) }
const GRANTED = keccak256(stringToHex('RoleGranted(bytes32,address,address)'))
const REVOKED = keccak256(stringToHex('RoleRevoked(bytes32,address,address)'))
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase()

// An answer that does not add up says nothing about the vault. Ask again later.
class Unclear extends Error {}
function clear(ok, what) {
  if (!ok) throw new Unclear('The network gave an incomplete answer: ' + what + '.')
}
class Wrong extends Error {}
function match(ok, what) {
  if (!ok) throw new Wrong(what)
}

export function publicReader(url = network.rpc, call = fetch) {
  let id = 0
  return async (method, params = []) => {
    const sent = ++id
    const answer = await call(url, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: sent, method, params }),
      signal: AbortSignal.timeout(12000), redirect: 'error', credentials: 'omit' })
    clear(answer.ok, 'status ' + answer.status)
    const body = await answer.json()
    clear(body?.jsonrpc === '2.0' && body.id === sent && !('error' in body) && 'result' in body, method)
    return body.result
  }
}

/** States: unseen, waiting, confirming, failed, other, altered, verified.
 *  "other" and "failed" are final and mean this transaction made no Blintra vault. */
export async function inspect(read, hash, build) {
  if (!HASH.test(hash)) throw Error('Invalid transaction')
  clear(await read('eth_chainId') === '0x61', 'wrong network')
  const tx = await read('eth_getTransactionByHash', [hash])
  if (tx === null) return { state: 'unseen' }
  clear(same(tx.hash, hash) && ADDRESS.test(tx.from) && QUANTITY.test(tx.nonce) &&
    typeof tx.input === 'string' && 'to' in tx, 'transaction')
  const deployer = getAddress(tx.from)
  const other = reason => ({ state: 'other', reason, deployer })
  if (tx.to !== null) return other('It was sent to an existing address. It did not create a contract.')
  if (tx.value !== '0x0') return other('It carried tBNB. The vault is created without sending any.')
  if (tx.chainId !== undefined && tx.chainId !== null && tx.chainId !== '0x61') return other('It belongs to another network.')
  if (tx.input.toLowerCase() !== build.creation) return other('It created a different contract. Its code is not the vault code on this computer.')

  const vault = getContractAddress({ from: deployer, nonce: BigInt(tx.nonce) })
  const receipt = await read('eth_getTransactionReceipt', [hash])
  if (receipt === null) return { state: 'waiting', deployer, vault }
  clear(same(receipt.transactionHash, hash) && QUANTITY.test(receipt.blockNumber) && HASH.test(receipt.blockHash) &&
    ['0x0', '0x1'].includes(receipt.status) && QUANTITY.test(receipt.transactionIndex) && Array.isArray(receipt.logs), 'receipt')
  clear(same(tx.blockHash, receipt.blockHash) && tx.blockNumber === receipt.blockNumber &&
    tx.transactionIndex === receipt.transactionIndex, 'transaction position')
  const found = { deployer, vault, block: String(BigInt(receipt.blockNumber)) }

  const last = await read('eth_getBlockByNumber', ['finalized', false])
  clear(last && QUANTITY.test(last.number) && HASH.test(last.hash) && QUANTITY.test(last.timestamp), 'final block')
  if (BigInt(receipt.blockNumber) > BigInt(last.number)) return { state: 'confirming', ...found }
  const block = await read('eth_getBlockByNumber', [receipt.blockNumber, false])
  clear(block && block.number === receipt.blockNumber && block.hash === receipt.blockHash &&
    Array.isArray(block.transactions) && same(block.transactions[Number(receipt.transactionIndex)], hash), 'block record')
  if (receipt.status === '0x0') return { state: 'failed', ...found }

  try {
    match(same(receipt.from, deployer), 'The receipt names another sender.')
    match(receipt.to === null || receipt.to === undefined, 'The receipt names a recipient.')
    match(same(receipt.contractAddress, vault), 'The receipt names another contract address.')
    const code = await read('eth_getCode', [vault, last.number])
    clear(typeof code === 'string' && /^0x([0-9a-f]{2})+$/i.test(code), 'contract code')
    const expected = expectedRuntime(build, deployer, vault)
    match(code.toLowerCase() === expected, 'The code on the network is not the code built on this computer.')

    // Roles, twice: every grant in the creation record was undone, and nobody we can name holds one.
    const held = new Set()
    for (const log of receipt.logs) {
      if (!same(log.address, vault) || ![GRANTED, REVOKED].includes(log.topics?.[0])) continue
      const key = log.topics[1] + log.topics[2]
      if (log.topics[0] === GRANTED) held.add(key)
      else held.delete(key)
    }
    match(held.size === 0, 'Somebody still holds a role in the contract.')
    const ask = async (functionName, args) => {
      const word = await read('eth_call', [{ to: vault, data: encodeFunctionData({ abi, functionName, args }) }, last.number])
      clear(HASH.test(word ?? ''), functionName)
      const type = abi.find(item => item.name === functionName).outputs
      return decodeAbiParameters(type, word)[0]
    }
    const fixed = fixedValues(deployer, vault)
    for (const name of ['steward', 'token', 'adapter'])
      match(same(await ask(name), fixed[name]), 'Unexpected ' + name + '.')
    for (const name of ['roundLength', 'cooling'])
      match(Number(await ask(name)) === fixed[name], 'Unexpected ' + name + '.')
    for (const [role, id] of Object.entries(ROLES))
      for (const holder of [deployer, vault, network.token, network.plain])
        match(await ask('hasRole', [id, holder]) === false, 'Unexpected ' + role + '.')
    const [depositsOpen, pausedUntil, round] =
      await Promise.all([ask('depositsOpen'), ask('pausedUntil'), ask('currentRound')])
    match(depositsOpen === (BigInt(last.timestamp) >= BigInt(pausedUntil)), 'Unexpected deposit state.')
    match(round >= 1n, 'No round is open.')

    const again = await read('eth_getBlockByNumber', [last.number, false])
    clear(again?.hash === last.hash && await read('eth_chainId') === '0x61', 'network changed during the check')
    return { state: 'verified', ...found, depositsOpen, round: String(round),
      record: { chainId: 97, vault, deployer, transaction: hash, block: found.block,
        runtimeHash: keccak256(code), creationHash: build.creationHash } }
  } catch (error) {
    if (error instanceof Wrong) return { state: 'altered', reason: error.message, ...found }
    throw error
  }
}

export function isRecord(value) {
  return !!value && typeof value === 'object' && value.chainId === 97 &&
    ['vault', 'deployer'].every(k => ADDRESS.test(value[k])) &&
    ['transaction', 'runtimeHash', 'creationHash'].every(k => HASH.test(value[k])) &&
    typeof value.block === 'string' && /^[1-9]\d{0,15}$/.test(value.block) && Object.keys(value).length === 7
}
