import { readFileSync } from 'node:fs';
import { keccak256, type Address, type Hex } from 'viem';
import { planVault } from './plan-vault.js';

const token = '0xbD875FBC6048461f703691793049Da082CeF9e78';
// These protocol contracts cannot act as independent council operators.
const infrastructure = new Set([
  token,
  '0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc', // underlying
  '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36', // ACL
  '0xDd378841F0125656b97818d9d371e1027Df4c424', // input verifier
  '0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB', // KMS verifier
  '0xC320dd3d4e15D8E4c20dff42fE09Aa936A88b3ED', // protocol configuration
  '0x7bDfa66E82659de3e47C6bc69E97B82f7142441E', // HCU limit
].map(address => address.toLowerCase()));
export const reservedAddress = (address: string) => infrastructure.has(address.toLowerCase());
const roles = ['administration', 'deposits', 'guardians'] as const;
const timers = ['roundSeconds', 'coolingSeconds', 'recoverySeconds', 'freezeSeconds',
  'lendDelaySeconds', 'rotationDelaySeconds', 'windowSeconds'] as const;

export function template() {
  return { chainId: 97, deployer: null, nonce: null, token, tokenRuntimeHash: null,
    creationHash: null, administration: [null,null,null], deposits: [null,null,null],
    guardians: [null,null,null], ...Object.fromEntries(timers.map(key => [key, null])) };
}

export function prepare(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected review object');
  const data = input as Record<string, unknown>;
  const keys = Object.keys(template());
  if (Object.keys(data).some(key => !keys.includes(key))) throw Error('Unexpected review field');
  const missing = keys.filter(key => data[key] == null);
  if (missing.length) throw Error('Missing: ' + missing.join(', '));
  if (data.chainId !== 97 || data.token !== token) throw Error('Wrong network or wrapper');
  if (typeof data.nonce !== 'string' || !/^(0|[1-9][0-9]{0,19})$/.test(data.nonce))
    throw Error('Expected decimal nonce string');
  const members = roles.flatMap(role => {
    const group = data[role];
    if (!Array.isArray(group) || group.length !== 3 || group.some(a => typeof a !== 'string'))
      throw Error('Expected three public addresses for ' + role);
    return group as Address[];
  });
  if (typeof data.deployer !== 'string') throw Error('Invalid deployer');
  if ([data.deployer, ...members].some(reservedAddress))
    throw Error('Protocol infrastructure cannot control the vault');
  for (const key of ['tokenRuntimeHash', 'creationHash']) {
    if (typeof data[key] !== 'string' || !/^0x[0-9a-f]{64}$/.test(data[key])) throw Error('Invalid ' + key);
  }
  const seconds = timers.map(key => {
    const n = data[key];
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n <= 0 || n >= 2 ** 48)
      throw Error('Invalid ' + key);
    return n;
  });
  const plan = planVault({ chainId: 97, variant: 'TestnetGoalVault',
    token: { address: token, runtimeHash: data.tokenRuntimeHash as Hex },
    creationHash: data.creationHash as Hex, deployer: data.deployer as Address,
    nonce: BigInt(data.nonce), members, times: seconds.slice(0,5),
    rotationDelay: seconds[5], window: seconds[6] });
  return { status: 'Offline prediction only', plan, activationEnabled: false };
}

if (import.meta.main) {
  try {
    const option = process.argv[2];
    if (option === '--template') console.log(JSON.stringify(template(), null, 2));
    else if (option === '--check') console.log(JSON.stringify(prepare(JSON.parse(readFileSync(0, 'utf8'))), null, 2));
    else {
      const artifact = JSON.parse(readFileSync(new URL(
        '../artifacts/contracts/TestnetGoalVault.sol/TestnetGoalVault.json', import.meta.url), 'utf8'));
      console.log(JSON.stringify({ candidateCreationHash: keccak256(artifact.bytecode),
        status: 'Awaiting independent review', activationEnabled: false }));
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Invalid review JSON' :
      error instanceof Error ? error.message : 'Review failed');
    process.exitCode = 1;
  }
}
