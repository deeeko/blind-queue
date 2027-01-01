import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resultPath, setup, T } from './helpers.js';

// Runs random actions on the contract and on a separate plain-number model, and compares every ledger.
const SEEDS = (process.env.SEEDS ?? '1,2').split(',').map(Number);
for (const seed of SEEDS)
  test(`random run ${seed}: contract equals plain model, money adds up after every step`, { timeout: 280_000 }, async () => {
    let x = BigInt(seed) * 7919n + 17n;
    const rnd = (n: number) => { x = (x * 6364136223846793005n + 1442695040888963407n) % 2n ** 64n; return Number((x >> 20n) % BigInt(n)); };
    const s = await setup(); const U = s.users.slice(0, 5);
    const emptyLedger = (): bigint[] => U.map(() => 0n);
    const m = { cash: 0n, escrow: 0n, lent: 0n, fees: 0n, b: emptyLedger(), o: emptyLedger(), w: emptyLedger() };
    let id = 1n, R = 0n; let req: Record<number, bigint> = {};
    const past: { id: bigint; j: bigint; req: Record<number, bigint> }[] = [];
    let steps = 0;
    const check = async (what: string) => {
      steps++;
      const l = await s.ledgers();
      assert.equal(l.cash, m.cash, what + ' cash'); assert.equal(l.escrow, m.escrow, what + ' escrow'); assert.equal(l.lent, m.lent, what + ' lent');
      assert.equal(await s.wallet(s.q.address), l.cash + l.escrow, what + ': tokens held = cash + promised');
      const open = Object.values(req).reduce((a, b) => a + b, 0n) ;
      const claims = 10n ** 15n - l.room;
      assert.equal(l.cash + l.escrow + l.lent, claims + m.fees, what + ': assets = claims + fees');
      const unsettled = past.reduce((a, p) => a + Object.values(p.req).reduce((c, r) => c + r, 0n), 0n);
      assert.equal(m.b.reduce((a, b) => a + b, 0n) + m.o.reduce((a, b) => a + b, 0n) + open + unsettled, claims, what + ': claims');
      for (let i = 0; i < U.length; i++) { assert.equal(await s.bal(U[i]), m.b[i]); assert.equal(await s.owed(U[i]), m.o[i]); }
    };
    for (let i = 0; i < 5; i++) { const a = BigInt(rnd(9_000_000) + 1); await s.deposit(U[i], a); m.b[i] += a; m.cash += a; }
    await check('deposits');
    for (let round = 0; round < 4; round++) {
      if (m.cash > 10n) { const a = (m.cash * BigInt(rnd(90))) / 100n + 1n; await s.lend(a); m.cash -= a; m.lent += a; await check('lend');  }
      for (let i = 0; i < 5; i++) if (rnd(4)) {
        const ask = BigInt(rnd(12_000_000)); const r = ask < m.b[i] ? ask : m.b[i];
        await s.request(U[i], ask); m.b[i] -= r; req[i] = (req[i] ?? 0n) + r; R += r;
      }
      await check('requests');
      await s.skip(T.round); await s.close(); await s.compute();
      if (Object.keys(req).length) {
        const q = R === 0n ? 256n : (256n * m.cash) / R; const j = q > 256n ? 256n : q;
        assert.equal(await s.share(id), j, 'share');
        const promised = (j * R) / 256n; m.cash -= promised; m.escrow += promised;
        past.push({ id, j, req });
      }
      req = {}; R = 0n; id++;
      await check('compute');
      await s.skip(T.cooling);
      for (const p of past) for (const k of Object.keys(p.req)) if (rnd(3)) {
        const i = Number(k), r = p.req[i]; delete p.req[i];
        await s.settle(p.id, U[i]);
        const g = (r * p.j) / 256n, fee = g / 256n;
        m.b[i] += r - g; m.o[i] += g - fee; m.escrow -= fee; m.cash += fee; m.fees += fee;
        if (rnd(3)) { await s.withdraw(U[i]); m.w[i] += m.o[i]; m.escrow -= m.o[i]; m.o[i] = 0n; assert.equal(await s.wallet(U[i].account.address), m.w[i]); }
      }
      await check('settle');
      if (m.lent > 1n) { const a = m.lent / 2n; await s.repay(a); m.lent -= a; m.cash += a; await check('repay'); }
      // begin the next loop inside a fresh, empty round
      await s.skip(T.round); await s.close(); await s.compute(); id++;
    }
    assert.deepEqual(await s.health(), [true, true]);
    writeFileSync(resultPath(`random-${seed}.json`), JSON.stringify({ seed, checks: steps, transactions: Object.values(s.log).reduce((a, v) => a + v.length, 0) }));
  });
