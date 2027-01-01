import { readFileSync } from 'node:fs';
import {
  createPublicClient, http, isAddress, isAddressEqual, keccak256, parseAbi,
  zeroAddress, zeroHash, stringToHex, type Address, type Hex, type PublicClient,
} from 'viem';
import { bscTestnet } from 'viem/chains';

type Pin = { address: Address; runtimeHash: Hex };
export type Review = {
  chainId: 97 | 31337;
  deployer: Address;
  vault: Pin;
  council: Pin;
  token: Pin;
  // Mandatory for chain 97. Local fixtures use a non-proxy token.
  wrapperImplementation?: Pin;
  underlying?: Pin;
  members: Address[];
  times: number[];
  rotationDelay: number;
  window: number;
};

const parameters = ['roundLength', 'cooling', 'stuckAfter', 'freezeTtl', 'lendDelay'] as const;
const abi = parseAbi([
  'function token() view returns (address)',
  'function adapter() view returns (address)',
  'function council() view returns (address)',
  'function vault() view returns (address)',
  'function members(uint256) view returns (address)',
  'function rotationDelay() view returns (uint256)',
  'function window() view returns (uint256)',
  'function J() view returns (uint16)',
  'function CAP() view returns (uint64)',
  'function FEE_SHIFT() view returns (uint8)',
  'function pendingLend() view returns (uint64)',
  'function goalCount() view returns (uint256)',
  'function nextId() view returns (uint256)',
  'function depositsPaused() view returns (bool)',
  'function currentRound() view returns (uint256)',
  'function rounds(uint256) view returns (uint8,uint48,uint48,uint48,uint32,bytes32,bytes32)',
  'function hasRole(bytes32,address) view returns (bool)',
  'function OPERATOR_ROLE() view returns (bytes32)',
  'function GUARDIAN_ROLE() view returns (bytes32)',
  'function roundLength() view returns (uint48)',
  'function cooling() view returns (uint48)',
  'function stuckAfter() view returns (uint48)',
  'function freezeTtl() view returns (uint48)',
  'function lendDelay() view returns (uint48)',
]);

function requireMatch(ok: boolean, field: string) {
  if (!ok) throw Error('Unverified vault: ' + field);
}

// A matching balance or ticker alone cannot identify a confidential asset.
export async function checkTestAsset(client: PublicClient, token: Address, blockNumber: bigint) {
  const plain = '0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc';
  requireMatch(token === '0xbD875FBC6048461f703691793049Da082CeF9e78', 'test wrapper');
  const assetAbi = parseAbi([
    'function underlying() view returns (address)',
    'function decimals() view returns (uint8)',
    'function rate() view returns (uint256)',
  ]);
  const wrapper = { address: token, blockNumber, abi: assetAbi };
  requireMatch(isAddressEqual(await client.readContract({ ...wrapper, functionName:'underlying' }), plain),
    'underlying token');
  for (const address of [token, plain] as const)
    requireMatch(await client.readContract({ ...wrapper, address, functionName:'decimals' }) === 6, 'token decimals');
  requireMatch(await client.readContract({ ...wrapper, functionName:'rate' }) === 1n, 'wrapper rate');
}

const implementationSlot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

export async function checkAssetCode(client: PublicClient, token: Address, blockNumber: bigint,
  implementation: Pin, underlying: Pin) {
  requireMatch(underlying.address.toLowerCase() === '0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc',
    'underlying address');
  for (const [address,expected] of [[token,implementation.address],[underlying.address,zeroAddress]] as const) {
    const word = await client.getStorageAt({address,slot:implementationSlot,blockNumber});
    requireMatch(word?.toLowerCase() === '0x'+expected.slice(2).toLowerCase().padStart(64,'0'),
      'asset implementation slot');
  }
  for (const pin of [implementation,underlying]) {
    const code = await client.getCode({address:pin.address,blockNumber});
    requireMatch(!!code && /^0x([a-f0-9]{2})+$/i.test(code) && !/^0x0+$/i.test(code) &&
      keccak256(code) === pin.runtimeHash,'asset runtime hash');
  }
}

// The reviewed pins are independent inputs. Never learn trusted hashes from the RPC under test.
export async function verifyVault(client: PublicClient, review: Review, initialGoalCheck = false) {
  const { chainId, vault, council, token, members, times, rotationDelay, window } = review;
  requireMatch(chainId === 31337 || chainId === 97, 'chain');
  requireMatch(await client.getChainId() === chainId, 'RPC chain');
  const pins = [vault, council, token];
  if (chainId === 97) {
    if (!review.wrapperImplementation || !review.underlying)
      throw Error('Unverified vault: missing independent asset pins');
    pins.push(review.wrapperImplementation,review.underlying);
  }
  const addresses = [...pins.map(p => p.address), ...members, review.deployer];
  requireMatch(members.length === 9 && addresses.every(a => isAddress(a) && a !== zeroAddress)
    && new Set(addresses.map(a => a.toLowerCase())).size === addresses.length, 'address separation');
  requireMatch(pins.every(p => /^0x[0-9a-f]{64}$/.test(p.runtimeHash) && p.runtimeHash !== zeroHash), 'code pins');
  requireMatch(times.length === 5 && [...times, rotationDelay, window].every(n =>
    Number.isSafeInteger(n) && n > 0 && n < 2 ** 48), 'timers');
  const block = await client.getBlock({ blockTag: chainId === 97 ? 'finalized' : 'latest' });
  const blockNumber = block.number;
  requireMatch(typeof blockNumber === 'bigint' && blockNumber >= 0n &&
    /^0x[0-9a-f]{64}$/i.test(block.hash) && block.hash !== zeroHash &&
    typeof block.timestamp === 'bigint' && block.timestamp > 0n, 'block');
  for (const pin of [vault,council,token]) {
    const code = await client.getCode({ address: pin.address, blockNumber });
    requireMatch(!!code && code !== '0x' && keccak256(code) === pin.runtimeHash, 'runtime hash');
  }
  if (chainId === 97) {
    await checkTestAsset(client, token.address, blockNumber);
    await checkAssetCode(client,token.address,blockNumber,review.wrapperImplementation!,review.underlying!);
  }
  const v = { address: vault.address, blockNumber, abi };
  const c = { address: council.address, blockNumber, abi };
  for (const [functionName, expected] of [
    ['adapter', vault.address], ['token', token.address], ['council', council.address],
  ] as const) {
    requireMatch(isAddressEqual(await client.readContract({ ...v, functionName }), expected), functionName);
  }
  requireMatch(isAddressEqual(await client.readContract({ ...c, functionName: 'vault' }), vault.address), 'council target');
  for (const [functionName, expected] of [
    ['J', 256], ['CAP', 10n ** 15n], ['FEE_SHIFT', 8], ['pendingLend', 0n],
  ] as const) {
    requireMatch(await client.readContract({ ...v, functionName }) === expected, functionName);
  }
  for (const [i, functionName] of parameters.entries()) {
    requireMatch(await client.readContract({ ...v, functionName }) === times[i], functionName);
  }
  for (const role of ['OPERATOR_ROLE', 'GUARDIAN_ROLE'] as const) {
    const id = await client.readContract({ ...v, functionName: role });
    requireMatch(id === keccak256(stringToHex(role)), 'role identifier');
    requireMatch(await client.readContract({ ...v, functionName: 'hasRole', args: [id, council.address] }) === true, role);
    for (const actor of addresses.filter(a => !isAddressEqual(a,council.address))) {
      requireMatch(await client.readContract({ ...v, functionName: 'hasRole', args: [id, actor] }) === false,
        'unexpected ' + role);
    }
  }
  for (const a of addresses) {
    requireMatch(await client.readContract({ ...v, functionName: 'hasRole', args: [zeroHash, a] }) === false, 'admin');
  }
  for (const [i, address] of members.entries()) {
    const current = await client.readContract({ ...c, functionName: 'members', args: [BigInt(i)] });
    requireMatch(isAddressEqual(current, address), 'signer set');
  }
  requireMatch(await client.readContract({ ...c, functionName: 'rotationDelay' }) === BigInt(rotationDelay)
    && await client.readContract({ ...c, functionName: 'window' }) === BigInt(window), 'approval policy');
  const paused = await client.readContract({ ...v, functionName: 'depositsPaused' });
  if (initialGoalCheck) {
    requireMatch(paused === true, 'deposits must start paused');
    requireMatch(await client.readContract({ ...c, functionName: 'nextId' }) === 0n, 'prior council activity');
    requireMatch(await client.readContract({ ...v, account: review.deployer, functionName: 'goalCount' }) === 0n,
      'goal interface or deployer state');
  }
  const round = await client.readContract({ ...v, functionName: 'currentRound' });
  const [phase, closesAt] = await client.readContract({ ...v, functionName: 'rounds', args: [round] });
  requireMatch(round > 0n && (phase === 1 || phase === 2), 'round');
  const confirmed = await client.getBlock({ blockNumber });
  requireMatch(confirmed.number === blockNumber && confirmed.timestamp === block.timestamp && confirmed.hash === block.hash
    && await client.getChainId() === chainId, 'block or chain changed');
  return { chainId, blockNumber: String(blockNumber), blockHash: block.hash,
    depositsPaused: paused, round: String(round), requestsOpen: phase === 1 && block.timestamp < BigInt(closesAt) };
}

if (import.meta.main) {
  try {
    const review: Review = JSON.parse(readFileSync(new URL('./reviewed-vault.json', import.meta.url), 'utf8'));
    requireMatch(review.chainId === 97, 'testnet only');
    const client = createPublicClient({
      chain: bscTestnet, ccipRead: false,
      transport: http('https://data-seed-prebsc-1-s1.bnbchain.org:8545', {
        timeout: 12000, retryCount: 0, fetchOptions: { redirect: 'error', credentials: 'omit' },
      }),
    });
    console.log(JSON.stringify(await verifyVault(client, review, true)));
  } catch (error) {
    const reason = error instanceof Error && error.message.startsWith('Unverified vault:')
      ? error.message : 'Reviewed deployment record or confirmed RPC evidence unavailable';
    console.error(reason);
    process.exitCode = 1;
  }
}
