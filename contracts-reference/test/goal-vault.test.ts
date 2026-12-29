import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeAbiParameters,parseAbiParameters} from 'viem';
import {setup,T,usd} from './helpers.js';

const zero='0x'+'00'.repeat(32), a='0x'+'01'.repeat(32), b='0x'+'02'.repeat(32);
async function fixture(cls='GoalVault'){
  const s=await setup(cls);
  const {q,token,users,enc,as,read}=s;
  const [alice,bob]=users;
  type User=typeof alice;
  async function fund(user:User,id:string,amount:bigint){
    await token.write.mint([user.account.address,amount]);
    const [h,p]=await enc(token.address,user,amount);
    await token.write.confidentialTransferAndCall([q.address,h,p,id.length===66 ? "0x474f414c"+id.slice(2) : id],as(user));
  }
  const balance=async(user:User,id:string)=>read(await q.read.goalBalance([id],as(user)));
  const input=(value:bigint)=>enc(q.address,alice,value);
  const move=async(from:string,to:string,n:bigint)=>q.write.move([from,to,...await input(n)],as(alice));
  const ask=async(id:string,n:bigint)=>q.write.requestGoal([id,...await input(n)],as(alice));
  return {...s,alice,bob,fund,balance,input,move,ask};
}

test('goals: deposits, assignments, ownership and proof replay do not duplicate principal',async()=>{
  const s=await fixture();
  const {q,alice,bob,fund,balance,input,move,as}=s;
  await s.skip(60);
  await fund(alice,a,usd(30));
  await fund(alice,a,usd(20));
  await fund(bob,a,usd(7));
  await s.deposit(alice,usd(10));
  assert.equal(await s.bal(alice),usd(10));
  assert.equal(await balance(alice,a),usd(50));
  const h=await q.read.goalBalance([a],as(alice));
  const reveal=(user:typeof alice)=>s.fhevm.helpers.decryptUint64({euint64:h,contractAddress:q.address,userAddress:user.account.address});
  assert.equal(await reveal(alice),usd(50));
  await assert.rejects(reveal(bob));
  const data=await input(usd(14));
  await q.write.move([a,b,...data],as(alice));
  await assert.rejects(q.write.move([a,b,...data],as(alice)),/DuplicateRequestInput/);
  await assert.rejects(q.write.requestGoal([a,...data],as(alice)),/DuplicateRequestInput/);
  await assert.rejects(move(a,a,1n),/InvalidGoal/);
  await move(zero,b,usd(999));
  await move(b,zero,usd(4));
  assert.equal(await balance(alice,a),usd(36));
  assert.equal(await balance(alice,b),usd(20));
  assert.equal(await s.bal(alice),usd(4));
  assert.equal(await balance(bob,a),usd(7));
  assert.equal(await s.wallet(q.address),usd(67));
});

test('goals: overlapping rounds restore only the originating goal and collect once',async()=>{
  const s=await fixture();
  const {alice,q,fund,ask,move,balance}=s;
  await fund(alice,a,usd(60));
  await fund(alice,b,usd(40));
  await ask(a,usd(25));
  await ask(a,usd(90));
  await assert.rejects(ask(b,1n),/MixedSources/);
  await assert.rejects(s.request(alice,1n),/MixedSources/);
  await move(a,b,usd(30));
  assert.equal(await balance(alice,a),0n);
  assert.equal(await balance(alice,b),usd(40));
  assert.equal(await s.read(await q.read.requestOf([1n,alice.account.address])),usd(60));
  await s.round(1n);
  await ask(b,usd(20));
  await s.skip(T.round);
  await s.close();
  await s.skip(T.stuck+1);
  await q.write.voidRound();
  await s.settle(2n,alice);
  await assert.rejects(s.settle(2n,alice),/NothingToDo/);
  assert.equal(await balance(alice,b),usd(40));
  await s.settle(1n,alice);
  const net=usd(60)-usd(60)/256n;
  assert.equal(await s.owed(alice),net);
  await s.withdraw(alice);
  await s.withdraw(alice);
  assert.equal(await s.wallet(alice.account.address),net);
  assert.equal(await s.owed(alice),0n);
  assert.equal(await s.bal(alice),0n);
  assert.equal(await balance(alice,a),0n);
  assert.equal(await s.wallet(q.address),usd(100)-net);
});

test('goals: refunded deposits and locked principal cannot be assigned before release',async()=>{
  const s=await fixture();
  const {alice,q,as,fund,balance,move}=s;
  const above=(await q.read.CAP())+1n;
  await fund(alice,a,above);
  assert.equal(await balance(alice,a),0n);
  assert.equal(await s.wallet(alice.account.address),above);
  const data=encodeAbiParameters(parseAbiParameters('bytes4, uint16'),['0x4c4f434b',90]);
  await fund(alice,data,usd(50));
  await fund(alice,b,usd(10));
  await move(zero,b,usd(50));
  assert.equal(await balance(alice,b),usd(10));
  await assert.rejects(q.write.releaseTerm(as(alice)),/TermUnavailable/);
  await s.skip(90*86400);
  await q.write.releaseTerm(as(alice));
  await move(zero,b,usd(50));
  assert.equal(await balance(alice,b),usd(60));
  assert.equal(await s.bal(alice),0n);
});

test('goals: reserve check excludes assigned funds and expires on reallocation',async()=>{
  const {alice,q,viem,deposit,move,as,enc,skip,fhevm}=await fixture();
  const checker=await viem.deployContract('ReserveCheck',[q.address]);
  await skip(60);
  await deposit(alice,usd(100));
  const input=async(n:bigint)=>{
    const [value,proof]=await enc(checker.address,alice,n);
    return {value,proof};
  };
  const check=async()=>checker.write.check(
    [await input(0n),await input(0n),await input(0n),await input(usd(41))],as(alice));
  const current=()=>checker.read.current(as(alice));
  const authorize=()=>q.write.shareMyBalance([checker.address],as(alice));
  await authorize();
  await check();
  await move(zero,a,usd(60));
  assert.equal(BigInt((await current()).maximum),0n);
  await assert.rejects(check(),/SnapshotRequired/);
  await authorize();
  await check();
  const row=await current();
  const auth={contractAddress:checker.address,userAddress:alice.account.address};
  assert.equal(await fhevm.helpers.decryptUint64({...auth,euint64:row.maximum}),usd(40));
  assert.equal(await fhevm.helpers.decryptBool({...auth,ebool:row.fits}),false);
});

test('goals: invalid routes leave principal untouched and cannot replace a standard request',async()=>{
  const {q,alice,fund,deposit,request,ask,skip,wallet,bal}=await fixture();
  await skip(60);
  await assert.rejects(fund(alice,zero,1n),/InvalidGoal/);
  await assert.rejects(fund(alice,'0x4c4f434b'+a.slice(2),1n),/InvalidGoal/);
  assert.equal(await wallet(q.address),0n);
  await deposit(alice,usd(10));
  await request(alice,usd(4));
  await assert.rejects(ask(a,1n),/MixedSources/);
  assert.equal(await bal(alice),usd(6));
  assert.equal(await q.read.requestSource([1n,alice.account.address]),zero);
});

test('goal term: stale reviews, invalid dates and replacement are rejected',async()=>{
  const {q,alice,bob,as,fund,balance}=await fixture();
  const handle=()=>q.read.goalBalance([a],as(alice));
  const lock=(h:string,d:number)=>q.write.lockGoal([a,h,d],as(alice));
  await assert.rejects(lock(zero,90),/InvalidGoal/);
  await fund(alice,a,usd(20));
  const stale=await handle();
  await fund(alice,a,usd(10));
  await assert.rejects(lock(stale,90),/InvalidGoal/);
  for(const d of [0,366,65535]) await assert.rejects(lock(await handle(),d),/InvalidTerm/);
  await lock(await handle(),365);
  await fund(alice,a,usd(7));
  await assert.rejects(lock(await handle(),1),/InvalidTerm/);
  await assert.rejects(q.write.releaseGoal([a],as(bob)),/TermUnavailable/);
  assert.equal(await balance(alice,a),usd(7));
});

test('goal term: independent dates, flexible top-ups and exact 90-day release without wallet credit',async()=>{
  const s=await fixture();
  const {q,alice,bob,as,clock,pub,fund,balance,move}=s;
  await s.skip(60);
  await fund(alice,a,usd(50));
  await fund(alice,b,usd(20));
  await fund(bob,a,usd(8));
  const receipt=await s.done('lock goal',await q.write.lockGoal([a,await q.read.goalBalance([a],as(alice)),90],as(alice)));
  const [principal,end]=await q.read.goalTerms([alice.account.address,a]);
  assert.equal(BigInt(end),(await pub.getBlock({blockNumber:receipt.blockNumber})).timestamp+7776000n);
  const decrypt=(user:typeof alice)=>s.fhevm.helpers.decryptUint64({contractAddress:q.address,userAddress:user.account.address,euint64:principal});
  assert.equal(await decrypt(alice),usd(50));
  await assert.rejects(decrypt(bob));
  await move(a,b,usd(99));
  assert.equal(await balance(alice,b),usd(20));
  await q.write.lockGoal([b,await q.read.goalBalance([b],as(alice)),1],as(alice));
  await fund(alice,a,usd(5));
  await move(a,zero,usd(2));
  await s.skip(86400);
  await q.write.releaseGoal([b],as(alice));
  assert.equal(await balance(alice,b),usd(20));
  await clock.setNextBlockTimestamp({timestamp:BigInt(end)-1n});
  await clock.mine({blocks:1});
  await assert.rejects(q.simulate.releaseGoal([a],as(alice)),/TermUnavailable/);
  await clock.setNextBlockTimestamp({timestamp:BigInt(end)});
  const released=await s.done('unlock goal',await q.write.releaseGoal([a],as(alice)));
  assert.equal((await pub.getBlock({blockNumber:released.blockNumber})).timestamp,BigInt(end));
  await assert.rejects(q.write.releaseGoal([a],as(alice)),/TermUnavailable/);
  assert.equal(await balance(alice,a),usd(53));
  assert.equal(await balance(bob,a),usd(8));
  assert.equal(await s.bal(alice),usd(2));
  assert.equal(await s.wallet(q.address),usd(83));
  assert.equal(await s.wallet(alice.account.address),0n);
});

test('goal term: other withdrawals cannot consume locked reserves or create cap room',async()=>{
  const s=await fixture('GoalHarness');
  const {alice,q,fund,ask,as,ledgers,balance}=s;
  await s.skip(60);
  await fund(alice,a,usd(80));
  await fund(alice,b,usd(20));
  const before=await ledgers();
  await q.write.lockGoal([a,await q.read.goalBalance([a],as(alice)),90],as(alice));
  assert.deepEqual(await ledgers(),{...before,cash:usd(20)});
  await ask(b,usd(100));
  await s.round(1n);
  await s.skip(T.cooling);
  await s.settle(1n,alice);
  await s.withdraw(alice);
  const fee=usd(20)/256n;
  assert.equal(await s.wallet(alice.account.address),usd(20)-fee);
  assert.equal(await s.wallet(q.address),usd(80)+fee);
  assert.equal((await ledgers()).cash,fee);
  await s.skip(90*86400);
  const remaining=await ledgers();
  await q.write.releaseGoal([a],as(alice));
  assert.deepEqual(await ledgers(),{...remaining,cash:usd(80)+fee});
  assert.equal(await balance(alice,a),usd(80));
});

test('reconnect: enumerate encrypted positions by wallet, including locked and refunded goals',async()=>{
  const s=await fixture();
  const {q,alice,bob,as,fund,move}=s;
  assert.equal(await q.read.goalCount(as(alice)),0n);
  await assert.rejects(q.read.goalAt([0n],as(alice)),/InvalidGoal/);
  await fund(alice,a,usd(40));
  await fund(alice,a,usd(10));
  await move(a,b,usd(20));
  const handle=await q.read.goalBalance([a],as(alice));
  await q.write.lockGoal([a,handle,90],as(alice));
  await fund(alice,a,usd(5));
  await fund(bob,b,usd(9));
  const c='0x'+'03'.repeat(32);
  await fund(alice,c,(await q.read.CAP())+1n);
  const restored=await s.viem.getContractAt('GoalVault',q.address);
  assert.equal(await restored.read.goalCount(as(alice)),3n);
  assert.equal(await restored.read.goalCount(as(bob)),1n);
  const [id,free,locked,end]=await restored.read.goalAt([0n],as(alice));
  assert.equal(id,a);
  assert.equal(await s.read(free),usd(5));
  assert.equal(locked,handle);
  assert.equal(await s.read(locked),usd(30));
  assert.ok(end>0);
  const other=await restored.read.goalAt([0n],as(bob));
  assert.equal(other[0],b);
  assert.equal(await s.read(other[1]),usd(9));
  await assert.rejects(restored.read.goalAt([1n],as(bob)),/InvalidGoal/);
  assert.equal(await s.read((await restored.read.goalAt([1n],as(alice)))[1]),usd(20));
  assert.equal(await s.read((await restored.read.goalAt([2n],as(alice)))[1]),0n);
  await s.skip(90*86400);
  await q.write.releaseGoal([a],as(alice));
  const released=await restored.read.goalAt([0n],as(alice));
  assert.equal(await s.read(released[1]),usd(35));
  assert.equal(Number(released[3]),0);
  assert.equal(await restored.read.goalCount(as(alice)),3n);
});
