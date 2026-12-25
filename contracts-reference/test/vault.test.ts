import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeAbiParameters, keccak256, parseAbiParameters, zeroAddress, zeroHash } from 'viem';
import { setup, usd, T } from './helpers.js';

const pause = (v: boolean) => encodeAbiParameters([{ type: 'bool' }], [v]);

async function pilot() {
  const s = await setup('SavingsVault');
  const { viem, users, q, as } = s;
  const council = await viem.getContractAt('VaultCouncil', await q.read.council());
  const [a, b, admin, other, third, operator, backup, spare, guardian, witness, reserve, replacement] = users;
  async function proposal(on: boolean) {
    await council.write.proposePause([on], as(operator));
    return council.read.nextId();
  }
  async function check() {
    const receipt = await s.done('reconcile', await q.write.reconcileCustody(as(admin)));
    const events = await q.getEvents.Reconciled({}, { fromBlock: receipt.blockNumber, toBlock: receipt.blockNumber });
    const { exactHoldings, liquidCoverage } = events.at(-1).args;
    // Hardhat time advances independently of wall time. Bind both controls to the same mined block.
    const block = await s.pub.getBlock({ blockNumber: receipt.blockNumber });
    const startTimestamp = Math.min(Number(block.timestamp), Math.floor(Date.now() / 1000)) - 1;
    const read = (handle: string, user = admin) => s.fhevm.helpers.decryptBool({
      ebool: handle, contractAddress: q.address, userAddress: user.account.address,
      options: { validity: { startTimestamp, durationDays: 1 } },
    });
    const results = [await read(exactHoldings), await read(liquidCoverage)];
    await assert.rejects(read(exactHoldings, other));
    await assert.rejects(read(liquidCoverage, a));
    return results;
  }
  return { ...s, council, a, b, reviewer: admin, other, third, operatorVote: operator, backup, spare,
    freezeVote: guardian, witness, reserve, replacement, proposal, check };
}

test('savings vault: no bootstrap privileges, loan or generic call path', async () => {
  const s = await pilot();
  const { q, council, as } = s;
  const op = await q.read.OPERATOR_ROLE();
  assert.equal((await q.read.adapter()).toLowerCase(), q.address.toLowerCase());
  assert.equal(await q.read.hasRole([zeroHash, q.address]), false);
  assert.equal(await q.read.hasRole([zeroHash, council.address]), false);
  assert.equal(await q.read.hasRole([op, council.address]), true);
  const members = new Set();
  for (let i = 0; i < 9; i++) members.add(await council.read.members([BigInt(i)]));
  assert.equal(members.size, 9);
  for (const actor of [s.admin, s.operator, s.reviewer, s.operatorVote, s.freezeVote]) {
    await assert.rejects(q.write.grantRole([op, actor.account.address], as(actor)), /AccessControlUnauthorizedAccount/);
    await assert.rejects(q.write.proposeLend([usd(1)], as(actor)), /AccessControlUnauthorizedAccount/);
    await assert.rejects(q.write.executeLend(as(actor)), /AccessControlUnauthorizedAccount/);
  }
  assert.equal(await q.read.pendingLend(), 0n);
  assert.equal(await s.wallet(council.address), 0n);
});

test('savings vault: change requires a second distinct voter, correct payload and current revision', async () => {
  const { council: c, q, as, a, operatorVote, backup, spare, proposal, skip } = await pilot();
  const yes = pause(true), no = pause(false);
  const id = await proposal(true);
  const stale = await proposal(false);
  await assert.rejects(c.write.execute([id, yes]), /NotReady/);
  for (const actor of [a, operatorVote]) {
    await assert.rejects(c.write.approve([id, keccak256(yes)], as(actor)), /Unauthorized/);
  }
  await assert.rejects(c.write.approve([id, keccak256(no)], as(backup)), /WrongPayload/);
  await c.write.approve([id, keccak256(yes)], as(backup));
  await assert.rejects(c.write.execute([id, no]), /WrongPayload/);
  await c.write.execute([id, yes]);
  assert.equal(await q.read.depositsPaused(), true);
  await assert.rejects(c.write.execute([id, yes]), /Stale/);
  await assert.rejects(c.write.approve([stale, keccak256(no)], as(backup)), /Stale/);
  const cancelled = await proposal(false);
  await c.write.approve([cancelled, keccak256(no)], as(spare));
  await c.write.cancel([cancelled], as(spare));
  await assert.rejects(c.write.execute([cancelled, no]), /Stale/);
  const expired = await proposal(false);
  await skip(T.cooling);
  await assert.rejects(c.write.approve([expired, keccak256(no)], as(backup)), /Stale/);
  const resume = await proposal(false);
  await c.write.approve([resume, keccak256(no)], as(backup));
  await c.write.execute([resume, no]);
  assert.equal(await q.read.depositsPaused(), false);
});

test('savings vault: time-delayed replacement invalidates old approvals and keeps groups separate', async () => {
  const { council: c, reviewer, other, replacement, operatorVote, backup, proposal, as, skip } = await pilot();
  const pending = await proposal(true);
  await c.write.approve([pending, keccak256(pause(true))], as(backup));
  async function rotate(address: `0x${string}`) {
    const payload = encodeAbiParameters(parseAbiParameters('uint8, address'), [3, address]);
    await c.write.proposeRotation([3, address], as(reviewer));
    const id = await c.read.nextId();
    await c.write.approve([id, keccak256(payload)], as(other));
    const execute = () => c.write.execute([id, payload]);
    await assert.rejects(execute(), /NotReady/);
    await skip(T.round);
    return execute;
  }
  await assert.rejects(await rotate(other.account.address), /InvalidConfiguration/);
  await (await rotate(replacement.account.address))();
  await assert.rejects(c.write.proposePause([true], as(operatorVote)), /Unauthorized/);
  await assert.rejects(c.write.execute([pending, pause(true)]), /Stale/);
  await c.write.proposePause([true], as(replacement));
});

test('savings vault: encrypted custody checks detect uncredited tokens without exposing amounts', async () => {
  const { a, b, q, check, deposit, token, wallet, bal, as, enc } = await pilot();
  await assert.rejects(q.write.reconcileCustody(as(a)), /ReviewerOnly/);
  assert.deepEqual(await check(), [true, true]);
  await deposit(a, usd(20));
  await deposit(b, 10n ** 15n);
  assert.equal(await bal(b), 0n);
  assert.equal(await wallet(b.account.address), 10n ** 15n);
  assert.deepEqual(await check(), [true, true]);
  const [h, p] = await enc(token.address, b, usd(1));
  await token.write.confidentialTransfer([q.address, h, p], as(b));
  assert.deepEqual(await check(), [false, true]);
  assert.equal(await bal(b), 0n);
});

test('savings vault: approved encrypted freeze preserves debt through pause, expiry and one collection', async () => {
  const s = await pilot();
  const { a, council: c, q, as, freezeVote, witness, backup } = s;
  await s.deposit(a, usd(100));
  const id = await s.proposal(true);
  await c.write.approve([id, keccak256(pause(true))], as(backup));
  await c.write.execute([id, pause(true)]);
  await s.request(a, usd(100));
  await s.round(1n);
  const r = await s.fhevm.client.encryptValues({
    values: [a.account.address, zeroAddress, zeroAddress].map(value => ({ type: 'address', value })),
    contractAddress: q.address, userAddress: c.address,
  });
  const slots = [...r.encryptedValues] as [`0x${string}`, `0x${string}`, `0x${string}`];
  const payload = encodeAbiParameters(parseAbiParameters('bytes32[3], bytes'), [slots, r.inputProof]);
  await assert.rejects(c.write.proposeFreeze([slots, '0x'], as(freezeVote)), /WrongPayload/);
  await c.write.proposeFreeze([slots, r.inputProof], as(freezeVote));
  const decision = await c.read.nextId();
  await c.write.approve([decision, keccak256(payload)], as(witness));
  await c.write.execute([decision, payload]);
  await s.skip(T.cooling);
  await s.settle(1n, a);
  const owed = usd(100) - usd(100) / 256n;
  await s.withdraw(a);
  assert.equal(await s.wallet(a.account.address), 0n);
  assert.equal(await s.owed(a), owed);
  assert.deepEqual(await s.check(), [true, true]);
  await s.skip(T.ttl);
  await s.withdraw(a);
  await s.withdraw(a);
  assert.equal(await s.wallet(a.account.address), owed);
  assert.equal(await s.owed(a), 0n);
  assert.deepEqual(await s.check(), [true, true]);
});

test('savings vault: no missing proof, duplicate handle, early exit, third-party payout or stale request', async () => {
  const s = await pilot();
  const { a, b, q, as } = s;
  await s.deposit(a, usd(10));
  const [h, p] = await s.enc(q.address, a, usd(2));
  const send = () => q.write.request([h, p], as(a));
  await assert.rejects(q.write.request([h, '0x'], as(a)), /MissingProof/);
  await send();
  await assert.rejects(send(), /DuplicateRequestInput/);
  await s.request(a, usd(2)); // Same value, independently encrypted.
  assert.equal(await s.bal(a), usd(6));
  await assert.rejects(s.close(), /TooEarly/);
  await assert.rejects(s.withdraw(a), /NothingToDo/);
  await s.skip(T.round);
  await s.close();
  await assert.rejects(send(), /WrongPhase/);
  await s.compute();
  await assert.rejects(send(), /DuplicateRequestInput/);
  await assert.rejects(s.settle(1n, a), /TooEarly/);
  await s.skip(T.cooling);
  await s.settle(1n, a);
  await assert.rejects(s.withdraw(b), /NothingToDo/);
  await s.withdraw(a);
  assert.equal(await s.wallet(a.account.address), usd(4) - usd(4) / 256n);
  assert.equal(await s.wallet(b.account.address), 0n);
});

test('savings vault: short reserve only pays funded portion, preserving outstanding debt', async () => {
  const s = await setup('ReserveHarness');
  const [a] = s.users;
  await s.deposit(a, usd(10));
  await s.request(a, usd(10));
  await s.round(1n);
  await s.skip(T.cooling);
  await s.settle(1n, a);
  const total = await s.owed(a);
  await s.q.write.simulateReserve([usd(3)]);
  await s.withdraw(a);
  await s.withdraw(a);
  assert.equal(await s.wallet(a.account.address), usd(3));
  assert.equal(await s.owed(a), total - usd(3));
  await s.q.write.simulateReserve([total - usd(3)]);
  await s.withdraw(a);
  assert.equal(await s.wallet(a.account.address), total);
  assert.equal(await s.owed(a), 0n);
});

test('read-only verifier pins code, signers, chain and time, and rejects inconsistent evidence', async () => {
  const { verifyVault } = await import('../ops/verify-vault.js');
  const s = await pilot();
  const { pub, q, council, token } = s;
  const pin = async (address: `0x${string}`) => ({
    address, runtimeHash: keccak256(await pub.getCode({ address })),
  });
  // Local fixtures only. Live pins must be independently reviewed.
  const review = {
    chainId: 31337 as const,
    vault: await pin(q.address), council: await pin(council.address), token: await pin(token.address),
    members: s.users.slice(2, 11).map((w: {account: {address: `0x${string}`}}) => w.account.address),
    rotationDelay: T.round, window: T.cooling,
    times: [T.round, T.cooling, T.stuck, T.ttl, T.lend],
  };
  const snapshot = await verifyVault(pub, review);
  assert.equal(snapshot.requestsOpen, true);
  assert.equal(snapshot.depositsPaused, false);
  await assert.rejects(verifyVault(pub, { ...review, chainId: 97 }), /RPC chain/);
  await assert.rejects(verifyVault(pub, { ...review, vault: {...review.vault, runtimeHash: review.token.runtimeHash} }), /runtime hash/);
  await assert.rejects(verifyVault(pub, { ...review, members: [...review.members].reverse() }), /signer set/);
  await assert.rejects(verifyVault(pub, { ...review, window: 1 }), /approval policy/);
  const changed = { ...pub, getBlock: async (args: {blockNumber?: bigint}) => {
    const block = await pub.getBlock(args);
    return args.blockNumber === undefined ? block : {...block, hash:zeroHash};
  }};
  await assert.rejects(verifyVault(changed, review), /block or chain changed/);
  await s.skip(T.round);
  assert.equal((await verifyVault(pub, review)).requestsOpen, false);
});
