import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { network } from 'hardhat';
import { keccak256 } from 'viem';

// The local page that creates the proof contract: the real contracts, a real browser, no public network.
const load = (file: string): Promise<any> => import(new URL('../ops/proof/' + file, import.meta.url).href);
const { createProofSite } = await load('server.mjs'), { proofBuild } = await load('proof.mjs');
let browser: any, folder: string;
before(async () => {
  folder = mkdtempSync(join(tmpdir(), 'blintra-proof-'));
  const { chromium } = await import(pathToFileURL(resolve('../web/node_modules/playwright-core/index.mjs')).href);
  browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => { await browser?.close(); rmSync(folder, { recursive: true, force: true }); });

test('proof page: one press creates the contract, and only its exact code is recorded', async () => {
  const connection = await network.create() as any, { viem, provider } = connection;
  const [owner] = await viem.getWalletClients(), client = await viem.getPublicClient(), me = owner.account.address.toLowerCase();
  const plain = await viem.deployContract('LocalDollar'), token = await viem.deployContract('LocalWrapper', [plain.address]);
  const vault = await viem.deployContract('OpenHarness', [token.address, [300, 60, 3600, 86400, 86400]]);
  const build = proofBuild(vault.address), file = join(folder, 'lock-proof.json'), record = () => JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(file, 'null\n');
  const world = { refuse: true, hold: true, account: me, sent: [] as any[], errors: [] as string[] };
  const call = (method: string, params: any[] = []) => method === 'eth_chainId' ? '0x61' : provider.request({ method, params });
  const read = async (method: string, params: any[]) => world.hold && method === 'eth_getTransactionReceipt' ? null : call(method, params);
  const site = createProofSite({ read, build, recordFile: file }), home = await site.start(0);
  const ask = async (hash: string, headers: Record<string, string> = { origin: home.slice(0, -1) }) => {
    const answer = await fetch(home + 'made/' + hash, { method: 'POST', headers });
    return { status: answer.status, ...await answer.json() };
  };
  const page = await (await browser.newContext({ viewport: { width: 390, height: 900 } })).newPage();
  page.on('pageerror', (e: Error) => world.errors.push(e.message));
  await page.exposeFunction('walletCall', async (method: string, params: any[]) => {
    if (method === 'eth_accounts' || method === 'eth_requestAccounts') return { result: [world.account] };
    if (method !== 'eth_sendTransaction') return { result: await call(method, params) };
    if (world.refuse) return { error: { code: 4001, message: 'declined' } };
    world.sent.push(params[0]);
    return { result: await provider.request({ method, params }) };
  });
  await page.addInitScript(() => { (window as any).ethereum = { async request({ method, params }: any) {
    const { result, error } = await (window as any).walletCall(method, params);
    if (error) throw Object.assign(Error(error.message), error);
    return result;
  } }; });
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click(), says = (text: string | RegExp) => page.getByText(text).first().waitFor({ timeout: 15000 });
  await page.goto(home);
  await click('Browser wallet');
  await says('Check before you approve');
  if (process.env.JOURNEY_SHOTS) await page.screenshot({ path: join(process.env.JOURNEY_SHOTS, '70-proof-owner.png'), fullPage: true });
  await click('Create the contract');
  await says('You cancelled in your wallet. Nothing was sent.');
  assert.equal(record(), null);
  world.refuse = false;
  await click('Create the contract');
  await says('Waiting for the network, then checking the code.');
  // A refresh in the middle goes on with the same transaction instead of offering a second one.
  await page.reload();
  await says('Waiting for the network, then checking the code.');
  assert.equal(await page.getByRole('button', { name: 'Create the contract' }).count(), 0);
  assert.equal(record(), null, 'Nothing is recorded before the network has the answer');
  world.hold = false;
  await says('The contract is on the test network');
  assert.equal(world.sent.length, 1);
  assert.equal(world.sent[0].to, undefined);

  const saved = record(), code = await client.getCode({ address: saved.proof });
  assert.deepEqual([saved.chainId, saved.vault, saved.runtimeHash], [97, vault.address, keccak256(code)]);
  const proof = await viem.getContractAt('LockProof', saved.proof);
  assert.equal((await proof.read.vault()).toLowerCase(), vault.address.toLowerCase());
  // A contract for another vault, other code and an ordinary payment are refused, and a record is never replaced.
  const elsewhere = await viem.deployContract('OpenHarness', [token.address, [300, 60, 3600, 86400, 86400]]);
  const send = (data?: string, to?: string) => provider.request({ method: 'eth_sendTransaction', params: [{ from: me, to, data, value: '0x0' }] });
  assert.match((await ask(await send(proofBuild(elsewhere.address).creation))).reason, /different contract/);
  assert.match((await ask(await send(undefined, me))).reason, /did not create a contract/);
  assert.equal((await ask(await send(build.creation))).state, 'done');
  assert.deepEqual(record(), saved);
  // Another website cannot make this page write anything.
  for (const headers of [{}, { origin: 'https://blintra.vercel.app' }, { origin: home.slice(0, -1), 'sec-fetch-site': 'cross-site' }] as any[])
    assert.equal((await ask('0x' + '1'.repeat(64), headers)).status, 403);
  await page.reload();
  await says('The contract is on the test network');
  assert.deepEqual(world.errors, []);
  await site.stop();
  await page.close();
  await connection.close();
});
