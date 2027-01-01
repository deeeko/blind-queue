import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resultPath, setup, usd, T } from './helpers.js';

test('worked example: five savers, 1,000 in the pool, 300 in cash', async () => {
  const s = await setup();
  const names = ['Amara', 'Ben', 'Chen', 'Dina', 'Whale'];
  const dep = [100, 60, 140, 200, 500], ask = [100, 60, 40, 0, 500];
  const u = s.users.slice(0, 5);
  for (let i = 0; i < 5; i++) await s.deposit(u[i], usd(dep[i]));
  await s.lend(usd(700));
  for (let i = 0; i < 5; i++) if (ask[i]) await s.request(u[i], usd(ask[i]));
  const before = await s.ledgers();
  assert.equal(before.cash, usd(300));
  await s.round(1n);
  const j = await s.share(1n); const after = await s.ledgers();
  await s.skip(T.cooling);
  const rows: any[] = [];
  for (let i = 0; i < 5; i++) {
    if (!ask[i]) continue;
    await s.settle(1n, u[i]);
    const owed = await s.owed(u[i]);
    await s.withdraw(u[i]);
    const got = await s.wallet(u[i].account.address);
    const r = usd(ask[i]), p = (r * j) / 256n, fee = p / 256n;
    assert.equal(owed, p - fee); assert.equal(got, p - fee);
    assert.equal(await s.bal(u[i]), usd(dep[i]) - p);
    rows.push({ name: names[i], request: String(r), gross: String(p), fee: String(fee), net: String(got), left: String(await s.bal(u[i])) });
  }
  assert.deepEqual(await s.health(), [true, true]);
  // Everyone else's view: another saver cannot read the result.
  const h = await s.q.read.balanceOf([u[0].account.address]);
  await assert.rejects(s.fhevm.helpers.decryptUint64({ euint64: h, contractAddress: s.q.address, userAddress: u[1].account.address }));
  const own = await s.fhevm.helpers.decryptUint64({ euint64: h, contractAddress: s.q.address, userAddress: u[0].account.address });
  assert.equal(own, await s.bal(u[0]));
  // Sharing a snapshot with one chosen person, and only them.
  await s.q.write.shareMyBalance([u[1].account.address], s.as(u[0]));
  assert.equal(await s.fhevm.helpers.decryptUint64({ euint64: h, contractAddress: s.q.address, userAddress: u[1].account.address }), own);
  // The share is published later, for savers who did not ask to leave.
  await assert.rejects(s.q.write.discloseShare([1n]));
  await s.skip(T.round); await s.q.write.discloseShare([1n]);
  assert.equal(BigInt(await s.fhevm.helpers.decryptPublicUint16({ euint16: (await s.q.read.rounds([1n]))[6] })), j);
  const cost = Object.fromEntries(Object.entries(s.log).map(([k, v]) => [k, v.reduce((a, b) => ({ gas: Math.max(a.gas, b.gas), hcu: Math.max(a.hcu, b.hcu), depth: Math.max(a.depth, b.depth) }))]));
  const plain = (o: any) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
  const end = await s.ledgers();
  const out = { j: String(j), before: plain(before), after: plain(after), end: plain(end), rows, cost };
  console.log(JSON.stringify(out, null, 1));
  writeFileSync(resultPath('worked-example.json'), JSON.stringify(out, null, 1));
});

test('enough cash: everyone is paid in full, less the fee', async () => {
  const s = await setup(); const [a, b] = s.users;
  await s.deposit(a, usd(10)); await s.deposit(b, usd(20));
  await s.request(a, usd(10)); await s.request(b, usd(5));
  await s.round(1n); await s.skip(T.cooling);
  assert.equal(await s.share(1n), 256n);
  await s.settle(1n, a); await s.withdraw(a);
  assert.equal(await s.wallet(a.account.address), usd(10) - usd(10) / 256n);
});

test('interest above the loan stays as a buffer; deposits above the cap bounce back', async () => {
  const s = await setup(); const [a, b] = s.users;
  await s.deposit(a, usd(100)); await s.lend(usd(60));
  await s.token.write.mint([s.adapter.address, usd(5)]);
  await s.repay(usd(65));
  const l = await s.ledgers(); assert.equal(l.lent, 0n); assert.equal(l.cash, usd(105));
  await s.deposit(b, 10n ** 15n);
  assert.equal(await s.bal(b), 0n); assert.equal(await s.wallet(b.account.address), 10n ** 15n);
  assert.deepEqual(await s.health(), [true, true]);
});
