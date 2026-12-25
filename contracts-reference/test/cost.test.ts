import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resultPath, setup, usd } from './helpers.js';

test('cost of finding the share: straight scan against binary search', async () => {
  const s = await setup();
  const b = await s.viem.deployContract('ShareBench', [s.token.address]);
  await b.write.load([usd(1000), usd(613)]);
  const out: any = {};
  for (const n of [5, 10, 15, 20, 30]) {
    try {
      const rc = await s.done('l' + n, await b.write.linear([BigInt(n)]));
      out['linear' + n] = { ...s.log['l' + n][0], j: String(await s.read(await b.read.jLin())) }; void rc;
    } catch (e: any) { out['linear' + n] = { reverted: String(e.message).split('\n').slice(0, 3).join(' | ').slice(0, 220) }; }
  }
  await s.done('b', await b.write.bitwise());
  out.bitwise256 = { ...s.log.b[0], j: String(await s.db.readUint16({ euint16: await b.read.jBit() })) };
  console.log(JSON.stringify(out, null, 1));
  writeFileSync(resultPath('share-cost.json'), JSON.stringify(out, null, 1));
  assert.equal(out.bitwise256.j, String(Math.floor(0.613 * 256)));
  assert.ok(out.bitwise256.hcu < 20e6 && out.bitwise256.depth < 5e6);
});

test('binary search gives the exact share on random and edge values', async () => {
  const s = await setup();
  const b = await s.viem.deployContract('ShareBench', [s.token.address]);
  const CAP = 10n ** 15n;
  const cases: [bigint, bigint][] = [[0n, 0n], [0n, 5n], [5n, 0n], [1n, 1n], [256n, 1n], [257n, 1n], [CAP, CAP], [CAP, CAP - 1n], [CAP, 1n], [1n, CAP], [3n, 2n]];
  let x = 20261223n;
  const rnd = (n: bigint) => (x = (x * 6364136223846793005n + 1442695040888963407n) % 2n ** 64n) % n;
  for (let i = 0; i < 60; i++) { const R = rnd(CAP) + 1n; cases.push([R, i % 3 ? rnd(R) : rnd(CAP)]); }
  for (const [R, C] of cases) {
    await b.write.load([R, C]); await b.write.bitwise();
    const got = BigInt(await s.db.readUint16({ euint16: await b.read.jBit() }));
    const q = R === 0n ? 256n : (256n * C) / R; const want = q > 256n ? 256n : q;
    assert.equal(got, want, `R=${R} C=${C}`);
  }
});
