import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keccak256, parseAbi, stringToHex, toFunctionSelector, zeroHash } from 'viem';
import { setup, T, usd } from './helpers.js';

const rent = '0x' + '11'.repeat(32), trip = '0x' + '22'.repeat(32);
const DAY = 86400;
const tag = (goal: string) => '0x474f414c' + goal.slice(2);
const net = (n: bigint) => n - n / 256n;

async function open() {
  const s = await setup('OpenHarness');
  const { q, token, users, enc, as, read, admin } = s;
  const [alice, bob, carol] = users;
  type User = typeof alice;
  const save = async (user: User, goal: string, amount: bigint) => {
    await token.write.mint([user.account.address, amount]);
    return s.done('deposit', await token.write.confidentialTransferAndCall(
      [q.address, ...await enc(token.address, user, amount), tag(goal)], as(user)));
  };
  const goal = async (user: User, id: string) => read(await q.read.goalBalance([id], as(user)));
  const ask = async (user: User, id: string, n: bigint) => s.done('request',
    await q.write.requestGoal([id, ...await enc(q.address, user, n)], as(user)));
  const finish = async (user: User) => s.done('finishRound', await q.write.finishRound(as(user)));
  const collect = async (user: User, id: bigint) => s.done('collect', await q.write.collect([id], as(user)));
  return { ...s, steward: admin, alice, bob, carol, save, goal, ask, finish, collect };
}

test('open vault: the deployer and strangers hold no power over money, locks or other savers', async () => {
  const s = await open();
  const { q, as, steward, alice, bob, save, goal, enc } = s;
  await save(alice, rent, usd(100));
  await q.write.lockGoal([rent, await q.read.goalBalance([rent], as(alice)), 30], as(alice));
  await save(alice, trip, usd(40));
  assert.equal((await q.read.steward()).toLowerCase(), steward.account.address.toLowerCase());
  const roles = [zeroHash, keccak256(stringToHex('OPERATOR_ROLE')), keccak256(stringToHex('GUARDIAN_ROLE'))];
  for (const who of [steward, bob]) {
    for (const role of roles) {
      assert.equal(await q.read.hasRole([role, who.account.address]), false);
      assert.equal(await q.read.hasRole([role, q.address]), false);
      await assert.rejects(q.write.grantRole([role, who.account.address], as(who)), /AccessControlUnauthorizedAccount/);
    }
    await assert.rejects(q.write.proposeLend([1n], as(who)), /AccessControlUnauthorizedAccount/);
    await assert.rejects(q.write.executeLend(as(who)), /AccessControlUnauthorizedAccount/);
    await assert.rejects(q.write.setDepositsPaused([true], as(who)), /AccessControlUnauthorizedAccount/);
    const list = await s.fhevm.client.encryptValues({ values: [0, 1, 2].map(() => ({ type: 'address',
      value: alice.account.address })), contractAddress: q.address, userAddress: who.account.address });
    await assert.rejects(q.write.setFreezeList([[...list.encryptedValues], list.inputProof], as(who)),
      /AccessControlUnauthorizedAccount/);
    // Someone else's goal cannot be released, moved, requested or collected.
    await assert.rejects(q.write.releaseGoal([rent], as(who)), /TermUnavailable/);
    await assert.rejects(q.write.withdraw(as(who)), /NothingToDo/);
    await q.write.move([trip, rent, ...await enc(q.address, who, usd(40))], as(who));
    assert.equal(await goal(who, rent), 0n);
    await assert.rejects(s.fhevm.helpers.decryptUint64({ euint64: await q.read.goalBalance([trip], as(alice)),
      contractAddress: q.address, userAddress: who.account.address }));
  }
  assert.equal(await goal(alice, trip), usd(40));
  assert.equal(await s.wallet(q.address), usd(140));
  assert.equal(await s.wallet(steward.account.address), 0n);
});

test('open vault: a pause stops only new deposits, ends by itself and cannot be chained', async () => {
  const s = await open();
  const { q, as, steward, alice, bob, save, goal, ask, finish, collect, skip } = s;
  await assert.rejects(q.write.pauseDeposits(as(bob)), /StewardOnly/);
  await assert.rejects(q.write.resumeDeposits(as(bob)), /StewardOnly/);
  await assert.rejects(q.write.resumeDeposits(as(steward)), /NothingToDo/);
  await save(alice, rent, usd(50));
  await save(alice, trip, usd(10));
  await q.write.lockGoal([trip, await q.read.goalBalance([trip], as(alice)), 1], as(alice));
  await ask(alice, rent, usd(20));
  await q.write.pauseDeposits(as(steward));
  assert.equal(await q.read.depositsOpen(), false);
  await assert.rejects(save(bob, rent, usd(5)), /Paused/);
  assert.equal(await s.wallet(bob.account.address), usd(5), 'a refused deposit leaves the money in the wallet');
  await assert.rejects(q.write.pauseDeposits(as(steward)), /PauseTooSoon/);
  // Every exit step still works during the pause.
  await skip(T.round);
  await finish(bob);
  await skip(T.cooling);
  await collect(alice, 1n);
  assert.equal(await s.wallet(alice.account.address), net(usd(20)));
  await skip(DAY);
  await q.write.releaseGoal([trip], as(alice));
  assert.equal(await goal(alice, trip), usd(10));
  assert.equal(await q.read.depositsOpen(), true);
  await assert.rejects(q.write.pauseDeposits(as(steward)), /PauseTooSoon/);
  await save(bob, rent, usd(5));
  await skip(3 * DAY);
  await q.write.pauseDeposits(as(steward));
  await q.write.resumeDeposits(as(steward));
  assert.equal(await q.read.depositsOpen(), true);
  await assert.rejects(q.write.pauseDeposits(as(steward)), /PauseTooSoon/);
  await skip(3 * DAY);
  await q.write.pauseDeposits(as(steward));
  assert.equal(await q.read.depositsOpen(), false);
});

test('open vault: an idle round restarts on request, but a joined round cannot be extended', async () => {
  const s = await open();
  const { q, alice, bob, save, ask, finish, collect, skip } = s;
  await save(alice, rent, usd(30));
  await save(bob, rent, usd(30));
  await skip(10 * T.round);
  await ask(alice, rent, usd(30));
  const [phase, closesAt] = await q.read.rounds([1n]);
  const now = (await s.pub.getBlock()).timestamp;
  assert.equal(phase, 1);
  assert.equal(BigInt(closesAt), now + BigInt(T.round));
  await assert.rejects(finish(bob), /TooEarly/);
  await skip(T.round - 60);
  await ask(bob, rent, usd(1));
  assert.equal((await q.read.rounds([1n]))[1], closesAt, 'joining never moves the deadline');
  await skip(60);
  await assert.rejects(ask(bob, rent, usd(1)), /WrongPhase/);
  // Each saver's own list names a round once, and a refused request leaves no trace.
  assert.deepEqual([await q.read.roundsOf([alice.account.address]), await q.read.roundsOf([bob.account.address]), await q.read.roundsOf([s.carol.account.address])], [[1n], [1n], []]);
  await finish(bob);
  assert.equal(await q.read.currentRound(), 2n);
  await assert.rejects(collect(alice, 1n), /TooEarly/);
  await skip(T.cooling);
  await assert.rejects(collect(s.carol, 1n), /NothingToDo/);
  await collect(alice, 1n);
  assert.equal(await s.wallet(alice.account.address), net(usd(30)));
  // Repeating is safe: nothing more is owed, so nothing more moves.
  await collect(alice, 1n);
  assert.equal(await s.wallet(alice.account.address), net(usd(30)));
  // A stranger may settle for Bob, but only Bob can collect.
  await s.settle(1n, bob);
  await collect(bob, 1n);
  assert.equal(await s.wallet(bob.account.address), net(usd(1)));
  // Asking twice in the next round adds it once.
  await ask(bob, rent, usd(1));
  await ask(bob, rent, usd(1));
  assert.deepEqual(await q.read.roundsOf([bob.account.address]), [1n, 2n]);
});

test('open vault: accepting a deposit depends only on its own size, never on what others hold', async () => {
  const s = await open();
  const { q, alice, bob, save, goal, ask, finish, collect, skip } = s;
  const limit = await q.read.DEPOSIT_LIMIT();
  assert.equal(limit * BigInt(await q.read.MAX_DEPOSITS()), await q.read.CAP(), 'the public limits can never exceed the cap');
  await save(alice, rent, usd(777));
  // Before this rule a refusal showed the exact room left, and so each private withdrawal.
  for (const step of ['before', 'after']) {
    const held = await goal(bob, trip), wallet = await s.wallet(bob.account.address);
    await save(bob, trip, limit);
    assert.equal(await goal(bob, trip), held + limit, step + ': the limit itself is accepted');
    for (const over of [limit + 1n, 10n ** 15n, 2n ** 63n]) {
      await save(bob, trip, over);
      assert.equal(await goal(bob, trip), held + limit, step + ': anything larger is returned');
      await s.token.write.confidentialTransfer([s.carol.account.address, ...await s.enc(s.token.address, bob, over)], s.as(bob));
    }
    assert.equal(await s.wallet(bob.account.address), wallet);
    if (step === 'after') break;
    await ask(alice, rent, usd(123)); await skip(T.round); await finish(bob); await skip(T.cooling); await collect(alice, 1n);
  }
  assert.equal(await q.read.depositCount(), 9);
  // The hidden total never blocks another saver.
  await save(s.carol, rent, usd(1));
  assert.equal(await goal(s.carol, rent), usd(1));
});

test('open vault: a stranger closing or cancelling a round cannot block finishing or collecting', async () => {
  const s = await open();
  const { q, as, alice, bob, save, goal, ask, finish, collect, skip } = s;
  await save(alice, rent, usd(50));
  await ask(alice, rent, usd(20));
  await skip(T.round);
  await q.write.close(as(bob));
  await finish(alice);
  await skip(T.cooling);
  await collect(alice, 1n);
  assert.equal(await s.wallet(alice.account.address), net(usd(20)));
  // Nobody calculated round 2 in time, so a stranger cancels it. Bob never had a payout before.
  await save(bob, trip, usd(10));
  await ask(bob, trip, usd(10));
  await skip(T.round);
  await q.write.close(as(alice));
  await skip(T.stuck);
  await q.write.voidRound(as(alice));
  await collect(bob, 2n);
  assert.equal(await goal(bob, trip), usd(10), 'a cancelled request returns to its goal in full');
  assert.equal(await s.wallet(bob.account.address), 0n);
  await assert.rejects(collect(bob, 2n), /NothingToDo/);
});

test('open vault: finishing or settling for somebody else never lets you read their money', async () => {
  const s = await open();
  const { q, as, alice, bob, save, goal, ask, skip } = s;
  const owner = alice.account.address;
  const readBy = async (user: typeof alice, handle: string) => s.fhevm.helpers.decryptUint64(
    { euint64: handle, contractAddress: q.address, userAddress: user.account.address });
  await save(alice, rent, usd(50));
  await ask(alice, rent, usd(20));
  await skip(T.round);
  await q.write.finishRound(as(bob));
  await skip(T.cooling);
  await q.write.settle([1n, owner], as(bob));
  assert.equal(await goal(alice, rent), usd(30));
  // Settling wrote new encrypted amounts. Only their owner may read each of them, whoever paid for the step.
  const amounts: [string, string, bigint][] = [
    ['goal', await q.read.goalBalance([rent], as(alice)), usd(30)],
    ['payout', await q.read.owedTo([owner]), net(usd(20))],
    ['request', await q.read.requestOf([1n, owner]), usd(20)],
  ];
  await skip(60);
  for (const [name, handle, amount] of amounts) {
    assert.equal(await readBy(alice, handle), amount, name);
    await assert.rejects(readBy(bob, handle), name + ' stays closed to whoever settles');
  }
});

test('open vault: every permission goes to the vault, the token or the saver it concerns, and nothing becomes public', async () => {
  const s = await open();
  const { q, token, pub, as, alice, bob, carol, save, ask, goal, skip } = s;
  const low = (a: string) => a.toLowerCase();
  const events = parseAbi(['event Allowed(address indexed caller, address indexed account, bytes32 handle)',
    'event AllowedForDecryption(address indexed caller, bytes32[] handlesList)']);
  // Everything the vault lets somebody read while a step runs.
  const granted = async (step: () => Promise<unknown>) => {
    const fromBlock = await pub.getBlockNumber() + 1n;
    await step();
    return (await pub.getLogs({ events, fromBlock })).filter((l: any) => low(l.args.caller) === low(q.address));
  };
  let seen = 0;
  // `about` is the saver whose money the step touches. Carol, a stranger, pays for every step that allows it.
  const check = async (name: string, about: typeof alice | undefined, step: () => Promise<unknown>) => {
    const may = [q.address, token.address, ...(about ? [about.account.address] : [])].map(low);
    for (const l of await granted(step)) {
      assert.equal(l.eventName, 'Allowed', name + ' makes nothing public');
      assert.ok(may.includes(low(l.args.account)), name + ' lets ' + l.args.account + ' read something');
      seen++;
    }
  };
  await check('deposit', alice, () => save(alice, rent, usd(50)));
  await check('deposit', bob, () => save(bob, rent, usd(70)));
  await check('deposit', bob, () => save(bob, trip, usd(9)));
  await check('lock', bob, async () => q.write.lockGoal([trip, await q.read.goalBalance([trip], as(bob)), 1], as(bob)));
  await check('move', alice, async () => q.write.move([rent, trip, ...await s.enc(q.address, alice, usd(5))], as(alice)));
  await check('request', alice, () => ask(alice, rent, usd(20)));
  await check('request', bob, () => ask(bob, rent, usd(30)));
  await skip(T.round);
  await check('finish', undefined, () => q.write.finishRound(as(carol)));
  await skip(T.cooling);
  await check('settle', alice, () => q.write.settle([1n, alice.account.address], as(carol)));
  await check('collect', alice, () => q.write.withdraw(as(alice)));
  await check('collect', bob, () => q.write.collect([1n], as(bob)));
  await skip(DAY);
  await check('release', bob, () => q.write.releaseGoal([trip], as(bob)));
  await check('request', alice, () => ask(alice, rent, usd(10)));
  await skip(T.round);
  await check('close', undefined, () => q.write.close(as(carol)));
  await skip(T.stuck);
  await check('cancel', undefined, () => q.write.voidRound(as(carol)));
  await check('refund', alice, () => q.write.settle([2n, alice.account.address], as(carol)));
  assert.equal(await goal(alice, rent), usd(25));
  assert.ok(seen > 40, 'the permissions were really watched: ' + seen);
  // The two things the vault may publish are one share and two yes or no answers, never an amount.
  const shown = async (step: () => Promise<unknown>) => (await granted(step)).filter((l: any) => l.eventName === 'AllowedForDecryption')
    .flatMap((l: any) => l.args.handlesList);
  assert.deepEqual(await shown(() => q.write.discloseShare([1n], as(carol))), [(await q.read.rounds([1n]))[6]]);
  const answers = await shown(() => q.write.checkHealth(as(carol)));
  assert.equal(answers.length, 2);
  for (const h of answers) assert.equal(await s.fhevm.helpers.decryptPublicBool({ ebool: h }), true);
});

test('open vault: if tokens ever went missing, a payout still could not use money from other people’s locks', async () => {
  const s = await open();
  const { q, token, as, alice, bob, save, ask, finish, collect, skip, owed, wallet } = s;
  await save(alice, rent, usd(100));
  await q.write.lockGoal([rent, await q.read.goalBalance([rent], as(alice)), 30], as(alice));
  await save(bob, trip, usd(50));
  await ask(bob, trip, usd(50));
  await skip(T.round);
  await finish(bob);
  await skip(T.cooling);
  // 150 should be here. 30 vanish, so only 20 are left outside the lock.
  await token.write.lose([q.address, usd(30)]);
  await collect(bob, 1n);
  assert.equal(await wallet(bob.account.address), usd(20));
  assert.equal(await owed(bob), net(usd(50)) - usd(20), 'the rest stays owed');
  assert.equal(await wallet(q.address), usd(100), 'the locked money is untouched');
});

test('open vault: the last allowed deposit is accepted, the next is refused and withdrawals carry on', async () => {
  const s = await open();
  const { q, alice, bob, save, goal, ask, finish, collect, skip, wallet } = s;
  // The token passes the vault's own refusal on, by name or by its four-byte code.
  const full = new RegExp('VaultFull|' + toFunctionSelector('VaultFull()'));
  await save(alice, rent, usd(50));
  await q.write.skipDeposits([await q.read.MAX_DEPOSITS() - 1]);
  await save(bob, trip, usd(10));
  assert.equal(await goal(bob, trip), usd(10));
  const before = await wallet(bob.account.address);
  await assert.rejects(save(bob, trip, usd(1)), error => full.test(String(error)) || full.test(JSON.stringify(error, (_, v) => typeof v === 'bigint' ? String(v) : v)));
  assert.equal(await q.read.depositCount(), await q.read.MAX_DEPOSITS());
  assert.equal(await goal(bob, trip), usd(10));
  assert.equal(await wallet(bob.account.address), before + usd(1), 'the refused money stays with the saver');
  await ask(alice, rent, usd(50));
  await skip(T.round);
  await finish(bob);
  await skip(T.cooling);
  await collect(alice, 1n);
  assert.equal(await wallet(alice.account.address), net(usd(50)));
});

test('open vault: test dollars to private goal and back, with every unit accounted for', async () => {
  const s = await open();
  const { viem, users, as, pub, enc, read, skip, fhevm } = s;
  const [saver, helper] = users;
  const owner = saver.account.address;
  const plain = await viem.deployContract('LocalDollar');
  const token = await viem.deployContract('LocalWrapper', [plain.address]);
  const vault = await viem.deployContract('OpenHarness', [token.address, [T.round, T.cooling, T.stuck, T.ttl, T.lend]]);
  const total = 250_000_001n, asked = 100_000_000n;
  const wrapped = async (a: string) => read(await token.read.confidentialBalanceOf([a]));
  await plain.write.mint([owner, total], as(saver));
  await plain.write.approve([token.address, total], as(saver));
  await token.write.wrap([owner, total], as(saver));
  await token.write.confidentialTransferAndCall([vault.address, ...await enc(token.address, saver, total), tag(rent)], as(saver));
  const handle = await vault.read.goalBalance([rent], as(saver));
  await skip(60);
  assert.equal(await fhevm.helpers.decryptUint64({ euint64: handle, contractAddress: vault.address, userAddress: owner }), total);
  await assert.rejects(fhevm.helpers.decryptUint64({ euint64: handle, contractAddress: vault.address, userAddress: helper.account.address }));
  await skip(DAY);
  await vault.write.requestGoal([rent, ...await enc(vault.address, saver, asked)], as(saver));
  await skip(T.round);
  await vault.write.finishRound(as(helper));
  await skip(T.cooling);
  await vault.write.collect([1n], as(saver));
  const payout = net(asked);
  assert.equal(await wrapped(owner), payout);
  const hash = await token.write.unwrap([owner, owner, ...await enc(token.address, saver, payout)], as(saver));
  const { blockNumber } = await pub.waitForTransactionReceipt({ hash });
  const [event] = await token.getEvents.UnwrapRequested({}, { fromBlock: blockNumber, toBlock: blockNumber });
  const id = event.args.unwrapRequestId;
  const { clearValue, checkSignaturesArgs } = await fhevm.helpers.decryptPublicUint64WithSignatures({ euint64: id });
  await token.write.finalizeUnwrap([id, clearValue, checkSignaturesArgs.decryptionProof], as(helper));
  assert.equal(await plain.read.balanceOf([owner]), payout);
  assert.equal(await read(await vault.read.goalBalance([rent], as(saver))), total - asked);
  assert.equal(await wrapped(vault.address), total - asked + asked / 256n);
  assert.equal(await plain.read.balanceOf([token.address]), total - payout);
});

// Always-true rules under random use: every claim is backed, and no unit appears or disappears.
for (const seed of (process.env.SEEDS ?? '1,2').split(',').map(Number)) {
  test('open vault: random use keeps every unit accounted for, seed ' + seed, async () => {
    const s = await open();
    const { q, as, read, save, ask, finish, skip, users } = s;
    const savers = users.slice(0, 3), goals = [rent, trip];
    let state = seed;
    const roll = (n: number) => (state = (state * 48271) % 2147483647) % n;
    const joined = new Map<string, Set<bigint>>(savers.map((u: any) => [u.account.address, new Set<bigint>()]));
    let deposited = 0n;
    async function check(step: string) {
      let claims = 0n, wallets = 0n;
      for (const u of savers) {
        const a = u.account.address;
        claims += await s.bal(u) + await s.owed(u);
        for (const g of goals) {
          claims += await s.goal(u, g);
          claims += await read((await q.read.goalTerms([a, g]))[0]);
        }
        for (const id of joined.get(a)!)
          if (!await q.read.settled([id, a])) claims += await read(await q.read.requestOf([id, a]));
        wallets += await s.wallet(a);
      }
      const l = await s.ledgers();
      const locked = await read(await q.read.lockedTotal());
      const held = await s.wallet(q.address);
      assert.equal(l.lent, 0n, step);
      assert.equal(l.cash + l.escrow + locked, held, step + ': ledger matches the tokens held');
      assert.equal(held + wallets, deposited, step + ': no unit created or lost');
      assert.ok(claims <= held, step + ': every claim is backed');
      assert.equal(10n ** 15n - l.room >= claims, true, step + ': cap covers claims');
    }
    for (let i = 0; i < 28; i++) {
      const u = savers[roll(3)], a = u.account.address, g = goals[roll(2)];
      const id = await q.read.currentRound();
      const kind = roll(8);
      const quiet = async (work: () => Promise<unknown>, allowed: RegExp) => {
        try { await work(); return true; } catch (e: any) { assert.match(String(e?.message ?? e), allowed); return false; }
      };
      if (kind < 2) { const n = BigInt(1 + roll(90_000_000)); await save(u, g, n); deposited += n; }
      else if (kind < 4) { if (await quiet(() => ask(u, g, BigInt(1 + roll(60_000_000))), /WrongPhase|MixedSources/)) joined.get(a)!.add(id); }
      else if (kind === 4) { await skip(T.round); await quiet(() => finish(u), /TooEarly|WrongPhase/); }
      else if (kind === 5) { await skip(T.cooling); for (const r of joined.get(a)!) await quiet(() => s.collect(u, r), /WrongPhase|TooEarly|NothingToDo/); }
      else if (kind === 6) await quiet(async () => q.write.lockGoal([g, await q.read.goalBalance([g], as(u)), 1 + roll(2)], as(u)), /InvalidTerm|InvalidGoal/);
      else { await skip(DAY); await quiet(() => q.write.releaseGoal([g], as(u)), /TermUnavailable/); }
      if (i % 4 === 3) await check('step ' + i);
    }
    await check('end');
  });
}

test('open vault: each action fits the live computation limits with room to spare', async () => {
  const s = await open();
  const { q, as, alice, bob, save, ask, finish, collect, skip, log } = s;
  await save(alice, rent, usd(100)); await save(alice, rent, usd(5)); await save(bob, rent, usd(70));
  await s.done('lock', await q.write.lockGoal([rent, await q.read.goalBalance([rent], as(bob)), 1], as(bob)));
  await ask(alice, rent, usd(20)); await ask(alice, rent, usd(20));
  await skip(T.round); await finish(bob); await skip(T.cooling); await collect(alice, 1n);
  await skip(DAY);
  await s.done('release', await q.write.releaseGoal([rent], as(bob)));
  // Limits observed on BSC Testnet: 20,000,000 per transaction and 5,000,000 in sequence.
  for (const [name, rows] of Object.entries(log)) {
    const worst = { gas: Math.max(...rows.map(r => r.gas)), hcu: Math.max(...rows.map(r => r.hcu)), depth: Math.max(...rows.map(r => r.depth)) };
    console.log(name.padEnd(12), JSON.stringify(worst));
    assert.ok(worst.hcu < 20_000_000 && worst.depth < 5_000_000, name);
  }
});

test('open vault: the deployable build takes no choices, fits the size limit and refuses other networks', async () => {
  const { viem } = await setup();
  const { default: artifact } = await import('../artifacts/contracts/BlintraVault.sol/BlintraVault.json', { with: { type: 'json' } });
  const abi = artifact.abi as { type: string; name?: string; inputs?: unknown[] }[];
  assert.deepEqual(abi.find(x => x.type === 'constructor')?.inputs, []);
  assert.ok(!abi.some(x => ['council', 'upgradeTo', 'upgradeToAndCall', 'reconcileCustody', 'transferOwnership'].includes(x.name ?? '')));
  assert.ok((artifact.deployedBytecode.length - 2) / 2 <= 24576);
  await assert.rejects(viem.deployContract('BlintraVault'), /TestnetOnly|InvalidVault/);
});
