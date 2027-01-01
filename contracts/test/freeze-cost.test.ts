import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resultPath, setup, usd, T } from './helpers.js';

test('cost of the freeze list, a withdrawal under an active list, and deployment', async () => {
  const s = await setup(); const [a] = s.users;
  await s.deposit(a, usd(10)); await s.request(a, usd(10)); await s.round(1n);
  await s.freeze([]); await s.skip(T.cooling); await s.settle(1n, a); await s.withdraw(a);
  assert.ok((await s.wallet(a.account.address)) > 0n, 'a list full of dummies blocks nobody');
  const hash = await s.admin.deployContract({ ...(await import('../artifacts/contracts/WithdrawalQueue.sol/WithdrawalQueue.json', { with: { type: 'json' } })).default as any,
    args: [s.token.address, s.adapter.address, a.account.address, a.account.address, a.account.address, [3600, 1800, 7200, 14400, 1200]] });
  const rc = await s.pub.waitForTransactionReceipt({ hash });
  const out = { setFreezeList: s.log.setFreezeList[0], withdrawWithList: s.log.withdraw[0], deployGas: Number(rc.gasUsed) };
  console.log(JSON.stringify(out)); writeFileSync(resultPath('freeze-cost.json'), JSON.stringify(out, null, 1));
});
