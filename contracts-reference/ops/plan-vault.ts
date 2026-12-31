// Offline review only. No transport, wallet or transaction submission.
import { readFileSync } from 'node:fs';
import { encodeDeployData, getContractAddress, isAddress, keccak256, zeroAddress,
  type Address, type Hex } from 'viem';
import type { Review } from './verify-vault.js';

type Plan = Omit<Review, 'vault' | 'council'> & {
  deployer: Address;
  variant?: 'SavingsVault' | 'GoalVault' | 'TestnetGoalVault';
  nonce: bigint;
  creationHash: Hex;
};

export function planVault(input: Plan) {
  const { chainId, token, members, times, rotationDelay, window, deployer, nonce } = input;
  if (chainId !== 31337 && chainId !== 97) throw Error('Unsupported chain');
  const variant = input.variant === undefined ? 'SavingsVault' : input.variant;
  if (variant !== 'SavingsVault' && variant !== 'GoalVault' && variant !== 'TestnetGoalVault') throw Error('Unknown vault variant');
  if (variant === 'GoalVault' && chainId !== 31337) throw Error('GoalVault is local only');
  if (variant === 'TestnetGoalVault' && chainId !== 97) throw Error('BSC testnet only');
  if (variant === 'TestnetGoalVault' && [deployer,...members].some(a =>
    a.toLowerCase() === '0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc')) throw Error('Invalid control address');
  if (typeof nonce !== 'bigint' || nonce < 0n || nonce >= (1n << 64n) - 1n) throw Error('Invalid nonce');
  if (chainId === 97 && token.address !== '0xbD875FBC6048461f703691793049Da082CeF9e78')
    throw Error('Unexpected test token');
  if (!/^0x[0-9a-f]{64}$/.test(token.runtimeHash) || BigInt(token.runtimeHash) === 0n)
    throw Error('Missing token runtime pin');
  const addresses = [deployer, token.address, ...members];
  if (members.length !== 9 || addresses.some(a => !isAddress(a) || a === zeroAddress))
    throw Error('Invalid deployment addresses');
  const vault = getContractAddress({ from: deployer, nonce });
  // SavingsVault creates VaultCouncil as its first child.
  const council = getContractAddress({ from: vault, nonce: 1n });
  addresses.push(vault, council);
  if (new Set(addresses.map(a => a.toLowerCase())).size !== addresses.length)
    throw Error('Overlapping deployment addresses');
  if (times.length !== 5 || [...times, rotationDelay, window].some(n =>
    !Number.isSafeInteger(n) || n <= 0 || n >= 2 ** 48)) throw Error('Invalid timers');
  const init = creationData(variant, input.creationHash, token.address, members, times, rotationDelay, window);
  return { variant, chainId, vault, council, deployer, nonce: nonce.toString(), token: { ...token },
    administration: members.slice(0, 3), deposits: members.slice(3, 6), guardians: members.slice(6),
    roundSeconds: times[0], coolingSeconds: times[1], recoverySeconds: times[2],
    freezeSeconds: times[3], lendDelaySeconds: times[4], rotationDelay, window,
    creationHash: input.creationHash, initHash: keccak256(init), submissionEnabled: false };
}

function creationData(variant: string, expected: Hex, token: Address, members: Address[],
  times: number[], rotationDelay: number, window: number) {
  const artifact = JSON.parse(readFileSync(new URL(
    '../artifacts/contracts/' + variant + '.sol/' + variant + '.json', import.meta.url), 'utf8'));
  if (artifact.contractName !== variant || !/^0x([0-9a-f]{2})+$/.test(artifact.bytecode) ||
      keccak256(artifact.bytecode) !== expected) throw Error('Unreviewed creation code');
  return encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode,
    args: [token, members, times, rotationDelay, window] });
}

export function reviewedCreation(plan: ReturnType<typeof planVault>) {
  if (plan.chainId !== 97 || plan.variant !== 'TestnetGoalVault') throw Error('Unexpected plan');
  const data = creationData('TestnetGoalVault', plan.creationHash, plan.token.address,
    [...plan.administration, ...plan.deposits, ...plan.guardians],
    [plan.roundSeconds, plan.coolingSeconds, plan.recoverySeconds, plan.freezeSeconds, plan.lendDelaySeconds],
    plan.rotationDelay, plan.window);
  if (keccak256(data) !== plan.initHash) throw Error('Changed constructor');
  return data;
}
