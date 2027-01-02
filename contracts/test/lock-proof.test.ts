import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAbi, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { openWithKey, setup, usd } from './helpers.js';

// Zama's access list on the local network. The saver allows the proof contract there, not in the vault.
const ACL = '0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D', DAY = 86400;
const list = parseAbi(['function allow(bytes32 handle, address account)', 'function persistAllowed(bytes32, address) view returns (bool)',
  'function isAllowedForDecryption(bytes32) view returns (bool)']);
const rent = '0x' + '11'.repeat(32), trip = '0x' + '22'.repeat(32), empty = '0x' + '33'.repeat(32);

async function open() {
  const s = await setup('OpenHarness') as any;
  const { q, token, users, enc, as, viem, fhevm, pub } = s, [alice, landlord, stranger] = users;
  const proof = await viem.deployContract('LockProof', [q.address]);
  const save = async (who: any, goal: string, n: bigint) => {
    await token.write.mint([who.account.address, n]);
    await token.write.confidentialTransferAndCall([q.address, ...await enc(token.address, who, n), '0x474f414c' + goal.slice(2)], as(who));
  };
  const lock = async (who: any, goal: string, n: bigint, days = 180) => {
    await save(who, goal, n);
    await q.write.lockGoal([goal, await q.read.goalBalance([goal], as(who)), days], as(who));
  };
  const held = async (who: any, goal: string) => (await q.read.goalTerms([who.account.address, goal]))[0];
  const permit = async (who: any, goal: string) => who.writeContract({ address: ACL, abi: list, functionName: 'allow', args: [await held(who, goal), proof.address] });
  const prove = async (who: any, goal: string, n: bigint, reader: string) => proof.write.prove([goal, ...await enc(proof.address, who, n), reader], as(who));
  const record = async (who: any, reader: string) => {
    const [enough, atLeast, goal, lockedUntil, madeAt] = await proof.read.proofs([who.account.address, reader]);
    return { enough, atLeast, goal, lockedUntil: Number(lockedUntil), madeAt: Number(madeAt) };
  };
  const answer = async (r: { enough: string; atLeast: string }, who: any) => ({
    enough: await fhevm.helpers.decryptBool({ ebool: r.enough, contractAddress: proof.address, userAddress: who.account.address }),
    atLeast: await fhevm.helpers.decryptUint64({ euint64: r.atLeast, contractAddress: proof.address, userAddress: who.account.address }),
  });
  const may = (handle: string, who: string) => pub.readContract({ address: ACL, abi: list, functionName: 'persistAllowed', args: [handle, who] });
  const open = (handle: string) => pub.readContract({ address: ACL, abi: list, functionName: 'isAllowedForDecryption', args: [handle] });
  return { ...s, alice, landlord, stranger, proof, save, lock, held, permit, prove, record, answer, may, open, at: (w: any) => w.account.address };
}

test('lock proof: the reader learns yes or no and the number asked for, and nobody learns the amount', async () => {
  const s = await open(), { alice, landlord, stranger, at } = s;
  await s.lock(alice, rent, usd(900));
  await s.permit(alice, rent);
  const amount = await s.held(alice, rent), before = await s.ledgers(), coins = await s.wallet(s.q.address);
  // One unit on both sides of the real amount, so that "at least" can never mean "more than".
  for (const [number, expected] of [[usd(750), true], [usd(900), true], [usd(900) + 1n, false], [0n, true], [2n ** 64n - 1n, false]] as const) {
    await s.prove(alice, rent, number, at(landlord));
    const r = await s.record(alice, at(landlord));
    assert.deepEqual(await s.answer(r, landlord), { enough: expected, atLeast: number });
    for (const who of [stranger, alice]) await assert.rejects(s.answer(r, who), /not authorized/);
    for (const handle of [r.enough, r.atLeast]) {
      assert.equal(await s.may(handle, at(stranger)), false);
      assert.equal(await s.open(handle), false, 'A proof for one reader is never public');
    }
    assert.equal(r.goal, rent);
    assert.equal(r.lockedUntil, Number((await s.q.read.goalTerms([at(alice), rent]))[1]));
  }
  // The amount stays with the saver and the vault. The proof contract may calculate with it and never passes it on.
  assert.deepEqual(await Promise.all([at(alice), s.q.address, s.proof.address, at(landlord), at(stranger)].map(w => s.may(amount, w))),
    [true, true, true, false, false]);
  assert.equal(await s.open(amount), false);
  assert.deepEqual(await s.ledgers(), before, 'A proof moves no money');
  assert.equal(await s.wallet(s.q.address), coins);
  assert.equal(await s.held(alice, rent), amount);
});

test('lock proof: no proof without a running lock, without permission or with somebody else’s lock', async () => {
  const s = await open(), { alice, landlord, stranger, at } = s;
  await assert.rejects(s.viem.deployContract('LockProof', [at(stranger)]), /NoVault/);
  await assert.rejects(s.prove(alice, rent, 1n, at(landlord)), /NoLock/);
  await s.save(alice, trip, usd(40));
  await assert.rejects(s.prove(alice, trip, 1n, at(landlord)), /NoLock/, 'Money that is not locked can leave, so it proves nothing');
  await s.lock(alice, rent, usd(900), 2);
  await assert.rejects(s.prove(alice, rent, 1n, at(landlord)), /PermissionFirst/);
  await s.permit(alice, rent);
  await assert.rejects(s.prove(alice, rent, 1n, zeroAddress), /NoReader/);
  await assert.rejects(s.prove(stranger, rent, 1n, at(landlord)), /NoLock/, 'The lock of another saver');
  // A number that another wallet encrypted cannot be used, and neither can one meant for the vault.
  const foreign = await s.enc(s.proof.address, stranger, 1n), elsewhere = await s.enc(s.q.address, alice, 1n);
  for (const number of [foreign, elsewhere]) await assert.rejects(s.proof.write.prove([rent, ...number, at(landlord)], s.as(alice)));
  // The amount itself, an earlier number and nothing at all, each without an encryption proof, would all be opened to the reader.
  await s.prove(alice, rent, 5n, at(stranger));
  for (const number of [await s.held(alice, rent), (await s.record(alice, at(stranger))).atLeast, '0x' + '0'.repeat(64)])
    await assert.rejects(s.proof.write.prove([rent, number, '0x', at(landlord)], s.as(alice)), /MissingProof/);
  assert.equal(await s.may(await s.held(alice, rent), at(landlord)), false);
  // An empty goal can be locked as well. That lock must prove nothing.
  await s.lock(alice, empty, 0n, 30);
  await s.permit(alice, empty);
  await s.prove(alice, empty, 1n, at(landlord));
  assert.equal((await s.answer(await s.record(alice, at(landlord)), landlord)).enough, false);
  // At the end of the lock the money may leave, so no new proof is possible, released or not.
  await s.skip(2 * DAY);
  await assert.rejects(s.prove(alice, rent, 1n, at(landlord)), /NoLock/);
  await s.q.write.releaseGoal([rent], s.as(alice));
  await assert.rejects(s.prove(alice, rent, 1n, at(landlord)), /NoLock/);
});

test('lock proof: money added after the lock started does not count', async () => {
  const s = await open(), { alice, landlord, at } = s;
  await s.lock(alice, rent, usd(100));
  await s.save(alice, rent, usd(500));
  await s.permit(alice, rent);
  await s.prove(alice, rent, usd(101), at(landlord));
  assert.equal((await s.answer(await s.record(alice, at(landlord)), landlord)).enough, false);
  await s.prove(alice, rent, usd(100), at(landlord));
  assert.equal((await s.answer(await s.record(alice, at(landlord)), landlord)).enough, true);
});

test('lock proof: each reader has a separate record, and a new proof replaces only the one for the same reader', async () => {
  const s = await open(), { alice, landlord, stranger, at } = s;
  await s.lock(alice, rent, usd(900));
  await s.permit(alice, rent);
  await s.prove(alice, rent, usd(800), at(landlord));
  await s.prove(alice, rent, usd(901), at(stranger));
  const [mine, other] = [await s.record(alice, at(landlord)), await s.record(alice, at(stranger))];
  assert.deepEqual([await s.answer(mine, landlord), await s.answer(other, stranger)],
    [{ enough: true, atLeast: usd(800) }, { enough: false, atLeast: usd(901) }]);
  await assert.rejects(s.answer(other, landlord), /not authorized/);
  await assert.rejects(s.answer(mine, stranger), /not authorized/);
  await s.prove(alice, rent, usd(700), at(landlord));
  assert.deepEqual(await s.record(alice, at(stranger)), other);
  assert.deepEqual(await s.answer(await s.record(alice, at(landlord)), landlord), { enough: true, atLeast: usd(700) });
  assert.equal(BigInt((await s.record(stranger, at(landlord))).enough), 0n, 'Nobody can make a proof in the name of another saver');
});

test('lock proof: a key made for one link opens that answer and nothing else, without money or a wallet', async () => {
  const s = await open(), { alice, proof, q } = s, key = generatePrivateKey(), other = generatePrivateKey();
  await s.lock(alice, rent, usd(900));
  await s.permit(alice, rent);
  await s.prove(alice, rent, usd(750), privateKeyToAccount(key).address);
  const r = await s.record(alice, privateKeyToAccount(key).address);
  assert.equal(await s.pub.getBalance({ address: privateKeyToAccount(key).address }), 0n);
  assert.deepEqual(await openWithKey(s, key, proof.address, [r.enough, r.atLeast]), [1n, usd(750)]);
  await assert.rejects(openWithKey(s, other, proof.address, [r.enough]), 'Another key opens nothing');
  const amount = await s.held(alice, rent);
  for (const contract of [proof.address, q.address]) await assert.rejects(openWithKey(s, key, contract, [amount]), 'The link never opens the amount');
});
