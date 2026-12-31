import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeAbiParameters, keccak256, parseAbiParameters, zeroAddress, zeroHash } from 'viem';
import { setup, usd, T } from './helpers.js';

const pause = (v: boolean) => encodeAbiParameters([{ type: 'bool' }], [v]);

async function pilot(cls = 'SavingsVault') {
  const s = await setup(cls);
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

test('council: approval and execution both expire exactly at the deadline', async () => {
  const { council: c, backup, proposal, as, clock, q } = await pilot();
  async function at(timestamp: bigint) {
    await clock.setNextBlockTimestamp({ timestamp });
    await clock.mine({ blocks: 1 });
  }
  const id = await proposal(true);
  const approval = [id, keccak256(pause(true))];
  const expires = (await c.read.decisions([id]))[4];
  await at(expires - 1n);
  await c.simulate.approve(approval, as(backup));
  await at(expires);
  await assert.rejects(c.simulate.approve(approval, as(backup)), /Stale/);
  const next = await proposal(true);
  await c.write.approve([next, approval[1]], as(backup));
  const deadline = (await c.read.decisions([next]))[4];
  await at(deadline - 1n);
  await c.simulate.execute([next, pause(true)], as(backup));
  await at(deadline);
  await assert.rejects(c.simulate.execute([next, pause(true)], as(backup)), /Stale/);
  assert.equal(await q.read.depositsPaused(), false);
});

test('council: every single-seat outage permits delayed recovery and invalidates unexpired votes', async () => {
  for (let slot = 0; slot < 9; slot++) {
    const s = await pilot();
    const { council: c, as, replacement, skip, pub, q } = s;
    const seats = [s.reviewer, s.other, s.third, s.operatorVote, s.backup, s.spare,
      s.freezeVote, s.witness, s.reserve];
    const group = Math.floor(slot / 3);
    const [first, second] = seats.slice(0, 3).filter((_, i) => i !== slot);
    const [proposer, approver] = seats.slice(group * 3, group * 3 + 3)
      .filter(actor => actor !== seats[slot]);
    const address = replacement.account.address;
    const payload = encodeAbiParameters(parseAbiParameters('uint8, address'), [slot, address]);
    await c.write.proposeRotation([slot, address], as(first));
    const rotation = await c.read.nextId();
    const vote = [rotation, keccak256(payload)];
    await assert.rejects(c.write.approve(vote, as(first)), /Unauthorized/);
    await assert.rejects(c.write.approve(vote, as(replacement)), /Unauthorized/);
    await assert.rejects(c.write.approve(vote, as(slot === 8 ? s.witness : s.reserve)), /Unauthorized/);
    await c.write.approve(vote, as(second));
    await assert.rejects(c.write.execute([rotation, payload]), /NotReady/);
    await skip(T.round);

    // Start a fresh vote after the delay. A timeout must not mask revision invalidation.
    let pendingHash = keccak256(payload);
    if (group === 0) await c.write.proposeRotation([slot, address], as(proposer));
    if (group === 1) {
      await c.write.proposePause([true], as(proposer));
      pendingHash = keccak256(pause(true));
    }
    if (group === 2) {
      const encrypted = await s.fhevm.client.encryptValues({
        values: [s.a.account.address, zeroAddress, zeroAddress].map(value => ({type:'address', value})),
        contractAddress: q.address, userAddress: c.address,
      });
      const slots = [...encrypted.encryptedValues] as [`0x${string}`, `0x${string}`, `0x${string}`];
      await c.write.proposeFreeze([slots, encrypted.inputProof], as(proposer));
      pendingHash = keccak256(encodeAbiParameters(parseAbiParameters('bytes32[3], bytes'),
        [slots, encrypted.inputProof]));
    }
    const pending = await c.read.nextId();
    await c.write.approve([pending, pendingHash], as(approver));
    await c.simulate.cancel([pending], as(proposer));
    const expires = (await c.read.decisions([pending]))[4];
    await c.write.execute([rotation, payload], as(second));
    assert.ok((await pub.getBlock()).timestamp < expires);
    await assert.rejects(c.simulate.cancel([pending], as(proposer)), /Stale/);
    await assert.rejects(c.write.execute([rotation, payload]), /Stale/);
    assert.equal(await c.read.isMember([group, seats[slot].account.address]), false);
    assert.equal(await c.read.isMember([group, address]), true);
    for (let i = 0; i < 3; i++)
      assert.equal(await c.read.revision([i]), i === 0 || i === group ? 1n : 0n);
  }
});

test('council: one remaining administrator cannot recruit another group or bypass expiry', async () => {
  const s = await pilot();
  const { council: c, as, reviewer, replacement, skip } = s;
  const payload = encodeAbiParameters(parseAbiParameters('uint8, address'), [1, replacement.account.address]);
  await c.write.proposeRotation([1, replacement.account.address], as(reviewer));
  const id = await c.read.nextId();
  for (const actor of [reviewer, s.admin, s.operatorVote, s.backup, s.spare,
    s.freezeVote, s.witness, s.reserve, replacement])
    await assert.rejects(c.write.approve([id, keccak256(payload)], as(actor)), /Unauthorized/);
  await assert.rejects(c.write.execute([id, payload]), /NotReady/);
  await skip(T.cooling);
  await assert.rejects(c.write.execute([id, payload]), /Stale/);
  assert.equal(await c.read.revision([0]), 0n);
  assert.equal(await c.read.isMember([0, replacement.account.address]), false);
});

test('council: two unavailable deposit signers require delayed recovery before a fresh pause', async () => {
  const { council: c, as, reviewer, other, replacement, skip, proposal, q } = await pilot();
  const lost = await proposal(true);
  await assert.rejects(c.write.approve([lost, keccak256(pause(true))], as(reviewer)), /Unauthorized/);
  const payload = encodeAbiParameters(parseAbiParameters('uint8, address'), [4, replacement.account.address]);
  await c.write.proposeRotation([4, replacement.account.address], as(reviewer));
  const id = await c.read.nextId();
  await c.write.approve([id, keccak256(payload)], as(other));
  await assert.rejects(c.write.execute([id, payload]), /NotReady/);
  await skip(T.round);
  await c.write.execute([id, payload]);
  assert.equal(await q.read.depositsPaused(), false);
  const fresh = await proposal(true);
  await c.write.approve([fresh, keccak256(pause(true))], as(replacement));
  await c.write.execute([fresh, pause(true)]);
  assert.equal(await q.read.depositsPaused(), true);
});

test('savings vault: time-delayed replacement invalidates old approvals and keeps groups separate', async () => {
  const { council: c, reviewer, other, replacement, operatorVote, backup, proposal, as, skip, admin, token } = await pilot();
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
  await assert.rejects(await rotate(admin.account.address), /InvalidConfiguration/);
  await assert.rejects(await rotate(token.address), /InvalidConfiguration/);
  await assert.rejects(await rotate('0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc'), /InvalidConfiguration/);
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
    chainId: 31337 as const, deployer: s.admin.account.address,
    vault: await pin(q.address), council: await pin(council.address), token: await pin(token.address),
    members: s.users.slice(2, 11).map((w: {account: {address: `0x${string}`}}) => w.account.address),
    rotationDelay: T.round, window: T.cooling,
    times: [T.round, T.cooling, T.stuck, T.ttl, T.lend],
  };
  const snapshot = await verifyVault(pub, review);
  assert.equal(snapshot.requestsOpen, true);
  assert.equal(snapshot.depositsPaused, false);
  await assert.rejects(verifyVault(pub, { ...review, deployer: review.members[0] }), /address separation/);
  for (const role of ['OPERATOR_ROLE', 'GUARDIAN_ROLE']) {
    const id = await q.read[role]();
    const extra = { ...pub, readContract: async (args: any) =>
      args.functionName === 'hasRole' && args.args[0] === id && args.args[1] === review.members[0]
        ? true : pub.readContract(args) };
    await assert.rejects(verifyVault(extra, review), /unexpected/);
  }
  const invalid = { ...pub, getBlock: async () => ({ number: 1n, timestamp: 1n, hash: zeroHash }) };
  await assert.rejects(verifyVault(invalid, review), /Unverified vault: block/);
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

test('deployment rehearsal matches mined creation data and separates all control addresses', async () => {
  const { planVault } = await import('../ops/plan-vault.js');
  const { default: artifact } = await import('../artifacts/contracts/SavingsVault.sol/SavingsVault.json', { with: { type: 'json' } });
  const { pub, token, q, council, users, admin } = await pilot();
  const block = await pub.getBlock({ blockTag: 'latest', includeTransactions: true });
  const tx = block.transactions.find((item: {to: string | null}) => item.to === null);
  assert.ok(tx, 'expected local vault creation');
  const input = {
    chainId: 31337 as const, deployer: admin.account.address, nonce: BigInt(tx.nonce),
    token: { address: token.address, runtimeHash: keccak256(await pub.getCode({ address: token.address })) },
    members: users.slice(2, 11).map((w: {account: {address: `0x${string}`}}) => w.account.address),
    times: [T.round, T.cooling, T.stuck, T.ttl, T.lend], rotationDelay: T.round, window: T.cooling,
    creationHash: keccak256(artifact.bytecode as `0x${string}`),
  };
  const plan = planVault(input);
  assert.equal(plan.vault.toLowerCase(), q.address.toLowerCase());
  assert.equal(plan.council.toLowerCase(), council.address.toLowerCase());
  assert.equal(plan.initHash, keccak256(tx.input));
  assert.equal(plan.submissionEnabled, false);
  assert.notEqual(planVault({...input, nonce: input.nonce + 1n}).vault, plan.vault);
  assert.notEqual(planVault({...input, members: [...input.members].reverse()}).initHash, plan.initHash);
  for (const address of [zeroAddress, plan.vault, plan.council, token.address, input.deployer, input.members[1]])
    assert.throws(() => planVault({...input, members: [address, ...input.members.slice(1)]}), /addresses/);
  for (const n of [0, -1, 0.5, 2 ** 48, NaN])
    assert.throws(() => planVault({...input, window: n}), /timers/);
  assert.throws(() => planVault({...input, times: []}), /timers/);
  assert.throws(() => planVault({...input, nonce: -1n}), /nonce/);
  assert.throws(() => planVault({...input, creationHash: zeroHash}), /creation code/);
  assert.throws(() => planVault({...input, chainId: 97}), /test token/);
});

const lockData = (days: number) => encodeAbiParameters(parseAbiParameters('bytes4, uint16'), ['0x4c4f434b', days]);

async function lockSample(s: Awaited<ReturnType<typeof pilot>>, who: any, amount: bigint, data: string) {
  await s.token.write.mint([who.account.address, amount]);
  const [handle, proof] = await s.enc(s.token.address, who, amount);
  return s.done('lock', await s.token.write.confidentialTransferAndCall(
    [s.q.address, handle, proof, data], s.as(who)));
}

test('term: exact 90-day boundary, no early credit, unrelated deposits and one release', async () => {
  const s = await pilot('ReserveHarness');
  const { q, a, b, pub, as, clock } = s;
  const receipt = await lockSample(s, a, usd(50), lockData(90));
  const start = (await pub.getBlock({ blockNumber: receipt.blockNumber })).timestamp;
  const [principal, end] = await q.read.terms([a.account.address]);
  assert.equal(BigInt(end), start + 90n * 86400n);
  assert.equal(await s.read(principal), usd(50));
  assert.equal((await s.ledgers()).cash, 0n);
  assert.deepEqual(await s.check(), [true, true]);
  await s.deposit(a, usd(10));
  await s.request(a, usd(100));
  assert.equal(await s.read(await q.read.requestOf([1n, a.account.address])), usd(10));
  await s.round(1n);
  await s.skip(T.cooling);
  await s.settle(1n, a);
  await s.withdraw(a);
  assert.equal(await s.wallet(a.account.address), usd(10) - usd(10) / 256n);
  const before = await s.ledgers();
  await clock.setNextBlockTimestamp({ timestamp: BigInt(end) - 1n });
  await clock.mine({ blocks: 1 });
  await assert.rejects(q.simulate.releaseTerm(as(a)), /TermUnavailable/);
  assert.equal(await s.bal(a), 0n);
  await clock.setNextBlockTimestamp({ timestamp: BigInt(end) });
  const released = await s.done('release', await q.write.releaseTerm(as(a)));
  assert.equal((await pub.getBlock({ blockNumber: released.blockNumber })).timestamp, BigInt(end));
  assert.equal(await s.bal(a), usd(50));
  assert.equal((await s.ledgers()).cash, before.cash + usd(50));
  assert.equal((await s.ledgers()).room, before.room);
  assert.equal(await s.owed(a), 0n);
  assert.equal((await q.read.terms([a.account.address]))[1], 0);
  await assert.rejects(q.write.releaseTerm(as(a)), /TermUnavailable/);
  await assert.rejects(q.write.releaseTerm(as(b)), /TermUnavailable/);
  assert.deepEqual(await s.health(), [true, true]);
});

test('term: reject malformed and repeated instructions, independent maturities, delayed release', async () => {
  const s = await pilot('ReserveHarness');
  const { a, b, q, as } = s;
  for (const data of ['0x01', lockData(0), lockData(366), lockData(5).replace('4c4f434b', '00000000')])
    await assert.rejects(lockSample(s, a, usd(1), data));
  await lockSample(s, a, usd(12), lockData(365));
  const first = await q.read.terms([a.account.address]);
  await assert.rejects(lockSample(s, a, usd(4), lockData(1)));
  assert.deepEqual(await q.read.terms([a.account.address]), first);
  await lockSample(s, b, usd(7), lockData(1));
  await s.skip(2 * 86400);
  await q.write.releaseTerm(as(b));
  assert.equal(await s.bal(b), usd(7));
  await assert.rejects(q.write.releaseTerm(as(a)), /TermUnavailable/);
  assert.equal((await s.ledgers()).cash, usd(7));
  await lockSample(s, b, usd(2), lockData(1));
  await s.skip(366 * 86400);
  await q.write.releaseTerm(as(a));
  await q.write.releaseTerm(as(b));
  assert.equal(await s.bal(a), usd(12));
  assert.equal(await s.bal(b), usd(9));
  assert.deepEqual(await s.health(), [true, true]);
});

test('term: deposit pause permits maturity and normal collection only, including a pending round', async () => {
  const s = await pilot();
  const { a, b, q, as, council, backup } = s;
  await s.deposit(a, usd(5));
  await s.request(a, usd(5));
  await lockSample(s, a, usd(50), lockData(1));
  await s.round(1n);
  const id = await s.proposal(true);
  await council.write.approve([id, keccak256(pause(true))], as(backup));
  await council.write.execute([id, pause(true)]);
  await assert.rejects(lockSample(s, b, usd(1), lockData(1)));
  await s.skip(86400);
  await assert.rejects(q.write.releaseTerm(as(b)), /TermUnavailable/);
  await q.write.releaseTerm(as(a));
  await assert.rejects(s.withdraw(a), /NothingToDo/);
  assert.equal(await s.bal(a), usd(50));
  await s.settle(1n, a);
  await s.round(2n);
  await s.request(a, usd(50));
  await s.round(3n);
  await s.skip(T.cooling);
  await s.settle(3n, a);
  await s.withdraw(a);
  await s.withdraw(a);
  assert.equal(await s.wallet(a.account.address), usd(55) - usd(5) / 256n - usd(50) / 256n);
  assert.equal(await s.bal(a), 0n);
  assert.equal(await s.owed(a), 0n);
  assert.deepEqual(await s.health(), [true, true]);
});

test('term: above-cap transfer returns to sender and cannot mint a maturity credit', async () => {
  const s = await pilot();
  const { a, q, as } = s;
  const above = (await q.read.CAP()) + 1n;
  await lockSample(s, a, above, lockData(1));
  assert.equal(await s.wallet(a.account.address), above);
  assert.equal(await s.read((await q.read.terms([a.account.address]))[0]), 0n);
  await s.skip(86400);
  await q.write.releaseTerm(as(a));
  assert.equal(await s.bal(a), 0n);
  assert.deepEqual(await s.health(), [true, true]);
});

const retryData = (days: number, previous: bigint) => encodeAbiParameters(
  parseAbiParameters('bytes4, uint16, uint256'), ['0x52455452', days, previous]);

test('term retry: refunded year-long attempt can be retried immediately without duplicate credit', async () => {
  const s = await pilot();
  const { a, b, q, as } = s;
  const above = (await q.read.CAP()) + 1n;
  await lockSample(s, a, above, lockData(365));
  await lockSample(s, a, usd(7), retryData(1, 1n));
  assert.equal(await s.wallet(a.account.address), above);
  assert.equal(await s.read((await q.read.terms([a.account.address]))[0]), usd(7));
  await assert.rejects(lockSample(s, a, usd(1), retryData(1, 1n)), /InvalidTerm/);
  await assert.rejects(q.write.releaseEarlierTerm([1n], as(a)), /TermUnavailable/);
  await s.skip(86400);
  await q.write.releaseTerm(as(a));
  assert.equal(await s.bal(a), usd(7));
  await s.skip(365 * 86400);
  await assert.rejects(q.write.releaseEarlierTerm([1n], as(b)), /TermUnavailable/);
  await q.write.releaseEarlierTerm([1n], as(a));
  await assert.rejects(q.write.releaseEarlierTerm([1n], as(a)), /TermUnavailable/);
  assert.equal(await s.bal(a), usd(7));
  assert.deepEqual(await s.health(), [true, true]);
});

test('term retry: shorter attempts refund without replacing, shortening or extending funded principal', async () => {
  const s = await pilot();
  const { a, q, as } = s;
  await lockSample(s, a, usd(50), lockData(365));
  const original = await q.read.terms([a.account.address]);
  for (const id of [1n, 2n, 3n]) await lockSample(s, a, usd(2), retryData(1, id));
  assert.deepEqual(await q.read.earlierTerms([a.account.address, 1n]), original);
  assert.equal(await s.wallet(a.account.address), usd(6));
  await s.skip(86400);
  await q.write.releaseTerm(as(a));
  await assert.rejects(q.write.releaseEarlierTerm([1n], as(a)), /TermUnavailable/);
  assert.equal(await s.bal(a), 0n);
  await lockSample(s, a, usd(4), lockData(1));
  assert.equal(await s.wallet(a.account.address), usd(10));
  await s.skip(365 * 86400);
  await q.write.releaseEarlierTerm([1n], as(a));
  assert.equal(await s.bal(a), usd(50));
  await assert.rejects(q.write.releaseEarlierTerm([1n], as(a)), /TermUnavailable/);
  assert.deepEqual(await s.health(), [true, true]);
});

test('testnet asset check binds wrapper, underlying, both precision values and ratio at one block',async()=>{
  const {checkTestAsset}=await import('../ops/verify-vault.js');
  const token='0xbD875FBC6048461f703691793049Da082CeF9e78';
  const plain='0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc';
  let bad='';
  const client={readContract:async({address,blockNumber,functionName}:{address:string,blockNumber:bigint,functionName:string})=>{
    assert.equal(blockNumber,42n);
    if(functionName==='decimals')return bad===address?18:6;
    assert.equal(address,token);
    if(functionName==='underlying')return bad==='asset'?token:plain;
    assert.equal(functionName,'rate');
    return bad==='rate'?2n:1n;
  }} as unknown as Parameters<typeof checkTestAsset>[0];
  await checkTestAsset(client,token,42n);
  await assert.rejects(checkTestAsset(client,plain,42n),/test wrapper/);
  for(bad of [plain,token])await assert.rejects(checkTestAsset(client,token,42n),/token decimals/);
  bad='asset';
  await assert.rejects(checkTestAsset(client,token,42n),/underlying token/);
  bad='rate';
  await assert.rejects(checkTestAsset(client,token,42n),/wrapper rate/);
});

test('custody stays reconciled across overlapping savings, settlement and replayed collection', async () => {
  const {a,b,deposit,request,check,skip,close,compute,settle,withdraw,bal,wallet,owed,q}=await pilot();
  const amount=usd(40);
  const fee=amount/256n;
  await deposit(a,usd(100));
  await request(a,amount);
  await deposit(b,usd(400));
  assert.deepEqual(await check(),[true,true]);
  await skip(T.round);
  await close();
  await compute();
  await skip(T.cooling);
  await settle(1n,a);
  assert.equal(await owed(a),amount-fee);
  assert.deepEqual(await check(),[true,true]);
  await withdraw(a);
  await withdraw(a);
  assert.equal(await owed(a),0n);
  assert.equal(await bal(b),usd(400));
  assert.equal(await bal(a),usd(60));
  assert.equal(await wallet(q.address),usd(460)+fee);
  assert.equal(await wallet(a.account.address),amount-fee);
  assert.deepEqual(await check(),[true,true]);
});

test('activation: reject missing pins, changed proxy destinations and altered asset code',async()=>{
  const {verifyVault,checkAssetCode}=await import('../ops/verify-vault.js');
  const token='0xbD875FBC6048461f703691793049Da082CeF9e78';
  const implementation={address:'0x1111111111111111111111111111111111111111',runtimeHash:keccak256('0x6001')} as const;
  const plain={address:'0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc',runtimeHash:keccak256('0x6002')} as const;
  const pointer='0x'+implementation.address.slice(2).padStart(64,'0');
  let fault='';
  const client={
    async getChainId(){return 97;},
    async getStorageAt({address,blockNumber,slot}:{address:string;blockNumber:bigint;slot:string}){
      assert.equal(blockNumber,42n);
      assert.equal(slot,'0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc');
      if(fault==='unavailable')return undefined;
      return address===token ? (fault==='upgrade'?zeroHash:pointer) : (fault==='proxy'?pointer:zeroHash);
    },
    async getCode({address,blockNumber}:{address:string;blockNumber:bigint}){
      assert.equal(blockNumber,42n);
      return fault===address?'0x6003':address===plain.address?'0x6002':'0x6001';
    }
  } as unknown as Parameters<typeof checkAssetCode>[0];
  await assert.rejects(verifyVault(client,{chainId:97} as Parameters<typeof verifyVault>[1]),/missing independent/);
  const run=()=>checkAssetCode(client,token,42n,implementation,plain);
  await run();
  for(fault of ['upgrade','proxy','unavailable'])await assert.rejects(run(),/implementation slot/);
  for(fault of [implementation.address,plain.address])await assert.rejects(run(),/asset runtime hash/);
});
