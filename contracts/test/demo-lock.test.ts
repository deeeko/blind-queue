import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { network } from 'hardhat';
import { keccak256, parseAbi } from 'viem';

// The local page that lets a demo saver open one lock to everybody: the real contracts, a real browser, no public network.
const { createDemo } = await import(new URL('../ops/demo/server.mjs', import.meta.url).href);
const ACL = '0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D', usd = (n: number) => BigInt(n) * 1_000_000n, DAY = 86400;
const list = parseAbi(['function allowForDecryption(bytes32[] handles)', 'function isAllowedForDecryption(bytes32) view returns (bool)']);
let browser: any, folder: string;
before(async () => {
  folder = mkdtempSync(join(tmpdir(), 'blintra-demo-'));
  const { chromium } = await import(pathToFileURL(resolve('../web/node_modules/playwright-core/index.mjs')).href);
  browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => { await browser?.close(); rmSync(folder, { recursive: true, force: true }); });

test('demo lock page: only the chosen lock becomes public, and only the network decides what is recorded', async () => {
  const connection = await network.create() as any, { viem, fhevm, provider } = connection;
  const [saver, builder, other] = await viem.getWalletClients(), client = await viem.getPublicClient();
  const plain = await viem.deployContract('LocalDollar'), token = await viem.deployContract('LocalWrapper', [plain.address]);
  const vault = await viem.deployContract('OpenHarness', [token.address, [300, 60, 3600, DAY, DAY]], { client: { wallet: builder } });
  const as = (w: any) => ({ account: w.account }), me = saver.account.address.toLowerCase(), goal = (c: string) => '0x' + c.repeat(64) as any;
  async function save(w: any, id: string, n: number) {
    const e = await fhevm.helpers.encryptUint64({ contractAddress: token.address, userAddress: w.account.address, value: usd(n) });
    await token.write.confidentialTransferAndCall([vault.address, e.externalEuint64, e.inputProof, '0x474f414c' + id.slice(2)], as(w));
  }
  for (const w of [saver, other]) {
    await plain.write.mint([w.account.address, usd(100)]);
    await plain.write.approve([token.address, usd(100)], as(w));
    await token.write.wrap([w.account.address, usd(100)], as(w));
  }
  const target = { vault: vault.address, runtimeHash: keccak256(await client.getCode({ address: vault.address })), list: ACL, own: [builder.account.address] };
  const file = join(folder, 'demo-lock.json'), record = () => JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(file, 'null\n');
  const site = createDemo({ client, target, recordFile: file }), home = await site.start(0);
  const ask = async (who: string, headers: Record<string, string> = { origin: home.slice(0, -1) }) => {
    const answer = await fetch(home + 'saver/' + who, { method: 'POST', headers });
    return { status: answer.status, ...await answer.json() };
  };
  const lock = async (id: string, days: number) => vault.write.lockGoal([id, await vault.read.goalBalance([id], as(saver)), days], as(saver));

  // Every reason to wait, in the order a person meets them.
  assert.match((await ask(builder.account.address.toLowerCase())).reason, /created the vault/);
  assert.match((await ask(me)).reason, /No lock of more than 30 days/);
  await save(saver, goal('a'), 25);
  await save(saver, goal('c'), 5);
  await lock(goal('c'), 1);
  assert.match((await ask(me)).reason, /No lock of more than 30 days/, 'A short lock is never the one that is shown');
  await lock(goal('a'), 365);
  assert.match((await ask(me)).reason, /second goal/);
  await save(saver, goal('b'), 40);
  assert.equal((await ask(me)).ready, true);
  // Another website cannot make this page write anything.
  for (const headers of [{}, { origin: 'https://blintra.vercel.app' }, { origin: home.slice(0, -1), 'sec-fetch-site': 'cross-site' }] as any[])
    assert.equal((await ask(me, headers)).status, 403);
  assert.equal(record(), null, 'Nothing is recorded before the network says that the amount is public');

  const sent: any[] = [], errors: string[] = [], world = { account: other.account.address.toLowerCase(), next: me, refuse: true };
  const page = await (await browser.newContext({ viewport: { width: 390, height: 900 } })).newPage();
  page.on('pageerror', (e: Error) => errors.push(e.message));
  await page.exposeFunction('walletCall', async (method: string, params: any[]) => {
    if (method === 'eth_chainId') return { result: '0x61' };
    if (method === 'eth_accounts' || method === 'eth_requestAccounts') return { result: [world.account] };
    if (method === 'wallet_requestPermissions') { world.account = world.next; return { result: [] }; }
    assert.equal(method, 'eth_sendTransaction', 'The page may ask the wallet for nothing else');
    if (world.refuse) return { error: { code: 4001, message: 'declined' } };
    sent.push(params[0]);
    return { result: await provider.request({ method, params }) };
  });
  await page.addInitScript(() => { (window as any).ethereum = { async request({ method, params }: any) {
    const { result, error } = await (window as any).walletCall(method, params);
    if (error) throw Object.assign(Error(error.message), error);
    return result;
  } }; });
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click(), says = (text: string | RegExp) => page.getByText(text).first().waitFor({ timeout: 15000 });
  await page.goto(home);
  // The wrong account is not a dead end: back to the list, or another account of the same wallet.
  await click('Browser wallet');
  await says('Not ready yet');
  await click('Choose another wallet');
  await click('Browser wallet');
  await says('Not ready yet');
  await click('Use another account');
  await says('Check before you approve');
  if (process.env.JOURNEY_SHOTS) await page.screenshot({ path: join(process.env.JOURNEY_SHOTS, '43-demo-owner.png'), fullPage: true });
  await click('Make this one amount public');
  await says('Tick the box first.');
  await page.getByRole('checkbox').check();
  await click('Make this one amount public');
  await says('You cancelled in your wallet. Nothing was sent.');
  // The wallet moved to another account after the page was drawn.
  world.refuse = false; world.account = other.account.address.toLowerCase();
  await click('Make this one amount public');
  await says(/Your wallet changed|No lock of more than 30 days/);
  assert.equal(sent.length, 0);
  world.account = me;
  await click('Look again');
  await says('Check before you approve');
  await page.getByRole('checkbox').check();
  await click('Make this one amount public');
  await says('Everybody can now read the amount in the lock');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to.toLowerCase(), ACL.toLowerCase());

  const [amount, until] = await vault.read.goalTerms([me, goal('a')]), open = (h: string) => client.readContract({ address: ACL, abi: list, functionName: 'isAllowedForDecryption', args: [h as any] });
  assert.deepEqual(record(), { chainId: 97, vault: vault.address, saver: me, lock: goal('a'), amount, until: Number(until), closed: goal('b'), saved: null });
  assert.equal(await open(amount), true);
  assert.equal(await open(await vault.read.goalBalance([goal('b')], as(saver))), false, 'The second goal stays closed');
  assert.equal(await open((await vault.read.goalTerms([me, goal('c')]))[0]), false, 'The short lock stays closed');
  assert.equal((await fhevm.helpers.decryptPublicUint64WithSignatures({ euint64: amount })).clearValue, usd(25));
  // A date that was added by hand survives another look, and another wallet cannot replace the record.
  writeFileSync(file, JSON.stringify({ ...record(), saved: { value: '25000000', on: '2027-01-08' } }));
  assert.equal((await ask(me)).saved, true);
  assert.equal((await ask(other.account.address.toLowerCase())).saved, false);
  // A later lock in the same wallet is never offered, so a second amount cannot become public by mistake.
  await save(saver, goal('d'), 3);
  await lock(goal('d'), 300);
  const again = await ask(me);
  assert.deepEqual([again.saved, again.record.lock], [true, goal('a')]);
  assert.equal(record().saved.on, '2027-01-08');
  // The same without a record: what is public already comes first. Two closed locks are never decided by this page.
  writeFileSync(file, 'null\n');
  assert.equal((await ask(me)).record.lock, goal('a'));
  // A record whose second goal got a lock no longer fits the demo page, so it is not called done.
  await save(saver, goal('e'), 1);
  await lock(goal('b'), 300);
  assert.match((await ask(me)).reason, /recorded second goal was changed/);
  for (const [id, n] of [[goal('1'), 1], [goal('2'), 1], [goal('3'), 1]] as [any, number][]) await save(other, id, n);
  for (const id of [goal('1'), goal('2')]) await vault.write.lockGoal([id, await vault.read.goalBalance([id], as(other)), 300], as(other));
  writeFileSync(file, 'null\n');
  assert.match((await ask(other.account.address.toLowerCase())).reason, /more than one long lock/);
  assert.equal(record(), null);
  assert.deepEqual(errors, []);
  await site.stop();
  await page.close();
  await connection.close();
});
