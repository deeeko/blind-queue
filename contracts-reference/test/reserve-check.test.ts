import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup,usd} from './helpers.js';

test('reserve check uses only caller-authorized current free savings and exposes no public result',async()=>{
  const {viem,users,q,deposit,request,enc,as,skip,fhevm,bal}=await setup('SavingsVault');
  const [owner,other]=users;
  const checker=await viem.deployContract('ReserveCheck',[q.address]);
  await skip(60);
  const input=async(n:bigint)=>{
    const [value,proof]=await enc(checker.address,owner,n);
    return {value,proof};
  };
  const check=async(r:bigint,b:bigint,s:bigint,p:bigint)=>checker.write.check(
    [await input(r),await input(b),await input(s),await input(p)],as(owner));
  const result=()=>checker.read.current(as(owner));
  const decode=async(max:bigint,fits:boolean)=>{
    const row=await result();
    const auth={contractAddress:checker.address,userAddress:owner.account.address};
    assert.equal(await fhevm.helpers.decryptUint64({...auth,euint64:row.maximum}),max);
    assert.equal(await fhevm.helpers.decryptBool({...auth,ebool:row.fits}),fits);
    return row;
  };
  await deposit(owner,usd(2000));
  await assert.rejects(check(0n,0n,0n,1n),/SnapshotRequired/);
  await q.write.shareMyBalance([checker.address],as(owner));
  await check(usd(500),usd(600),0n,usd(900));
  const first=await decode(usd(900),true);
  await assert.rejects(fhevm.helpers.decryptBool({contractAddress:checker.address,userAddress:other.account.address,ebool:first.fits}));
  await assert.rejects(fhevm.helpers.decryptUint64({contractAddress:checker.address,userAddress:other.account.address,euint64:first.maximum}));
  await check(usd(500),usd(600),1n,usd(900));
  await decode(usd(900)-1n,false);
  const huge=(1n<<64n)-1n;
  await check(huge,huge,huge,1n);
  await decode(0n,false);
  await check(0n,0n,0n,0n);
  await decode(usd(2000),false);
  assert.equal(await bal(owner),usd(2000));
  await request(owner,usd(100));
  assert.equal(BigInt((await result()).maximum),0n);
  await assert.rejects(check(0n,0n,0n,1n),/SnapshotRequired/);
  await q.write.shareMyBalance([checker.address],as(owner));
  await check(0n,0n,0n,usd(2000));
  await decode(usd(1900),false);
});
