import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeAbiParameters, keccak256, parseAbiParameters } from 'viem';
import { setup, T } from './helpers.js';

test('full local wrapper rejects additional funding without consuming funds or allowance', async () => {
  const { viem, users, as, read } = await setup('SavingsVault');
  const [saver, next] = users;
  const plain = await viem.deployContract('LocalDollar');
  const wrapper = await viem.deployContract('LocalWrapper', [plain.address]);
  const capacity = await wrapper.read.maxTotalSupply();
  assert.equal(capacity, (1n << 64n) - 1n);
  await plain.write.mint([saver.account.address, capacity]);
  await plain.write.approve([wrapper.address, capacity], as(saver));
  await wrapper.write.wrap([saver.account.address, capacity], as(saver));
  assert.equal(await read(await wrapper.read.confidentialBalanceOf([saver.account.address])), capacity);
  const owner = next.account.address;
  await plain.write.mint([owner, 1n]);
  await plain.write.approve([wrapper.address, 1n], as(next));
  await assert.rejects(wrapper.write.wrap([owner, 1n], as(next)), /ERC7984TotalSupplyOverflow/);
  assert.equal(await plain.read.balanceOf([owner]), 1n);
  assert.equal(await plain.read.allowance([owner, wrapper.address]), 1n);
  assert.equal(await wrapper.read.inferredTotalSupply(), capacity);
});

test('funding rehearsal: revocation, interrupted retry and independent exact approvals', async () => {
  const { viem, users, as, read } = await setup('SavingsVault');
  const [saver, second] = users;
  const owner = saver.account.address;
  const other = second.account.address;
  const plain = await viem.deployContract('LocalDollar');
  const wrapper = await viem.deployContract('LocalWrapper', [plain.address]);
  const amount = 12_000_001n;
  const approve = (n: bigint) => plain.write.approve([wrapper.address, n], as(saver));
  const wrap = () => wrapper.write.wrap([owner, amount], as(saver));
  const balance = async () => read(await wrapper.read.confidentialBalanceOf([owner]));
  await plain.write.mint([owner, 2n * amount]);
  await plain.write.mint([other, amount]);
  await approve(amount);
  await approve(0n);
  await assert.rejects(wrap(), /ERC20InsufficientAllowance/);
  await approve(amount);
  await assert.rejects(wrapper.write.wrap([other, amount], as(second)), /ERC20InsufficientAllowance/);
  assert.equal(await plain.read.balanceOf([other]), amount);
  await wrap();
  assert.equal(await balance(), amount);
  assert.equal(await plain.read.allowance([owner, wrapper.address]), 0n);
  await assert.rejects(wrap(), /ERC20InsufficientAllowance/);
  assert.equal(await plain.read.balanceOf([owner]), amount);
  assert.equal(await balance(), amount);
  await approve(amount);
  await wrap();
  assert.equal(await balance(), 2n * amount);
  assert.equal(await plain.read.balanceOf([wrapper.address]), 2n * amount);
  assert.equal(await plain.read.allowance([owner, wrapper.address]), 0n);
});

test('local wrapper: exact approval, confidential term, maturity, request and one collection', async () => {
  const { viem, users, as, enc, read, skip } = await setup('SavingsVault');
  const saver = users[0];
  const owner = saver.account.address;
  const plain = await viem.deployContract('LocalDollar');
  const token = await viem.deployContract('LocalWrapper', [plain.address]);
  const vault = await viem.deployContract('SavingsVault', [
    token.address, users.slice(2, 11).map((u: typeof saver) => u.account.address),
    [T.round, T.cooling, T.stuck, T.ttl, T.lend], T.round, T.cooling,
  ]);
  const amount = 50_123_456n;
  const wrapped = async () => read(await token.read.confidentialBalanceOf([owner]));
  assert.equal(await token.read.rate(), 1n);
  assert.equal(await token.read.decimals(), 6);
  await plain.write.mint([owner, amount]);
  const wrap = () => token.write.wrap([owner, amount], as(saver));
  await plain.write.approve([token.address, amount - 1n], as(saver));
  await assert.rejects(wrap(), /ERC20InsufficientAllowance/);
  assert.equal(await plain.read.balanceOf([owner]), amount);
  await plain.write.approve([token.address, amount], as(saver));
  await wrap();
  assert.equal(await plain.read.allowance([owner, token.address]), 0n);
  assert.equal(await plain.read.balanceOf([owner]), 0n);
  assert.equal(await plain.read.balanceOf([token.address]), amount);
  assert.equal(await wrapped(), amount);
  const data = encodeAbiParameters(parseAbiParameters('bytes4, uint16'), ['0x4c4f434b', 1]);
  const deposit = await enc(token.address, saver, amount);
  await token.write.confidentialTransferAndCall([vault.address, ...deposit, data], as(saver));
  assert.equal(await wrapped(), 0n);
  assert.equal(await read((await vault.read.terms([owner]))[0]), amount);
  await skip(86400);
  await vault.write.releaseTerm(as(saver));
  await vault.write.close();
  await vault.write.compute();
  await vault.write.request(await enc(vault.address, saver, amount), as(saver));
  await skip(T.round);
  await vault.write.close();
  await vault.write.compute();
  await skip(T.cooling);
  await vault.write.settle([2n, owner]);
  await vault.write.withdraw(as(saver));
  await vault.write.withdraw(as(saver));
  assert.equal(await wrapped(), amount - amount / 256n);
  assert.equal(await read(await vault.read.owedTo([owner])), 0n);
});

test('goal admission: closed vault, two approvals, encrypted funding, pause and one collection', async () => {
  const {goalDeposit}=await import('../../web/src/logic/goal-deposit.js');
  const {verifyVault} = await import('../ops/verify-vault.js');
  const {viem,users,admin,as,pub,enc,read,skip,fhevm}=await setup('GoalVault');
  const [saver,other,,,,operator,backup]=users;
  const owner=saver.account.address;
  const plain=await viem.deployContract('LocalDollar');
  const token=await viem.deployContract('LocalWrapper',[plain.address]);
  const members=users.slice(2,11).map((u:typeof saver)=>u.account.address);
  const times=[T.round,T.cooling,T.stuck,T.ttl,T.lend];
  const vault=await viem.deployContract('ClosedGoalHarness',[token.address,members,times,T.round,T.cooling]);
  const council=await viem.getContractAt('VaultCouncil',await vault.read.council());
  const pin=async(address:`0x${string}`)=>({address,runtimeHash:keccak256(await pub.getCode({address}))});
  const review={chainId:31337 as const, deployer:admin.account.address, members,times,
    rotationDelay:T.round,window:T.cooling,vault:await pin(vault.address),
    council:await pin(council.address),token:await pin(token.address)};
  assert.equal((await verifyVault(pub,review,true)).depositsPaused,true);
  const goal='0x'+'ab'.repeat(32);
  const amount=10_000_000n;
  const wrapped=async(address:string)=>read(await token.read.confidentialBalanceOf([address]));
  const deposit=async()=>token.write.confidentialTransferAndCall([
    vault.address,...await enc(token.address,saver,amount),'0x474f414c'+goal.slice(2)],as(saver));
  await plain.write.mint([owner,amount]);
  await plain.write.approve([token.address,amount],as(saver));
  await token.write.wrap([owner,amount],as(saver));
  assert.equal(await plain.read.allowance([owner,token.address]),0n);
  await assert.rejects(deposit(),/Paused/);
  assert.equal(await wrapped(owner),amount);
  assert.equal(await vault.read.goalCount(as(saver)),0n);
  async function pause(value:boolean){
    const payload=encodeAbiParameters([{type:'bool'}],[value]);
    await council.write.proposePause([value],as(operator));
    const id=await council.read.nextId();
    await assert.rejects(council.write.execute([id,payload]),/NotReady/);
    await assert.rejects(council.write.approve([id,keccak256(payload)],as(operator)),/Unauthorized/);
    await council.write.approve([id,keccak256(payload)],as(backup));
    await council.write.execute([id,payload]);
    assert.equal(await vault.read.depositsPaused(),value);
  }
  await pause(false);
  await assert.rejects(verifyVault(pub,review,true),/must start paused/);
  const context={chain:await pub.getChainId(),owner,token:token.address,vault:vault.address,goal:goal as `0x${string}`};
  const snapshot=async()=>{
    const [principal,unlockAt]=await vault.read.goalTerms([owner,goal]);
    return {...context,wallet:await wrapped(owner),flexible:await read(await vault.read.goalBalance([goal],as(saver))),
      locked:await read(principal),unlockAt:BigInt(unlockAt)};
  };
  const before=await snapshot();
  let sends=0;
  const task=goalDeposit({...context,amount},{
    current:async()=>({...context,chain:await pub.getChainId(),paused:await vault.read.depositsPaused()}),
    encrypt:async reviewed=>enc(reviewed.token,saver,reviewed.amount),
    transfer:async args=>{
      sends++;
      return token.write.confidentialTransferAndCall([...args],as(saver));
    },
    inspect:async tx=>{
      const receipt=await pub.waitForTransactionReceipt({hash:tx});
      const block=await pub.getBlock({blockNumber:receipt.blockNumber});
      assert.equal(receipt.from.toLowerCase(),owner.toLowerCase());
      assert.equal(receipt.to.toLowerCase(),token.address.toLowerCase());
      assert.equal(block.hash,receipt.blockHash);
      return {hash:receipt.transactionHash,finalized:receipt.status==='success',
        isolated:block.transactions.length===1 && block.transactions[0]===tx,before,after:await snapshot()};
    },
  });
  const first=task.confirm();
  assert.equal(first,task.confirm());
  assert.equal(await first,'credited');
  assert.equal(await task.confirm(),'credited');
  assert.equal(sends,1);
  assert.equal(await wrapped(owner),0n);
  assert.equal(await wrapped(vault.address),amount);
  const handle=await vault.read.goalBalance([goal],as(saver));
  const decrypt=(user:typeof saver)=>fhevm.helpers.decryptUint64({
    euint64:handle,contractAddress:vault.address,userAddress:user.account.address});
  await skip(60);
  assert.equal(await decrypt(saver),amount);
  await assert.rejects(decrypt(other));
  assert.equal(await vault.read.goalCount(as(other)),0n);
  await pause(true);
  await assert.rejects(verifyVault(pub,review,true),/prior council activity/);
  await vault.write.requestGoal([goal,...await enc(vault.address,saver,amount)],as(saver));
  await skip(T.round);
  await vault.write.close();
  await vault.write.compute();
  await skip(T.cooling);
  await vault.write.settle([1n,owner]);
  await vault.write.withdraw(as(saver));
  await vault.write.withdraw(as(saver));
  assert.equal(await wrapped(owner),amount-amount/256n);
  assert.equal(await wrapped(vault.address),amount/256n);
  assert.equal(await read(await vault.read.owedTo([owner])),0n);
  assert.equal(await read(await vault.read.goalBalance([goal],as(saver))),0n);

  // Continue through public payout on this same paused vault. The local token
  // fixture has no other holders, donations or outstanding conversion requests.
  const fee=amount/256n, payout=amount-fee;
  async function reconcile(pending:bigint, paid:bigint) {
    const held=await plain.read.balanceOf([token.address]);
    const received=await plain.read.balanceOf([owner]);
    const confidential=await wrapped(owner);
    const custody=await wrapped(vault.address);
    assert.equal(custody,fee);
    assert.equal(received,paid);
    assert.equal(confidential+pending+paid,payout);
    assert.equal(held,confidential+custody+pending);
    assert.equal(held+received,amount);
    assert.equal(await plain.read.balanceOf([other.account.address]),0n);
    assert.equal(await vault.read.depositsPaused(),true);
  }
  await reconcile(0n,0n);
  const hash=await token.write.unwrap([owner,owner,...await enc(token.address,saver,payout)],as(saver));
  await pub.waitForTransactionReceipt({hash});
  await reconcile(payout,0n);
  await skip(T.round);

  // Reconnect using only the transaction reference and known contract address.
  const restored=await viem.getContractAt('LocalWrapper',token.address);
  const receipt=await pub.getTransactionReceipt({hash});
  assert.equal(receipt.status,'success');
  assert.equal(receipt.to?.toLowerCase(),token.address.toLowerCase());
  const logs=await restored.getEvents.UnwrapRequested({},{
    fromBlock:receipt.blockNumber,toBlock:receipt.blockNumber});
  const matching=logs.filter((event:{transactionHash:string;blockHash:string})=>
    event.transactionHash===hash && event.blockHash===receipt.blockHash);
  assert.equal(matching.length,1);
  const requestId=matching[0].args.unwrapRequestId;
  assert.equal((await restored.read.unwrapRequester([requestId])).toLowerCase(),owner.toLowerCase());
  const result=await fhevm.helpers.decryptPublicUint64WithSignatures({euint64:requestId});
  assert.equal(result.clearValue,payout);
  const finish=(value:bigint)=>restored.write.finalizeUnwrap(
    [requestId,value,result.checkSignaturesArgs.decryptionProof],as(other));
  await assert.rejects(finish(payout+1n));
  await reconcile(payout,0n);
  await finish(payout);
  await reconcile(0n,payout);
  await assert.rejects(finish(payout),/InvalidUnwrapRequest/);
  await reconcile(0n,payout);

  const auditHash=await vault.write.reconcileCustody(as(users[2]));
  const {blockNumber}=await pub.waitForTransactionReceipt({hash:auditHash});
  const reports=await vault.getEvents.Reconciled({},{fromBlock:blockNumber,toBlock:blockNumber});
  assert.equal(reports.length,1);
  const block=await pub.getBlock({blockNumber});
  const startTimestamp=Math.min(Number(block.timestamp),Math.floor(Date.now()/1000))-1;
  for(const field of ['exactHoldings','liquidCoverage'] as const){
    const inspect=(user:typeof saver)=>fhevm.helpers.decryptBool({
      ebool:reports[0].args[field],contractAddress:vault.address,userAddress:user.account.address,
      options:{validity:{startTimestamp,durationDays:1}},
    });
    assert.equal(await inspect(users[2]),true);
    await assert.rejects(inspect(other));
  }
});

test('local conversion: encrypted request, interrupted settlement, proof-bound exact payout once', async () => {
  const { viem, users, as, read, enc, fhevm, pub } = await setup('SavingsVault');
  const [saver, relay] = users;
  const owner = saver.account.address;
  const plain = await viem.deployContract('LocalDollar');
  const wrapper = await viem.deployContract('LocalWrapper', [plain.address]);
  const total = 12_000_001n;
  await plain.write.mint([owner,total]);
  await plain.write.approve([wrapper.address,total],as(saver));
  await wrapper.write.wrap([owner,total],as(saver));
  const privateBalance = async () => read(await wrapper.read.confidentialBalanceOf([owner]));
  const held = () => plain.read.balanceOf([wrapper.address]);
  assert.equal(await plain.read.allowance([owner,wrapper.address]),0n);
  for (const amount of [1n, 5_000_000n, 7_000_000n]) {
    const before = await privateBalance();
    const [input, proof] = await enc(wrapper.address,saver,amount);
    const hash = await wrapper.write.unwrap([owner,owner,input,proof],as(saver));
    const receipt = await pub.waitForTransactionReceipt({hash});
    const events = await wrapper.getEvents.UnwrapRequested({},{
      fromBlock:receipt.blockNumber,toBlock:receipt.blockNumber});
    assert.equal(events.length,1);
    const id = events[0].args.unwrapRequestId;
    assert.equal(await privateBalance(),before-amount);
    assert.equal(await held(),(await privateBalance())+amount);
    assert.equal((await wrapper.read.unwrapRequester([id])).toLowerCase(),owner.toLowerCase());
    const {clearValue,checkSignaturesArgs} = await fhevm.helpers.decryptPublicUint64WithSignatures({euint64:id});
    assert.equal(clearValue,amount);
    const settle = (n:bigint) => wrapper.write.finalizeUnwrap([id,n,checkSignaturesArgs.decryptionProof],as(relay));
    await assert.rejects(settle(amount+1n));
    assert.equal(await held(),before);
    await settle(amount);
    await assert.rejects(settle(amount),/InvalidUnwrapRequest/);
    assert.equal(await held(),await privateBalance());
    assert.equal((await plain.read.balanceOf([owner]))+(await held()),total);
    assert.equal(await plain.read.balanceOf([relay.account.address]),0n);
  }
  assert.equal(await plain.read.balanceOf([owner]),total);
});

test('two concurrent unwraps settle in reverse order without crediting a direct donation', async () => {
  const { viem, users, as, read, enc, fhevm, pub } = await setup('SavingsVault');
  const [a,b] = users;
  const plain = await viem.deployContract('LocalDollar');
  const wrapper = await viem.deployContract('LocalWrapper', [plain.address]);
  const held = () => plain.read.balanceOf([wrapper.address]);
  const balance = async (user:typeof a) => read(await wrapper.read.confidentialBalanceOf([user.account.address]));
  const pending: {id:`0x${string}`; amount:bigint; proof:`0x${string}`}[] = [];
  for (const [saver,amount] of [[a,5n],[b,7n]] as const) {
    const owner = saver.account.address;
    await plain.write.mint([owner,11n]);
    await plain.write.approve([wrapper.address,10n],as(saver));
    await wrapper.write.wrap([owner,10n],as(saver));
    const [input,proof] = await enc(wrapper.address,saver,amount);
    const hash = await wrapper.write.unwrap([owner,owner,input,proof],as(saver));
    const {blockNumber} = await pub.waitForTransactionReceipt({hash});
    const [event] = await wrapper.getEvents.UnwrapRequested({},{fromBlock:blockNumber,toBlock:blockNumber});
    const id = event.args.unwrapRequestId;
    const {checkSignaturesArgs} = await fhevm.helpers.decryptPublicUint64WithSignatures({euint64:id});
    pending.push({id,amount,proof:checkSignaturesArgs.decryptionProof});
  }
  await plain.write.transfer([wrapper.address,1n],as(a));
  const reconcile = async () => {
    const obligations = await balance(a) + await balance(b) + pending.reduce((sum,p)=>sum+p.amount,0n);
    assert.equal(await held(),obligations+1n);
  };
  await reconcile();
  await assert.rejects(wrapper.write.finalizeUnwrap([pending[0].id,5n,pending[1].proof],as(b)));
  await reconcile();
  while (pending.length) {
    const {id,amount,proof} = pending.pop()!;
    await wrapper.write.finalizeUnwrap([id,amount,proof],as(a));
    await reconcile();
  }
  assert.equal(await plain.read.balanceOf([a.account.address]),5n);
  assert.equal(await plain.read.balanceOf([b.account.address]),8n);
  assert.equal(await balance(a),5n);
  assert.equal(await balance(b),3n);
});

test('emergency goal: withdraw part of flexible funds through public payout without touching rent', async () => {
  const {viem,users,as,pub,enc,read,skip,fhevm}=await setup('GoalVault');
  const [saver,relay]=users;
  const owner=saver.account.address;
  const plain=await viem.deployContract('LocalDollar');
  const token=await viem.deployContract('LocalWrapper',[plain.address]);
  const members=users.slice(2,11).map((u:typeof saver)=>u.account.address);
  const vault=await viem.deployContract('GoalVault',[token.address,members,
    [T.round,T.cooling,T.stuck,T.ttl,T.lend],T.round,T.cooling]);
  const rent='0x'+'11'.repeat(32), emergency='0x'+'22'.repeat(32);
  const total=500_000_000n, reserve=100_000_000n, requested=40_000_000n;
  const fee=requested/256n, payout=requested-fee;
  const balance=async(id:string)=>read(await vault.read.goalBalance([id],as(saver)));
  const wrapped=async(address:string)=>read(await token.read.confidentialBalanceOf([address]));
  await plain.write.mint([owner,total]);
  await plain.write.approve([token.address,total],as(saver));
  await token.write.wrap([owner,total],as(saver));
  await token.write.confidentialTransferAndCall([vault.address,...await enc(token.address,saver,total),
    '0x474f414c'+rent.slice(2)],as(saver));
  await vault.write.move([rent,emergency,...await enc(vault.address,saver,reserve)],as(saver));
  await vault.write.requestGoal([emergency,...await enc(vault.address,saver,requested)],as(saver));
  assert.equal(await balance(emergency),reserve-requested);
  assert.equal(await balance(rent),total-reserve);
  await assert.rejects(vault.write.requestGoal([rent,...await enc(vault.address,saver,1n)],as(saver)),/MixedSources/);
  await skip(T.round);
  await vault.write.close();
  await vault.write.compute();
  await skip(T.cooling);
  await vault.write.settle([1n,owner]);
  assert.equal(await wrapped(owner),0n);
  await vault.write.withdraw(as(saver));
  assert.equal(await wrapped(owner),payout);
  assert.equal(await plain.read.balanceOf([owner]),0n);
  const hash=await token.write.unwrap([owner,owner,...await enc(token.address,saver,payout)],as(saver));
  const {blockNumber}=await pub.waitForTransactionReceipt({hash});
  const [event]=await token.getEvents.UnwrapRequested({},{fromBlock:blockNumber,toBlock:blockNumber});
  const id=event.args.unwrapRequestId;
  const {clearValue,checkSignaturesArgs}=await fhevm.helpers.decryptPublicUint64WithSignatures({euint64:id});
  assert.equal(clearValue,payout);
  await token.write.finalizeUnwrap([id,payout,checkSignaturesArgs.decryptionProof],as(relay));
  assert.equal(await plain.read.balanceOf([owner]),payout);
  assert.equal(await wrapped(owner),0n);
  assert.equal(await balance(rent),total-reserve);
  assert.equal(await balance(emergency),reserve-requested);
  assert.equal(await wrapped(vault.address),total-requested+fee);
  assert.equal(await plain.read.balanceOf([token.address]),total-payout);
});
