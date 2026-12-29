import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';

test('private savings: owner reads, other accounts require explicit snapshot access', async () => {
  const {fhevm,users,q,deposit,as,skip} = await setup('SavingsVault');
  const [owner,viewer] = users;
  const handle = () => q.read.balanceOf([owner.account.address]);
  const open = (value: `0x${string}`, user: typeof owner) =>
    fhevm.helpers.decryptUint64({ euint64:value, contractAddress:q.address, userAddress:user.account.address });
  // Advance only the local fixture so host-timestamped requests remain valid on a slow runner.
  await skip(60);
  await deposit(owner, 12_345_678n);
  const first = await handle();
  assert.equal(await open(first,owner),12_345_678n);
  await assert.rejects(open(first,viewer));
  await q.write.shareMyBalance([viewer.account.address],as(owner));
  assert.equal(await open(first,viewer),12_345_678n);
  await deposit(owner,1n);
  const second = await handle();
  assert.notEqual(first,second);
  await assert.rejects(open(second,viewer));
  assert.equal(await open(second,owner),12_345_679n);
});
