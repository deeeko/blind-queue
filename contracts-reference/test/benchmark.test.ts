import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { resultPath, setup, usd } from './helpers.js';

test('Stage 2.4 rehearsal: ten separate local computations of the sample share', async () => {
  const s = await setup();
  const chainId = await s.pub.getChainId();
  assert.equal(chainId, 31337);
  const bench = await s.viem.deployContract('ShareBench', [s.token.address]);
  const requested = usd(700);
  const available = usd(300);
  const expected = 256n * available / requested;
  assert.equal(expected, 109n);
  const rows = [];
  const transactions = new Set<string>();
  for (let run = 1; run <= 10; run++) {
    // ShareBench.load takes public example values. Never use private inputs here.
    const load = await s.done('load', await bench.write.load([requested, available]));
    const compute = await s.done('compute', await bench.write.bitwise());
    for (const receipt of [load, compute]) {
      assert.equal(receipt.status, 'success');
      assert.ok(!transactions.has(receipt.transactionHash));
      transactions.add(receipt.transactionHash);
    }
    assert.ok(compute.blockNumber > load.blockNumber);
    const handle = await bench.read.jBit({ blockNumber: compute.blockNumber });
    const share = BigInt(await s.db.readUint16({ euint16: handle }));
    assert.equal(share, expected);
    const metrics = s.log.compute[run - 1];
    for (const n of [metrics.gas, metrics.hcu, metrics.depth]) {
      assert.ok(Number.isSafeInteger(n) && n > 0);
    }
    assert.ok(metrics.hcu < 20_000_000 && metrics.depth < 5_000_000);
    rows.push({ run, share: Number(share), ...metrics });
  }
  // A simulator database read cannot measure live decryption time.
  const report = { mode: 'simulation', chainId, requested: String(requested),
    available: String(available), liveDecryptionMs: null, rows };
  if (process.env.BLIND_QUEUE_RUN !== undefined) {
    writeFileSync(resultPath('share-rehearsal.json'), JSON.stringify(report, null, 2));
  }
  console.log(JSON.stringify(report));
});
