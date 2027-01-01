import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setup, T, usd } from './helpers.js';
import { calculate, change, initial, start, cash, otherRequests } from '../../web/src/logic/pool.js';

test('sample cash and saver ledger match the local queue through overlapping rounds', async () => {
  const s = await setup();
  assert.equal(await s.pub.getChainId(), 31337);
  const [a, b, c, d, large] = s.users;
  for (const [i, amount] of [100, 60, 140, 200, 500].entries()) {
    await s.deposit(s.users[i], usd(amount));
  }
  await s.lend(usd(700));
  let model = change(initial(), 'deposit', start);
  assert.equal(model.liquidity, (await s.ledgers()).cash);
  // Reverse the other requests and split the sample saver's request, including an over-ask.
  await s.request(large, usd(500));
  await s.request(c, usd(40));
  await s.request(b, usd(60));
  for (const amount of [usd(40), usd(100)]) {
    await s.request(a, amount);
    model = change(model, 'ask', amount);
    assert.equal(model.balance, await s.bal(a));
  }
  assert.equal(await s.bal(d), usd(200));
  await s.round(1n);
  model = change(change(model, 'close'), 'compute');
  assert.equal(model.rounds[0].sampleShare, await s.share(1n));
  assert.equal(model.liquidity, (await s.ledgers()).cash, 'fees are unavailable during cooling');
  assert.equal(model.rounds[1].id, Number(await s.q.read.currentRound()));
  await s.skip(T.cooling);
  for (const user of [large, c, b]) await s.settle(1n, user);
  model = change(model, 'wait', 0n, 1);
  assert.equal(model.liquidity, (await s.ledgers()).cash);
  await s.settle(1n, a);
  model = change(model, 'settle', 0n, 1);
  assert.equal(model.balance, await s.bal(a));
  assert.equal(model.liquidity, (await s.ledgers()).cash);
  assert.equal(model.owed, await s.owed(a));
  for (let i = 0; i < 2; i++) {
    await s.withdraw(a);
    model = change(model, 'collect');
    assert.equal(model.wallet, await s.wallet(a.account.address));
    assert.equal(model.owed, await s.owed(a));
  }
});

test('local ShareBench matches the app on the worked round and boundaries', async () => {
  const s = await setup();
  const bench = await s.viem.deployContract('ShareBench', [s.token.address]);
  const cap = 10n ** 15n;
  for (const [available, requests] of [
    [cash, [start, ...otherRequests]], [0n, [start]], [cap, [cap]],
    [cap - 1n, [cap]], [1n, [257n]], [0n, [0n]],
  ] as const) {
    const total = requests.reduce<bigint>((sum, x) => sum + x, 0n);
    await bench.write.load([total, available]);
    await bench.write.bitwise();
    const actual = BigInt(await s.db.readUint16({ euint16: await bench.read.jBit() }));
    assert.equal(calculate(available, [...requests]).share, actual, 'total ' + total);
    if (total === usd(700)) assert.equal(actual, 109n);
  }
});

test('same gross share can produce different net totals from fee rounding', async () => {
  const s = await setup();
  const [a, b, c] = s.users;
  const requests = [256n, 128n, 128n];
  for (const [i, amount] of requests.entries()) {
    await s.deposit(s.users[i], amount);
    await s.request(s.users[i], amount);
  }
  await s.round(1n);
  await s.skip(T.cooling);
  const { results } = calculate(512n, requests);
  for (const [i, user] of [a,b,c].entries()) {
    await s.settle(1n, user);
    assert.equal(await s.owed(user), results[i].net);
  }
  assert.equal(results[0].gross, results[1].gross + results[2].gross);
  assert.equal(results[1].net + results[2].net - results[0].net, 1n);
});
