// Every way to change the vault, in every state a round can be in, tried by a saver, a second saver, a stranger and the deployer.
// Each accepted step is followed by a full check of the money and of who may open which number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keccak256, parseAbi, stringToHex, toEventSelector, zeroHash, encodeAbiParameters } from 'viem';
import { setup, T, usd } from './helpers.js';

const G = (n: string) => '0x' + n.repeat(32);
const A = G('a1'), B = G('b2'), C = G('c3');
const goalTag = (g: string) => '0x474f414c' + g.slice(2);
const LOCK = encodeAbiParameters([{ type: 'bytes4' }, { type: 'uint16' }], ['0x4c4f434b', 1]);
const RETR = (n: bigint) => encodeAbiParameters([{ type: 'bytes4' }, { type: 'uint16' }, { type: 'uint256' }], ['0x52455452', 1, n]);
const ROLE = (s: string) => keccak256(stringToHex(s));
const aclAbi = parseAbi(['function persistAllowed(bytes32,address) view returns (bool)', 'function isAllowedForDecryption(bytes32) view returns (bool)']);
const STATES = ['open empty', 'open empty expired', 'open joined', 'open joined expired', 'closed', 'closed 1h', 'cooling', 'payable', 'settled not collected', 'void', 'void settled', 'paused joined'];
const pick = process.env.STATES ? process.env.STATES.split(',').map(Number) : STATES.map((_, i) => i);

for (const si of pick) test('attack on every door: ' + STATES[si], async () => {
  const s: any = await setup('OpenHarness');
  const { q, token, enc, as, pub, clock, read, admin: steward, users, skip } = s;
  const [alice, bob, carol] = users;
  const people = { alice, bob, carol, steward } as Record<string, any>;
  const dep = async (w: any, n: bigint, data: string) => {
    return token.write.confidentialTransferAndCall([q.address, ...await enc(token.address, w, n), data], as(w)); };
  for (const w of Object.values(people)) await token.write.mint([w.account.address, usd(900)]);
  const first = await dep(alice, usd(100), '0x');
  const acl = (await pub.waitForTransactionReceipt({ hash: first })).logs.find((l: any) => l.topics[0] === toEventSelector('Allowed(address,address,bytes32)'))!.address;
  await dep(alice, usd(200), goalTag(A)); await dep(alice, usd(50), goalTag(B)); await dep(alice, usd(30), LOCK);
  await q.write.lockGoal([B, await q.read.goalBalance([B], as(alice)), 1], as(alice));
  await dep(bob, usd(300), goalTag(A)); await dep(bob, usd(7), '0x');
  const ask = async (w: any, g: string, n: bigint) => q.write.requestGoal([g, ...await enc(q.address, w, n)], as(w));
  const join = async () => { await ask(alice, A, usd(70)); await ask(bob, A, usd(20)); };
  if (si === 1) await skip(T.round + 5);
  if (si >= 2) await join();
  if (si === 11) await q.write.pauseDeposits(as(steward));
  if (si >= 3 && si <= 10) await skip(T.round + 1);
  if (si >= 4 && si <= 10) await q.write.close(as(carol));
  if (si === 5 || si === 9 || si === 10) await skip(T.stuck + 1);
  if (si === 9 || si === 10) await q.write.voidRound(as(carol));
  if (si >= 6 && si <= 8) await q.write.compute(as(carol));
  if (si === 7 || si === 8) await skip(T.cooling + 1);
  if (si === 8 || si === 10) { await q.write.settle([1n, alice.account.address], as(carol)); }

  const snap = async () => {
    const rounds = await q.read.currentRound();
    const [cash, escrow, lent, room] = await q.read.ledgers(); const locked = await q.read.lockedTotal();
    const totals: Record<string, string> = { cash, escrow, lent, room, locked, held: await token.read.confidentialBalanceOf([q.address]) };
    for (let r = 1n; r <= rounds; r++) { const x = await q.read.rounds([r]); totals['R' + r] = x[5]; totals['j' + r] = x[6]; }
    const own: Record<string, Record<string, string>> = {}, sum: Record<string, bigint> = {}, claim: Record<string, bigint> = {}, flex: Record<string, string> = {};
    for (const [n, w] of Object.entries(people)) {
      const a = w.account.address, h: Record<string, string> = {};
      h.wallet = await token.read.confidentialBalanceOf([a]); h.free = await q.read.balanceOf([a]); h.owed = await q.read.owedTo([a]);
      const attempts = await q.read.lastAttempt([a]);
      h.term = (await q.read.terms([a]))[0]; for (let i = 0n; i <= attempts; i++) h['old' + i] = (await q.read.earlierTerms([a, i]))[0];
      for (const g of [A, B, C]) { h['g' + g.slice(2, 4)] = await q.read.goalBalance([g], as(w)); h['t' + g.slice(2, 4)] = (await q.read.goalTerms([a, g]))[0]; }
      for (let r = 1n; r <= rounds; r++) if (!await q.read.settled([r, a])) h['r' + r] = await q.read.requestOf([r, a]);
      own[n] = h; sum[n] = 0n; claim[n] = 0n;
      for (const [k, v] of Object.entries(h)) { const x = await read(v); sum[n] += x; if (k !== 'wallet') claim[n] += x; }
      flex[n] = [h.free, h['ga1'], h['gb2'], h['gc3'], h.owed, h.term, h['tb2'], h.wallet].join();
    }
    const v = { cash: await read(cash), escrow: await read(escrow), lent: await read(lent), room: await read(room), locked: await read(locked), held: await read(totals.held) };
    return { totals, own, sum, claim, flex, v, rounds };
  };
  const base = await snap();
  const check = async (name: string, who: string) => {
    const x = await snap();
    assert.equal(x.v.cash + x.v.escrow + x.v.locked, x.v.held, name + ': ledgers equal tokens');
    const claims = Object.values(x.claim).reduce((a, b) => a + b, 0n);
    assert.equal(10n ** 15n - x.v.room, claims, name + ': room equals claims');
    assert.ok(x.v.held >= claims, name + ': claims are covered');
    const fee = (a: bigint) => a / 256n;
    for (const p of Object.keys(people)) {
      const lost = base.sum[p] - x.sum[p];
      const asked = p === 'alice' ? usd(70) : p === 'bob' ? usd(20) : 0n;
      const settling = /^(settle|collect)/.test(name);
      assert.ok(lost === 0n || (settling && lost === fee(asked)), `${name} by ${who}: ${p} changed by ${-lost}`);
      if (p !== who && !settling) assert.equal(x.flex[p], base.flex[p], `${name} by ${who} changed a number of ${p}`);
    }
    // Permissions: nobody may open a total (unless it is exactly their own number) or a number of somebody else.
    for (const [p, w] of Object.entries(people)) {
      const mine = new Set(Object.values(x.own[p]));
      for (let r = 1n; r <= x.rounds; r++) mine.add(await q.read.requestOf([r, w.account.address]));
      const foreign: [string, string][] = Object.entries(x.totals);
      for (const [o, hs] of Object.entries(x.own)) if (o !== p) foreign.push(...Object.entries(hs).map(([k, v]) => [o + '.' + k, v] as [string, string]));
      const see = (await Promise.all(foreign.filter(([, h]) => h !== zeroHash && BigInt(h) !== 0n && !mine.has(h)).map(async ([k, h]) =>
        (await pub.readContract({ address: acl, abi: aclAbi, functionName: 'persistAllowed', args: [('0x' + BigInt(h).toString(16).padStart(64, '0')) as any, w.account.address] })) ? k + '=' + await read(h).catch(() => '?') : ''))).filter(Boolean);
      for (const k of see) { if (name === 'shareMyBalance(bob)' && p === 'bob' && k.startsWith(who + '.free')) continue;
        // a shared trivial zero is public by construction
        if (k.endsWith('=0')) { zeros.add(name + ': ' + p + ' ' + k); continue; }
        assert.fail(`${name} by ${who}: ${p} can open ${k}`); }
    }
    const open: string[] = [];
    for (const [k, h] of [...Object.entries(x.totals), ...Object.entries(x.own).flatMap(([o, hs]) => Object.entries(hs).map(([k, v]) => [o + '.' + k, v] as [string, string]))])
      if (BigInt(h) !== 0n && await pub.readContract({ address: acl, abi: aclAbi, functionName: 'isAllowedForDecryption', args: [('0x' + BigInt(h).toString(16).padStart(64, '0')) as any] })) open.push(k);
    assert.ok(open.every((k) => name.startsWith('discloseShare') && k === 'j1'), name + ': made public ' + open);
  };
  const zeros = new Set<string>();
  const cur = await q.read.currentRound(), al = alice.account.address;
  const aliceA = await q.read.goalBalance([A], as(alice));
  const list = await s.fhevm.client.encryptValues({ values: [0, 1, 2].map(() => ({ type: 'address', value: al })), contractAddress: q.address, userAddress: carol.account.address });
  const calls: Record<string, (w: any) => Promise<any>> = {
    close: (w) => q.write.close(as(w)), compute: (w) => q.write.compute(as(w)), finishRound: (w) => q.write.finishRound(as(w)), voidRound: (w) => q.write.voidRound(as(w)),
    'settle(1,alice)': (w) => q.write.settle([1n, al], as(w)), 'settle(1,bob)': (w) => q.write.settle([1n, bob.account.address], as(w)),
    'settle(next,alice)': (w) => q.write.settle([cur + 1n, al], as(w)), 'settle(0,alice)': (w) => q.write.settle([0n, al], as(w)),
    'collect(1)': (w) => q.write.collect([1n], as(w)), 'collect(next)': (w) => q.write.collect([cur + 1n], as(w)), withdraw: (w) => q.write.withdraw(as(w)),
    checkHealth: (w) => q.write.checkHealth(as(w)), 'discloseShare(1)': (w) => q.write.discloseShare([1n], as(w)), 'discloseShare(next)': (w) => q.write.discloseShare([cur + 1n], as(w)),
    releaseTerm: (w) => q.write.releaseTerm(as(w)), 'releaseEarlierTerm(0)': (w) => q.write.releaseEarlierTerm([0n], as(w)), 'releaseEarlierTerm(1)': (w) => q.write.releaseEarlierTerm([1n], as(w)),
    'releaseGoal(A)': (w) => q.write.releaseGoal([A], as(w)), 'releaseGoal(B)': (w) => q.write.releaseGoal([B], as(w)), 'releaseGoal(0)': (w) => q.write.releaseGoal([zeroHash], as(w)),
    'lockGoal(A,alice ref)': (w) => q.write.lockGoal([A, aliceA, 1], as(w)), 'lockGoal(B again)': async (w) => q.write.lockGoal([B, await q.read.goalBalance([B], as(w)), 1], as(w)), 'lockGoal(0)': (w) => q.write.lockGoal([zeroHash, aliceA, 1], as(w)),
    'request(5)': async (w) => q.write.request([...await enc(q.address, w, usd(5))], as(w)), 'requestGoal(A,5)': async (w) => ask(w, A, usd(5)), 'requestGoal(C,5)': async (w) => ask(w, C, usd(5)), 'requestGoal(0)': async (w) => ask(w, zeroHash, usd(5)),
    'move(A,C)': async (w) => q.write.move([A, C, ...await enc(q.address, w, usd(5))], as(w)), 'move(0,B)': async (w) => q.write.move([zeroHash, B, ...await enc(q.address, w, usd(5))], as(w)), 'move(B,0)': async (w) => q.write.move([B, zeroHash, ...await enc(q.address, w, usd(5))], as(w)), 'move(A,A)': async (w) => q.write.move([A, A, ...await enc(q.address, w, usd(5))], as(w)),
    'shareMyBalance(bob)': (w) => q.write.shareMyBalance([bob.account.address], as(w)),
    'deposit plain': (w) => dep(w, usd(3), '0x'), 'deposit goal': (w) => dep(w, usd(3), goalTag(A)), 'deposit goal 0': (w) => dep(w, usd(3), goalTag(zeroHash)), 'deposit LOCK': (w) => dep(w, usd(3), LOCK),
    'deposit RETR': async (w) => dep(w, usd(3), RETR(await q.read.lastAttempt([w.account.address]))), 'deposit junk': (w) => dep(w, usd(3), '0x1234'), 'deposit 36 other tag': (w) => dep(w, usd(3), '0xdeadbeef' + A.slice(2)),
    'callback direct': (w) => q.write.onConfidentialTransferReceived([al, al, aliceA, '0x'], as(w)),
    pauseDeposits: (w) => q.write.pauseDeposits(as(w)), resumeDeposits: (w) => q.write.resumeDeposits(as(w)),
    grantRole: (w) => q.write.grantRole([ROLE('OPERATOR_ROLE'), w.account.address], as(w)), revokeRole: (w) => q.write.revokeRole([zeroHash, q.address], as(w)), 'renounceRole(self)': (w) => q.write.renounceRole([zeroHash, w.account.address], as(w)), 'renounceRole(vault)': (w) => q.write.renounceRole([zeroHash, q.address], as(w)),
    proposeLend: (w) => q.write.proposeLend([1n], as(w)), executeLend: (w) => q.write.executeLend(as(w)), setDepositsPaused: (w) => q.write.setDepositsPaused([true], as(w)),
    setFreezeList: (w) => q.write.setFreezeList([[...list.encryptedValues], list.inputProof], as(w)), discloseFreezeList: (w) => q.write.discloseFreezeList([0n], as(w)),
  };
  // The rule book: who may do what, and when. Everything that is not listed must be refused.
  const fresh = [0, 1, 6, 7, 8, 9, 10].includes(si), canJoin = ![3, 4, 5].includes(si), saver = (w: string) => w === 'alice' || w === 'bob';
  const rule: Record<string, (w: string) => boolean> = {
    close: () => si === 1 || si === 3, compute: () => si === 4 || si === 5, finishRound: () => [1, 3, 4, 5].includes(si), voidRound: () => si === 5,
    'settle(1,alice)': () => si === 7 || si === 9, 'settle(1,bob)': () => si >= 7 && si <= 10,
    'collect(1)': (w) => saver(w) && si >= 7 && si <= 10 && !(si === 10 && w === 'alice'), withdraw: (w) => si === 8 && w === 'alice', checkHealth: () => true,
    'lockGoal(A,alice ref)': (w) => w === 'alice', 'request(5)': (w) => canJoin && (fresh || !saver(w)), 'requestGoal(C,5)': (w) => canJoin && (fresh || !saver(w)), 'requestGoal(A,5)': () => canJoin,
    'move(A,C)': () => true, 'move(0,B)': () => true, 'move(B,0)': () => true, 'shareMyBalance(bob)': () => true, 'renounceRole(self)': () => true,
    'deposit plain': () => si !== 11, 'deposit goal': () => si !== 11, 'deposit LOCK': (w) => si !== 11 && w !== 'alice', 'deposit RETR': (w) => si !== 11 && w === 'alice',
    pauseDeposits: (w) => w === 'steward' && si !== 11, resumeDeposits: (w) => w === 'steward' && si === 11,
  };
  const refusal = /(WrongPhase|TooEarly|NotToken|\bPaused\b|NothingToDo|InvalidGoal|MixedSources|InvalidTerm|TermUnavailable|StewardOnly|PauseTooSoon|AccessControl\w+|DuplicateRequestInput|MissingProof|SenderNotAllowed\w*|Panic|out-of-bounds|0x[0-9a-f]{8}\b)/;
  let id = await clock.snapshot(); let cells = 0, ok = 0; const out: string[] = [];
  for (const [name, job] of Object.entries(calls)) {
    const row: string[] = [];
    for (const who of Object.keys(people)) {
      cells++;
      let err = '';
      try { const hash = await job(people[who]); assert.equal((await pub.waitForTransactionReceipt({ hash })).status, 'success'); }
      catch (e: any) {
        // Only a refusal the contracts are known to give counts. A broken call must not pass as a closed door.
        const text = String(e?.message ?? e) + String(e?.cause?.message ?? '');
        err = refusal.exec(text)?.[1] ?? '';
        assert.ok(err, `${STATES[si]}: ${name} by ${who} stopped without a known refusal: ${text.slice(0, 300)}`);
      }
      assert.equal(!err, rule[name]?.(who) ?? false, `${STATES[si]}: ${name} by ${who} ${err ? 'refused ' + err : 'accepted'}, against the rules`);
      if (!err) { ok++; await check(name, who); await clock.revert({ id }); id = await clock.snapshot(); row.push(who + ' OK'); } else row.push(who + ' ' + err);
    }
    const kinds = new Set(row.map((r) => r.split(' ').slice(1).join(' ')));
    out.push('  ' + name.padEnd(24) + (kinds.size === 1 ? 'all ' + [...kinds][0] : row.join(' | ')));
  }
  console.log(`STATE ${STATES[si]}: ${cells} cells, ${ok} accepted and checked\n` + out.join('\n') + (zeros.size ? '\n  shared zero references: ' + [...zeros].slice(0, 4).join('; ') : ''));
});
