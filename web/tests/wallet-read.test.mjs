import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { setImmediate as flush } from 'node:timers/promises'
import { checkWallet, discover, selectTestnet } from '../src/logic/wallet-read.ts'

test('late legacy injection and modern announcements coexist without duplicate requests', async t => {
  const host = globalThis.window = new EventTarget()
  t.after(()=>{delete globalThis.window})
  const a = fixture(), b = fixture()
  let list = []
  const remove = discover(host, items => {list=items})
  const announce = (provider,name) => host.dispatchEvent(new CustomEvent('eip6963:announceProvider',
    {detail:{provider,info:{name}}}))
  announce(a.provider,'Rainbow')
  host.ethereum = {providers:[a.provider,{get request(){throw Error()}},b.provider]}
  host.dispatchEvent(new Event('ethereum#initialized'))
  assert.equal(list.length,2)
  announce(b.provider,'OKX Wallet')
  announce(b.provider,'Duplicate')
  assert.deepEqual(list.map(c=>c.name),['Rainbow','OKX Wallet'])
  assert.deepEqual([...a.calls,...b.calls],[])
  const stop=checkWallet(list[1].provider,()=>{},1000,false,true)
  await flush()
  stop()
  assert.deepEqual(a.calls,[])
  assert.equal(b.calls[0],'eth_requestAccounts')
  remove()
  host.ethereum.providers.push(fixture().provider)
  host.dispatchEvent(new Event('ethereum#initialized'))
  assert.equal(list.length,2)
})

test('cancelled switch ignores a late wallet response',async()=>{
  const controller=new AbortController()
  const f=fixture({wallet_switchEthereumChain:()=>{controller.abort();return null}})
  await assert.rejects(selectTestnet(f.provider,controller.signal),{name:'AbortError'})
  assert.deepEqual(f.calls,['wallet_switchEthereumChain'])
})

const user = '0x' + 'ab'.repeat(20)
test('cancelled prompts and unreviewed network settings never reach a wallet', async () => {
  const f = fixture()
  await assert.rejects(selectTestnet(f.provider, AbortSignal.abort()), {name:'AbortError'})
  await assert.rejects(selectTestnet(f.provider, new AbortController().signal,
    {rpc:'https://example.invalid',scan:'https://testnet.bscscan.com'}), /Unexpected testnet/)
  assert.deepEqual(f.calls, [])
})

test('cancelling during the final network read cannot confirm the switch', async () => {
  const controller = new AbortController()
  const f = fixture({wallet_switchEthereumChain:null, eth_chainId:()=>{
    controller.abort()
    return '0x61'
  }})
  await assert.rejects(selectTestnet(f.provider,controller.signal),{name:'AbortError'})
  assert.deepEqual(f.calls,['wallet_switchEthereumChain','eth_chainId'])
})
function fixture(override = {}) {
  const calls = [], states = []
  const provider = Object.assign(new EventEmitter(), {
    async request({ method, params }) {
      calls.push(method)
      if (method === 'eth_getBalance') assert.deepEqual(params, [user, 'latest'])
      const values = { eth_chainId: '0x61', eth_requestAccounts: [user], eth_accounts: [user],
        eth_getBalance: '0x1', ...override }
      assert.ok(Object.hasOwn(values, method))
      return typeof values[method] === 'function' ? values[method]() : values[method]
    }
  })
  return { provider, calls, states, start: ms => checkWallet(provider, v => states.push(v), ms) }
}

test('public balance rejects invalid units and late replies after an account change',async()=>{
  const bad=fixture({eth_call:'0x00'})
  const stop=bad.start(1000)
  await flush()
  await assert.rejects(bad.states.at(-1).publicBalance(new AbortController().signal))
  stop()
  let release
  const delayed=fixture({eth_call:()=>new Promise(resolve=>{release=resolve})})
  delayed.start(1000)
  await flush()
  const balance=delayed.states.at(-1).publicBalance(new AbortController().signal)
  await flush()
  delayed.provider.emit('accountsChanged')
  release('0x'+'0'.repeat(64))
  await assert.rejects(balance)
  assert.deepEqual(delayed.states.at(-1),{state:'changed'})
})

test('provider discovery ignores duplicate objects, unsafe names and untrusted icons', t => {
  const host = new EventTarget()
  globalThis.window = host
  t.after(() => { delete globalThis.window })
  let list = []
  const remove = discover(host, entries => { list = entries })
  const announce = provider => host.dispatchEvent(new CustomEvent('eip6963:announceProvider',
    { detail: { provider, info: { name: '<img>', get icon() { throw Error() } } } }))
  const f = fixture()
  announce(f.provider)
  announce(f.provider)
  announce({})
  remove()
  announce(fixture().provider)
  assert.equal(list.length, 1)
  assert.equal(list[0].name, 'Browser wallet')
  assert.deepEqual(f.calls, [])
})

test('wrong network, cancellation, denial, empty accounts, malformed gas and timeouts fail closed', async () => {
  for (const [patch, outcome] of [
    [{ eth_chainId: '0x38' }, 'wrong'], [{ eth_requestAccounts: [] }, 'error'],
    [{ eth_requestAccounts: () => { throw { code: 4001 } } }, 'declined'],
    [{ eth_accounts: ['0x' + 'de'.repeat(20)] }, 'changed'],
    ...['0x', '0x00', '0x' + 'a'.repeat(65), -1, null].map(value => [{ eth_getBalance: value }, 'error'])
  ]) {
    const f = fixture(patch)
    f.start()
    await flush()
    assert.equal(f.states.at(-1).state, outcome)
    if (outcome === 'wrong') assert.deepEqual(f.calls, ['eth_chainId'])
    assert.equal(f.provider.eventNames().length, 0)
  }
  const stalled = fixture({ eth_chainId: () => new Promise(() => {}) })
  stalled.start(5)
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.deepEqual(stalled.states.at(-1), { state: 'timeout' })
  assert.deepEqual(stalled.provider.eventNames(), [])
})

test('1000 interrupted checks discard late balances and clean up subscriptions', async () => {
  for (let i = 0; i < 1000; i++) {
    const delayed = Promise.withResolvers()
    const f = fixture({ eth_getBalance: delayed.promise })
    const cancel = f.start()
    await flush()
    assert.equal(f.calls.at(-1), 'eth_getBalance')
    if (i % 4 === 3) cancel()
    else f.provider.emit(['chainChanged', 'accountsChanged', 'disconnect'][i % 4])
    delayed.resolve('0xde0b6b3a7640000')
    await flush()
    assert.ok(!f.states.some(s => s.state === 'ready'))
    assert.deepEqual(f.provider.eventNames(), [])
    assert.equal(f.calls.at(-1), 'eth_getBalance')
  }
})

test('one wei stays exact and a subsequent wallet switch clears the result', async () => {
  const f = fixture()
  f.start()
  await flush()
  assert.equal(f.states.at(-1).gas, '0.000000000000000001')
  f.provider.emit('accountsChanged')
  assert.deepEqual(f.states.at(-1), { state: 'changed' })
})

test('returning from another app never requests permission again or accepts a missing account', async () => {
  for (const [accounts, state] of [[[], 'locked'], [[user], 'ready']]) {
    const f = fixture({ eth_accounts: accounts })
    const stop = checkWallet(f.provider, value => f.states.push(value), 5000, true)
    await flush()
    assert.equal(f.states.at(-1).state, state)
    assert.ok(!f.calls.includes('eth_requestAccounts'))
    if (!accounts.length) assert.ok(!f.calls.includes('eth_getBalance'))
    stop()
  }
  const f = fixture({ eth_requestAccounts: () => { throw { code: -32002 } } })
  f.start()
  await flush()
  assert.deepEqual(f.states.at(-1), { state: 'busy' })
})

test('returning to the tab cannot silently adopt an account with the same displayed prefix and suffix',async()=>{
  const other=user.slice(0,6)+'00'.repeat(16)+user.slice(-4)
  for(const [override,state] of [[{eth_accounts:[other]},'changed'],[{eth_accounts:[]},'locked'],[{eth_chainId:'0x1'},'wrong']]){
    const f=fixture(override)
    let accepted=false
    const stop=checkWallet(f.provider,v=>f.states.push(v),1000,true,true,{
      expected:user,verified(){accepted=true},
    })
    await flush()
    stop()
    assert.equal(f.states.at(-1).state,state)
    assert.equal(accepted,false)
    assert.ok(f.calls.every(m=>['eth_accounts','eth_chainId'].includes(m)))
  }
})
