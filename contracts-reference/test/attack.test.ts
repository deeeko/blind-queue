import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, usd, T } from './helpers.js';
import { zeroAddress } from 'viem';

test('asking for more than you hold is cut to what you hold', async () => {
  const s = await setup(); const [a, b] = s.users;
  await s.deposit(a, usd(10)); await s.deposit(b, usd(90));
  await s.request(a, usd(1_000_000)); await s.request(a, usd(1_000_000));
  await s.round(1n); await s.skip(T.cooling); await s.settle(1n, a); await s.withdraw(a);
  assert.equal(await s.wallet(a.account.address), usd(10) - usd(10) / 256n);
  assert.equal(await s.bal(b), usd(90));
});

test('no double settle, no double withdraw, no early steps', async () => {
  const s = await setup(); const [a, b] = s.users;
  await s.deposit(a, usd(10)); await s.deposit(b, usd(90)); await s.request(a, usd(10));
  await assert.rejects(s.q.write.close()); await assert.rejects(s.q.write.compute());
  await assert.rejects(s.q.write.settle([1n, a.account.address]));
  await s.skip(T.round);
  await assert.rejects(s.request(a, usd(1)), 'late request must fail');
  await s.close(); await s.compute();
  await assert.rejects(s.q.write.settle([1n, a.account.address]), 'cooling must hold');
  await s.skip(T.cooling); await s.settle(1n, a);
  await assert.rejects(s.q.write.settle([1n, a.account.address]));
  await s.withdraw(a); const once = await s.wallet(a.account.address);
  await s.withdraw(a); assert.equal(await s.wallet(a.account.address), once);
  await assert.rejects(s.q.write.settle([1n, b.account.address]), 'no request, nothing to settle');
});

test('frozen thief gets an encrypted zero, the pool cash does not move, the debt survives', async () => {
  const s = await setup(); const [thief, honest] = s.users;
  await s.deposit(thief, usd(50)); await s.deposit(honest, usd(50));
  await s.request(thief, usd(50)); await s.request(honest, usd(50));
  await s.round(1n);
  await s.freeze([thief.account.address]);
  await s.skip(T.cooling);
  await s.settle(1n, thief); await s.settle(1n, honest);
  const before = await s.ledgers();
  await s.withdraw(thief);
  assert.equal(await s.wallet(thief.account.address), 0n);
  assert.deepEqual(await s.ledgers(), before, 'a blocked payout must leave no trace in pool cash');
  await s.withdraw(honest);
  assert.equal(await s.wallet(honest.account.address), usd(50) - usd(50) / 256n);
  await assert.rejects(s.q.write.discloseFreezeList([0n]));
  await s.skip(T.ttl);
  await s.q.write.discloseFreezeList([0n]);
  const slots = (await s.q.read.freezeList([0n]))[3];
  const seen = await Promise.all(slots.map((h: string) => s.fhevm.helpers.decryptPublicAddress({ eaddress: h })));
  assert.deepEqual(seen.map((x: string) => x.toLowerCase()), [thief.account.address.toLowerCase(), zeroAddress, zeroAddress]);
  await s.withdraw(thief); // the freeze has ended: this is also why a freeze only buys time
  assert.equal(await s.wallet(thief.account.address), usd(50) - usd(50) / 256n);
});

test('stuck round: voided after the time limit and every request goes back', async () => {
  const s = await setup(); const [a] = s.users;
  await s.deposit(a, usd(40)); await s.request(a, usd(30));
  await s.skip(T.round); await s.close();
  await assert.rejects(s.q.write.voidRound());
  await s.skip(T.stuck); await s.q.write.voidRound();
  await s.settle(1n, a); assert.equal(await s.bal(a), usd(40));
  await s.request(a, usd(40)); await s.round(2n); await s.skip(T.cooling); await s.settle(2n, a); await s.withdraw(a);
  assert.equal(await s.wallet(a.account.address), usd(40) - usd(40) / 256n);
});

test('roles and fake tokens: outsiders cannot freeze, lend, or credit themselves', async () => {
  const s = await setup(); const [a, b] = s.users;
  await s.deposit(a, usd(40));
  await assert.rejects(s.q.write.proposeLend([1n], s.as(a)));
  await assert.rejects(s.q.write.setDepositsPaused([true], s.as(a)));
  await assert.rejects(s.q.write.grantRole([await s.q.read.GUARDIAN_ROLE(), a.account.address], s.as(s.guardian)));
  const own = await s.fhevm.client.encryptValues({ values: [0, 1, 2].map(() => ({ type: 'address', value: b.account.address })), contractAddress: s.q.address, userAddress: a.account.address });
  await assert.rejects(s.q.write.setFreezeList([[...own.encryptedValues], own.inputProof], s.as(a)), /AccessControl/);
  const fake = await s.viem.deployContract('TestToken');
  await fake.write.mint([a.account.address, usd(99)]);
  const [h, p] = await s.enc(fake.address, a, usd(99));
  await assert.rejects(fake.write.confidentialTransferAndCall([s.q.address, h, p, '0x'], s.as(a)));
  // Somebody else's encrypted amount cannot be replayed under another name.
  const [h2, p2] = await s.enc(s.q.address, a, usd(5));
  await assert.rejects(s.q.write.request([h2, p2], s.as(b)));
  // Lending waits for the queue.
  await s.request(a, usd(1));
  await s.q.write.proposeLend([usd(10)], s.as(s.operator)); 
  await assert.rejects(s.q.write.executeLend(s.as(s.operator)));
  await s.q.write.setDepositsPaused([true], s.as(s.operator));
  await assert.rejects(s.deposit(b, usd(1)));
  await s.round(1n); await s.skip(T.cooling); await s.settle(1n, a); await s.withdraw(a); // leaving still works
  assert.ok((await s.wallet(a.account.address)) > 0n);
});
