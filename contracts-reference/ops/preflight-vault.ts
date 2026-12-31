import { readFileSync } from 'node:fs';
import { createPublicClient, http, isAddress, keccak256, numberToHex, zeroAddress,
  zeroHash, type Address, type Hex, type PublicClient } from 'viem';
import { bscTestnet } from 'viem/chains';
import { prepare, reservedAddress, template } from './prepare-vault.js';
import { reviewedCreation } from './plan-vault.js';
import { formatEther } from 'viem';
import { reviewOperators, rosterTemplate } from './operator-review.js';
import { checkAssetCode, checkTestAsset } from './verify-vault.js';

function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error('Preflight stopped: ' + reason);
}

function pin(value: unknown) {
  const p = value as {address: Address; runtimeHash: Hex};
  check(p && Object.keys(p).length === 2 && typeof p.address === 'string' &&
    isAddress(p.address) && p.address !== zeroAddress && typeof p.runtimeHash === 'string' &&
    /^0x[0-9a-f]{64}$/.test(p.runtimeHash) && p.runtimeHash !== zeroHash, 'asset pin');
  return p;
}

// Read exact RPC quantities. JavaScript numbers cannot represent every valid nonce.
async function count(client: PublicClient, address: Address, tag: Hex | 'latest' | 'pending') {
  const value = await client.request({method:'eth_getTransactionCount', params:[address, tag]});
  check(typeof value === 'string' && /^0x(0|[1-9a-f][0-9a-f]*)$/i.test(value), 'invalid nonce evidence');
  return BigInt(value);
}

export function offlineReview(input: unknown) {
  check(input && typeof input === 'object' && !Array.isArray(input), 'review object');
  const {wrapperImplementation, underlying, roster, ...review} = input as Record<string,unknown>;
  const missing = Object.keys(template()).filter(key => review[key] == null);
  check(!missing.length, 'missing review fields ' + missing.join(', '));
  const {plan} = prepare(review);
  const implementation = pin(wrapperImplementation);
  const plain = pin(underlying);
  const addresses = [plan.deployer, plan.vault, plan.council, plan.token.address,
    ...plan.administration, ...plan.guardians, ...plan.deposits, implementation.address, plain.address];
  check(new Set(addresses.map(a => a.toLowerCase())).size === addresses.length, 'asset overlap');
  const continuity = reviewOperators(plan, roster);
  return {status:'Offline prediction only', plan, continuity, wrapperImplementation:implementation,
    underlying:plain, activationEnabled:false};
}

export async function preflight(client: PublicClient, input: unknown) {
  const {plan,continuity,wrapperImplementation:implementation,underlying:plain} = offlineReview(input);
  check(await client.getChainId() === 97, 'network');
  const block = await client.getBlock({blockTag:'finalized'});
  const n = block.number;
  check(typeof n === 'bigint' && n > 0n && /^0x[0-9a-f]{64}$/i.test(block.hash) &&
    block.hash !== zeroHash, 'finalized block');
  const tag = numberToHex(n);
  const code = await client.getCode({address:plan.token.address, blockNumber:n});
  check(code && /^0x([a-f0-9]{2})+$/i.test(code) && !/^0x0+$/i.test(code) &&
    keccak256(code) === plan.token.runtimeHash, 'wrapper runtime');
  await checkTestAsset(client, plan.token.address, n);
  await checkAssetCode(client, plan.token.address, n, implementation, plain);
  await directAccount(client,plan.deployer,tag);
  for (const address of [plan.vault, plan.council]) {
    for (const at of [tag, 'latest'] as const) {
      const bytes = await client.request({method:'eth_getCode', params:[address, at]});
      check(bytes === '0x' && await count(client,address,at) === 0n, 'occupied destination');
    }
  }
  for (const at of [tag, 'latest', 'pending'] as const)
    check(await count(client,plan.deployer,at) === BigInt(plan.nonce), 'deployer nonce');
  const again = await client.getBlock({blockNumber:n});
  check(again.number === n && again.hash === block.hash && await client.getChainId() === 97,
    'snapshot changed');
  return {status:'Read-only observation', blockNumber:n.toString(), blockHash:block.hash,
    plan, continuity, wrapperImplementation:implementation, underlying:plain, activationEnabled:false};
}

function quantity(value: unknown) {
  check(typeof value === 'string' && /^0x(0|[1-9a-f][0-9a-f]{0,63})$/i.test(value),
    'invalid cost evidence');
  return BigInt(value);
}

async function directAccount(client: PublicClient, address: Address, tag: Hex) {
  for (const at of [tag,'latest'] as const)
    check(await client.request({method:'eth_getCode',params:[address,at]}) === '0x',
      'direct deployment requires a wallet without deployed code');
}

// Early review before choosing any deployment timers or trusting code hashes.
// Only the deployer is sent to the public RPC. Operator slots stay local.
export async function walletSetup(client: PublicClient, input: unknown) {
  check(input && typeof input === 'object' && !Array.isArray(input), 'wallet setup object');
  const {deployer,administration,deposits,guardians,...extra}=input as Record<string,unknown>;
  check(!Object.keys(extra).length, 'unexpected wallet field');
  const seen=new Set<string>();
  function validate(address:unknown): asserts address is Address {
    check(typeof address==='string' && isAddress(address) && address!==zeroAddress &&
      !reservedAddress(address),'invalid or reserved wallet');
    check(!seen.has(address.toLowerCase()),'duplicate wallet');
    seen.add(address.toLowerCase());
  }
  validate(deployer);
  const missing:string[]=[];
  for(const [role,group] of Object.entries({administration,deposits,guardians})){
    check(group===undefined || (Array.isArray(group) && group.length===3),'expected three slots per group');
    for(let i=0;i<3;i++){
      const address=group?.[i];
      if(address===undefined || address===null) missing.push(role+' '+(i+1));
      else validate(address);
    }
  }
  check(await client.getChainId()===97,'network');
  const block=await client.getBlock({blockTag:'finalized'});
  const n=block.number;
  check(typeof n==='bigint' && n>0n && /^0x[0-9a-f]{64}$/i.test(block.hash) &&
    block.hash!==zeroHash,'finalized block');
  const tag=numberToHex(n);
  await directAccount(client,deployer,tag);
  const balance=quantity(await client.request({method:'eth_getBalance',params:[deployer,tag]}));
  const pending=quantity(await client.request({method:'eth_getBalance',params:[deployer,'pending']}));
  const nonce=await count(client,deployer,tag);
  check(nonce<(1n<<64n)-1n && await count(client,deployer,'latest')===nonce &&
    await count(client,deployer,'pending')===nonce,'wait for a stable deployer nonce');
  const again=await client.getBlock({blockNumber:n});
  check(again.number===n && again.hash===block.hash && await client.getChainId()===97,'snapshot changed');
  const available=balance<pending?balance:pending;
  return {chainId:97,blockNumber:String(n),blockHash:block.hash,nonce:String(nonce),
    availableTBNB:formatEther(available),missing,needsGas:available===0n,
    ownershipVerified:false,feeVerified:false,activationEnabled:false,submissionEnabled:false};
}

// Explicit opt-in. Estimation discloses the constructor and public council to the RPC.
export async function quoteDeployment(client: PublicClient, input: unknown) {
  const {plan,blockNumber,blockHash} = await preflight(client,input);
  const n = BigInt(blockNumber);
  const tag = numberToHex(n);
  const snapshot = await client.getBlock({blockNumber:n});
  const fresh = () => {
    const now = BigInt(Math.floor(Date.now()/1000));
    check(snapshot.number === n && snapshot.hash === blockHash &&
      typeof snapshot.timestamp === 'bigint' && snapshot.timestamp <= now &&
      now - snapshot.timestamp <= 90n, 'stale cost snapshot');
  };
  fresh();
  const price = quantity(await client.request({method:'eth_gasPrice'}));
  check(price > 0n, 'missing gas price');
  const data = reviewedCreation(plan);
  const from = plan.deployer;
  const gas = quantity(await client.request({method:'eth_estimateGas',
    params:[{from,data,value:'0x0',gasPrice:numberToHex(price)},tag]}));
  check(gas >= 53000n && typeof snapshot.gasLimit === 'bigint' && gas <= snapshot.gasLimit,
    'gas estimate outside block limits');
  const balance = quantity(await client.request({method:'eth_getBalance',params:[from,tag]}));
  const pending = quantity(await client.request({method:'eth_getBalance',params:[from,'pending']}));
  const available = balance < pending ? balance : pending;
  const cost = gas * price;
  check(cost < 1n << 256n, 'invalid fee');
  check(await count(client,from,'latest') === BigInt(plan.nonce) &&
    await count(client,from,'pending') === BigInt(plan.nonce), 'deployer nonce changed');
  check(quantity(await client.request({method:'eth_gasPrice'})) === price, 'gas price changed');
  const confirmed = await client.getBlock({blockNumber:n});
  check(confirmed.number === n && confirmed.hash === blockHash &&
    confirmed.timestamp === snapshot.timestamp && confirmed.gasLimit === snapshot.gasLimit &&
    await client.getChainId() === 97, 'cost snapshot changed');
  fresh();
  return {chainId:97,blockNumber,blockHash,initHash:plan.initHash,
    expiresAtUnix:Number(snapshot.timestamp + 90n),gasUnits:String(gas),gasPriceWei:String(price),
    estimatedFeeTBNB:formatEther(cost),shortfallTBNB:formatEther(cost>available ? cost-available : 0n),
    coversEstimate:available>=cost,submissionEnabled:false,activationEnabled:false};
}

if (import.meta.main) {
  try {
    check(process.argv.length === 3, 'choose --wallet, --template, --offline, --check or --quote');
    if (process.argv[2] === '--template') {
      const blank = {address:null, runtimeHash:null};
      console.log(JSON.stringify({...template(), wrapperImplementation:blank, underlying:blank,
        roster:rosterTemplate()}, null, 2));
    } else if (process.argv[2] === '--offline') {
      console.log(JSON.stringify(offlineReview(JSON.parse(readFileSync(0,'utf8')))));
    } else {
      const quote = process.argv[2] === '--quote';
      const wallet = process.argv[2] === '--wallet';
      check(wallet || quote || process.argv[2] === '--check', 'choose --wallet, --template, --offline, --check or --quote');
      const client = createPublicClient({chain:bscTestnet, ccipRead:false, cacheTime:0,
        transport:http('https://data-seed-prebsc-1-s1.bnbchain.org:8545', {
          timeout:12000, retryCount:0, fetchOptions:{redirect:'error',credentials:'omit'},
        })});
      const input = JSON.parse(readFileSync(0,'utf8'));
      if (wallet) {
        const report = await walletSetup(client,input);
        console.log(JSON.stringify(report));
        if (report.missing.length || report.needsGas) process.exitCode=2;
      } else if (quote) {
        const report = await quoteDeployment(client,input);
        console.log(JSON.stringify(report));
        if (!report.coversEstimate) process.exitCode = 2;
      } else console.log(JSON.stringify(await preflight(client,input)));
    }
  } catch (error) {
    console.error(error instanceof Error && /^(Preflight stopped|Unverified vault):/.test(error.message)
      ? error.message : 'Preflight stopped. Check the review input and RPC availability.');
    process.exitCode = 1;
  }
}
