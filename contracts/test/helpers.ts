import { network } from 'hardhat';
import { zeroAddress } from 'viem';
import { join } from 'node:path';
import { createWalletClient, custom } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { hardhat } from 'viem/chains';

// CI writes fresh measurements outside the reviewed fixtures consumed by the web app.
export function resultPath(name: string) {
  const run = process.env.BLINTRA_RUN;
  if (run === undefined) return join('results', name);
  if (!/^verify-[a-zA-Z0-9]+$/.test(run)) throw Error('Invalid verification directory');
  return join('cache', run, name);
}

export const J = 256n;
export const T = { round: 3600, cooling: 1800, stuck: 7200, ttl: 14400, lend: 1200 };
export const usd = (n: number) => BigInt(Math.round(n * 1e6));

export async function setup(cls = 'QueueHarness') {
  const connection = await network.create();
  const { fhevm, viem } = connection as any;
  const wallets = await viem.getWalletClients();
  const [admin, guardian, operator, ...users] = wallets;
  const pub = await viem.getPublicClient();
  if (await pub.getChainId() !== 31337) throw Error('Local simulation only');
  const clock = await viem.getTestClient();
  // Fresh local chains may inherit the runner start time. Align before creating any deadlines.
  const now = BigInt(Math.ceil(Date.now() / 1000));
  if ((await pub.getBlock()).timestamp < now) await clock.setNextBlockTimestamp({ timestamp: now });
  const token = await viem.deployContract('TestToken');
  const adapter = await viem.deployContract('MockAdapter');
  const times = [T.round, T.cooling, T.stuck, T.ttl, T.lend];
  const q = await viem.deployContract(cls, cls === 'OpenHarness' ? [token.address, times] : (cls === 'GoalHarness' || cls === 'GoalVault' || cls === 'SavingsVault' || cls === 'ReserveHarness') ? [
    token.address, users.slice(2, 11).map((w: { account: { address: string } }) => w.account.address), times, T.round, T.cooling,
  ] : [
    token.address, adapter.address, admin.account.address, guardian.account.address, operator.account.address,
    times,
  ]);
  const db = fhevm.cleartextDb;
  const zero = '0x' + '0'.repeat(64);
  const read = async (h: string) => (h === zero ? 0n : BigInt(await db.readUint64({ euint64: h })));
  const enc = async (to: string, who: any, value: bigint) => {
    const r = await fhevm.helpers.encryptUint64({ value, contractAddress: to, userAddress: who.account.address });
    return [r.externalEuint64, r.inputProof] as const;
  };
  const log: Record<string, { gas: number; hcu: number; depth: number }[]> = {};
  const done = async (name: string, hash: string) => {
    const rc = await pub.waitForTransactionReceipt({ hash });
    const c = await fhevm.computeTransactionHCU(hash);
    (log[name] ??= []).push({ gas: Number(rc.gasUsed), hcu: c.globalHCU, depth: c.maxHCUDepth });
    return rc;
  };
  const as = (w: any) => ({ account: w.account });
  const api = {
    deposit: async (w: any, amt: bigint, mint = true) => {
      if (mint) await token.write.mint([w.account.address, amt]);
      const [h, p] = await enc(token.address, w, amt);
      return done('deposit', await token.write.confidentialTransferAndCall([q.address, h, p, '0x'], as(w)));
    },
    request: async (w: any, amt: bigint) => {
      const [h, p] = await enc(q.address, w, amt);
      return done('request', await q.write.request([h, p], as(w)));
    },
    close: async () => done('close', await q.write.close()),
    compute: async () => done('compute', await q.write.compute()),
    settle: async (id: bigint, w: any) => done('settle', await q.write.settle([id, w.account.address])),
    withdraw: async (w: any) => done('withdraw', await q.write.withdraw(as(w))),
    freeze: async (addrs: string[]) => {
      const values = [0, 1, 2].map((i) => ({ type: 'address', value: addrs[i] ?? zeroAddress }));
      const r = await fhevm.client.encryptValues({ values, contractAddress: q.address, userAddress: guardian.account.address });
      const hs = [...r.encryptedValues];
      return done('setFreezeList', await q.write.setFreezeList([hs, r.inputProof], as(guardian)));
    },
    health: async () => {
      await done('checkHealth', await q.write.checkHealth());
      const ev = (await q.getEvents.HealthCheck())[0].args;
      return [await fhevm.helpers.decryptPublicBool({ ebool: ev.tokensHeld }), await fhevm.helpers.decryptPublicBool({ ebool: ev.claimsBacked })];
    },
    lend: async (amt: bigint) => {
      await q.write.proposeLend([amt], as(operator));
      await skip(T.lend);
      return done('executeLend', await q.write.executeLend(as(operator)));
    },
    repay: async (amt: bigint) => done('repay', await adapter.write.repay([token.address, q.address, amt])),
  };
  const skip = async (s: number) => { await clock.increaseTime({ seconds: s }); await clock.mine({ blocks: 1 }); };
  const ledgers = async () => {
    const [c, e, l, r] = await q.read.ledgers();
    return { cash: await read(c), escrow: await read(e), lent: await read(l), room: await read(r) };
  };
  const bal = async (w: any) => read(await q.read.balanceOf([w.account.address]));
  const owed = async (w: any) => read(await q.read.owedTo([w.account.address]));
  const wallet = async (a: string) => read(await token.read.confidentialBalanceOf([a]));
  const share = async (id: bigint) => BigInt(await db.readUint16({ euint16: (await q.read.rounds([id]))[6] }));
  const round = async (id: bigint) => { await skip(T.round); await api.close(); await api.compute(); void id; };
  return { fhevm, viem, pub, clock, db, token, adapter, q, admin, guardian, operator, users, ...api, skip, ledgers, bal, owed, wallet, share, round, enc, log, as, read, done };
}

/** Opens values with the key of a proof link, through the same calls of Zama's toolkit that the app makes. */
export async function openWithKey({ fhevm, pub }: any, key: `0x${string}`, contract: string, handles: readonly string[]) {
  const reader = privateKeyToAccount(key), chain = { ...hardhat, id: await pub.getChainId() };
  const signer = createWalletClient({ account: reader.address, chain, transport: custom({ async request({ method, params }: any) {
    if (method !== 'eth_signTypedData_v4') throw Error('Not allowed: ' + method);
    return reader.signTypedData(JSON.parse(params[1]));
  } }) });
  const client = fhevm.client, transportKeyPair = await client.generateTransportKeyPair();
  const signedPermit = await client.signLegacyDecryptionPermit({ contractAddresses: [contract], 
    // The earlier of both clocks, as in the app. Two days, because the tests move the local clock up to one day ahead.
    startTimestamp: Math.min(Number((await pub.getBlock()).timestamp), Math.floor(Date.now() / 1000)) - 60, durationSeconds: 2 * 86400, signerAddress: reader.address, signer, transportKeyPair });
  const clear = await client.decryptValuesFromPairs({ transportKeyPair, signedPermit, pairs: handles.map(encryptedValue => ({ encryptedValue, contractAddress: contract })) });
  return clear.map((v: any) => BigInt(v.value)) as bigint[];
}
