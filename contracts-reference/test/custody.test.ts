import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeFunctionData, parseAbi, toFunctionSelector, zeroAddress, zeroHash } from 'viem';
import { setup, T, usd } from './helpers.js';

type Pool = Awaited<ReturnType<typeof setup>>;

// Only simulated balances in the test harness. Live clients must never collect pool totals.
async function reconcile(s: Pool, fees = 0n) {
  const { cash, escrow, lent, room } = await s.ledgers();
  const held = await s.wallet(s.q.address);
  assert.equal(held, cash + escrow, 'queue token position');
  assert.equal(await s.wallet(s.adapter.address), lent, 'mock principal held separately');
  assert.equal(held + lent, 10n ** 15n - room + fees, 'saver claims plus retained fees');
  for (const actor of [s.admin, s.guardian, s.operator]) {
    assert.equal(await s.wallet(actor.account.address), 0n, 'no staff custody');
  }
}

async function savingsOnly() {
  const s = await setup();
  assert.equal(await s.pub.getChainId(), 31337);
  const { q, admin, operator, viem } = s;
  const [a, b, maker, reviewer] = s.users;
  const role = await q.read.OPERATOR_ROLE();
  const pause = await viem.deployContract('SampleDepositSwitch', [q.address, operator.account.address]);
  const delay = await viem.deployContract('SampleRoleDelay',
    [BigInt(T.lend), maker.account.address, reviewer.account.address]);
  // Configure the fresh, empty local fixture before accepting any deposits.
  assert.equal(await q.read.pendingLend(), 0n);
  await q.write.revokeRole([role, operator.account.address], s.as(admin));
  await q.write.grantRole([role, pause.address], s.as(admin));
  await q.write.grantRole([zeroHash, delay.address], s.as(admin));
  await q.write.renounceRole([zeroHash, admin.account.address], s.as(admin));
  assert.equal(await q.read.hasRole([zeroHash, delay.address]), true);
  assert.equal(await q.read.hasRole([role, pause.address]), true);
  for (const user of [admin, operator, maker, reviewer, s.guardian]) {
    assert.equal(await q.read.hasRole([zeroHash, user.account.address]), false);
    assert.equal(await q.read.hasRole([role, user.account.address]), false);
  }
  return { s, a, b, pause, delay, maker, reviewer, role };
}

test('custody: two savers retain separate claims while tokens stay at the queue', async () => {
  const { s, a, b, pause, delay } = await savingsOnly();
  await s.deposit(a, usd(100));
  await s.deposit(b, usd(60));
  assert.equal(await s.bal(a), usd(100));
  assert.equal(await s.bal(b), usd(60));
  assert.equal(await s.wallet(s.q.address), usd(160));
  for (const address of [pause.address, delay.address, a.account.address, b.account.address])
    assert.equal(await s.wallet(address), 0n);
  await reconcile(s);
  await s.request(a, usd(40));
  assert.equal(await s.bal(a), usd(60));
  assert.equal(await s.read(await s.q.read.requestOf([1n, a.account.address])), usd(40));
  await s.round(1n);
  assert.equal((await s.ledgers()).escrow, usd(40));
  await reconcile(s);
  await s.skip(T.cooling);
  await s.q.write.settle([1n, a.account.address], s.as(b));
  const fee = usd(40) / 256n;
  assert.equal(await s.owed(a), usd(40) - fee);
  assert.equal(await s.wallet(a.account.address), 0n);
  await assert.rejects(s.withdraw(b), /NothingToDo/);
  await reconcile(s, fee);
  await s.withdraw(a);
  await s.withdraw(a);
  assert.equal(await s.wallet(a.account.address), usd(40) - fee);
  assert.equal(await s.owed(a), 0n);
  assert.equal(await s.bal(b), usd(60));
  assert.equal((await s.ledgers()).escrow, 0n);
  await reconcile(s, fee);
});

test('custody: deposit controller cannot lend, take a payout or block withdrawals', async () => {
  const { s, a, b, pause, role } = await savingsOnly();
  await s.deposit(a, usd(20));
  await assert.rejects(s.q.write.grantRole([role, s.admin.account.address], s.as(s.admin)),
    /AccessControlUnauthorizedAccount/);
  for (const actor of [s.operator, s.admin, s.guardian, a]) {
    await assert.rejects(s.q.write.proposeLend([usd(20)], s.as(actor)), /AccessControlUnauthorizedAccount/);
    await assert.rejects(s.q.write.executeLend(s.as(actor)), /AccessControlUnauthorizedAccount/);
  }
  await assert.rejects(pause.write.setPaused([true], s.as(b)), /Unauthorized/);
  await pause.write.setPaused([true], s.as(s.operator));
  assert.equal(await s.q.read.depositsPaused(), true);
  await s.token.write.mint([b.account.address, usd(5)]);
  // The token can bubble up the queue error as an undecoded selector.
  await assert.rejects(s.deposit(b, usd(5), false), new RegExp('Paused|' + toFunctionSelector('Paused()')));
  assert.equal(await s.wallet(b.account.address), usd(5));
  assert.equal(await s.bal(b), 0n);
  await s.request(a, usd(20));
  await s.round(1n);
  await s.skip(T.cooling);
  await s.settle(1n, a);
  await assert.rejects(s.withdraw(s.operator), /NothingToDo/);
  await s.withdraw(a);
  const fee = usd(20) / 256n;
  assert.equal(await s.wallet(a.account.address), usd(20) - fee);
  await pause.write.setPaused([false], s.as(s.operator));
  await s.deposit(b, usd(5), false);
  assert.equal(await s.bal(b), usd(5));
  await reconcile(s, fee);
});

test('custody: delayed role change requires separate actors, can be cancelled and cannot replay', async () => {
  const { s, delay, maker, reviewer } = await savingsOnly();
  const guardian = await s.q.read.GUARDIAN_ROLE();
  const data = encodeFunctionData({
    abi: parseAbi(['function revokeRole(bytes32 role, address account)']),
    functionName: 'revokeRole', args: [guardian, s.guardian.account.address],
  });
  const args = [s.q.address, 0n, data, zeroHash, zeroHash] as const;
  const proposal = [...args, BigInt(T.lend)];
  const active = () => s.q.read.hasRole([guardian, s.guardian.account.address]);
  await assert.rejects(delay.write.schedule(proposal, s.as(reviewer)), /AccessControlUnauthorizedAccount/);
  await assert.rejects(delay.write.schedule([...args, 0n], s.as(maker)), /TimelockInsufficientDelay/);
  await delay.write.schedule(proposal, s.as(maker));
  await assert.rejects(delay.write.execute(args, s.as(reviewer)), /TimelockUnexpectedOperationState/);
  await delay.write.cancel([await delay.read.hashOperation(args)], s.as(maker));
  await s.skip(T.lend);
  await assert.rejects(delay.write.execute(args, s.as(reviewer)), /TimelockUnexpectedOperationState/);
  assert.equal(await active(), true);
  await delay.write.schedule(proposal, s.as(maker));
  await s.skip(T.lend);
  for (const actor of [maker, s.admin])
    await assert.rejects(delay.write.execute(args, s.as(actor)), /AccessControlUnauthorizedAccount/);
  await delay.write.execute(args, s.as(reviewer));
  assert.equal(await active(), false);
  await assert.rejects(delay.write.execute(args, s.as(reviewer)), /TimelockUnexpectedOperationState/);
});

test('custody: reject zero delay, same approver and open execution', async () => {
  const s = await setup();
  const [a, b] = s.users.map((u: any) => u.account.address);
  for (const args of [[0n, a, b], [1n, a, a], [1n, zeroAddress, b], [1n, a, zeroAddress]]) {
    await assert.rejects(s.viem.deployContract('SampleRoleDelay', args), /InvalidSeparation/);
  }
});

test('reference lending: pending requests and reserved tokens take priority over a loan', async () => {
  const s = await setup();
  const [a] = s.users;
  await s.deposit(a, usd(100));
  const execute = () => s.q.write.executeLend(s.as(s.operator));
  await s.q.write.proposeLend([usd(100)], s.as(s.operator));
  await assert.rejects(execute(), /TooEarly/);
  await s.request(a, usd(80));
  await s.skip(T.lend);
  await assert.rejects(execute(), /QueueHasPriority/);
  await s.skip(T.round);
  await s.close();
  await assert.rejects(execute(), /QueueHasPriority/);
  await s.compute();
  await execute(); // Successful receipt, but only 20 free. No token should move.
  assert.equal((await s.ledgers()).lent, 0n);
  await s.lend(usd(20));
  assert.equal((await s.ledgers()).escrow, usd(80));
  await reconcile(s);
  await s.skip(T.cooling);
  await s.settle(1n, a);
  await s.withdraw(a);
  const fee = usd(80) / 256n;
  assert.equal(await s.wallet(a.account.address), usd(80) - fee);
  await reconcile(s, fee);
  await s.repay(usd(20));
  await reconcile(s, fee);
});

test('reference lending: both health flags can pass with zero cash and a full loan outstanding', async () => {
  const s = await setup();
  const [a] = s.users;
  await s.deposit(a, usd(100));
  await s.lend(usd(100));
  assert.equal(await s.wallet(s.q.address), 0n);
  assert.equal(await s.wallet(s.adapter.address), usd(100));
  assert.deepEqual(await s.health(), [true, true]);
  await s.request(a, usd(100));
  await s.round(1n);
  await s.skip(T.cooling);
  await s.settle(1n, a);
  assert.equal(await s.owed(a), 0n);
  assert.equal(await s.bal(a), usd(100));
  await reconcile(s);
});

test('custody: reconciliation flags a direct transfer that did not credit the saver', async () => {
  const { s, a, b } = await savingsOnly();
  await s.deposit(a, usd(10));
  await s.token.write.mint([b.account.address, usd(5)]);
  const [handle, proof] = await s.enc(s.token.address, b, usd(5));
  await s.token.write.confidentialTransfer([s.q.address, handle, proof], s.as(b));
  assert.equal(await s.wallet(b.account.address), 0n);
  assert.equal(await s.wallet(s.q.address), usd(15));
  assert.equal(await s.bal(b), 0n);
  assert.equal((await s.ledgers()).cash, usd(10));
  await assert.rejects(reconcile(s), /queue token position/);
  assert.deepEqual(await s.health(), [true, true]);
});
