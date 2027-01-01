import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { keccak256 } from 'viem'
import { demoLock, Mismatch, openDemo, shown } from '../src/logic/demo-lock.ts'
import { network } from '../src/logic/network.ts'

const hex = (c, n) => '0x' + c.repeat(n), word = v => '0x' + BigInt(v).toString(16).padStart(64, '0')
const code = '0x6001', target = { queue: hex('1', 40), runtimeHash: keccak256(code) }
const row = { chainId: 97, vault: hex('1', 40), saver: hex('3', 40), lock: hex('4', 64), amount: hex('5', 64), until: 2000, closed: hex('6', 64), saved: { value: '25000000', on: '2027-01-08' } }
const held = hex('7', 64), yes = word(1), no = word(0)

test('only a complete record for this vault shows the demo lock', () => {
  assert.deepEqual(shown(row, target).saved, { value: 25000000n, on: '2027-01-08' })
  assert.equal(shown({ ...row, saved: null }, target).saved, null)
  assert.equal(shown(row, null), null)
  for (const bad of [null, {}, { ...row, chainId: 56 }, { ...row, vault: hex('2', 40) }, { ...row, saver: hex('0', 40) }, { ...row, saver: hex('3', 39) },
    { ...row, lock: no }, { ...row, amount: undefined }, { ...row, closed: row.lock }, { ...row, until: '2000' }, { ...row, until: 0 },
    { ...row, saved: { value: '0', on: '2027-01-08' } }, { ...row, saved: { value: '25', on: 'today' } }, { ...row, saved: {} }])
    assert.equal(shown(bad, target), null, JSON.stringify(bad))
})
test('the published demo lock is either empty or complete', () => {
  const record = JSON.parse(readFileSync(new URL('../src/demo-lock.json', import.meta.url), 'utf8'))
  if (record === null) assert.equal(demoLock, null)
  else assert.ok(demoLock, 'A partial record must not be published')
})

/** A network that answers as told. */
function chain(change = {}) {
  const at = { id: '0x61', code, now: 1000, terms: row.amount + word(row.until).slice(2), other: no + no.slice(2), balance: held, early: { error: { code: 3, data: '0xdc205176' } }, visitor: no, saver: yes, vault: yes, open: { [row.amount]: yes, [held]: no }, ...change }
  const asked = []
  const call = async (url, { body }) => {
    assert.equal(url, network.rpc)
    const { id, method, params } = JSON.parse(body)
    asked.push({ method, ...params[0] })
    const reply = () => {
      if (method === 'eth_chainId') return { result: at.id }
      if (method === 'eth_getCode') return { result: at.code }
      if (method === 'eth_getBlockByNumber') return { result: { number: '0x64', timestamp: '0x' + at.now.toString(16) } }
      assert.equal(method, 'eth_call', 'The demo may only read')
      const { to, data, from } = params[0], first = '0x' + data.slice(10, 74), second = '0x' + data.slice(-40)
      if (to === network.acl) return { result: data.startsWith('0xc0d02943') ? at.open[first] : second === row.saver ? at.saver : second === target.queue ? at.vault : at.visitor }
      if (data.startsWith('0x87ae3697')) return { result: '0x' + data.slice(-64) === row.closed ? at.other : at.terms }
      assert.equal(from, row.saver)
      return data.startsWith('0xc631f09a') ? { result: at.balance } : at.early
    }
    return { ok: !at.down, json: async () => ({ jsonrpc: '2.0', id, ...reply() }) }
  }
  return { demo: openDemo(shown(row, target), target, call), asked }
}

test('the lock is read as it is: running, over or released', async () => {
  const { demo, asked } = chain()
  assert.deepEqual(await demo.look(), { block: 100n, now: 1000, state: 'locked', closed: held })
  assert.ok(asked.every(a => /^eth_(chainId|getCode|getBlockByNumber|call)$/.test(a.method)))
  assert.equal((await chain({ now: 2000 }).demo.look()).state, 'over')
  assert.equal((await chain({ now: 2000, terms: no + no.slice(2) }).demo.look()).state, 'released')
})
test('a wrong network, other code, another lock or a strange answer is never shown as ours', async () => {
  for (const change of [{ id: '0x38' }, { code: '0x6002' }, { terms: held + word(2000).slice(2) }, { terms: row.amount + word(3000).slice(2) }, { terms: '0x' }, { balance: no }, { balance: '0x' },
    // A lock cannot be empty before its end, and the second goal must really have none.
    { terms: no + no.slice(2) }, { other: held + word(3000).slice(2) }, { other: '0x' }])
    await assert.rejects(chain(change).demo.look(), Mismatch, JSON.stringify(change))
  await assert.rejects(chain({ down: true }).demo.look(), /RPC unavailable/)
})
test('“refused” needs the vault’s own refusal and a lock that is running', async () => {
  const early = async change => { const { seen, refused } = await chain(change).demo.early(); return refused ? 'refused' : seen.state }
  assert.equal(await early(), 'refused')
  assert.equal(await early({ now: 2000 }), 'over')
  assert.equal(await early({ now: 2000, terms: no + no.slice(2) }), 'released')
  // While the lock runs the vault cannot agree, so an answer without a refusal is not a result.
  await assert.rejects(early({ early: { result: '0x' } }), Mismatch)
  // A network that fails, or a refusal for another reason, is not a result.
  for (const early of [{ error: { code: -32000, message: 'busy' } }, { error: { code: 3, data: '0x12345678' } }, { error: { code: 3, data: null } }])
    await assert.rejects(chain({ early }).demo.early(), /Incomplete response/)
})
test('an amount counts as closed only when the saver and the vault may read and nobody made it public', async () => {
  const { demo, asked } = chain()
  assert.equal(await demo.stranger(held), 'closed')
  const who = () => asked.filter(a => a.data?.startsWith('0x1e2f86ba')).map(a => a.data.slice(-40))
  const first = who().find(a => '0x' + a !== row.saver && '0x' + a !== target.queue)
  await demo.stranger(held)
  assert.ok(first && who().filter(a => a === first).length === 1, 'Every try uses a new address')
  for (const change of [{ visitor: yes }, { saver: no }, { vault: no }, { open: { [held]: yes } }, { visitor: '0x' }])
    await assert.rejects(chain(change).demo.stranger(held), Mismatch, JSON.stringify(change))
  await assert.rejects(chain({ down: true }).demo.stranger(held), /RPC unavailable/)
})
test('an amount that is not public is never asked for', async () => {
  await assert.rejects(chain({ open: { [row.amount]: no } }).demo.amount(), Mismatch)
})
