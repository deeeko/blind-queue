import {readFileSync} from 'node:fs';
import {createPublicClient, http, isAddressEqual, keccak256, zeroHash,
  type Hex, type PublicClient} from 'viem';
import {bscTestnet} from 'viem/chains';
import {offlineReview} from './preflight-vault.js';
import {verifyVault} from './verify-vault.js';

function requireEvidence(ok: unknown, field: string): asserts ok {
  if (!ok) throw Error('Creation unverified: ' + field);
}

function hash(value: unknown): Hex {
  requireEvidence(typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value) &&
    value !== zeroHash, 'expected nonzero lowercase hash');
  return value as Hex;
}

// Reconstruct the constructor locally. The original nonce is historical here.
export async function verifyCreation(client: PublicClient, input: unknown) {
  requireEvidence(input && typeof input === 'object' && !Array.isArray(input), 'review');
  const {transactionHash, vaultRuntimeHash, councilRuntimeHash, ...review} = input as Record<string,unknown>;
  const {plan, wrapperImplementation, underlying} = offlineReview(review);
  const expected = hash(transactionHash);
  const vault = {address:plan.vault, runtimeHash:hash(vaultRuntimeHash)};
  const council = {address:plan.council, runtimeHash:hash(councilRuntimeHash)};
  requireEvidence(await client.getChainId() === 97, 'network');
  const tx = await client.getTransaction({hash:expected});
  requireEvidence(tx.hash === expected && tx.chainId === 97 && tx.to === null &&
    tx.value === 0n && isAddressEqual(tx.from, plan.deployer) &&
    Number.isSafeInteger(tx.nonce) && String(tx.nonce) === plan.nonce, 'creation transaction');
  requireEvidence(/^0x([0-9a-f]{2})+$/i.test(tx.input) &&
    keccak256(tx.input) === plan.initHash, 'constructor data');
  const receipt = await client.getTransactionReceipt({hash:expected});
  requireEvidence(receipt.status === 'success' && receipt.transactionHash === expected &&
    receipt.to === null && isAddressEqual(receipt.from, plan.deployer) &&
    receipt.contractAddress && isAddressEqual(receipt.contractAddress, vault.address), 'receipt');
  const blockNumber = receipt.blockNumber;
  const blockHash = hash(receipt.blockHash);
  const index = receipt.transactionIndex;
  requireEvidence(typeof blockNumber === 'bigint' && blockNumber > 0n &&
    tx.blockNumber === blockNumber && tx.blockHash === blockHash &&
    Number.isSafeInteger(index) && index >= 0 && tx.transactionIndex === index, 'transaction position');
  const state = await verifyVault(client, {
    chainId:97, deployer:plan.deployer, vault, council, token:plan.token,
    wrapperImplementation, underlying,
    members:[...plan.administration,...plan.deposits,...plan.guardians],
    times:[plan.roundSeconds,plan.coolingSeconds,plan.recoverySeconds,plan.freezeSeconds,plan.lendDelaySeconds],
    rotationDelay:plan.rotationDelay, window:plan.window,
  }, true);
  requireEvidence(BigInt(state.blockNumber) >= blockNumber, 'not finalized');
  const block = await client.getBlock({blockNumber, includeTransactions:false});
  requireEvidence(block.number === blockNumber && block.hash === blockHash &&
    block.transactions[index] === expected &&
    (blockNumber !== BigInt(state.blockNumber) || blockHash === state.blockHash) &&
    await client.getChainId() === 97, 'canonical block');
  return {transactionHash:expected, creationBlock:String(blockNumber), creationBlockHash:blockHash,
    vault:vault.address, council:council.address, initHash:plan.initHash,
    state, activationEnabled:false, submissionEnabled:false};
}

if (import.meta.main) {
  try {
    requireEvidence(process.argv.length === 3 && process.argv[2] === '--check', 'use --check');
    const client = createPublicClient({chain:bscTestnet, ccipRead:false, cacheTime:0,
      transport:http('https://data-seed-prebsc-1-s1.bnbchain.org:8545', {
        timeout:12000, retryCount:0, fetchOptions:{redirect:'error',credentials:'omit'},
      })});
    console.log(JSON.stringify(await verifyCreation(client, JSON.parse(readFileSync(0,'utf8')))));
  } catch (error) {
    console.error(error instanceof Error && /^(Creation unverified|Preflight stopped|Unverified vault):/.test(error.message)
      ? error.message : 'Creation unverified. Check the review file, receipt and RPC availability.');
    process.exitCode = 1;
  }
}
