import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAbi, decodeEventLog, encodeAbiParameters, stringToHex } from 'viem';
import { setup, T, usd } from './helpers.js';

// Three hostile wallets work together against one saver. The same attack runs against different secret amounts.
// Everything the attackers can see or open must come out identical, so none of it tells them anything about the amount.
const G = (n: string) => '0x' + n.repeat(32);
const tag = (goal: string) => '0x474f414c' + goal.slice(2);
const acl = parseAbi(['event Allowed(address indexed caller, address indexed account, bytes32 handle)',
  'event AllowedForDecryption(address indexed caller, bytes32[] handlesList)']);
const low = (a: string) => a.toLowerCase();
const DAY = 86400;

async function attack(secret: bigint, part: bigint, hostileFirst = false) {
  const s = await setup('OpenHarness');
  const { q, token, users, enc, as, db, pub, skip, done, fhevm } = s;
  const [victim, m1, m2, stranger] = users;
  const bad = [m1, m2, stranger].map((u: any) => low(u.account.address));
  const view: string[] = [];
  const names = new Map([[low(q.address), 'vault'], [low(token.address), 'token'], ...users.slice(0, 4).map((u: any, i: number) => [low(u.account.address), ['victim', 'm1', 'm2', 'stranger'][i]] as [string, string])]);
  const value = async (h: string) => {
    const kind = parseInt(h.slice(-4, -2), 16);
    return kind === 0 ? String(await db.readBool({ ebool: h })) : kind === 3 ? String(await db.readUint16({ euint16: h })) : kind === 5 ? String(await db.readUint64({ euint64: h })) : 'type ' + kind;
  };
  // Records one step the way an observer with three wallets sees it.
  const see = async (name: string, step: () => Promise<any>) => {
    let hash: any;
    try { hash = await step(); if (hash?.transactionHash) hash = hash.transactionHash; } catch (e: any) {
      view.push(name + ': refused ' + (/(WrongPhase|TooEarly|NothingToDo|MixedSources|InvalidTerm|InvalidGoal|TermUnavailable|DuplicateRequestInput|MissingProof)/.exec(String(e?.message ?? e) + JSON.stringify(e, (_, v) => typeof v === 'bigint' ? String(v) : v))?.[1] ?? 'other'));
      return;
    }
    const rc = await pub.waitForTransactionReceipt({ hash });
    const hcu = await fhevm.computeTransactionHCU(hash);
    view.push(name + ': ' + rc.status + ' logs ' + rc.logs.length + ' hcu ' + hcu.globalHCU + '/' + hcu.maxHCUDepth);
    for (const l of rc.logs) {
      const who = names.get(low(l.address)) ?? 'zama';
      if (who !== 'zama') view.push('  ' + who + ' ' + l.topics[0].slice(0, 10) + ' ' + l.topics.slice(1).map((t: string) => names.get('0x' + t.slice(26)) ?? (t.startsWith('0x0000') ? t.slice(-6) : 'ref')).join(' '));
      let e: any; try { e = decodeEventLog({ abi: acl, data: l.data, topics: l.topics }); } catch { continue; }
      if (e.eventName === 'Allowed') {
        const to = low(e.args.account);
        view.push('  allow ' + names.get(low(e.args.caller)) + '->' + (names.get(to) ?? '?') + (bad.includes(to) ? ' = ' + await value(e.args.handle) : ''));
      } else for (const h of e.args.handlesList) view.push('  PUBLIC = ' + await value(h));
    }
  };
  const mint = (u: any, n: bigint) => token.write.mint([u.account.address, n]);
  const send = async (u: any, n: bigint, data: string) => token.write.confidentialTransferAndCall([q.address, ...await enc(token.address, u, n), data], as(u));
  const ask = async (u: any, g: string, n: bigint) => q.write.requestGoal([g, ...await enc(q.address, u, n)], as(u));
  const lockData = (sel: string, days: number, attempt?: bigint) => attempt === undefined ?
    encodeAbiParameters([{ type: 'bytes4' }, { type: 'uint16' }], [stringToHex(sel), days] as any) :
    encodeAbiParameters([{ type: 'bytes4' }, { type: 'uint16' }, { type: 'uint256' }], [stringToHex(sel), days, attempt] as any);
  // Public funding is the same in every run: 2,000 each.
  await mint(victim, usd(2000)); await mint(m1, usd(3000)); await mint(m2, usd(3000)); await mint(stranger, usd(10));

  const saves = () => see('victim deposits the secret', () => send(victim, secret, tag(G('11'))));
  if (!hostileFirst) await saves();
  await see('m1 over the limit', () => send(m1, usd(1000) + 1n, tag(G('aa'))));
  await see('m1 exactly the limit', () => send(m1, usd(1000), tag(G('aa'))));
  await see('m1 more than the wallet holds', () => send(m1, usd(900000), tag(G('aa'))));
  if (hostileFirst) await saves();
  await see('m2 deposits 3', () => send(m2, usd(3), tag(G('bb'))));
  await see('m2 locked deposit', () => send(m2, usd(5), lockData('LOCK', 1)));
  await see('m2 second locked deposit', () => send(m2, usd(5), lockData('RETR', 1, 1n)));
  await see('stranger deposits zero', () => send(stranger, 0n, '0x'));
  await see('health', () => q.write.checkHealth(as(stranger)));
  const asks = () => see('victim asks', () => ask(victim, G('11'), part));
  if (!hostileFirst) await asks();
  await see('m1 asks for far more than it has', () => ask(m1, G('aa'), 10n ** 15n));
  await see('m1 asks the largest number', () => ask(m1, G('aa'), 2n ** 64n - 1n));
  if (hostileFirst) await asks();
  await see('m2 asks zero', () => ask(m2, G('bb'), 0n));
  await see('m2 locks during the round', async () => q.write.lockGoal([G('bb'), await q.read.goalBalance([G('bb')], as(m2)), 1], as(m2)));
  await see('m1 gives the vault one token', async () => token.write.confidentialTransfer([q.address, ...await enc(token.address, m1, usd(1))], as(m1)));
  await see('health in the round', () => q.write.checkHealth(as(stranger)));
  await skip(T.round);
  await see('stranger finishes', () => q.write.finishRound(as(stranger)));
  await see('early settle', () => q.write.settle([1n, victim.account.address], as(m1)));
  await see('early share', () => q.write.discloseShare([1n], as(m1)));
  await skip(T.cooling);
  await see('m1 settles the victim', () => q.write.settle([1n, victim.account.address], as(m1)));
  await see('m1 settles the victim twice', () => q.write.settle([1n, victim.account.address], as(m1)));
  await see('m1 collects first', () => q.write.collect([1n], as(m1)));
  await see('m2 collects', () => q.write.collect([1n], as(m2)));
  await see('health after paying', () => q.write.checkHealth(as(stranger)));
  await see('victim collects', () => q.write.withdraw(as(victim)));
  await skip(T.round);
  await see('share', () => q.write.discloseShare([1n], as(stranger)));
  // A round with only the victim and m1, cancelled.
  await see('victim asks again', () => ask(victim, G('11'), part));
  await see('m1 asks again', () => ask(m1, G('aa'), usd(7)));
  await skip(T.round);
  await see('close', () => q.write.close(as(stranger)));
  await skip(T.stuck);
  await see('cancel', () => q.write.voidRound(as(stranger)));
  await see('settle the victim', () => q.write.settle([2n, victim.account.address], as(m2)));
  await see('m1 collects', () => q.write.collect([2n], as(m1)));
  await skip(DAY);
  await see('m2 releases', () => q.write.releaseGoal([G('bb')], as(m2)));
  await see('m2 releases its first lock', () => q.write.releaseEarlierTerm([1n], as(m2)));
  await see('health at the end', () => q.write.checkHealth(as(stranger)));
  return view;
}

for (const first of [false, true]) test('attack on the secrets: nothing three hostile wallets see depends on the saver, hostile wallet first: ' + first, { timeout: 560_000 }, async () => {
  const base = await attack(usd(250.5), usd(250.5), first);
  const readable = base.filter(l => / = /.test(l)).length;
  for (const [secret, part] of [[1n, 1n], [usd(1000), usd(0.000001)], [usd(1500), usd(40)], [usd(777.123456), 2n ** 64n - 1n]]) {
    const other = await attack(secret, part, first);
    assert.deepEqual(other, base, 'secret ' + secret);
  }
  assert.ok(base.some(l => l.includes('PUBLIC = 256')) && !base.some(l => l.includes('PUBLIC = false')));
  console.log('steps seen', base.filter(l => !l.startsWith('  ')).length, 'lines', base.length, 'values the attackers can decrypt', readable);
});
