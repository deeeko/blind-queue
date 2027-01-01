import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeAbiParameters, parseAbiParameters } from 'viem';
import { setup, usd } from './helpers.js';

// Random savers do random things in any order. A second, independent model of the vault predicts for every step
// whether it must be accepted and what every ledger holds to the last unit. At the end everybody leaves and is paid in full.
const CAP = 10n ** 15n, LIMIT = usd(1000), DAY = 86400;
const TIMES = [300, 60, 3600, 86400, 86400], [ROUND, COOL, STUCK] = TIMES;
const FREE = '0x' + '00'.repeat(32), G1 = '0x' + 'a1'.repeat(32), G2 = '0x' + 'b2'.repeat(32);
const sources = [FREE, G1, G2];
const goalData = (g: string) => '0x474f414c' + g.slice(2);
const lockData = (d: number) => encodeAbiParameters(parseAbiParameters('bytes4, uint16'), ['0x4c4f434b', d]);
const retryData = (d: number, n: bigint) => encodeAbiParameters(parseAbiParameters('bytes4, uint16, uint256'), ['0x52455452', d, n]);
type Lock = { p: bigint; at: number };
type Saver = { free: bigint; goals: Record<string, bigint>; goalLock: Record<string, Lock | undefined>; term?: Lock; earlier: Map<bigint, Lock>; attempts: bigint; committed: bigint; owed?: bigint; wallet: bigint };
type Round = { phase: 'open' | 'closed' | 'computed' | 'void'; closesAt: number; closedAt: number; payableAt: number; R: bigint; j: bigint; req: Map<number, { src: string; r: bigint }>; settled: Set<number> };
const min = (a: bigint, b: bigint) => (a < b ? a : b);

for (const seed of (process.env.SEEDS ?? '1,2').split(',').map(Number))
  test(`attack on the money, random run ${seed}: every step and every ledger matches a second model`, { timeout: 560_000 }, async () => {
    const steps = Number(process.env.STEPS ?? 140);
    let x = BigInt(seed) * 1_000_003n + 7n;
    const roll = (n: number) => { x = (x * 6364136223846793005n + 1442695040888963407n) % 2n ** 64n; return Number((x >> 24n) % BigInt(n)); };
    const pick = <A,>(a: readonly A[]) => a[roll(a.length)];
    const s = await setup('OpenHarness');
    const { token, as, enc, read, pub, db, clock } = s;
    const v = await s.viem.deployContract('OpenHarness', [token.address, TIMES]);
    const U = s.users.slice(0, 4), stranger = s.users[12];
    const now = async () => Number((await pub.getBlock()).timestamp);
    const M = { cash: 0n, escrow: 0n, locked: 0n, room: CAP, fees: 0n, minted: 0n };
    const S: Saver[] = U.map(() => ({ free: 0n, goals: { [G1]: 0n, [G2]: 0n }, goalLock: {}, earlier: new Map(), attempts: 0n, committed: 0n, wallet: 0n }));
    const rounds = new Map<number, Round>(); let cur = 1; let deposits = 0;
    const openRound = (t: number): Round => ({ phase: 'open', closesAt: t + ROUND, closedAt: 0, payableAt: 0, R: 0n, j: 0n, req: new Map(), settled: new Set() });
    rounds.set(1, openRound(Number((await v.read.rounds([1n]))[1]) - ROUND));
    for (let i = 0; i < 4; i++) { await token.write.mint([U[i].account.address, usd(2500)]); S[i].wallet = usd(2500); M.minted += usd(2500); }
    const put = (i: number, src: string, n: bigint) => { if (src === FREE) S[i].free += n; else S[i].goals[src] += n; };
    const has = (i: number, src: string) => (src === FREE ? S[i].free : S[i].goals[src]);
    let again = true;
    const counts: Record<string, [number, number]> = {};

    // Runs one action. `may` says whether it must work at time t, `apply` changes the model.
    async function act(name: string, send: () => Promise<string>, may: (t: number) => boolean, apply: (t: number) => void) {
      const before = await now(); let hash: string | undefined, why = '';
      try { hash = await send(); } catch (e: any) { why = String(e?.message ?? e).slice(0, 300); }
      const c = (counts[name] ??= [0, 0]);
      if (hash) {
        const t = Number((await pub.getBlock({ blockNumber: (await pub.waitForTransactionReceipt({ hash })).blockNumber })).timestamp);
        assert.ok(may(t), `${name}: accepted, model says it must be refused`); c[0]++; apply(t);
      if (again && /^(release|settle|lockGoal|void|compute)/.test(name)) { again = false; await act(name + ' again', send, may, apply); again = true; }
      } else { assert.ok(!may(before) || !may(before + 3), `${name}: refused, model says it must work. ${why}`); c[1]++; }
    }
    const doCompute = (r: Round, t: number) => {
      const liquid = S.reduce((a, u) => a + u.free + u.goals[G1] + u.goals[G2], 0n);
      assert.ok(M.cash >= r.R + liquid, 'cash covers this round and every flexible unit');
      r.phase = 'computed'; r.payableAt = t + COOL;
      const q = r.R === 0n ? 256n : 256n * M.cash / r.R; r.j = min(q, 256n);
      if (r.req.size) { const promised = r.j * r.R / 256n; M.cash -= promised; M.escrow += promised; }
      rounds.set(++cur, openRound(t));
    };
    const canSettle = (r: Round | undefined, i: number, t: number) => !!r && r.req.has(i) && !r.settled.has(i) && (r.phase === 'void' || (r.phase === 'computed' && t >= r.payableAt));
    const doSettle = (r: Round, i: number) => {
      r.settled.add(i); const { src, r: n } = r.req.get(i)!;
      if (r.phase === 'void') { const k = 'returned to ' + (src === FREE ? 'free' : 'goal') + (n ? '' : ' (zero)'); (counts[k] ??= [0, 0])[0]++; put(i, src, n); return; }
      const p = n * r.j / 256n, fee = p / 256n;
      put(i, src, n - p); S[i].owed = (S[i].owed ?? 0n) + p - fee; M.escrow -= fee; M.cash += fee; M.room += fee; M.fees += fee;
    };
    const doWithdraw = (i: number) => { const o = S[i].owed!; S[i].owed = 0n; S[i].wallet += o; M.escrow -= o; M.room += o; };

    async function check(what: string) {
      const [c, e, l, r] = await v.read.ledgers();
      assert.deepEqual({ cash: await read(c), escrow: await read(e), lent: await read(l), room: await read(r), locked: await read(await v.read.lockedTotal()) },
        { cash: M.cash, escrow: M.escrow, lent: 0n, room: M.room, locked: M.locked }, what);
      let claims = 0n, wallets = 0n, lockedSum = 0n, promised = 0n, flexible = 0n;
      for (let i = 0; i < 4; i++) {
        const a = U[i].account.address, u = S[i];
        assert.equal(await read(await v.read.balanceOf([a])), u.free, what + ' free ' + i);
        assert.equal(await read(await v.read.owedTo([a])), u.owed ?? 0n, what + ' owed ' + i);
        assert.equal(await s.wallet(a), u.wallet, what + ' wallet ' + i);
        for (const g of [G1, G2]) {
          assert.equal(await read(await v.read.goalBalance([g], as(U[i]))), u.goals[g], what + ' goal ' + i);
          assert.equal(await read((await v.read.goalTerms([a, g]))[0]), u.goalLock[g]?.p ?? 0n, what + ' goal lock ' + i);
          lockedSum += u.goalLock[g]?.p ?? 0n;
        }
        assert.equal(await read((await v.read.terms([a]))[0]), u.term?.p ?? 0n, what + ' term ' + i);
        const own = (u.term?.p ?? 0n) + [...u.earlier.values()].reduce((z, t) => z + t.p, 0n);
        assert.equal(own, u.committed); lockedSum += own;
        assert.ok([u.term, ...u.earlier.values()].filter(t => t && t.p > 0n).length <= 1, 'one funded term at most');
        flexible += u.free + u.goals[G1] + u.goals[G2]; promised += u.owed ?? 0n; wallets += u.wallet;
      }
      for (const q of rounds.values()) for (const [i, { r: n }] of q.req) if (!q.settled.has(i)) {
        if (q.phase === 'computed') { assert.equal(q.j, 256n, 'a live round always pays in full'); promised += n; } else flexible += n;
      }
      claims = flexible + promised + lockedSum;
      assert.equal(lockedSum, M.locked, what + ' locked equals its parts');
      assert.equal(promised, M.escrow, what + ' escrow equals promised money, no dust');
      assert.equal(flexible + M.fees, M.cash, what + ' cash equals flexible money plus fees');
      assert.equal(CAP - M.room, claims, what + ' room mirrors claims');
      const held = await s.wallet(v.address);
      assert.equal(held, M.cash + M.escrow + M.locked, what + ' books equal tokens');
      assert.equal(held + wallets, M.minted, what + ' nothing created or lost');
      assert.equal(await v.read.depositCount(), deposits);
    }

    const size = () => pick([0n, 1n, 255n, 256n, 257n, BigInt(1 + roll(900_000_000)), BigInt(1 + roll(50_000_000)), LIMIT, LIMIT + 1n, 2n ** 63n, 2n ** 64n - 1n]);
    async function deposit(i: number, n: bigint, data: string, valid: () => boolean, tag: string) {
      const input = await enc(token.address, U[i], n);
      await act(tag, () => token.write.confidentialTransferAndCall([v.address, ...input, data], as(U[i])), valid, t => {
        deposits++;
        const moved = n <= S[i].wallet ? n : 0n; let ok = moved <= LIMIT;
        const term = tag === 'lock' || tag === 'retry';
        if (term && S[i].committed !== 0n) ok = false;
        const got = ok ? moved : 0n; S[i].wallet -= got; M.room -= got;
        if (!term) { M.cash += got; put(i, data === '0x' ? FREE : '0x' + data.slice(10), got); return; }
        if (S[i].term) S[i].earlier.set(S[i].attempts, S[i].term!);
        const days = Number(BigInt('0x' + data.slice(66, 130)));
        S[i].attempts++; S[i].committed += got; M.locked += got; S[i].term = { p: got, at: t + days * DAY };
      });
    }
    const release = (i: number, t: Lock) => { S[i].committed -= t.p; M.locked -= t.p; M.cash += t.p; S[i].free += t.p; };

    for (let k = 0; k < steps; k++) {
      const i = roll(4), w = U[i], a = w.account.address, kind = roll(26);
      if (kind < 2) await deposit(i, size(), '0x', () => true, 'plain');
      else if (kind < 5) await deposit(i, size(), goalData(pick([G1, G2])), () => true, 'goal');
      else if (kind === 5) await deposit(i, size(), lockData(1 + roll(3)), () => !S[i].term, 'lock');
      else if (kind === 6) { const n = S[i].attempts + BigInt(roll(4) === 0 ? 1 : 0); await deposit(i, size(), retryData(1 + roll(3), n), () => !!S[i].term && n === S[i].attempts, 'retry'); }
      else if (kind < 9) {
        const from = pick(sources), to = pick(sources), n = size(), input = await enc(v.address, w, n);
        await act('move', () => v.write.move([from, to, ...input], as(w)), () => from !== to, () => { const m = min(n, has(i, from)); put(i, from, -m); put(i, to, m); });
      } else if (kind === 9) {
        const g = pick([G1, G2]), h = await v.read.goalBalance([g], as(w)), stale = roll(5) === 0 ? '0x' + '12'.repeat(32) : h, days = 1 + roll(3);
        await act('lockGoal', () => v.write.lockGoal([g, stale, days], as(w)), () => stale === h && BigInt(h) !== 0n && !S[i].goalLock[g],
          t => { const p = S[i].goals[g]; S[i].goals[g] = 0n; M.cash -= p; M.locked += p; S[i].goalLock[g] = { p, at: t + days * DAY }; });
      } else if (kind === 10) {
        const g = pick([G1, G2]);
        await act('releaseGoal', () => v.write.releaseGoal([g], as(w)), t => !!S[i].goalLock[g] && t >= S[i].goalLock[g]!.at,
          () => { const p = S[i].goalLock[g]!.p; S[i].goalLock[g] = undefined; M.locked -= p; M.cash += p; S[i].goals[g] += p; });
      } else if (kind === 11) await act('releaseTerm', () => v.write.releaseTerm(as(w)), t => !!S[i].term && t >= S[i].term!.at, () => { release(i, S[i].term!); S[i].term = undefined; });
      else if (kind === 12) {
        const known = [...S[i].earlier.keys()], n = known.length && roll(3) ? pick(known) : BigInt(1 + roll(Number(S[i].attempts) + 1)); if (roll(2)) await s.skip(3 * DAY);
        await act('releaseEarlier', () => v.write.releaseEarlierTerm([n], as(w)), t => S[i].earlier.has(n) && t >= S[i].earlier.get(n)!.at, () => { release(i, S[i].earlier.get(n)!); S[i].earlier.delete(n); });
      } else if (kind < 16) {
        const rich = sources.filter(z => has(i, z) > 1000n), src = rich.length && roll(4) ? pick(rich) : pick(sources), n = size(), input = await enc(v.address, w, n), q = rounds.get(cur)!;
        const fn = () => (src === FREE ? v.write.request([...input], as(w)) : v.write.requestGoal([src, ...input], as(w)));
        await act('request', fn, t => q.phase === 'open' && (t < q.closesAt || q.req.size === 0) && (!q.req.has(i) || q.req.get(i)!.src === src), t => {
          if (t >= q.closesAt) q.closesAt = t + ROUND;
          const m = min(n, has(i, src)); put(i, src, -m); q.R += m;
          q.req.set(i, { src, r: (q.req.get(i)?.r ?? 0n) + m });
        });
      } else if (kind === 16) { const q = rounds.get(cur)!; await act('close', () => v.write.close(as(stranger)), t => q.phase === 'open' && t >= q.closesAt, t => { q.phase = 'closed'; q.closedAt = t; }); }
      else if (kind === 17) { const q = rounds.get(cur)!; await act('compute', () => v.write.compute(as(stranger)), () => q.phase === 'closed', t => doCompute(q, t)); }
      else if (kind === 18) { const q = rounds.get(cur)!; await act('finishRound', () => v.write.finishRound(as(w)), t => q.phase === 'closed' || (q.phase === 'open' && t >= q.closesAt), t => doCompute(q, t)); }
      else if (kind === 19) { const q = rounds.get(cur)!; if (q.phase === 'open' && q.req.size && roll(3)) { await s.skip(ROUND); await act('close', () => v.write.close(as(stranger)), t => t >= q.closesAt, t => { q.phase = 'closed'; q.closedAt = t; }); } if (q.phase === 'closed' && roll(4)) await s.skip(STUCK); await act('void', () => v.write.voidRound(as(stranger)), t => q.phase === 'closed' && t >= q.closedAt + STUCK, t => { q.phase = 'void'; rounds.set(++cur, openRound(t)); }); }
      else if (kind === 20) { const ready = [...rounds].filter(([, z]) => z.req.has(i) && !z.settled.has(i) && (z.phase === 'void' || z.phase === 'computed')).map(([z]) => z), id = ready.length && roll(5) ? pick(ready) : 1 + roll(cur), q = rounds.get(id); await act('settleByStranger', () => v.write.settle([BigInt(id), a], as(pick([stranger, U[(i + 1) % 4]]))), t => canSettle(q, i, t), () => doSettle(q!, i)); }
      else if (kind === 21) {
        const ready = [...rounds].filter(([, z]) => z.req.has(i) && !z.settled.has(i) && (z.phase === 'void' || z.phase === 'computed')).map(([z]) => z), id = ready.length && roll(5) ? pick(ready) : 1 + roll(cur + 1), q = rounds.get(id);
        await act('collect', () => v.write.collect([BigInt(id)], as(w)), t => (q?.settled.has(i) ? S[i].owed !== undefined : canSettle(q, i, t)), () => { if (!q!.settled.has(i)) doSettle(q!, i); if (S[i].owed !== undefined) doWithdraw(i); });
      } else if (kind === 22) await act('withdraw', () => v.write.withdraw(as(w)), () => S[i].owed !== undefined, () => doWithdraw(i));
      else { const jump = pick([COOL, ROUND, ROUND, STUCK, DAY]); await clock.increaseTime({ seconds: jump }); await clock.mine({ blocks: 1 }); }
      await check(`step ${k} kind ${kind}`);
    }

    // Everybody leaves. Nothing but fees may stay behind, and every claim must be payable in full.
    again = false; // below, `may` is written for one try only
    await s.skip(4 * DAY);
    if (rounds.get(cur)!.phase === 'closed') await act('finishRound', () => v.write.finishRound(as(stranger)), () => true, t => doCompute(rounds.get(cur)!, t));
    else if (rounds.get(cur)!.req.size) await act('finishRound', () => v.write.finishRound(as(stranger)), () => true, t => doCompute(rounds.get(cur)!, t));
    await s.skip(COOL);
    const settleAll = async () => { for (const [id, q] of rounds) for (const i of q.req.keys()) if (!q.settled.has(i)) await act('settle', () => v.write.settle([BigInt(id), U[i].account.address], as(stranger)), t => canSettle(q, i, t), () => doSettle(q, i)); };
    await settleAll(); await check('everything settled');
    for (let i = 0; i < 4; i++) {
      const w = U[i];
      for (const g of [G1, G2]) if (S[i].goalLock[g]) await act('releaseGoal', () => v.write.releaseGoal([g], as(w)), () => true, () => { const p = S[i].goalLock[g]!.p; S[i].goalLock[g] = undefined; M.locked -= p; M.cash += p; S[i].goals[g] += p; });
      if (S[i].term) await act('releaseTerm', () => v.write.releaseTerm(as(w)), () => true, () => { release(i, S[i].term!); S[i].term = undefined; });
      for (const n of [...S[i].earlier.keys()]) await act('releaseEarlier', () => v.write.releaseEarlierTerm([n], as(w)), () => true, () => { release(i, S[i].earlier.get(n)!); S[i].earlier.delete(n); });
      for (const g of [G1, G2]) { const input = await enc(v.address, w, 2n ** 64n - 1n); await act('move', () => v.write.move([g, FREE, ...input], as(w)), () => true, () => { put(i, FREE, S[i].goals[g]); S[i].goals[g] = 0n; }); }
      const input = await enc(v.address, w, 2n ** 64n - 1n), q = rounds.get(cur)!;
      await act('request', () => v.write.request([...input], as(w)), () => true, t => { if (t >= q.closesAt) q.closesAt = t + ROUND; const m = S[i].free; S[i].free = 0n; q.R += m; q.req.set(i, { src: FREE, r: m }); });
    }
    await check('before the last round');
    await s.skip(ROUND); await act('finishRound', () => v.write.finishRound(as(stranger)), () => true, t => doCompute(rounds.get(cur)!, t));
    await s.skip(COOL); await settleAll();
    for (let i = 0; i < 4; i++) await act('withdraw', () => v.write.withdraw(as(U[i])), () => true, () => doWithdraw(i));
    await check('after everybody left');
    assert.deepEqual([M.escrow, M.locked, M.room, M.cash], [0n, 0n, CAP, M.fees]);
    assert.equal(await s.wallet(v.address), M.fees);
    console.log(`seed ${seed}: ${steps} steps, fees left ${M.fees}, rounds ${cur - 1}, accepted/refused`, JSON.stringify(counts));
  });
