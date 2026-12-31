import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keccak256, zeroHash } from 'viem';
import { prepare, template } from '../ops/prepare-vault.js';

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
