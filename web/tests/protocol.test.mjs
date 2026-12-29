import { test } from 'node:test'
import assert from 'node:assert/strict'
import {sampleBnb,parseAmount} from '../src/amount.ts'
test('hypothetical prices retain precision and reject invalid conversions',()=>{
  assert.equal(sampleBnb(1n,1000000000n),'< 0.00000001')
  assert.equal(sampleBnb(1000000n,3000000n),'0.33333333')
  assert.equal(sampleBnb(2000000n,3000000n),'0.66666667')
  assert.equal(sampleBnb(0n,1n),'0.00000000')
  assert.throws(()=>sampleBnb(1n,0n))
  for(const text of ['', '0','-5','1e8','0.0000001','9'.repeat(50000)]) assert.equal(parseAmount(text),null)
})
import {
  network,
  receiptState,
  explorer,
  checkInfrastructure,
  reconcile,
  deployment,
} from '../src/network.ts'

test('receipt recovery requires a matching finalized testnet block and never infers payment', async()=>{
  const hash='0x'+'ab'.repeat(32), blockHash='0x'+'cd'.repeat(32)
  const receipt={transactionHash:hash,blockHash,blockNumber:'0x9',status:'0x1'}
  const mock=(r=receipt, height='0x9', txs=[hash], end='0x61')=>async(url,options)=>{
    assert.equal(url,network.rpc)
    const {id,method,params}=JSON.parse(options.body)
    assert.ok(['eth_chainId','eth_getTransactionReceipt','eth_getBlockByNumber'].includes(method))
    const result=method==='eth_chainId' ? id===1?'0x61':end :
      method==='eth_getTransactionReceipt'?r:params[0]==='finalized'?{number:height}:
        {number:'0x9',hash:blockHash,transactions:txs}
    return Response.json({id,jsonrpc:'2.0',result})
  }
  assert.equal(await receiptState(hash,mock(null)),'unknown')
  assert.equal(await receiptState(hash,mock(receipt,'0x8')),'pending')
  assert.equal(await receiptState(hash,mock()),'success')
  assert.equal(await receiptState(hash,mock({...receipt,status:'0x0'})),'failed')
  for(const bad of [{status:'0x2'},{transactionHash:blockHash},{blockHash:hash},{blockNumber:'0x09'}])
    await assert.rejects(receiptState(hash,mock({...receipt,...bad})))
  await assert.rejects(receiptState(hash,mock(receipt,'0x9',[])))
  await assert.rejects(receiptState(hash,mock(receipt,'0x9',[hash],'0x7a69')))
  await assert.rejects(receiptState('bad',mock()),/Invalid hash/)
})

test('explorer accepts only BSC testnet addresses and hashes, without side effects', () => {
  assert.equal(deployment, null)
  assert.equal(
    explorer('address', network.token),
    'https://testnet.bscscan.com/address/' + network.token,
  )
  assert.equal(explorer('tx', network.token), null)
  const hash = '0x' + 'ff'.repeat(32)
  assert.equal(explorer('tx', hash), network.scan + '/tx/' + hash)
  for (const bad of [
    '',
    'https://other.example',
    hash + '?x',
    hash + 'ff',
    'x'.repeat(50000),
  ])
    assert.equal(explorer('tx', bad), null)
})
test('network checks require chain 97, a common block and code at every address', async () => {
  const requests = []
  const mock =
    (id = '0x61', code = '0x1234') =>
    async (url, options) => {
      assert.equal(url, network.rpc)
      const { method, params } = JSON.parse(options.body)
      requests.push(method)
      if (method === 'eth_getCode') {
        assert.equal(params[1], '0x7')
        assert.ok(
          [network.token, network.plain, network.acl, network.verifier].includes(params[0]),
        )
      }
      if (method === 'eth_call') {
        assert.equal(params[1],'0x7')
        const {to,data}=params[0]
        const expected = data === '0x6f307dc3' ? network.plain.slice(2) :
          data === '0x2c4e722e' ? '1' : data === '0x313ce567' ? '6' : null
        assert.ok(expected && (to === network.token || (to === network.plain && data === '0x313ce567')))
        return Response.json({id:JSON.parse(options.body).id,jsonrpc:'2.0',result:'0x'+expected.padStart(64,'0')})
      }
      return Response.json({
        id: JSON.parse(options.body).id, jsonrpc: '2.0',
        result:
          method === 'eth_chainId'
            ? id
            : method === 'eth_getBlockByNumber'
              ? {number:'0x7', hash:'0x' + '12'.repeat(32)}
              : code,
      })
    }
  await assert.rejects(checkInfrastructure(mock('0x38')))
  assert.deepEqual(requests, ['eth_chainId'])
  await assert.rejects(checkInfrastructure(mock('0x61', '0x')))
  await assert.rejects(
    checkInfrastructure(async () => {
      throw Error('offline')
    }),
  )
  assert.equal(await checkInfrastructure(mock()), 7n)
  await assert.rejects(checkInfrastructure(mock('0x61', '0x00')))
  for (const change of ['id', 'chain', 'hash',7,8,9,10]) {
    await assert.rejects(checkInfrastructure(async (url, options) => {
      const body = await (await mock()(url, options)).json()
      if (change === 'id') body.id = 1
      if (change === 'chain' && body.id === 12) body.result = '0x38'
      if (change === 'hash' && body.id === 11) body.result.hash = '0x' + '34'.repeat(32)
      if (change === body.id) body.result = '0x'+'0'.repeat(64)
      return Response.json(body)
    }))
  }
})
test('reconcile only isolated matching changes, including zero and partial transfers', () => {
  const b = { balance: 5n, asked: 1n, wallet: 3n, owed: 2n }
  const check = (action, changes, flags = {}) =>
    reconcile(action, {
      before: b,
      after: { ...b, ...changes },
      confirmed: true,
      isolated: true,
      ...flags,
    })
  assert.equal(check('ask', { balance: 3n, asked: 3n }), 'moved')
  assert.equal(check('deposit', { balance: 8n, wallet: 0n }), 'moved')
  assert.equal(check('collect', {}), 'unchanged')
  assert.equal(check('collect', { wallet: 4n, owed: 1n }), 'partial')
  const paid = { wallet: 5n, owed: 0n }
  assert.equal(check('collect', paid), 'moved')
  for (const conflict of [
    { wallet: 5n },
    { ...paid, balance: 6n },
    { wallet: 6n, owed: -1n },
    { wallet: 4n, owed: 0n },
  ])
    assert.equal(check('collect', conflict), 'unresolved')
  for (const flags of [{ confirmed: false }, { isolated: false }])
    assert.equal(check('collect', paid, flags), 'unresolved')
})
