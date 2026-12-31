import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keccak256, zeroHash } from 'viem';
import { prepare, template } from '../ops/prepare-vault.js';
import { preflight, offlineReview } from '../ops/preflight-vault.js';

const addresses = Array.from({length:10}, (_, i) => '0x' + String(i+1).repeat(40).slice(0,40));
const fixture = { ...template(), deployer: addresses[0], nonce: '0',
  creationHash: keccak256(JSON.parse(readFileSync(new URL(
    '../artifacts/contracts/TestnetGoalVault.sol/TestnetGoalVault.json', import.meta.url), 'utf8')).bytecode),
  tokenRuntimeHash: '0x' + '12'.repeat(32), administration: addresses.slice(1,4),
  deposits: addresses.slice(4,7), guardians: addresses.slice(7),
  roundSeconds: 11, coolingSeconds: 12, recoverySeconds: 13, freezeSeconds: 14,
  lendDelaySeconds: 15, rotationDelaySeconds: 16, windowSeconds: 17 };

test('offline prediction is deterministic and never enables activation', () => {
  const result = prepare(fixture);
  assert.deepEqual(result, prepare(fixture));
  assert.equal(result.activationEnabled, false);
  assert.equal(result.plan.submissionEnabled, false);
  assert.deepEqual(result.plan.deposits, fixture.deposits);
  assert.equal(result.plan.window, 17);
  assert.notEqual(result.plan.vault, prepare({...fixture, nonce:'1'}).plan.vault);
  assert.notEqual(result.plan.initHash, prepare({...fixture, coolingSeconds:42}).plan.initHash);
});
test('incomplete, overlapping and misgrouped controls fail closed', () => {
  const acl = '0x9adac873ae2f737af011f0778305cff0b220ac36';
  assert.throws(() => prepare({...fixture, deployer:acl}), /infrastructure/);
  for (const group of ['administration','deposits','guardians'] as const) {
    assert.throws(() => prepare({...fixture, [group]:[acl,...fixture[group].slice(1)]}), /infrastructure/);
  }
  assert.throws(() => prepare(template()), /Missing/);
  assert.throws(() => prepare({...fixture, deposits:fixture.guardians}), /Overlapping/);
  assert.throws(() => prepare({...fixture, deployer:addresses[1]}), /Overlapping/);
  assert.throws(() => prepare({...fixture, deposits:addresses.slice(1,3),
    guardians:addresses.slice(6)}), /three public/);
});
test('wrong network, unreviewed code and invalid timers are rejected', () => {
  for (const patch of [{chainId:1}, {token:addresses[1]}, {creationHash:zeroHash},
    {tokenRuntimeHash:zeroHash}, {nonce:'18446744073709551616'}, {nonce:1},
    {rotationDelaySeconds:0}, {roundSeconds:1.5}, {windowSeconds:2**48},
    {submissionEnabled:true}]) assert.throws(() => prepare({...fixture,...patch}));
});

const roster = addresses.slice(1).map((address,i)=>({
  address,confirmed:true,operator:i+1,device:i+101,recovery:i+201,
}));
const sample = {...fixture, roster, tokenRuntimeHash:keccak256('0x6001'),
  wrapperImplementation:{address:'0x'+'ab'.repeat(20),runtimeHash:keccak256('0x6002')},
  underlying:{address:'0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc',runtimeHash:keccak256('0x6003')}};

function reader(fault = '') {
  let reads = 0;
  return {
    async getChainId(){return fault === 'network' ? 31337 : 97;},
    async getBlock(){
      const hash = fault === 'reorg' && reads++ ? zeroHash : sample.creationHash;
      return {number:42n,hash};
    },
    async getCode({address,blockNumber}:{address:string;blockNumber:bigint}){
      assert.equal(blockNumber,42n);
      if (fault === 'changed') return '0x6004';
      return address === sample.token ? '0x6001' : address === sample.underlying.address ? '0x6003' : '0x6002';
    },
    async readContract({functionName}:{functionName:string}){
      return functionName === 'underlying' ? sample.underlying.address : functionName === 'rate' ? 1n : 6;
    },
    async getStorageAt({address}:{address:string}){
      return address === sample.token ? '0x'+'ab'.repeat(20).padStart(64,'0') : zeroHash;
    },
    async request({method,params:[address,tag]}:{method:string;params:string[]}){
      if (method === 'eth_getCode') return fault === 'code' && tag === 'latest' ? '0x00' : '0x';
      assert.equal(method,'eth_getTransactionCount');
      if (fault === 'timeout') throw Error('interrupted');
      if (fault === 'malformed') return '0x00';
      if (address !== sample.deployer) return fault === 'occupied' ? '0x1' : '0x0';
      return fault === tag ? '0x1' : '0x0';
    },
  } as unknown as Parameters<typeof preflight>[0];
}

test('preflight binds reviewed assets, deployment addresses and a stable snapshot without activation',async()=>{
  const result = await preflight(reader(),sample);
  assert.equal(result.activationEnabled,false);
  assert.equal(result.plan.submissionEnabled,false);
  assert.equal(result.blockNumber,'42');
  assert.equal(result.continuity.scenarios,27);
  assert.equal(result.continuity.independentControlVerified,false);
  assert.doesNotMatch(JSON.stringify(result),/"(roster|operator|device|recovery|confirmed)":/);
  assert.deepEqual(result,await preflight(reader(),sample));
  await assert.rejects(preflight(reader(),template()),/missing review fields deployer/);
  await assert.rejects(preflight(reader(),{...sample,nonce:'18446744073709551616'}),/Invalid nonce/);
  await assert.rejects(preflight(reader(),fixture),/asset pin/);
  await assert.rejects(preflight(reader(),{...sample,wrapperImplementation:{
    ...sample.wrapperImplementation,address:sample.guardians[1]}}),/asset overlap/);
});

test('operator records fail before RPC for missing confirmations, wrong order or shared control',async()=>{
  const offline = new Proxy(reader(), {get(){throw Error('unexpected RPC');}});
  for (const invalid of [null, [], roster.slice(1), [...roster].reverse(), [...roster,roster[0]],
    ...[{confirmed:false},{device:0},{operator:1.5},{recovery:10000},{unexpected:true}]
      .map(patch=>[{...roster[0],...patch},...roster.slice(1)])])
    await assert.rejects(preflight(offline,{...sample,roster:invalid}),/operator record|nine council/);
  for (const factor of ['operator','device','recovery'] as const) {
    for (const start of [0,3,6]) {
      const shared = structuredClone(roster);
      shared[start+2][factor] = shared[start][factor];
      await assert.rejects(preflight(offline,{...sample,roster:shared}),/loses quorum/);
    }
  }
});

test('shared dependencies across groups remain visible without claiming independence',async()=>{
  const shared = structuredClone(roster);
  shared[3].device = shared[6].device = shared[0].device;
  const result = await preflight(reader(),{...sample,roster:shared});
  assert.deepEqual(result.continuity.sharedAcrossGroups,['device']);
  const local = offlineReview({...sample,roster:shared});
  assert.deepEqual(local.continuity,result.continuity);
  assert.equal(local.status,'Offline prediction only');
  assert.equal(local.activationEnabled,false);
  assert.equal(result.continuity.scenarios,25);
  assert.equal(result.activationEnabled,false);
});

test('preflight rejects changed evidence, occupied addresses and pending deployer transactions',async()=>{
  for (const [fault,reason] of Object.entries({network:/network/,changed:/wrapper runtime/,
    reorg:/snapshot changed/,code:/occupied destination/,occupied:/occupied destination/,
    timeout:/interrupted/,malformed:/invalid nonce/,latest:/deployer nonce/,
    pending:/deployer nonce/,'0x2a':/deployer nonce/}))
    await assert.rejects(preflight(reader(fault),sample),reason);
});
