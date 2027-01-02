import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { network } from 'hardhat';
import { decodeFunctionData, keccak256, parseAbi, toFunctionSelector } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { openWithKey } from './helpers.js';

// The published screens, a real browser and the real contracts, on a chain inside this process.
// Only the encryption service is a stand-in. Nothing here reaches a public network.
const web = resolve('../web'), site = resolve('cache/rehearsal' + (process.env.JOURNEY_BUILD ?? ''));
const TOKEN = '0xbD875FBC6048461f703691793049Da082CeF9e78', PLAIN = '0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc';
const RPC = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545/', HOME = 'https://review.invalid';
const net = (n: bigint) => n - n / 256n;
const usd = (n: number) => BigInt(n) * 1_000_000n;
let browser: any;

before(async () => {
  await promisify(execFile)(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'rehearsal',
    '--outDir', site, '--emptyOutDir'], { cwd: web });
  const { chromium } = await import(pathToFileURL(join(web, 'node_modules/playwright-core/index.mjs')).href);
  browser = await chromium.launch({ channel: 'chrome' });
});
after(() => browser?.close());

async function bench() {
  const connection = await network.create() as any;
  const { viem, fhevm, provider } = connection;
  const [saver, helper] = await viem.getWalletClients();
  const pub = await viem.getPublicClient(), clock = await viem.getTestClient();
  const real = BigInt(Math.ceil(Date.now() / 1000));
  if ((await pub.getBlock()).timestamp < real) await clock.setNextBlockTimestamp({ timestamp: real });
  const plain = await viem.deployContract('LocalDollar');
  const token = await viem.deployContract('LocalWrapper', [plain.address]);
  const vault = await viem.deployContract('OpenHarness', [token.address, [300, 60, 3600, 86400, 86400]], { client: { wallet: helper } });
  const owner = saver.account.address.toLowerCase();
  const swap: [string, string][] = [[TOKEN, token.address], [PLAIN, plain.address], ['0x' + '1'.repeat(40), vault.address],
    ['0x' + '2'.repeat(64), keccak256(await pub.getCode({ address: vault.address }))]];
  const world = { chain: '0x61', prompts: [] as string[], refuse: '' as string, lose: false, drop: false, down: false, other: false, mute: false, hush: false, allow: Infinity, data: [] as string[], late: 0, early: 0, who: '', pause: 0, lag: false, behind: false, blind: false, opened: 0, skew: 0n, coins: 0n, fork: false, armed: false, blank: false, forget: false, otherBlock: undefined as undefined | { number: string, hash: string }, swaps: [] as string[], meanwhile: undefined as undefined | (() => Promise<unknown>), asking: undefined as undefined | (() => Promise<unknown>), outside: [] as string[], errors: [] as string[], keys: [] as `0x${string}`[] };
  let mined = false;
  async function answer(method: string, params: any[] = []) {
    if (method === 'eth_chainId') return world.chain;
    if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [world.who || owner];
    return provider.request({ method, params });
  }
  /** The wallet sends a step, and a little later the same step with a higher fee, an empty one that cancels it, or a call to itself that may have carried it out. */
  async function resend(tx: any, kind: string) {
    const price = BigInt(await provider.request({ method: 'eth_gasPrice' }) as string) * 2n, hex = (n: bigint) => '0x' + n.toString(16);
    const nonce = await provider.request({ method: 'eth_getTransactionCount', params: [owner, 'latest'] });
    await provider.request({ method: 'evm_setAutomine', params: [false] });
    const first = await provider.request({ method: 'eth_sendTransaction', params: [{ ...tx, nonce, gasPrice: hex(price) }] });
    setTimeout(async () => {
      await provider.request({ method: 'eth_sendTransaction', params: [{ ...(kind === 'faster' ? tx : { from: owner, to: owner, value: '0x0', ...(kind === 'batch' && { data: '0x01' }) }), nonce, gasPrice: hex(price * 2n) }] });
      await provider.request({ method: 'evm_mine' });
      await provider.request({ method: 'evm_setAutomine', params: [true] });
    }, 3000);
    return first;
  }
  /** The local chain only makes a block for a step, so its clock stands still while a page is looked at. The public one never does. */
  let turn: Promise<unknown> = Promise.resolve();
  // One after the other: a page opens several values at once, and the chain refuses a clock that is set to the same second twice.
  const today = () => turn = turn.catch(() => {}).then(async () => {
    const now = BigInt(Math.floor(Date.now() / 1000));
    if ((await pub.getBlock()).timestamp + 3n < now) { await clock.setNextBlockTimestamp({ timestamp: now }); await clock.mine({ blocks: 1 }); }
  });
  const failure = (e: any) => ({ code: e?.code ?? -32000, message: String(e?.message ?? 'failed'), data: typeof e?.data === 'string' ? e.data : e?.data?.data });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e: Error) => world.errors.push(e.message));
  await context.route('**/*', async (route: any) => {
    const url = route.request().url();
    if (url.startsWith(HOME)) {
      const { pathname } = new URL(url);
      const file = join(site, pathname.startsWith('/assets/') ? pathname : 'index.html');
      if (!file.endsWith('.js')) return route.fulfill({ path: file });
      let body = readFileSync(file, 'utf8');
      for (const [from, to] of swap) body = body.replaceAll(from, to);
      return route.fulfill({ body, contentType: 'text/javascript' });
    }
    if (url !== RPC) { world.outside.push(url); return route.abort(); }
    if (world.down) return route.abort();
    const sent = route.request().postDataJSON();
    const one = async ({ id, method, params }: any) => {
      if (world.hush && method === 'eth_getTransactionReceipt') return { jsonrpc: '2.0', id, result: null };
      // The first answer about a transaction that was sent again comes from a node that does not have it yet.
      if (world.blank && method === 'eth_getTransactionReceipt') {
        const found = await answer(method, params);
        if (found) world.blank = false;
        return { jsonrpc: '2.0', id, result: null };
      }
      if (world.blind && method === 'eth_call' && params[0].data.startsWith(toFunctionSelector('goalTerms(address,bytes32)')))
        return { jsonrpc: '2.0', id, error: { code: -32000, message: 'missing trie node' } };
      // A node that has not heard of the newest block yet, asked once.
      if (world.behind && method === 'eth_getBlockByNumber' && params[0] === 'latest' && mined) {
        mined = false;
        const top = BigInt(await answer('eth_blockNumber') as string);
        return { jsonrpc: '2.0', id, result: await answer(method, ['0x' + (top - 1n).toString(16), params[1]]) };
      }
      // Public nodes keep the balances of old blocks for about a minute only.
      if (world.forget && /^(eth_call|eth_getTransactionCount)$/.test(method) && /^0x/.test(params[1]) && BigInt(params[1]) + 2n < BigInt(await answer('eth_blockNumber') as string))
        return { jsonrpc: '2.0', id, error: { code: -32000, message: 'missing trie node' } };
      if (world.other && method === 'eth_getCode') return { jsonrpc: '2.0', id, result: await answer(method, params) + '00' };
      // The public balance in the newest block, one unit off.
      if (world.coins && method === 'eth_call' && /^0x/.test(params[1]) && params[0].to.toLowerCase() === plain.address.toLowerCase() &&
        params[0].data.startsWith(toFunctionSelector('balanceOf(address)')) && BigInt(params[1]) === BigInt(await answer('eth_blockNumber') as string))
        return { jsonrpc: '2.0', id, result: '0x' + (BigInt(await answer(method, params) as string) + world.coins).toString(16).padStart(64, '0') };
      // Right after the chain calls a block final, that block turns out to be another one, and it stays the other one.
      if (world.fork && method === 'eth_getBlockByNumber') {
        if (params[0] === 'finalized') world.armed = true;
        else if (world.armed && /^0x/.test(params[0])) {
          world.fork = world.armed = false;
          world.otherBlock = { number: params[0], hash: '0x' + 'ff'.repeat(32) };
        }
      }
      if (world.otherBlock && (method === 'eth_getBlockByNumber' || method === 'eth_getTransactionReceipt')) {
        const found = await answer(method, params) as any;
        if (found?.number === world.otherBlock.number) found.hash = world.otherBlock.hash;
        if (found?.blockNumber === world.otherBlock.number) found.blockHash = world.otherBlock.hash;
        return { jsonrpc: '2.0', id, result: found };
      }
      // A node that is a few blocks behind: it does not have the permission from the step before yet.
      if (world.early && method === 'eth_estimateGas' && params[0].data.startsWith('0x342edf7b')) {
        world.early--;
        return { jsonrpc: '2.0', id, error: { code: 3, message: 'execution reverted', data: toFunctionSelector('PermissionFirst()') } };
      }
      // A node that is a few blocks behind: it knows nothing yet about a conversion that has just started.
      if (world.lag && method === 'eth_call' && params[1] === 'latest' && params[0].data.startsWith(toFunctionSelector('unwrapRequester(bytes32)')))
        return { jsonrpc: '2.0', id, result: '0x' + '0'.repeat(64) };
      try { return { jsonrpc: '2.0', id, result: await answer(method, params) }; } catch (e) { return { jsonrpc: '2.0', id, error: failure(e) }; }
    };
    return route.fulfill({ json: Array.isArray(sent) ? await Promise.all(sent.map(one)) : await one(sent) });
  });
  await context.exposeFunction('walletCall', async (method: string, params: any[]) => {
    const prompt = /^(eth_sendTransaction|eth_signTypedData)/.test(method);
    if (prompt) world.prompts.push(method);
    if (method === 'eth_sendTransaction') world.data.push(params[0].data);
    // Something the saver does while the wallet is still asking.
    if (prompt && world.asking) { const asking = world.asking; world.asking = undefined; await asking(); }
    if (prompt && (world.refuse && method.startsWith(world.refuse) || method === 'eth_sendTransaction' && world.allow-- <= 0)) return { error: { code: 4001, message: 'declined' } };
    try {
      if (method.startsWith('eth_signTypedData')) return { result: '0x' + '11'.repeat(65) };
      if (world.drop && method === 'eth_sendTransaction') return { error: { code: -32603, message: 'connection lost' } };
      const swap = method === 'eth_sendTransaction' && world.swaps.shift();
      // Passed on through somebody else's contract, which succeeds although the step inside it did nothing.
      if (swap === 'hollow') return { result: await helper.sendTransaction({ to: owner, value: 0n }) };
      // The saver raised the limit in the wallet.
      if (swap === 'more') return { result: await answer(method, [{ ...params[0], data: params[0].data.slice(0, 74) + 'f'.repeat(64) }]) };
      if (swap) return { result: await resend(params[0], swap) };
      const result = await answer(method, params);
      if (method === 'eth_sendTransaction') mined = true;
      return world.lose && method === 'eth_sendTransaction' ? { error: { code: -32603, message: 'connection lost' } } : { result };
    } catch (e) { return { error: failure(e) }; }
  });
  await context.exposeFunction('rehearse', async (name: string, a: string[]) => {
    if (name === 'encrypt') {
      if (world.mute) throw Error('service unavailable');
      const meanwhile = world.meanwhile;
      world.meanwhile = undefined;
      await meanwhile?.();
      const r = await fhevm.helpers.encryptUint64({ contractAddress: a[0], userAddress: a[1], value: BigInt(a[2]) });
      return [r.externalEuint64, r.inputProof];
    }
    if (name === 'reveal' && world.late-- > 0) throw Error('not ready yet');
    if (name === 'reveal') { world.opened++; await today(); if (world.pause) await new Promise(done => setTimeout(done, world.pause)); }
    // Somebody who opens a link has no wallet, only the key in it.
    const key = name === 'reveal' && world.keys.find(k => privateKeyToAccount(k).address === a[1]);
    if (key) return String((await openWithKey({ fhevm, pub }, key, a[0], [a[2]]))[0]);
    if (name === 'reveal') return String(await fhevm.helpers.decryptUint64({ euint64: a[2], contractAddress: a[0], userAddress: a[1] }) + world.skew);
    const r = await fhevm.helpers.decryptPublicUint64WithSignatures({ euint64: a[0] });
    return { value: String(r.clearValue), proof: r.checkSignaturesArgs.decryptionProof };
  });
  await context.addInitScript(() => {
    const ears = new Set<[string, () => void]>();
    (window as any).fire = (event: string) => { for (const [name, hear] of [...ears]) if (name === event) hear(); };
    (window as any).ethereum = { on(name: string, hear: () => void) { ears.add([name, hear]); }, removeListener(name: string, hear: () => void) { for (const ear of ears) if (ear[0] === name && ear[1] === hear) ears.delete(ear); }, async request({ method, params }: any) {
      const { result, error } = await (window as any).walletCall(method, params);
      if (error) throw Object.assign(Error(error.message), error);
      return result;
    } };
  });
  const click = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first().click();
  const says = (text: string | RegExp) => page.getByText(text).first().waitFor({ timeout: 20000 });
  // Opening another page always hides the numbers first.
  const at = async (name: string) => {
    await page.locator('.rail nav').getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: 'Hide my numbers' }).first().waitFor({ state: 'detached' });
  };
  const reveal = async () => {
    await page.getByRole('button', { name: /^(Show|Hide) my numbers$/ }).first().waitFor();
    if (await page.getByRole('button', { name: 'Hide my numbers' }).count()) await click('Hide my numbers');
    await click('Show my numbers');
    await page.getByRole('button', { name: 'Hide my numbers' }).first().waitFor({ timeout: 20000 });
  };
  return { world, page, click, says, at, reveal, viem, vault, token, plain, owner, saver, helper, pub, fhevm, swap,
    async connect(stay = false) {
      // After disconnecting, the wallet window is still open.
      if (!stay) { await page.goto(HOME + '/app'); await page.locator('header').getByRole('button', { name: 'Connect wallet' }).click(); }
      const agree = page.getByRole('checkbox'), wallet = page.getByRole('button', { name: 'Browser wallet', exact: true });
      await agree.or(wallet).first().waitFor();
      if (await agree.count()) { await agree.check(); await click('Agree and continue'); }
      await wallet.first().click();
      await page.getByRole('button', { name: 'Connected', exact: true }).waitFor();
    },
    async goal(name: string, days = 0) {
      await at('Savings');
      await click(/Set a savings goal|\+ Add goal/);
      await page.locator('#purpose').fill(name);
      await page.locator('#target').fill('400');
      await page.locator('#pace').fill('50');
      if (days) { await click('Locked'); await page.getByLabel('Days to lock').fill(String(days)); await page.getByRole('checkbox').check(); }
      await click('Create goal');
      await page.locator('.goal-stats').waitFor();
    },
    /** A look at another tab and back. */
    async away() {
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
        delete (document as any).hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
    },
    /** The conversion notes, opened with the key this browser keeps for its own page. */
    async noted() {
      const text = await page.evaluate(`(async () => {
        const db = await new Promise((done, fail) => { const ask = indexedDB.open('blintra-conversions', 1); ask.onupgradeneeded = () => ask.result.createObjectStore('notes'); ask.onsuccess = () => done(ask.result); ask.onerror = fail; });
        const row = await new Promise(done => { const ask = db.transaction('notes').objectStore('notes').get('all'); ask.onsuccess = () => done(ask.result); });
        db.close();
        if (!row) return '{}';
        const label = new TextEncoder().encode('blintra:97:blintra-conversions:v1');
        return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: row.iv, additionalData: label }, row.key, row.data));
      })()`) as string;
      const book = JSON.parse(text);
      return { waiting: book['blintra.conversions'] ?? [], sent: book['blintra.conversions.sent'] ?? [] };
    },
    /** The private wallet balance, opened the way only its owner can. */
    async own() {
      await today();
      const handle = await token.read.confidentialBalanceOf([owner]);
      return BigInt(handle) ? await fhevm.helpers.decryptUint64({ euint64: handle, contractAddress: token.address, userAddress: owner }) : 0n;
    },
    async code(bytecode: string) { await clock.setCode({ address: saver.account.address, bytecode: bytecode as any }); },
    async automine(on: boolean) { await provider.request({ method: 'evm_setAutomine', params: [on] }); },
    async gas(value: bigint) { await clock.setBalance({ address: saver.account.address, value }); },
    async skip(seconds: number) { await clock.increaseTime({ seconds }); await clock.mine({ blocks: 1 }); },
    /** The next look at the network finds the open round with this many seconds left. */
    async left(seconds: number) {
      const round = await vault.read.rounds([await vault.read.currentRound()]);
      await clock.setNextBlockTimestamp({ timestamp: BigInt(round[1] - seconds) });
      await clock.mine({ blocks: 1 });
    },
    async held(index = 0n) {
      const [id, flexible, locked, unlockAt] = await vault.read.goalAt([index], { account: saver.account });
      const open = async (h: string) => {
        if (!BigInt(h)) return 0n;
        await today();
        return await fhevm.helpers.decryptUint64({ euint64: h, contractAddress: vault.address, userAddress: owner });
      };
      return { id, flexible: await open(flexible), locked: await open(locked), unlockAt };
    },
    async picture(name: string) {
      const folder = process.env.JOURNEY_SHOTS;
      if (!folder) return;
      mkdirSync(folder, { recursive: true });
      for (const width of [1280, 360]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({ path: join(folder, name + '-' + width + '.png'), fullPage: true });
      }
      await page.setViewportSize({ width: 1280, height: 900 });
    },
    async fits() {
      for (const width of [320, 360, 430, 768, 1024, 1920, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const out = await page.evaluate(() => [...(document.documentElement.scrollWidth > innerWidth ? ['the page'] : []),
          ...[...document.querySelectorAll('main button, main a, main input, main select, main p, main strong')].filter(e => {
            const box = e.getBoundingClientRect();
            return box.width > 0 && (box.right > innerWidth + 1 || box.left < -1);
          }).map(e => (e as HTMLElement).innerText || e.tagName)]);
        assert.deepEqual(out, [], 'Too wide at ' + width);
      }
    },
    async end() {
      assert.deepEqual(world.errors, []);
      assert.deepEqual(world.outside, [], 'The page contacted something unexpected');
      await context.close();
      await connection.close();
    } };
}

test('live screens: get test money, deposit, withdraw through a round and convert it back', async () => {
  const s = await bench();
  const { page, click, says, at, reveal, world, plain, owner } = s;
  await s.connect();
  assert.equal(world.prompts.length, 0, 'connecting signs and sends nothing');
  await s.goal('Laptop');
  await at('Deposit');
  await reveal();
  assert.equal(world.prompts.length, 0, 'an empty account has nothing to decrypt');
  await s.picture('1-empty');
  await click('Get 1,000 test USDCMock');
  await says('1,000 USDCMock added.');
  await page.locator('#amount').fill('250.5');
  // Making money private is public, so the screen offers a round amount and says where the rest goes.
  const choice = page.getByRole('group', { name: 'What others will see' });
  assert.ok(await choice.getByRole('radio', { name: /^500\.00 USDCMock/ }).isChecked());
  await choice.getByText('The other 249.50 stays yours, private in your wallet.').waitFor();
  await choice.getByRole('radio', { name: /^250\.50 USDCMock, the exact amount/ }).waitFor();
  await s.picture('2-deposit');
  await s.fits();
  // Nothing has been read yet. On a device with a wrong clock this page could not open what it saved, so it stops before anything is sent.
  await page.evaluate(() => { const right = Date.now; (window as any).right = right; Date.now = () => right() - 30 * 3600_000; });
  await page.locator('form button[type=submit]').click();
  await says('The date or time of this device looks wrong, so this page may not be able to read private money. Correct it, then try again. Nothing was sent.');
  await page.evaluate(() => { Date.now = (window as any).right; });
  await reveal();
  await page.locator('#amount').fill('250.5');
  await click('Deposit');
  await page.locator('form button[type=submit]').click();
  await says('Deposited. Your private savings went up by exactly the amount you entered.');
  await s.picture('3-deposited');
  await s.fits();
  assert.equal((await s.held()).flexible, 250_500_000n);
  await says('The rest stays private in your wallet for next time.');
  // Hiding the numbers leaves no private amount behind in the result.
  await click('Hide my numbers');
  await says('Deposited. Your private savings went up by exactly the amount you entered.');
  assert.doesNotMatch(await page.locator('main').innerText(), /249\.5|250\.5/);
  // Showing them again keeps the result on the page. Only the person's own choice brings back an empty form.
  await reveal();
  await says('Deposited. Your private savings went up by exactly the amount you entered.');
  assert.equal(await page.locator('#amount').count(), 0, 'no empty form under a finished deposit');
  assert.equal(await plain.read.balanceOf([owner]), usd(500));
  assert.deepEqual(world.prompts, ['eth_sendTransaction', 'eth_sendTransaction', 'eth_sendTransaction', 'eth_sendTransaction', 'eth_signTypedData_v4'],
    'faucet, exact approval, wrap, deposit and one free signature');
  assert.equal(await plain.read.allowance([owner, s.token.address]), 0n, 'no permission is left open');
  // What an outsider can read: every public token movement, and the steps that carry a plain amount. Encrypted steps are
  // left out, because the stand-in for the encryption service writes the number into its proof. The real one does not.
  const moved = async () => (await plain.getEvents.Transfer({}, { fromBlock: 0n })).map((e: any) => e.args.value);
  assert.deepEqual(await moved(), [usd(1000), usd(500)], 'the public sees the faucet and the round amount');
  const told = () => world.data.filter((d: string) => d.length === 138).map((d: string) => BigInt('0x' + d.slice(74)));
  assert.deepEqual(told(), [usd(1000), usd(500), usd(500)], 'faucet, permission and wrap never name the saved amount');
  // The next deposit uses what is already private, so it is one step and shows no amount at all.
  await click('Deposit more');
  await page.locator('#amount').fill('49.5');
  await says('This deposit uses money that is already private, so it shows no amount.');
  assert.equal(await choice.count(), 0);
  await page.locator('form button[type=submit]').click();
  await says('300.00 USDCMock');
  assert.equal((await s.held()).flexible, usd(300));
  assert.deepEqual([(await moved()).length, told().length], [2, 3], 'nothing readable was added');

  await at('Dashboard');
  await reveal();
  await says('300.00');
  await s.picture('4-dashboard');
  await s.fits();
  await at('Withdrawals');
  await reveal();
  await page.locator('#amount').fill('100');
  await page.locator('form button[type=submit]').click();
  await says('Withdraw from Laptop');
  await says('99.609375 USDCMock');
  await s.picture('5-review');
  // The vault adds a second request to the first one. So while anything of this wallet still waits, none is sent.
  const asked = world.data.length;
  await s.automine(false);
  await s.saver.sendTransaction({ to: owner, value: 0n });
  await click('Confirm request');
  await says('Your wallet still has an earlier step waiting on the network. Let it finish, or speed it up in your wallet. Nothing was sent.');
  assert.equal(world.data.length, asked);
  await s.automine(true);
  await s.skip(1);
  await reveal();
  await page.locator('#amount').fill('100');
  await page.locator('form button[type=submit]').click();
  await click('Confirm request');
  await says('Request sent.');
  await says(/Closes in [45]:\d\d/);
  await s.picture('6-waiting');
  await s.fits();
  assert.equal((await s.held()).flexible, usd(200));

  await s.skip(301);
  await reveal();
  await click('Finish round 1');
  await says('Round finished.');
  await says(/Ready in (0:\d\d|1:00)/);
  await s.skip(61);
  await reveal();
  await s.picture('7-ready');
  await click('Collect');
  await says('299.609375 cUSDCMock');
  await says(/its amount is still hidden/);
  await s.picture('8-collected');
  // Money that was collected but not converted is never missing from the dashboard. The big number holds all of it.
  await at('Dashboard');
  await reveal();
  await says('799.609375');
  await says('USDCMock · 500.00 public, 299.609375 private');
  // What is saved stands on its own line, and opens to what is locked and what can be withdrawn.
  assert.equal(await page.locator('.original-dashboard .saved strong').innerText(), '200.00');
  await page.locator('.original-dashboard .saved summary').click();
  assert.match(await page.locator('.original-dashboard .saved').innerText(), /Locked\s+0\.00\s+Available to withdraw\s+200\.00/);
  await s.picture('8b-dashboard-private');
  await s.fits();
  // The link leads straight to the choice, without showing the numbers a second time by hand.
  await click(/^Keep 299\.609375 private or convert it/);
  await page.getByRole('heading', { level: 1, name: 'Withdrawals' }).waitFor();
  await page.getByRole('button', { name: 'Convert to USDCMock' }).waitFor();
  assert.equal(world.prompts.filter((p: string) => p.startsWith('eth_sign')).length, 1, 'one signature covers the whole visit');
  // The page is reloaded before the network answers. The conversion must still be there to finish.
  // Only a part becomes public. Converting everything at once carries a warning.
  const convert = async (amount?: string) => {
    await click('Convert to USDCMock');
    await click(amount ?? 'Use all');
    await page.locator('#convert-hint').getByText(/^Everyone will see/).waitFor();
  };
  await convert();
  await says('Everyone will see 299.609375, which is all your private money.');
  await page.locator('#convert').fill('300');
  await says('You have 299.609375.');
  await page.locator('#convert').fill('299');
  await says('Everyone will see 299.00, which is nearly all your private money.');
  await page.locator('#convert').fill('300');
  assert.ok(await page.getByRole('button', { name: 'Convert this amount' }).isDisabled());
  assert.equal(await page.locator('#amount').count(), 0, 'one form at a time');
  await click('100.00');
  await says('Everyone will see 100.00. The other 199.609375 stays private.');
  await s.picture('8c-convert');
  await s.fits();
  world.hush = true;
  await click('Convert this amount');
  for (let n = 0; (await s.noted()).sent.length !== 1; n++) {
    assert.ok(n < 150, 'the conversion was not noted before the network answered');
    await page.waitForTimeout(100);
  }
  assert.equal((await s.noted()).waiting.length, 0);
  assert.equal((await s.noted()).sent[0].owner, owner);
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), '{}', 'nothing readable is left in the browser');
  await s.connect();
  world.hush = false;
  await at('Withdrawals');
  await reveal();
  await says('A conversion is waiting for its last step.');
  await click('Finish conversion');
  await says('Converted.');
  assert.equal(await plain.read.balanceOf([owner]), usd(600));
  assert.deepEqual(await moved(), [usd(1000), usd(500), usd(100)], 'the public never sees the payout or what was saved');
  await says('199.609375 cUSDCMock');
  assert.deepEqual(await s.noted(), { waiting: [], sent: [] });
  await at('Activity');
  // Every transaction the wallet approved is listed by name, also after reloads and a look at another tab.
  const listed = () => page.locator('.receipt-log li').evaluateAll((rows: any[]) => rows.map(r => r.querySelector('strong').textContent));
  const sent = world.prompts.filter(p => p === 'eth_sendTransaction').length;
  await page.waitForFunction((n: number) => document.querySelectorAll('.receipt-log li').length === n, sent);
  const all = await listed();
  for (const name of ['Get test money', 'Allow USDCMock', 'Make private', 'Deposit', 'Ask to withdraw', 'Finish round', 'Collect', 'Convert to USDCMock', 'Receive USDCMock'])
    assert.ok(all.includes(name), name + ' in ' + all);
  await page.getByLabel('Transaction hash').fill('0x' + 'ab'.repeat(32));
  await click('Check receipt');
  await page.waitForFunction((n: number) => document.querySelectorAll('.receipt-log li').length === n + 1, sent);
  await s.away();
  await page.waitForFunction((n: number) => document.querySelectorAll('.receipt-log li').length === n, sent);
  assert.deepEqual(await listed(), all);
  await s.connect();
  await at('Activity');
  await page.waitForFunction((n: number) => document.querySelectorAll('.receipt-log li').length === n, sent);
  assert.deepEqual(await listed(), all);
  await s.picture('9-activity');
  // What is stored cannot be read without the browser's key, and names neither the wallet nor a step.
  const saved = await page.evaluate(async () => {
    const db: any = await new Promise(done => { const r = indexedDB.open('blintra-activity'); r.onsuccess = () => done(r.result); });
    const rows: any[] = await new Promise(done => { const r = db.transaction('steps').objectStore('steps').getAll(); r.onsuccess = () => done(r.result); });
    db.close();
    return { count: rows.length, extractable: rows[0].key.extractable, size: rows[0].data.byteLength,
      text: new TextDecoder().decode(rows[0].data), local: JSON.stringify(localStorage) };
  });
  assert.deepEqual([saved.count, saved.extractable, saved.size], [1, false, 131072 + 16]);
  // Random bytes contain any two letters by chance, so this looks for the real contents.
  const secrets = await page.locator('.receipt-log a').evaluateAll((links: any[]) => links.map(a => a.title.slice(2, 18)));
  assert.equal(secrets.length, sent);
  // Only the newest five stay in view. The rest fold away and nothing is lost.
  const shownSteps = () => page.locator('.receipt-log li').evaluateAll((rows: any[]) => rows.filter(r => r.checkVisibility()).length);
  assert.ok(sent > 5);
  assert.equal(await shownSteps(), 5);
  await page.getByText((sent - 5) + ' older steps').click();
  assert.equal(await shownSteps(), sent);
  await page.getByText((sent - 5) + ' older steps').click();
  for (const secret of [...secrets, owner.slice(2, 18), '"hash"', 'confidentialTransferAndCall', 'requestGoal', 'success'])
    assert.ok(!saved.text.includes(secret), secret + ' is readable in storage');
  assert.ok(!saved.local.includes(owner.slice(2)));
  // A cleared list stays empty, and an earlier step comes back by name from its hash.
  const old = await page.locator('.receipt-log a').last().getAttribute('title');
  // Clearing works even while the wallet is being checked again, and a late answer cannot undo it.
  await click('Clear history');
  await click('Clear list');
  await says('Nothing here yet.');
  await s.connect();
  await at('Activity');
  await says('Nothing here yet.');
  await page.getByLabel('Transaction hash').fill(old);
  await click('Check receipt');
  await page.locator('.receipt-log li').getByText('Get test money').waitFor();
  await s.end();
});

test('live screens: a brand-new wallet is shown how to get test money', async () => {
  const s = await bench();
  const { page, click, says, at, reveal, world, plain, owner } = s;
  await page.goto(HOME + '/app');
  await says('Set a goal without a wallet, or connect to save free test money with the amount encrypted.');
  await page.goto(HOME + '/deposit');
  await says('New here? After you connect, you can get 1,000 test USDCMock for free.');
  // No fee money and no test money. The first is known without a signature, the second only once numbers are shown.
  await s.gas(0n);
  await s.connect();
  await says('Get your free test money.');
  await says(/^First, tBNB for network fees\. It is free\./);
  // While the fee money is on its way, the sample round opens right where the link promises it.
  await click('Try a sample round first');
  await page.getByText('Sample only · No wallet activity').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Try a sample withdrawal round');
  await at('Dashboard');
  // Asking writes the message and opens BNB Chain's own page. The link carries no address and the new tab cannot reach this one.
  await page.evaluate(() => { (window as any).went = []; window.open = ((...a: any[]) => { (window as any).went.push(a); return null; }) as any; });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: HOME });
  await click('Ask for free tBNB');
  await says('Copied. Paste it into their chat.');
  assert.equal((await page.evaluate(() => navigator.clipboard.readText())).toLowerCase(), 'i would like to get tbnb to my wallet ' + owner);
  assert.deepEqual(await page.evaluate(() => (window as any).went), [['https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/#request-tbnb-via-discord-or-telegram', '_blank', 'noopener,noreferrer']]);
  // A browser that refuses to copy shows the message instead.
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(Error('no')); });
  await click('Ask for free tBNB');
  await says(/^This browser did not allow copying\. Send this message: I would like to get tBNB to my wallet 0x[\da-f]{40} /i);
  assert.equal(await page.getByRole('button', { name: 'Get 1,000 test USDCMock' }).count(), 0);
  await reveal();
  await s.picture('22-new-wallet');
  await s.fits();
  // Pressing it too early explains the fee and sends nothing.
  await click('Get 1,000 test USDCMock');
  await says(/^You need more tBNB for the network fee\./);
  assert.equal(await plain.read.balanceOf([owner]), 0n);
  await s.picture('23-no-fee');
  // Somebody sends fee money. Coming back to the tab is enough to notice it.
  await s.gas(10n ** 16n);
  await s.away();
  await page.getByText(/^First, tBNB for network fees/).waitFor({ state: 'detached' });
  // The next piece of help takes its place at once, before any number is shown.
  await page.getByRole('button', { name: 'Get 1,000 test USDCMock' }).waitFor();
  await reveal();
  // Even with the numbers hidden again, the help goes as soon as the money is there. Otherwise people would press it twice.
  await at('Savings');
  await at('Dashboard');
  await click('Get 1,000 test USDCMock');
  await page.getByText('Get your free test money.').waitFor({ state: 'detached' });
  assert.equal(await plain.read.balanceOf([owner]), usd(1000));
  assert.equal(await page.getByRole('button', { name: 'Get 1,000 test USDCMock' }).count(), 0);
  await reveal();
  await says('Choose a savings target and a weekly or monthly contribution.');
  await s.picture('24-money-added');
  assert.equal(world.prompts.filter((p: string) => p === 'eth_sendTransaction').length, 1);
  // From here on it is a normal wallet. None of the help for a new one comes back: not with hidden numbers,
  // not on another page, not when the fee money runs out, and not after a fresh visit.
  const help = page.getByText(/Get your free test money|First, tBNB|You need USDCMock|If you have no USDCMock|Get 1,000 test USDCMock/);
  const normal = async () => {
    await at('Savings');
    await at('Dashboard');
    await page.getByRole('button', { name: 'Show my numbers' }).waitFor();
    assert.equal(await help.count(), 0);
    await reveal();
    await says('1000.000000');
    assert.equal(await page.locator('.original-dashboard .saved strong').innerText(), '0.00');
    assert.equal(await help.count(), 0);
    await at('Deposit');
    await says('Show your wallet balance to choose an amount.');
    assert.equal(await help.count(), 0);
    await reveal();
    assert.equal(await help.count(), 0);
  };
  await normal();
  await s.gas(10n ** 14n);
  await s.away();
  await normal();
  await says(/^You are low on tBNB for network fees\./);
  await s.connect();
  await page.getByRole('button', { name: 'Show my numbers' }).waitFor();
  await page.waitForTimeout(500);
  await normal();
  // Without fee money a step stops before the wallet opens.
  await s.gas(0n);
  await s.goal('Trip');
  await at('Deposit');
  await reveal();
  const before = world.prompts.filter((p: string) => p === 'eth_sendTransaction').length;
  await page.locator('#amount').fill('5');
  // A contract account could pay in and never read its savings, so it is stopped. An ordinary account with an add-on is not.
  await s.code('0x00');
  await page.locator('form button[type=submit]').click();
  await says(/^This wallet is a smart contract account\..*Nothing was sent\.$/);
  await s.code('0xef0100' + '11'.repeat(20));
  // The numbers are read again after a stop, which empties the field.
  await reveal();
  await page.locator('#amount').fill('5');
  await page.locator('form button[type=submit]').click();
  await says(/^You need more tBNB for the network fee\./);
  await s.code('0x');
  assert.equal(world.prompts.filter((p: string) => p === 'eth_sendTransaction').length, before);
  await s.end();
});

test('live screens: there is never more than one filled button, and it is the next step', async () => {
  const s = await bench();
  const { page, click, says, at, reveal, plain, owner, world } = s;
  const filled = () => page.locator('main button.primary').evaluateAll((all: any[]) => all.filter(b => b.checkVisibility()).map(b => b.textContent.trim()));
  const focused = () => page.evaluate(() => document.activeElement?.textContent);
  const amount = page.locator('#amount'), submit = page.locator('form button[type=submit]');
  await plain.write.mint([owner, usd(500)]);
  await s.connect();
  await says(/^Show your numbers to see your next step\./);
  assert.deepEqual(await filled(), ['Show my numbers']);
  await s.picture('40-hidden');
  await reveal();
  assert.deepEqual(await filled(), ['Set a savings goal']);
  await s.goal('Laptop');
  await at('Deposit');
  await reveal();
  // The button repeats the amount, but never one that cannot be sent.
  assert.equal(await submit.innerText(), 'Deposit');
  await amount.fill('900');
  assert.equal(await submit.innerText(), 'Deposit');
  await amount.fill('300');
  assert.equal(await submit.innerText(), 'Deposit 300.00');
  await says('Only 300.00 goes into your goal.');
  await submit.click();
  // The result takes the place of the form, so nobody pays twice to be sure.
  await page.getByRole('heading', { name: 'Deposited' }).waitFor();
  await page.getByText('Total in this goal').waitFor();
  assert.equal(await focused(), 'Deposited');
  assert.equal(await amount.count(), 0);
  assert.deepEqual(await filled(), ['Back to dashboard']);
  await s.picture('41-deposited');
  await s.fits();
  // The result also stays when the numbers were hidden, or when the network gives no answer for a while.
  await click('Hide my numbers');
  world.down = true;
  await click('Show my numbers');
  await says('Balance unavailable. Try again.');
  await page.getByRole('heading', { name: 'Deposited' }).waitFor();
  world.down = false;
  await click('Show my numbers');
  await page.getByText('Total in this goal').waitFor();
  await page.getByRole('heading', { name: 'Deposited' }).waitFor();
  assert.equal(await amount.count(), 0);
  await click('Deposit more');
  await amount.waitFor();
  assert.equal(await focused(), 'Deposit');
  await at('Dashboard');
  await reveal();
  assert.deepEqual(await filled(), ['Deposit']);

  // The review stands alone. Back leads to the same form with the same amount.
  await at('Withdrawals');
  await reveal();
  await says('You cannot cancel a request. A fee of about 0.39% is taken from what you are paid.');
  await amount.fill('100');
  await submit.click();
  await says('0.390625 USDCMock');
  await says('99.609375 USDCMock');
  assert.match((await focused())!, /^Withdraw from Laptop/);
  const convert = page.getByRole('button', { name: 'Convert to USDCMock' });
  assert.equal(await convert.count(), 0, 'nothing else can be pressed during the review');
  assert.deepEqual(await filled(), ['Confirm request']);
  await s.fits();
  await click('Back');
  await convert.waitFor();
  assert.equal(await amount.inputValue(), '100');
  assert.equal(await focused(), 'Ask to withdraw');
  await submit.click();
  await click('Confirm request');
  await says('Request sent.');
  await says(/^Nothing to do until .* If you come later, no money is lost\.$/);
  assert.deepEqual(await filled(), [], 'waiting needs no button');
  assert.ok(await page.getByText('Withdraw more').isVisible());
  assert.ok(!await amount.isVisible(), 'a second request is never mistaken for the first one');
  await at('Dashboard');
  await reveal();
  await says(/^Your withdrawal is in progress\. Nothing to do until .*\. Then open Withdrawals to finish it\.$/);
  assert.deepEqual(await filled(), []);
  await s.picture('42-dashboard-waiting');

  // The page is closed and opened again. The request is not forgotten, and the reminder holds no amount.
  await s.connect();
  await says(/^You asked to withdraw on .*\. Show your numbers to see if it is still open, before you ask again\.$/);
  assert.deepEqual(await filled(), ['Show my numbers']);
  assert.doesNotMatch(await page.locator('main').innerText(), /100\.00|99\.6|Laptop/);
  await s.picture('43-reminder');
  await at('Withdrawals');
  await says(/^You asked to withdraw on /);
  await s.left(6);
  await at('Dashboard');
  await reveal();
  await says(/^Your withdrawal is in progress\./);
  assert.deepEqual(await filled(), []);
  // The round ends while the page stays open. Nobody has to press anything to hear about it.
  await says('Your round is over. Open Withdrawals to finish it.');
  assert.equal(await page.getByRole('status').filter({ hasText: 'Your round is over.' }).count(), 1, 'a screen reader hears it too');
  assert.deepEqual(await filled(), ['Open Withdrawals']);
  await s.picture('44-dashboard-due');
  await s.fits();
  // It opens the page with the numbers still showing.
  await click('Open Withdrawals');
  await page.getByRole('button', { name: 'Finish round 1' }).waitFor();
  assert.deepEqual(await filled(), ['Finish round 1']);
  await click('Finish round 1');
  await says('Round finished.');
  await s.skip(61);
  await reveal();

  // With two rounds, the older one stands first and owns the filled button.
  await page.getByText('Withdraw more').click();
  await amount.fill('50');
  assert.deepEqual(await filled(), ['Collect']);
  await submit.click();
  await click('Confirm request');
  await says('Request sent.');
  const rounds = async () => (await page.locator('.withdraw-state .goal-row span').allInnerTexts()).filter((t: string) => t.startsWith('Round'));
  await page.getByText(/^Round 2/).waitFor();
  assert.deepEqual((await rounds()).map((t: string) => t.slice(0, 7)), ['Round 1', 'Round 2']);
  assert.deepEqual(await filled(), ['Collect']);
  // An open form becomes the next step, and the payout steps back until it closes.
  await click('Convert to USDCMock');
  assert.deepEqual(await filled(), ['Convert this amount']);
  await click('Convert to USDCMock');
  assert.deepEqual(await filled(), ['Collect']);
  assert.equal(await page.getByText('Expected after the fee').count(), 1, 'only a round that is worked out names a payout');
  await page.getByText('Withdraw more').click();
  await says('You asked for 50.00 this round. A new amount is added to it.');
  await s.picture('45-two-rounds');
  await s.fits();
  await amount.fill('10');
  await submit.click();
  await says('This is added to the 50.00 you already asked for.');
  await click('Back');
  await click('Collect');
  await says('Collected. The money is now in your private wallet balance and its amount is still hidden.');
  await page.getByText(/^Round 2/).waitFor();
  assert.equal((await rounds()).length, 1);
  assert.deepEqual(await filled(), []);
  assert.ok(!await amount.isVisible());

  // Collecting the older round does not make the page forget the newer one.
  await s.connect();
  await says(/^You asked to withdraw on /);
  // The round ends while the saver still reads the review. It must not promise that round any longer.
  await at('Withdrawals');
  await s.left(14);
  await reveal();
  await page.getByText('Withdraw more').click();
  await amount.fill('10');
  await submit.click();
  await says('This is added to the 50.00 you already asked for.');
  const sure = page.getByRole('button', { name: 'Confirm request' });
  assert.ok(await sure.isEnabled());
  await says('Round 2 has ended.');
  assert.ok(await sure.isDisabled());
  assert.equal(await page.getByText('This is added to the').count(), 0);
  await click('Back');
  await says('Finish round 2 first. Then you can ask again.');
  assert.equal(await focused(), 'Finish round 2');
  await click('Finish round 2');
  await says('Round finished.');
  await s.skip(61);
  await reveal();
  await click('Collect');
  await says('Collected. The money is now in your private wallet balance and its amount is still hidden.');
  // The list is empty for a moment while the numbers are read again, so the look itself is what counts.
  await page.getByText('Round 2').waitFor({ state: 'detached' });
  await page.getByText('Private wallet balance', { exact: true }).waitFor();
  await at('Dashboard');
  await says(/^Show your numbers to see your next step\./);
  assert.equal(await page.getByText('You asked to withdraw on').count(), 0);
  await s.connect();
  await says(/^Show your numbers to see your next step\./);
  assert.equal(await page.getByText('You asked to withdraw on').count(), 0);
  await s.end();
});

test('live screens: cancelling, a lost answer and a changed network never repeat or invent a deposit', async () => {
  const s = await bench();
  const { page, click, says, at, reveal, world, plain, owner } = s;
  await plain.write.mint([owner, usd(500)]);
  await s.connect();
  await s.goal('Rent');
  await at('Deposit');
  await reveal();
  const submit = page.locator('form button[type=submit]');
  await page.locator('#amount').fill('100');
  world.refuse = 'eth_send';
  await submit.click();
  await says('You cancelled in your wallet. Nothing was sent.');
  assert.equal(await plain.read.balanceOf([owner]), usd(500));
  await at('Savings');
  await says(/No funds assigned/);

  // A network failure before the wallet opens leaves the plan free to edit.
  await at('Deposit');
  await reveal();
  await page.locator('#amount').fill('100');
  world.refuse = '';
  world.down = true;
  const quiet = world.prompts.length;
  await submit.click();
  await says(/This step could not finish/);
  world.down = false;
  assert.equal(world.prompts.length, quiet);
  // An encryption outage is found before the first approval, so no money becomes private and stays behind.
  await reveal();
  await page.locator('#amount').fill('100');
  world.mute = true;
  await submit.click();
  await says('Encryption is not available right now. Nothing was sent.');
  world.mute = false;
  assert.equal(world.prompts.length, quiet);
  assert.equal(await plain.read.balanceOf([owner]), usd(500));
  assert.equal(await plain.read.allowance([owner, s.token.address]), 0n);
  await at('Savings');
  assert.ok(await page.getByRole('button', { name: 'Edit goal' }).isEnabled());

  // The money becomes private, then the wallet loses the answer to the last step.
  world.refuse = '';
  await s.token.write.wrap([owner, 0n]).catch(() => {});
  await plain.write.approve([s.token.address, usd(100)]);
  await s.token.write.wrap([owner, usd(100)]);
  await at('Deposit');
  await reveal();
  await says('100.00 is already private in your wallet');
  await page.locator('#amount').fill('100');
  // An answer that never comes, then a cancelled retry. The goal keeps the number the first try may have used.
  const goalOf = () => world.data.at(-1)!.slice(-128);
  world.drop = true;
  await submit.click();
  await says(/We can’t tell yet whether this went through/);
  world.drop = false;
  const first = goalOf();
  world.refuse = 'eth_send';
  await page.locator('#amount').fill('100');
  await submit.click();
  await says('You cancelled in your wallet. Nothing was sent.');
  world.refuse = '';
  await page.locator('#amount').fill('100');
  world.lose = true;
  const sent = world.prompts.length;
  await submit.click();
  await says(/We can’t tell yet whether this went through/);
  world.lose = false;
  assert.equal(goalOf(), first, 'every try goes to the same goal');
  assert.equal(world.prompts.length, sent + 1, 'asked exactly once');
  await reveal();
  await says(/^Saved$/);
  assert.equal((await s.held()).flexible, usd(100), 'the next reading shows what really happened');

  await page.locator('#amount').fill('50');
  world.chain = '0x1';
  const before = world.prompts.length;
  await submit.click();
  await says(/Your wallet or network changed/);
  assert.equal(world.prompts.length, before);
  world.chain = '0x61';

  // The wallet never answers a conversion and the browser forgets everything. Its public receipt is enough.
  await plain.write.approve([s.token.address, usd(40)]);
  await s.token.write.wrap([owner, usd(40)]);
  const coins = await plain.read.balanceOf([owner]);
  await s.connect();
  await at('Withdrawals');
  await reveal();
  world.lose = true;
  await click('Convert to USDCMock');
  await click('Use all');
  await click('Convert this amount');
  await says(/We can’t tell yet whether the conversion started/);
  world.lose = false;
  const hash = (await s.pub.getBlock()).transactions[0];
  await page.evaluate(() => new Promise(done => { const ask = indexedDB.deleteDatabase('blintra-conversions'); ask.onsuccess = ask.onerror = ask.onblocked = done; }));
  assert.equal((await s.noted()).sent.length, 0);
  await s.connect();
  await at('Withdrawals');
  await reveal();
  assert.equal(await page.getByRole('button', { name: 'Finish conversion' }).count(), 0);
  await at('Activity');
  await page.getByText('Is a conversion missing?').click();
  await page.getByLabel('Transaction hash').fill(hash);
  await click('Check receipt');
  await says(/This started a conversion to USDCMock/);
  await s.picture('12-recovered');
  await s.fits();
  await at('Withdrawals');
  await reveal();
  // Cancelling the second half says the conversion is waiting, not that nothing happened. A node that lags behind must not
  // turn that into "somebody else completed it", because the note would go and the money would still be waiting.
  world.allow = 0;
  world.lag = true;
  await click('Finish conversion');
  await says('You cancelled in your wallet. Your conversion is still waiting for this step. Finish it in Withdrawals.');
  assert.equal((await s.noted()).waiting.length, 1);
  world.allow = Infinity;
  world.lag = false;
  // Anyone may do the last step. The money still goes to this wallet, the screen says so, and no note stays behind.
  const [{ id: started }] = (await s.noted()).waiting;
  const open = await s.fhevm.helpers.decryptPublicUint64WithSignatures({ euint64: started });
  await s.token.write.finalizeUnwrap([started, open.clearValue, open.checkSignaturesArgs.decryptionProof], { account: s.helper.account });
  await click('Finish conversion');
  await says('Converted. Somebody else completed the last step. The USDCMock is in your wallet and its amount is public.');
  assert.equal((await s.noted()).waiting.length, 0);
  assert.equal(await plain.read.balanceOf([owner]), coins + usd(40), 'paid once and in full');
  await at('Activity');
  // Another saver's conversion is named as such and never stored here.
  await plain.write.mint([s.helper.account.address, usd(5)]);
  await plain.write.approve([s.token.address, usd(5)], { account: s.helper.account });
  await s.token.write.wrap([s.helper.account.address, usd(5)], { account: s.helper.account });
  const e = await s.fhevm.helpers.encryptUint64({ contractAddress: s.token.address, userAddress: s.helper.account.address, value: usd(5) });
  const other = await s.token.write.unwrap([s.helper.account.address, s.helper.account.address, e.externalEuint64, e.inputProof], { account: s.helper.account });
  await page.getByLabel('Transaction hash').fill(other);
  await click('Check receipt');
  await says(/It pays another wallet/);
  assert.equal((await s.noted()).waiting.length, 0);
  await at('Withdrawals');
  await reveal();
  assert.equal(await page.getByRole('button', { name: 'Finish conversion' }).count(), 0);
  // A finished conversion found again offers nothing to repeat.
  await at('Activity');
  await page.getByLabel('Transaction hash').fill(hash);
  await click('Check receipt');
  await says(/This started a conversion to USDCMock/);
  await at('Withdrawals');
  await reveal();
  assert.equal(await page.getByRole('button', { name: 'Finish conversion' }).count(), 0);

  // Stopping partway through a deposit says where the money is, and trying again picks up at the step that is left.
  await at('Deposit');
  await reveal();
  await page.locator('.deposit-board select').first().selectOption({ index: 1 });
  const sentSoFar = world.data.length;
  world.allow = 1;
  await page.locator('#amount').fill('30');
  // The exact amount stays chosen for every try on this page.
  await page.getByRole('radio', { name: /^30\.00 USDCMock, the exact amount/ }).check();
  // While it runs, the choice on screen stays the one being sent, and the steps never name an exact amount.
  let locked = false;
  world.meanwhile = async () => { locked = await page.locator('.seen').evaluate((e: any) => e.disabled); };
  await submit.click();
  await says('You cancelled in your wallet. Your money did not move. The amount you allowed is public.');
  assert.ok(locked, 'the public amount cannot be switched halfway');
  assert.equal(await plain.read.balanceOf([owner]), coins + usd(40));
  // Looking at another tab hides the numbers but keeps the result and the choice.
  await s.away();
  await page.getByRole('button', { name: 'Connected', exact: true }).waitFor();
  await says('You cancelled in your wallet. Your money did not move.');
  await reveal();
  world.allow = 1;
  await page.locator('#amount').fill('30');
  assert.ok(await page.getByRole('radio', { name: /^30\.00 USDCMock, the exact amount/ }).isChecked());
  await submit.click();
  await says(/^You cancelled in your wallet. Your money is already private and safe in your wallet. Enter the same amount to finish/);
  assert.equal(await plain.read.balanceOf([owner]), coins + usd(10));
  world.allow = Infinity;
  await page.locator('#amount').fill('30');
  await submit.click();
  await says(/^Deposited\./);
  assert.equal((await s.held()).flexible, usd(130));
  // Allow, make private and deposit went out once each. Two more prompts were declined.
  assert.equal(world.data.length, sentSoFar + 5);

  // A permission left over from a stopped try is replaced by the exact one, and the round amount is offered again on a new visit.
  await plain.write.approve([s.token.address, usd(700)]);
  await at('Dashboard');
  await at('Deposit');
  await reveal();
  await page.locator('#amount').fill('20');
  assert.ok(await page.getByRole('radio', { name: /^100\.00 USDCMock/ }).isChecked());
  await submit.click();
  await says('The rest stays private in your wallet for next time.');
  assert.equal(await plain.read.allowance([owner, s.token.address]), 0n);
  assert.equal(await plain.read.balanceOf([owner]), coins + usd(10) - usd(100));
  assert.equal((await s.held()).flexible, usd(150));
  await s.end();
});

test('live screens: a lock, a fresh visit and other people’s rounds keep every saver in control', async () => {
  const s = await bench();
  const { page, click, says, at, reveal, world, plain, owner } = s;
  await plain.write.mint([owner, usd(300)]);
  await s.connect();
  await s.goal('Trip', 30);
  await says(/Planned lock · 30 days · Not started/);
  await at('Deposit');
  await says('Planned lock · 30 days. Not locked until you start it after your deposit.');
  await reveal();
  await page.locator('#amount').fill('300');
  world.late = 1; // The encryption service learns about the new amount a moment later.
  await page.locator('form button[type=submit]').dblclick();
  await says('Deposited.');
  assert.equal(world.prompts.filter((p: string) => p === 'eth_sendTransaction').length, 3, 'a double click asks once');
  // A planned lock is not a lock. The deposit says so, and so does the withdrawal it still allows.
  await says(/Deposited\..*The lock has not started yet\./);
  await says('Not locked yet.');
  await s.picture('20-not-locked');
  await s.fits();
  // Declining the lock right after the deposit must not sound as if the deposit never went out.
  world.refuse = 'eth_send';
  await click('Start the 30-day lock');
  await click('Confirm lock');
  await says('Your deposit arrived. This is only about the lock: You cancelled in your wallet. Nothing was sent.');
  await page.getByRole('heading', { name: 'Deposited' }).waitFor();
  // Leaving while the wallet still asks about the lock: the next visit to Deposit is a new one, whichever goal it shows.
  world.asking = async () => { await click('Back to dashboard'); await page.locator('.actions').getByRole('button', { name: 'Deposit' }).click(); };
  await click('Start the 30-day lock');
  await click('Confirm lock');
  await says('Your deposit arrived. This is only about the lock: You cancelled in your wallet. Nothing was sent.');
  assert.equal(world.asking, undefined);
  assert.equal(await page.getByRole('heading', { name: 'Deposited' }).count(), 0);
  world.refuse = '';
  await at('Withdrawals');
  await reveal();
  await says('You planned to lock “Trip” for 30 days, but no lock is running. You can withdraw this money now. To lock it instead, open Savings.');
  await s.picture('21-withdraw-unlocked');
  await at('Savings');
  await reveal();
  await says(/300\.00 USDCMock saved/);
  await says('Not locked yet.');
  // The names can be kept. Only this wallet's signature opens them again.
  await page.getByText('Keep plans on this device').click();
  page.once('dialog', (dialog: any) => dialog.accept());
  await click('Save copy');
  await says('Encrypted copy saved.');
  // It starts where the deposit was made, without a trip to another page.
  await at('Deposit');
  await reveal();
  await click('Start the 30-day lock');
  await s.picture('10-lock');
  await click('Confirm lock');
  await says('Locked for 30 days.');
  await says('Locked. New deposits to this goal stay flexible.');
  assert.equal(await page.getByText('Not locked yet.').count(), 0);
  const locked = await s.held();
  assert.equal(locked.locked, usd(300));
  assert.equal(locked.flexible, 0n);

  // A refresh forgets the plan’s name but never the money, and the screens say so.
  await s.connect();
  await reveal();
  await says('Your savings are safe. Goal names clear on refresh. Open Savings to restore the copy you kept on this device. A goal you first paid into after that copy still shows a number.');
  assert.deepEqual(await page.locator('main button.primary').allInnerTexts(), ['Open Savings']);
  await at('Deposit');
  await reveal();
  await says('Choose your savings above to add to them, or set a new goal.');
  await at('Withdrawals');
  await reveal();
  await says('Savings ' + locked.id.slice(0, 8));
  await says(/Locked until/);
  assert.equal(await page.getByRole('button', { name: 'Release to this goal' }).count(), 0);
  await s.picture('11-locked');
  await s.skip(30 * 86400 + 1);
  await reveal();
  await says(/· Lock ended$/);
  await at('Dashboard');
  await reveal();
  await says('Your lock is over. Open Withdrawals to release the money.');
  // The kept names come back, the lock is read from the vault, and a finished lock is never called unstarted.
  await at('Savings');
  await page.getByText('Keep plans on this device').click();
  await click('Restore copy');
  await page.getByLabel('Selected savings goal').waitFor();
  await reveal();
  await says(/^Lock ended .* · 300\.00 USDCMock saved$/);
  await at('Withdrawals');
  await reveal();
  await says('Trip · Lock ended');
  await click('Release to this goal');
  await says('Released to the same goal.');
  await page.locator('#amount').waitFor();
  assert.equal(await page.getByText(/You planned to lock/).count(), 0);
  await at('Savings');
  await reveal();
  await says(/^Lock finished · 300\.00 USDCMock saved$/);
  await says('The last lock is over.');
  await page.getByRole('button', { name: 'Start the 30-day lock' }).waitFor();
  assert.equal(await page.getByText(/Not started|Not locked yet/).count(), 0);
  await s.picture('25-lock-finished');
  // Locking again. While the numbers are hidden the app does not know the lock, so it must not say that the money is free.
  await click('Start the 30-day lock');
  await click('Confirm lock');
  await says('Locked for 30 days.');
  assert.equal((await s.held()).locked, usd(300));
  await at('Deposit');
  await says('Made for a lock of 30 days. Show your numbers to see if it is running.');
  await at('Savings');
  await says('Made for a lock of 30 days · Show your numbers to see the lock and the balance');
  assert.equal(await page.getByText(/not locked|Lock finished|last lock is over/i).count(), 0);
  await s.picture('26-locked-again');
  await s.fits();
  await s.skip(30 * 86400 + 1);
  await at('Withdrawals');
  await reveal();
  await click('Release to this goal');
  await says('Released to the same goal.');
  await s.connect();
  await at('Withdrawals');
  await reveal();
  assert.equal((await s.held()).flexible, usd(300));
  await page.locator('#amount').fill('400');
  await says('We will ask for all of it only if you confirm.');
  await page.locator('form button[type=submit]').click();
  await says('300.00 USDCMock');
  await click('Confirm request');
  await says('Request sent.');
  await s.fits();
  assert.equal((await s.held()).flexible, 0n);

  // A round that closes and is never calculated is cancelled. Everything goes back to the goal, and the screen says so.
  await s.skip(301);
  await s.vault.write.close({ account: s.helper.account });
  await s.skip(3601);
  await s.vault.write.voidRound({ account: s.helper.account });
  await reveal();
  await page.getByRole('button', { name: 'Return to savings' }).waitFor();
  assert.equal(await page.getByText('Expected after the fee').count(), 0, 'a cancelled round pays back everything');
  await click('Return to savings');
  await says('The full amount is back in your goal and no fee was taken.');
  assert.equal((await s.held()).flexible, usd(300));
  assert.equal(await page.getByRole('button', { name: 'Convert to USDCMock' }).count(), 0);

  // A result that arrives after the list was cleared does not bring the list back.
  await page.locator('#amount').fill('10');
  await page.locator('form button[type=submit]').click();
  world.hush = true;
  await click('Confirm request');
  await says('Waiting for the network');
  await at('Activity');
  await page.locator('.receipt-log li').first().waitFor();
  await click('Clear history');
  await click('Clear list');
  await says('Nothing here yet.');
  await at('Withdrawals');
  world.hush = false;
  await s.skip(1);
  await says('Request sent.');
  await at('Activity');
  await says('Nothing here yet.');
  assert.equal(await page.locator('.receipt-log li').count(), 0);

  // Private money that was spent elsewhere is noticed before a conversion is sent.
  await plain.write.mint([owner, usd(20)]);
  await plain.write.approve([s.token.address, usd(20)]);
  await s.token.write.wrap([owner, usd(20)]);
  await at('Withdrawals');
  await reveal();
  await click('Convert to USDCMock');
  await click('Use all');
  const e = await s.fhevm.helpers.encryptUint64({ contractAddress: s.token.address, userAddress: owner, value: usd(5) });
  await s.token.write.unwrap([owner, owner, e.externalEuint64, e.inputProof]);
  const steps = world.data.length;
  await click('Convert this amount');
  await says('Your balance changed. Enter the amount again.');
  assert.equal(world.data.length, steps);
  await reveal();
  await click('Convert to USDCMock');
  await click('5.00');
  await click('Convert this amount');
  await says('Converted. The USDCMock is in your wallet and its amount is public. The rest stays private.');
  assert.equal(await plain.read.balanceOf([owner]), usd(5));

  // The screen promised that no amount would be public. When that money is gone, the deposit stops instead of showing one.
  await plain.write.mint([owner, usd(500)]);
  await at('Deposit');
  await reveal();
  await page.locator('.deposit-board select').first().selectOption({ index: 1 });
  await page.locator('#amount').fill('8');
  await says('This deposit uses money that is already private, so it shows no amount.');
  const gone = await s.fhevm.helpers.encryptUint64({ contractAddress: s.token.address, userAddress: owner, value: usd(10) });
  await s.token.write.unwrap([owner, owner, gone.externalEuint64, gone.inputProof]);
  const shown = world.data.length;
  await page.locator('form button[type=submit]').click();
  await says('Your balance changed. Enter the amount again.');
  assert.equal(world.data.length, shown, 'nothing was allowed, wrapped or sent');

  // Part of the deposit is private already, so the small choice is not the deposit and says what it gives away.
  await plain.write.approve([s.token.address, usd(10)]);
  await s.token.write.wrap([owner, usd(10)]);
  await reveal();
  await page.locator('#amount').fill('30');
  await page.getByRole('radio', { name: /^20\.00 USDCMock, only the missing part.*total savings/ }).waitFor();

  // The private money leaves while the amount is being encrypted. The network converts nothing, and the screen says so.
  const spend = await s.fhevm.helpers.encryptUint64({ contractAddress: s.token.address, userAddress: owner, value: usd(10) });
  await at('Withdrawals');
  await reveal();
  await click('Convert to USDCMock');
  await click('5.00');
  const public_ = await plain.read.balanceOf([owner]);
  world.meanwhile = () => s.token.write.unwrap([owner, owner, spend.externalEuint64, spend.inputProof]);
  await click('Convert this amount');
  await says('Nothing was converted.');
  assert.equal(await plain.read.balanceOf([owner]), public_);
  await reveal();
  assert.equal(await page.getByRole('button', { name: 'Finish conversion' }).count(), 0, 'an empty conversion offers nothing to finish');
  await s.end();
});

test('live screens: the planner starts from real savings and the reserve check counts the emergency fund', async () => {
  const s = await bench();
  const { page, click, says, at, reveal, plain, owner, world } = s;
  const reserve = page.locator('.reserve-check'), result = page.locator('.reserve-result');
  const expect = async (...lines: string[]) => { for (const line of lines) await result.getByText(line).waitFor(); };
  await plain.write.mint([owner, usd(1000)]);
  await s.connect();
  await s.goal('Emergency fund');
  await says('8 weeks from zero');
  await at('Deposit');
  await reveal();
  await page.locator('#amount').fill('360');
  await reserve.locator('summary').click();
  // Building the fund is the point, so only the bills limit it.
  await reserve.getByText('Uses all the USDCMock in your wallet, public and private, and the deposit amount above.').waitFor();
  await page.getByLabel('Emergency reserve').fill('1000');
  // All 1,000 together is a little short, because getting 360 back costs 1/256.
  await expect('Adds to your emergency money', 'This deposit stays emergency money. You are still 1.406250 USDCMock short of your reserve.');
  await page.getByLabel('Emergency reserve').fill('998');
  await expect('This deposit stays emergency money. Your reserve is covered.');
  await page.getByLabel('Emergency reserve').fill('1000');
  await page.getByLabel('Upcoming bills').fill('700');
  await expect('Over your limit', 'Reduce the contribution by 60.00 USDCMock to keep enough for your expenses.');
  await page.getByLabel('Upcoming bills').fill('100');
  await expect('You are still 101.406250 USDCMock short of your reserve.');
  await s.picture('15-emergency-building');
  await s.fits();
  await page.locator('form button[type=submit]').click();
  await says('Deposited.');
  await click('Deposit more');
  // 40 is missing now, so the planned 50 would be too much.
  await click('Use planned contribution');
  assert.equal(await page.locator('#amount').inputValue(), '40.000000');

  await at('Savings');
  await says('8 weeks from zero');
  await reserve.locator('summary').click();
  await says('Show your numbers to count what is already in your emergency fund.');
  // Nothing is claimed about the reserve while the fund is unknown.
  await page.getByLabel('Available funds').fill('100');
  await page.getByLabel('Emergency reserve').fill('300');
  await expect('This deposit stays emergency money. Show your numbers to check it against your reserve.');
  await reveal();
  await expect('This deposit stays emergency money. Your reserve is covered.');
  await says('1 week to go');
  await at('Dashboard');
  await reveal();
  const before = world.prompts.length;
  await click('Savings Planner');
  // The numbers were showing, so the planner already knows what is saved and asks the wallet for nothing.
  const saved = page.getByLabel('Already saved');
  await page.waitForFunction(() => [...document.querySelectorAll('input')].some(e => e.value === '360.00'));
  await says('40.00 USDCMock to go');
  await says('40.00 USDCMock per week for 1 week');
  await says('From the full target you would receive 398.437500 USDCMock.');
  await page.getByText('What can I save?').click();
  await says(/Deposits use test money only\. Deposit shows whether they are open\./);
  assert.equal(await page.getByText('Deposits are closed').count(), 0);
  await s.picture('16-planner');
  await s.fits();
  await saved.fill('200');
  await says('50.00 USDCMock per week for 4 weeks');
  await saved.fill('');
  await says('50.00 USDCMock per week for 8 weeks');
  assert.equal(world.prompts.length, before);
  await at('Dashboard');
  await click('Savings Planner');
  await says('50.00 USDCMock per week for 8 weeks');
  assert.equal(await saved.inputValue(), '', 'hidden numbers stay out of the planner');
  await click('Show my numbers');
  await page.waitForFunction(() => [...document.querySelectorAll('input')].some(e => e.value === '360.00'));
  await click('Hide my numbers');
  await says('50.00 USDCMock per week for 8 weeks');
  assert.doesNotMatch(await page.locator('main').innerText(), /360\.00/);
  // An edited copy of the real figure goes too.
  await click('Show my numbers');
  await page.waitForFunction(() => [...document.querySelectorAll('input')].some(e => e.value === '360.00'));
  await saved.fill('360.5');
  await says('39.50 USDCMock to go');
  await click('Hide my numbers');
  await says('50.00 USDCMock per week for 8 weeks');
  assert.equal(await saved.inputValue(), '');

  // Another goal: the fund pays 358.59375 after the fee, so the rest of a 400 reserve stays in the wallet.
  await s.goal('Rent', 30);
  await at('Deposit');
  await reveal();
  await page.locator('#amount').fill('620');
  await reserve.locator('summary').click();
  await page.getByLabel('Emergency reserve').fill('400');
  await reserve.getByText('Already in your emergency fund').waitFor();
  await reserve.getByText('pays 358.593750 after the fee').waitFor();
  await expect('Over your limit', 'Reduce the contribution by 21.406250 USDCMock to keep your reserve.');
  await s.picture('17-emergency-counted');
  // A fund that covers the whole reserve leaves only the bills and the wallet itself as a reason to stop.
  await page.getByLabel('Emergency reserve').fill('300');
  await expect('Fits your reserve', '20.00 USDCMock left beyond your reserve and expenses.');
  await page.getByLabel('Upcoming bills').fill('50');
  await expect('Reduce the contribution by 30.00 USDCMock to keep enough for your expenses.');
  await page.getByLabel('Upcoming bills').fill('700');
  await expect('Even without this contribution, your wallet is short by 60.00 USDCMock. Your emergency fund can cover that.');
  await page.getByLabel('Upcoming bills').fill('0');
  await page.getByLabel('Emergency reserve').fill('400');
  await reserve.getByRole('button', { name: 'Use limit in preview' }).click();
  await expect('Fits your reserve');
  assert.equal(await page.locator('#amount').inputValue(), '598.593750');
  await page.locator('form button[type=submit]').click();
  await says('Deposited.');
  await at('Savings');
  await reveal();
  // A limit worked out from the private fund leaves the form when the numbers are hidden.
  await reserve.locator('summary').click();
  await page.getByLabel('Available funds').fill('600');
  await page.getByLabel('Proposed contribution').fill('550');
  await page.getByLabel('Emergency reserve').fill('500');
  await reserve.getByRole('button', { name: 'Use limit in preview' }).click();
  assert.equal(await page.getByLabel('Proposed contribution').inputValue(), '458.593750');
  await click('Hide my numbers');
  await says('Show your numbers to count what is already in your emergency fund.');
  assert.equal(await page.getByLabel('Proposed contribution').inputValue(), '50.00');
  assert.doesNotMatch(await page.locator('main').innerText(), /360|358|458|141/);
  await reserve.locator('summary').click();
  await reveal();
  await click('Start the 30-day lock');
  await says(/^Lock all .* for 30 days, until about /);
  await says('You can’t withdraw early, not even in an emergency. Others can see when the lock ends. The amount stays encrypted.');
  await s.fits();

  // After a refresh the balances have no names. Picking one on Deposit must not change what Savings says about a goal.
  await s.connect();
  await s.goal('Emergency fund');
  await at('Deposit');
  await reveal();
  const pick = page.locator('.deposit-board select');
  const unnamed = (await s.held()).id;
  await pick.selectOption(unnamed);
  await at('Savings');
  await reserve.locator('summary').click();
  await page.getByLabel('Available funds').fill('600');
  await page.getByLabel('Proposed contribution').fill('500');
  await page.getByLabel('Emergency reserve').fill('500');
  await expect('Adds to your emergency money');
  await reveal();
  await expect('Adds to your emergency money');
  await at('Deposit');
  await reveal();
  assert.equal(await pick.locator('option:checked').innerText(), 'Emergency fund', 'Deposit goes to the named goal again');
  // A lock that is planned will take this money too, so it is not called emergency money.
  await s.goal('Emergency savings', 30);
  await reserve.locator('summary').click();
  await page.getByLabel('Available funds').fill('600');
  await page.getByLabel('Emergency reserve').fill('500');
  await expect('Within your funds', 'Your plan locks this goal. Locked money does not count as emergency money.');
  await s.picture('18-emergency-locked');
  await s.fits();
  await s.end();
});

test('live screens: a wallet with only 30 saves 10 and nobody sees the 10', async () => {
  const s = await bench();
  const { page, click, says, at, reveal, world, plain, owner } = s;
  await plain.write.mint([owner, usd(30)]);
  await s.connect();
  await s.goal('Rent');
  await at('Deposit');
  await reveal();
  await page.locator('#amount').fill('10');
  // No full hundred is there, so nearly all of it becomes private and the rest waits for the next deposit.
  const choice = page.getByRole('group', { name: 'What others will see' });
  assert.ok(await choice.getByRole('radio', { name: /^30\.00 USDCMock/ }).isChecked());
  await choice.getByText('The other 20.00 stays yours, private in your wallet.').waitFor();
  await s.picture('19-small-wallet');
  await s.fits();
  await page.locator('form button[type=submit]').click();
  await says('Deposited.');
  assert.equal((await s.held()).flexible, usd(10));
  assert.equal(await plain.read.balanceOf([owner]), 0n);
  // The private 20 pays for the next one: a single step that carries no readable amount.
  const before = world.data.length;
  await click('Deposit more');
  await page.locator('#amount').fill('5');
  await says('This deposit uses money that is already private, so it shows no amount.');
  await page.locator('form button[type=submit]').click();
  await page.waitForFunction(() => !(document.querySelector('#amount') as HTMLInputElement)?.disabled);
  await says('Deposited.');
  await reveal();
  assert.equal((await s.held()).flexible, usd(15));
  assert.equal(world.data.length, before + 1);
  // The only plain amounts are the 30 that was allowed and the 30 that was made private.
  const told = world.data.filter((d: string) => d.length === 138).map((d: string) => BigInt('0x' + d.slice(74)));
  assert.deepEqual(told, [usd(30), usd(30)]);
  // The screen never promises more than it can keep: a part, then all of the private money, then everything there is.
  await click('Deposit more');
  await page.locator('#amount').fill('14');
  await says(/Others only know that it is at most what you made private before, minus what you converted back\.$/);
  await page.locator('#amount').fill('15');
  await says(/It uses all of it, and that is the easiest guess\.$/);
  await plain.write.mint([owner, usd(7)]);
  await reveal();
  await page.locator('#amount').fill('22');
  await says(/^Others will see 7\.00 USDCMock made private\..*This uses all your private money/);
  // Amounts already opened are not asked for twice. After half an hour without use they have to be opened again.
  const asked = world.opened;
  await reveal();
  assert.equal(world.opened, asked);
  await page.evaluate(() => { const real = Date.now.bind(Date); Date.now = () => real() + 31 * 60_000; });
  await reveal();
  assert.ok(world.opened > asked);
  await s.end();
});

test('live screens: a vault with other code shows no number and asks the wallet for nothing', async () => {
  const s = await bench();
  const { world, page, click, says, at, reveal } = s;
  // With money ready to save, only the check itself can keep the form away.
  await s.plain.write.mint([s.owner, usd(1000)]);
  world.other = true;
  await s.connect();
  await s.goal('Rent');
  for (const place of ['Dashboard', 'Deposit', 'Withdrawals']) {
    await at(place);
    await click('Show my numbers');
    await says('Balance unavailable. Try again.');
    assert.equal(await page.locator('#amount').count(), 0, place + ' must not offer a step');
  }
  assert.deepEqual(world.prompts, []);
  // The same screens open as soon as the code is the reviewed one.
  world.other = false;
  await at('Deposit');
  await reveal();
  await page.locator('#amount').waitFor();
  assert.deepEqual(world.errors, []);
  await s.end();
});

test('live screens: a visitor without a wallet checks a real lock, and every doubtful answer stays a doubt', async () => {
  const s = await bench();
  const { world, page, click, says, vault, token, plain, owner, saver, swap, fhevm, pub } = s;
  const me = { account: saver.account }, ACL = '0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D', LIST = '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36';
  const goal = (c: string) => '0x' + c.repeat(64) as any;
  const list = parseAbi(['function allowForDecryption(bytes32[] handles)']);
  await plain.write.mint([owner, usd(100)]);
  await plain.write.approve([token.address, usd(100)], me);
  await token.write.wrap([owner, usd(100)], me);
  for (const [id, n] of [[goal('a'), 25], [goal('b'), 40]]) {
    const e = await fhevm.helpers.encryptUint64({ contractAddress: token.address, userAddress: owner, value: usd(n) });
    await token.write.confidentialTransferAndCall([vault.address, e.externalEuint64, e.inputProof, '0x474f414c' + id.slice(2)], me);
  }
  await vault.write.lockGoal([goal('a'), await vault.read.goalBalance([goal('a')], me), 30], me);
  const [amount, until] = await vault.read.goalTerms([owner, goal('a')]);
  swap.push([LIST, ACL], ['0x' + '3'.repeat(40), owner], ['0x' + '4'.repeat(64), goal('a')], ['0x' + '5'.repeat(64), amount],
    ['4102444800', String(until)], ['0x' + '6'.repeat(64), goal('b')]);

  await page.goto(HOME + '/demo');
  await says('Try to open a real lock');
  await says('Testnet · Test money');
  assert.equal(await page.locator('.real-lock .goal-row').count(), 0, 'Nothing is claimed before the network was asked');
  await s.picture('40-real-lock-start');
  world.down = true;
  await click('Find the lock');
  await says('The test network did not answer, so this is not a result.');
  world.down = false;
  world.other = true;
  await click('Find the lock');
  await says('The answer does not match the lock we set up');
  world.other = false;
  await click('Find the lock');
  await says('Read from the test network at');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'real-first', 'The keyboard goes on with what the press brought');
  await page.getByText('What this shows, and how to repeat it').click();
  assert.match(await page.locator('.real-lock details').innerText(), new RegExp(goal('a')), 'The goal number can be copied');
  await s.fits();
  await page.getByText('What this shows, and how to repeat it').click();
  await s.picture('41-real-lock-found');

  // Before the saver makes it public, nobody can open the locked amount here.
  await click('Show the amount');
  await says('The answer does not match the lock we set up');
  await saver.writeContract({ address: ACL, abi: list, functionName: 'allowForDecryption', args: [[amount]] });
  world.down = true;
  await click('Take the money out early');
  await says('The test network did not answer, so this is not a result.');
  assert.equal(await page.getByText('Refused.').count(), 0, 'A network that is down is not a refusal');
  world.down = false;
  await click('Take the money out early');
  await says('Refused. We asked as the saver, and the vault says no until');
  await click('Show the amount');
  await says('The money is still locked. The saver made this one amount public, so anybody can read it.');
  assert.match(await page.locator('.real-lock').innerText(), /The real amount\s+25\.00 USDCMock/);
  await click('Show this amount too');
  await says('Closed. The saver kept this amount private.');
  await s.fits();
  await s.picture('42-real-lock-done');
  assert.doesNotMatch(await page.locator('main').innerText(), /40\.00 USDCMock/, 'The closed amount never appears');

  // When the saver opens the second goal too, the page no longer claims that it is closed.
  await saver.writeContract({ address: ACL, abi: list, functionName: 'allowForDecryption', args: [[await vault.read.goalBalance([goal('b')], me)]] });
  await click('Show this amount too');
  await says('The answer does not match the lock we set up');
  assert.equal(await page.getByText('Closed. The saver').count(), 0);

  // After the end the same button says so, and a released lock is no longer shown as one.
  await s.skip(31 * 86400);
  await click('Take the money out early');
  await says('This lock has ended, so the saver can release the money. Until');
  assert.equal(await page.getByText('still locked').count(), 0, 'An earlier answer does not outlive the lock');
  assert.match(await page.locator('.real-lock').innerText(), /Lock ended/, 'The page does not go on showing what it read first');
  assert.equal(await page.getByRole('button', { name: 'Take the money out early' }).count(), 0);
  await vault.write.releaseGoal([goal('a')], me);
  await page.reload();
  await click('Find the lock');
  await says('This lock has ended, and the saver has released the money.');
  assert.equal(await page.getByRole('button', { name: 'Show the amount' }).count(), 0);
  assert.deepEqual(world.prompts, [], 'No wallet is ever asked');
  assert.ok(await pub.getBlockNumber() > 0n);
  await s.end();
});

test('live screens: money already saved can be locked after a refresh, and never the wrong goal', async () => {
  const s = await bench();
  const { world, page, click, says, at, reveal, vault, token, plain, owner, saver, fhevm } = s;
  const me = { account: saver.account }, goal = (c: string) => '0x' + c.repeat(64) as any, box = page.locator('.lock-saved:not(.prove-lock)');
  const save = async (id: string, n: number) => {
    const e = await fhevm.helpers.encryptUint64({ contractAddress: token.address, userAddress: owner, value: usd(n) });
    await token.write.confidentialTransferAndCall([vault.address, e.externalEuint64, e.inputProof, '0x474f414c' + id.slice(2)], me);
  };
  const ends = async (id: string) => Number((await vault.read.goalTerms([owner, id as any]))[1]), sent = () => world.data.length;
  await plain.write.mint([owner, usd(400)]);
  await plain.write.approve([token.address, usd(200)], me);
  await token.write.wrap([owner, usd(200)], me);
  await save(goal('a'), 25);
  await save(goal('b'), 40);

  // The plans are gone. Nothing is offered before the numbers show, and nothing is chosen for the saver.
  await s.connect();
  await at('Savings');
  assert.equal(await box.count(), 0);
  await reveal();
  await says('Lock money already saved');
  const choice = page.getByLabel('Savings to lock'), days = page.getByLabel('How many days');
  assert.equal(await choice.inputValue(), '');
  assert.equal(await days.count(), 0);
  await s.picture('27-lock-saved');
  await choice.selectOption(goal('b'));
  await says('This page doesn’t know what this money is for.');
  for (const wrong of ['', '0', '366', '-3', '1.5', '30 days']) {
    await days.fill(wrong);
    await says('Choose 1 to 365 whole days.');
    assert.equal(await box.getByRole('button').count(), 0, 'No lock for ' + wrong);
  }
  await days.fill('30');
  await click('Start the 30-day lock');
  await says(/^Lock all 40\.00 USDCMock in “Savings 0xbbbbbb…” for 30 days, until about /);
  await says('You can’t withdraw early, not even in an emergency. Others can see when the lock ends. The amount stays encrypted.');
  const asked = await box.innerText(), focused = () => page.evaluate(() => document.activeElement?.textContent);
  assert.equal(await focused(), 'Cancel', 'The safe answer is the one under the finger');
  await page.keyboard.press('Enter');
  assert.equal(await focused(), 'Start the 30-day lock');
  await click('Start the 30-day lock');
  await s.picture('28-lock-saved-confirm');
  await s.fits();
  // Another choice starts again, so an old question never confirms a new lock.
  await days.fill('3');
  assert.equal(await page.getByRole('button', { name: 'Confirm lock' }).count(), 0);
  await days.fill('30');
  const before = sent();
  await click('Start the 30-day lock');
  world.refuse = 'eth_sendTransaction';
  await page.setViewportSize({ width: 360, height: 740 });
  await click('Confirm lock');
  await page.locator('.receipt-result[role=alert]').waitFor();
  assert.ok(await page.locator('.receipt-result').evaluate((e: HTMLElement) => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }), 'On a phone the answer is in view');
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.equal(await ends(goal('b')), 0, 'Declined in the wallet, so nothing is locked');
  world.refuse = 'eth_signTypedData';
  await page.reload();
  await s.connect();
  await at('Savings');
  await click('Show my numbers');
  await says('Balance unavailable. Try again.');
  world.refuse = '';
  await reveal();
  // While a first lock waits on the network, a second one with other days is not sent. The first would win.
  await choice.selectOption(goal('b'));
  await days.fill('3');
  await click('Start the 3-day lock');
  await s.automine(false);
  await saver.sendTransaction({ to: owner, value: 0n });
  await click('Confirm lock');
  await says('Your wallet still has an earlier step waiting on the network. Let it finish, or speed it up in your wallet. Nothing was sent.');
  assert.equal(sent(), before + 1, 'only the declined one');
  await s.automine(true);
  await s.skip(1);
  // A wallet that reports success although the lock did not start is not believed.
  await reveal();
  await choice.selectOption(goal('b'));
  await days.fill('3');
  await click('Start the 3-day lock');
  world.swaps = ['hollow'];
  await click('Confirm lock');
  await says('Your wallet finished this step, but the lock did not start. Show your numbers before you repeat it.');
  assert.equal(await ends(goal('b')), 0);
  await reveal();
  await choice.selectOption(goal('b'));
  await days.fill('30');
  await click('Start the 30-day lock');
  // The node that answers right after the lock does not know it yet.
  world.behind = true;
  await page.getByRole('button', { name: 'Confirm lock' }).dblclick();
  await says('Locked for 30 days.');
  await page.getByRole('button', { name: 'Hide my numbers' }).first().waitFor();
  world.behind = false;
  assert.doesNotMatch(await page.locator('main').innerText(), /0xbbbbbb/, 'Locked money is never offered as free');
  assert.equal(sent(), before + 3, 'one declined, one hollow, one real');
  const end = await ends(goal('b'));
  assert.ok(Math.abs(end - 30 * 86400 - Number((await s.pub.getBlock()).timestamp)) < 900);
  const dates = await page.evaluate((t: number) => [t, t - 900].map(x => new Date(x * 1000).toLocaleDateString(undefined, { dateStyle: 'long' })), end);
  assert.ok(dates.some((d: string) => asked.includes('until about ' + d + '?')), 'The question names the real end');
  assert.equal(await ends(goal('a')), 0, 'The other goal stays free');

  // One goal is left. It stands there with its amount, and the days of the last lock are gone.
  await reveal();
  await s.picture('29-lock-saved-one');
  assert.match(await box.innerText(), /Savings 0xaaaaaa….*\s25\.00 USDCMock/);
  assert.equal(await days.inputValue(), '');
  await days.fill('400');
  await s.picture('31-lock-saved-wrong');
  await days.fill('7');
  await page.getByRole('button', { name: 'Start the 7-day lock' }).waitFor();
  await s.picture('32-lock-saved-start');
  await s.away();
  assert.equal(await box.count(), 0, 'Another tab hides it');
  await click('Show plan');
  await reveal();
  assert.equal(await days.inputValue(), '', 'and forgets what was typed');
  // Money that arrived after the numbers were shown is never locked by surprise.
  await days.fill('7');
  await save(goal('a'), 5);
  await click('Start the 7-day lock');
  await click('Confirm lock');
  await page.locator('.receipt-result[role=alert]').waitFor();
  assert.equal(await ends(goal('a')), 0);
  // A lock that was started in another window is not started twice.
  await reveal();
  await days.fill('7');
  await vault.write.lockGoal([goal('a'), await vault.read.goalBalance([goal('a')], me), 1], me);
  const first = await ends(goal('a'));
  await click('Start the 7-day lock');
  await click('Confirm lock');
  await page.locator('.receipt-result[role=alert]').waitFor();
  assert.equal(await ends(goal('a')), first);
  await reveal();
  assert.equal(await box.count(), 0, 'Nothing is left to lock');

  // A goal that was made flexible can be locked later, and an old copy of its plan never calls it free.
  await click('Hide my numbers');
  await s.goal('Emergency fund');
  await at('Deposit');
  await reveal();
  await page.locator('.deposit-board select').first().selectOption({ label: 'Emergency fund' });
  await page.locator('#amount').fill('60');
  await page.locator('form button[type=submit]').click();
  await says('Deposited.');
  await at('Savings');
  await says('Made as a flexible goal · Show your numbers to see the balance');
  await page.getByText('Keep plans on this device').click();
  page.once('dialog', (dialog: any) => dialog.accept());
  await click('Save copy');
  await says('Encrypted copy saved.');
  await reveal();
  await page.getByText('Lock money already saved').click();
  await says('Keep this goal flexible. A lock prevents early access, even in an emergency.');
  // A screen that is older than a lock in another window never promises money that is locked.
  await at('Withdrawals');
  await reveal();
  await page.locator('#amount').fill('60');
  await page.locator('form button[type=submit]').click();
  const { id } = await s.held(2n);
  await vault.write.lockGoal([id, await vault.read.goalBalance([id], me), 1], me);
  const held = sent();
  await click('Confirm request');
  await says('Your balance changed. Enter the amount again.');
  assert.equal(sent(), held);
  await s.skip(86400 + 1);
  await vault.write.releaseGoal([id], me);
  // The same while the amount is still being encrypted.
  await reveal();
  await page.locator('#amount').fill('60');
  await page.locator('form button[type=submit]').click();
  world.meanwhile = async () => vault.write.lockGoal([id, await vault.read.goalBalance([id], me), 1], me);
  await click('Confirm request');
  // The same message stood there before, so this waits until the other window has locked the money.
  for (let n = 0; world.meanwhile; n++) { assert.ok(n < 150, 'the amount was never encrypted'); await page.waitForTimeout(100); }
  await says('Your balance changed. Enter the amount again.');
  assert.equal(sent(), held);
  assert.ok(await ends(id) > 0);
  await s.skip(86400 + 1);
  await vault.write.releaseGoal([id], me);
  await at('Savings');
  await reveal();
  await page.getByText('Lock money already saved').click();
  await days.fill('1');
  await click('Start the 1-day lock');
  await says(/in “Emergency fund” for 1 day, until about/);
  // If the lock cannot be read back, the app does not claim it.
  world.blind = true;
  await s.picture('30-lock-saved-emergency');
  await click('Confirm lock');
  await says('We can’t tell yet whether this went through. Check your wallet’s activity before you try again.');
  world.blind = false;
  await reveal();
  await says(/^Locked until .* · 60\.00 USDCMock saved$/);
  await at('Deposit');
  await reveal();
  await says('Locked. New deposits to this goal stay flexible.');
  await s.connect();
  await at('Savings');
  await page.getByText('Keep plans on this device').click();
  await click('Restore copy');
  await page.getByLabel('Selected savings goal').waitFor();
  await says('Made as a flexible goal · Show your numbers to see the balance');
  await at('Deposit');
  await says('Made as a flexible goal. Show your numbers to see if a lock is running.');
  await reveal();
  await says('Locked. New deposits to this goal stay flexible.');
  // Money without a name says it too, and a lock that is over is never called running.
  await page.locator('.deposit-board select').first().selectOption(goal('b'));
  await says('Locked. New deposits to this goal stay flexible.');
  await s.skip(86400 + 1);
  await page.locator('.deposit-board select').first().selectOption({ label: 'Emergency fund' });
  await reveal();
  await says('The lock has ended. Release the money in Withdrawals. New deposits stay flexible.');
  // After a short lock the goal is flexible again, and the next term is a free choice.
  await at('Withdrawals');
  await reveal();
  await click('Release to this goal');
  await says('Released to the same goal.');
  await at('Savings');
  await reveal();
  await page.getByText('Lock money already saved').click();
  await days.fill('20');
  await page.getByRole('button', { name: 'Start the 20-day lock' }).waitFor();
  assert.deepEqual(world.errors, []);
  await s.end();
});

test('live screens: the dashboard shows the goal looked at last and leads to the rest', async () => {
  const s = await bench();
  const { page, click, says, at, reveal, world, plain, owner } = s;
  const card = page.locator('.goal-card');
  await page.goto(HOME + '/app');
  await s.goal('Laptop');
  await at('Dashboard');
  // Without a wallet the dashboard shows no goal at all.
  await page.getByRole('button', { name: 'My goals' }).waitFor();
  assert.equal(await card.count(), 0);
  assert.equal(await page.getByText('Laptop').count(), 0);
  await s.picture('13-goal-without-wallet');
  // Declining the wallet takes nothing away.
  await page.evaluate(() => { (window as any).ask = (window as any).ethereum.request;
    (window as any).ethereum.request = async () => { throw Object.assign(Error('declined'), { code: 4001 }); }; });
  await page.locator('header').getByRole('button', { name: 'Connect wallet' }).click();
  await page.getByRole('checkbox').check();
  await click('Agree and continue');
  await click('Browser wallet');
  await page.getByText('Request declined.').waitFor();
  await click('Close');
  await at('Savings');
  await page.locator('.goal-stats').waitFor();
  // Connecting afterwards brings the same draft along.
  await page.evaluate(() => { (window as any).ethereum.request = (window as any).ask; });
  await page.locator('header').getByRole('button', { name: 'Connect wallet' }).click();
  await page.getByRole('checkbox').check();
  await click('Agree and continue');
  await click('Browser wallet');
  await page.getByRole('button', { name: 'Connected', exact: true }).waitFor();
  await at('Dashboard');
  await card.getByRole('heading', { name: 'Laptop' }).waitFor();
  await s.connect();
  await s.goal('Laptop');
  await at('Dashboard');
  await card.getByRole('heading', { name: 'Laptop' }).waitFor();
  assert.equal(await card.getByRole('button').innerText(), 'View savings goal');
  await s.goal('Rent');
  await at('Dashboard');
  await card.getByRole('heading', { name: 'Rent' }).waitFor();
  assert.equal(await page.getByText('Laptop').count(), 0);
  // The name shows. Every amount waits for revealed numbers.
  await card.getByText('Show your numbers to see your progress.').waitFor();
  assert.doesNotMatch(await card.innerText(), /\d[\d,]*\.\d\d/);
  await s.picture('14-newest-goal');
  await card.getByRole('button', { name: 'See all 2 goals' }).click();
  assert.deepEqual(await page.getByLabel('Selected savings goal').locator('option').allInnerTexts(), ['Laptop', 'Rent']);
  await page.getByLabel('Selected savings goal').selectOption({ label: 'Laptop' });
  await at('Dashboard');
  await card.getByRole('heading', { name: 'Laptop' }).waitFor();
  assert.equal(await page.getByText('Rent').count(), 0);
  await s.picture('14-goal-looked-at');
  // Deposit and the planner go to the goal on the card.
  await page.locator('.actions').getByRole('button', { name: 'Deposit' }).click();
  assert.equal(await page.locator('.deposit-board select option:checked').innerText(), 'Laptop');
  await page.locator('.deposit-board select').selectOption({ label: 'Rent' });
  await at('Dashboard');
  await card.getByRole('heading', { name: 'Rent' }).waitFor();
  await at('Activity');
  await at('Dashboard');
  await card.getByRole('heading', { name: 'Rent' }).waitFor();
  // A plan the saver hid stays hidden when the numbers are shown.
  await at('Savings');
  await click('Hide plan');
  await at('Dashboard');
  await reveal();
  await card.getByRole('heading', { name: 'Savings goal' }).waitFor();
  assert.equal(await page.getByText('Rent').count(), 0);
  await at('Savings');
  await click('Show plan');
  await at('Dashboard');
  // Leaving the tab covers the plan. Showing the numbers brings the goal back with them.
  await s.away();
  await card.getByRole('heading', { name: 'Savings goal' }).waitFor();
  await page.getByRole('button', { name: 'Connected', exact: true }).waitFor();
  await reveal();
  await card.getByRole('heading', { name: 'Rent' }).waitFor();
  await card.getByText('No funds assigned.').waitFor();
  await s.fits();
  // The result speaks about the goal that got the money, also when another one is picked while it is on its way.
  await plain.write.mint([owner, usd(100)]);
  await at('Deposit');
  await reveal();
  const picked = page.locator('.deposit-board select');
  await picked.selectOption({ label: 'Laptop' });
  await page.locator('#amount').fill('40');
  world.meanwhile = async () => { await picked.selectOption({ label: 'Rent' }); };
  await page.locator('form button[type=submit]').click();
  await page.getByRole('heading', { name: 'Deposited' }).waitFor({ timeout: 20000 });
  await page.getByText('Total in this goal').waitFor();
  await says('40.00 USDCMock');
  assert.match(await page.locator('.pool-overview').innerText(), /Laptop/);
  assert.doesNotMatch(await page.locator('.pool-overview').innerText(), /Rent/);
  await click('Deposit more');
  assert.equal(await page.locator('.deposit-board select option:checked').innerText(), 'Laptop');
  // Arriving while the saver is on another page, the money must not change the goal picked there.
  const mine = page.getByLabel('Selected savings goal');
  await reveal();
  await page.locator('#amount').fill('10');
  world.meanwhile = async () => { await at('Savings'); await mine.selectOption({ label: 'Rent' }); await at('Dashboard'); };
  await page.locator('form button[type=submit]').click();
  await says(/^Deposited\./);
  await at('Savings');
  assert.equal(await mine.locator('option:checked').innerText(), 'Rent');
  // Savings without a name keep their own number beside the result, also while every amount is hidden.
  await s.connect();
  await s.goal('Bike');
  await at('Deposit');
  await reveal();
  const number = (await s.held()).id;
  await picked.selectOption(number);
  await page.locator('#amount').fill('5');
  await page.locator('form button[type=submit]').click();
  await page.getByRole('heading', { name: 'Deposited' }).waitFor({ timeout: 20000 });
  await page.getByText('Total in this goal').waitFor();
  await click('Hide my numbers');
  await page.getByRole('button', { name: 'Show my numbers' }).waitFor();
  const target = await page.locator('.pool-overview').innerText();
  assert.match(target, new RegExp('Savings ' + number.slice(0, 8)));
  assert.doesNotMatch(target, /Bike/);
  // Somebody else's round ends while the saver reads the review. Back leads to the button that moves things on.
  const theirs = await s.fhevm.helpers.encryptUint64({ contractAddress: s.vault.address, userAddress: s.helper.account.address, value: usd(1) });
  await s.vault.write.requestGoal(['0x' + 'c'.repeat(64) as any, theirs.externalEuint64, theirs.inputProof], { account: s.helper.account });
  await at('Withdrawals');
  await s.left(14);
  await reveal();
  await page.locator('#amount').fill('5');
  await page.locator('form button[type=submit]').click();
  await says('Round 1 has ended. Go back and finish it first.');
  await click('Back');
  await page.getByText('Private wallet balance', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Finish round 1');
  await s.end();
});

test('live screens: money made private on two paydays, and no deposit in between shows an amount', async () => {
  const s = await bench();
  const { page, click, says, at, reveal, world, plain, owner } = s;
  // What an outsider can read: every public token movement, and every amount written into a step of this wallet.
  const moved = async () => (await plain.getEvents.Transfer({}, { fromBlock: 0n })).map((e: any) => e.args.value);
  const told = () => world.data.filter((d: string) => d.length === 138).map((d: string) => BigInt('0x' + d.slice(74)));
  const big = () => page.locator('.original-dashboard .amount').innerText();
  const field = page.getByLabel('USDCMock to make private');
  const confirm = () => click('Make this amount private');
  await plain.write.mint([owner, usd(500)]);
  await s.connect();
  await says('USDCMock in your wallet');
  await reveal();
  await says('USDCMock · Public balance');
  assert.equal(await big(), '500.000000');
  assert.equal(await page.locator('.original-dashboard .saved strong').innerText(), '0.00', 'money in the wallet is not savings');
  await s.picture('30-arrived');
  await s.fits();
  // One tap leads to the form, with the numbers already being read. No goal is needed, and the whole balance is filled in.
  await click(/^Make 500\.00 private/);
  await page.getByRole('heading', { name: 'Make it private' }).waitFor();
  await field.waitFor();
  assert.equal(await field.inputValue(), '500.00');
  await says('This is not a deposit. The money stays in your wallet.');
  await says('Everyone will see that you made 500.00 private. They can already see that balance. They won’t see how much of it you save.');
  assert.equal(await page.locator('#amount').count(), 0, 'one form at a time');
  await s.picture('31-form');
  await s.fits();
  // Without the reading signature the money would be private and unreadable here. So it comes first, once, and declining it moves nothing.
  world.refuse = 'eth_signTypedData';
  await confirm();
  await says('Private money can only be read with this free signature, so it comes first. Nothing was sent.');
  await field.waitFor();
  assert.deepEqual(world.prompts, ['eth_signTypedData_v4']);
  assert.equal(await plain.read.allowance([owner, s.token.address]), 0n);
  world.refuse = '';
  world.prompts.length = 0;
  world.hush = true;
  await confirm();
  await says(/^Step 1 of 2: allow this amount only\. Waiting for the network…/);
  // While it runs, nothing else on the page asks for a tap.
  assert.deepEqual([await field.count(), await page.locator('#amount').count(), await page.getByText('Make it private first').count()], [0, 0, 0]);
  await s.picture('32-running');
  await s.fits();
  world.hush = false;
  await s.skip(1);
  await says('Done. This money is private and still in your wallet. It is not saved in a goal yet. A deposit that fits inside it shows no amount.');
  assert.deepEqual(world.prompts, ['eth_signTypedData_v4', 'eth_sendTransaction', 'eth_sendTransaction'], 'one free signature, then exactly two confirmations');
  assert.deepEqual([await plain.read.balanceOf([owner]), await plain.read.allowance([owner, s.token.address]), await s.own()], [0n, 0n, usd(500)]);
  assert.deepEqual(told(), [usd(500), usd(500)], 'the permission and the public step are the balance everyone could see already');
  await says('500.00 is already private in your wallet and is used first.');
  await says('Create a savings goal first. It takes a few seconds.');
  await s.picture('33-done');
  await s.fits();
  // The result stays without a figure when the numbers are hidden.
  await click('Hide my numbers');
  await says(/^Done\. This money is private/);
  assert.doesNotMatch(await page.locator('main').innerText(), /\b500/);

  await s.goal('Rent');
  const save = async (amount: string) => {
    await at('Activity');
    await at('Deposit');
    await reveal();
    await page.locator('#amount').fill(amount);
    await says(/^This deposit uses money that is already private, so it shows no amount\. Others only know that it is at most what you made private before, minus what you converted back\.$/);
    const before = world.data.length;
    await page.locator('form button[type=submit]').click();
    await says('Deposited. Your private savings went up by exactly the amount you entered.');
    assert.equal(world.data.length, before + 1, 'one confirmation');
  };
  await save('30');
  // This one is sent again with a higher fee, and it is still this deposit.
  world.swaps = ['faster'];
  await save('45');
  assert.equal((await s.held()).flexible, usd(75));
  assert.deepEqual(await moved(), [usd(500), usd(500)], 'the payment and the step that made it private');
  assert.equal(told().length, 2, 'no deposit added a readable number');

  // The second payday comes while private money is left. Only the new money is offered, and the step says nothing about the rest.
  await plain.write.mint([owner, usd(500)]);
  await at('Dashboard');
  await reveal();
  await says('USDCMock · 500.00 public, 425.00 private');
  assert.equal(await big(), '925.000000');
  await s.picture('34-both');
  await s.fits();
  await click(/^Make 500\.00 private/);
  await field.waitFor();
  assert.equal(await field.inputValue(), '500.00');
  assert.equal(await page.locator('.deposit-board select').count(), 0, 'no goal to pick, because this is not a deposit');
  await confirm();
  await says(/^Done\. This money is private/);
  assert.equal(await s.own(), usd(925));
  assert.deepEqual(told(), [usd(500), usd(500), usd(500), usd(500)]);
  // This deposit is sent, but the network takes back what it called final. Until it is checked again, nothing on the page can push that question away.
  await at('Activity');
  await at('Deposit');
  await reveal();
  await page.locator('#amount').fill('60');
  world.fork = true;
  await page.locator('form button[type=submit]').click();
  await says(/^Your deposit was sent, but it is not confirmed yet\./);
  await says('865.00 is already private in your wallet and is used first.');
  assert.equal(await page.getByRole('button', { name: /^(Make .* private|Get 1,000)/ }).count(), 0);
  // Entering it again while another step waits sends nothing, and the later answer names the deposit it is about.
  const once = world.data.length;
  await s.automine(false);
  await s.saver.sendTransaction({ to: owner, value: 0n });
  await page.locator('#amount').fill('60');
  await page.locator('form button[type=submit]').click();
  await says('Your wallet still has an earlier step waiting on the network. Let it finish, or speed it up in your wallet. Nothing was sent.');
  assert.equal(world.data.length, once);
  await s.automine(true);
  await s.skip(1);
  await click('Check again');
  await says('Your earlier deposit arrived, and your private savings went up by exactly its amount. What you entered after it was not sent.');
  await page.getByRole('button', { name: /^Get 1,000 more test USDCMock/ }).waitFor();
  assert.equal(told().length, 4);
  assert.deepEqual(await moved(), [usd(500), usd(500), usd(500), usd(500)]);

  // All of it private: the number on the dashboard stays the whole wallet, and hiding leaves nothing behind.
  await at('Dashboard');
  await reveal();
  await says('USDCMock · Private, hidden from others');
  assert.equal(await big(), '865.000000');
  assert.equal(await page.getByRole('button', { name: /^Make .* private/ }).count(), 0);
  await page.getByRole('button', { name: /^Keep 865\.00 private or convert it/ }).waitFor();
  await s.picture('35-all-private');
  await s.fits();
  await click('Hide my numbers');
  await says('USDCMock in your wallet');
  assert.doesNotMatch(await page.locator('main').innerText(), /865|425/);
  // A stranger sends a little public money. Using it up would tell everyone that the private money is gone, so one tap never does that.
  await plain.write.mint([owner, 900_000n]);
  await at('Deposit');
  await reveal();
  await says('Available 865.900000 USDCMock');
  await click('Use private');
  assert.equal(await page.locator('#amount').inputValue(), '865.000000');
  await says(/^This deposit uses money that is already private, so it shows no amount\./);
  await page.getByRole('button', { name: /^Get 1,000 more test USDCMock/ }).waitFor();
  await plain.write.transfer([s.helper.account.address, 900_000n]);
  // Converting a part moves money between public and private, never the big number.
  await at('Withdrawals');
  await reveal();
  await click('Convert to USDCMock');
  await says('Everyone will see the amount you convert, and can add up all of them. A round part gives less away than everything at once.');
  // A conversion shows its amount to everyone, so a repeat while an earlier step waits would show two.
  const before = world.data.length;
  await s.automine(false);
  await s.saver.sendTransaction({ to: owner, value: 0n });
  await page.locator('#convert').fill('100');
  await click('Convert this amount');
  await says('Your wallet still has an earlier step waiting on the network. Let it finish, or speed it up in your wallet. Nothing was sent.');
  assert.equal(world.data.length, before);
  await s.automine(true);
  await s.skip(1);
  await reveal();
  await click('Convert to USDCMock');
  await page.locator('#convert').fill('100');
  await click('Convert this amount');
  await says(/^Converted\./);
  await at('Dashboard');
  await reveal();
  await says('USDCMock · 100.00 public, 765.00 private');
  assert.equal(await big(), '865.000000');

  // A deposit that no longer fits needs a public amount again, and the screen says so before the button.
  await at('Deposit');
  await reveal();
  await says('100.00 in your wallet is public. Make it private first, and others can’t see how much of it you save.');
  await s.picture('36-offer');
  await page.locator('#amount').fill('800');
  await says(/This uses all your private money, so others can work out more about your total savings\./);
  assert.equal(await page.getByText('Make it private first').count(), 0, 'one privacy message at a time');
  // A deposit is sent, its answer gets lost, and it still waits on the network. The same deposit must not go twice, and no other amount may become public meanwhile.
  const quiet = world.data.length;
  await s.automine(false);
  await page.locator('#amount').fill('5');
  world.lose = true;
  await page.locator('form button[type=submit]').click();
  await says(/^We can’t tell yet whether this went through/);
  world.lose = false;
  assert.equal(world.data.length, quiet + 1);
  for (const amount of ['5', '800']) {
    await reveal();
    await page.locator('#amount').fill(amount);
    await page.locator('form button[type=submit]').click();
    await says('Your wallet still has an earlier step waiting on the network. Let it finish, or speed it up in your wallet. Nothing was sent.');
  }
  assert.equal(world.data.length, quiet + 1);
  await s.automine(true);
  await s.skip(1);
  await reveal();
  await says('760.00 is already private in your wallet and is used first.');
  // Another step of this wallet lands in the same block, so nobody can tell which one changed the balances. The page says that and does not wait for ever.
  await page.locator('#amount').fill('10');
  await s.automine(false);
  await page.locator('form button[type=submit]').click();
  await says('Deposit. Waiting for the network…');
  await s.saver.sendTransaction({ to: owner, value: 0n });
  // A deposit that waits longer than usual is not called lost.
  await page.waitForTimeout(16000);
  await says('Deposit. Waiting for the network…');
  await s.automine(true);
  await s.skip(1);
  await says('Your deposit is on the network, but something else changed in the same block, so this page cannot check the amount. Show your numbers before you send another.');
  assert.equal(await page.getByRole('button', { name: 'Check again' }).count(), 0);
  await reveal();
  await says('750.00 is already private in your wallet and is used first.');
  // Sent again with a higher fee, and the page loses sight of it. It says so, and the numbers tell the rest.
  await page.locator('#amount').fill('10');
  world.swaps = ['faster'];
  world.blank = true;
  await page.locator('form button[type=submit]').click();
  await says('The network does not know this transaction. Your wallet may have replaced it or not passed it on. Show your numbers to see whether the deposit arrived before you send another.');
  await reveal();
  await says('740.00 is already private in your wallet and is used first.');
  // Checked again so late that the network has forgotten the old balances. The page says so and does not ask for ever.
  const unclear = async () => {
    await page.locator('#amount').fill('10');
    world.fork = true;
    await page.locator('form button[type=submit]').click();
    await says(/^Your deposit was sent, but it is not confirmed yet\./);
  };
  await unclear();
  for (let block = 0; block < 4; block++) await s.skip(1);
  world.forget = true;
  await click('Check again');
  await says('Your deposit is on the network, but this page could not compare your balances. Show your numbers to see it before you send another.');
  world.forget = false;
  assert.equal(await page.getByRole('button', { name: 'Check again' }).count(), 0);
  await reveal();
  await says('730.00 is already private in your wallet and is used first.');
  // It arrived, but nobody looked. Entering it again stops once and sends nothing. After that the page is free.
  await unclear();
  const looked = world.data.length;
  await page.locator('#amount').fill('10');
  await page.locator('form button[type=submit]').click();
  await says('Your earlier deposit was not checked to the end. Show your numbers to see whether it arrived, then enter this one again. Nothing was sent.');
  assert.equal(world.data.length, looked);
  await reveal();
  await says('720.00 is already private in your wallet and is used first.');
  await page.locator('#amount').fill('720');
  await says(/It uses all of it, and that is the easiest guess\.$/);
  // Everything is saved, and the network takes the block back. The empty wallet is not offered test money before that deposit is checked.
  await page.locator('#amount').fill('820');
  world.fork = true;
  await page.locator('form button[type=submit]').click();
  await says(/^Your deposit was sent, but it is not confirmed yet\./);
  await page.waitForFunction(() => !document.querySelector('#amount'));
  assert.equal(await page.getByRole('button', { name: /^Get 1,000/ }).count(), 0);
  await click('Check again');
  await says('Deposited. Your private savings went up by exactly the amount you entered.');
  await page.getByRole('button', { name: 'Get 1,000 test USDCMock' }).waitFor();
  assert.deepEqual([await plain.read.balanceOf([owner]), await s.own()], [0n, 0n]);
  await s.end();
});

test('live screens: every way that making money private can stop says where the money is', async () => {
  const s = await bench();
  const { page, click, says, at, reveal, world, plain, owner } = s;
  const field = page.getByLabel('USDCMock to make private');
  const confirm = () => click('Make this amount private');
  const has = async () => [await plain.read.balanceOf([owner]), await s.own()];
  const open = async (amount: string) => {
    await at('Activity');
    await at('Deposit');
    await reveal();
    await click('Make ' + amount + ' private');
    await field.waitFor();
  };
  await plain.write.mint([owner, usd(1000)]);
  await s.connect();
  await open('1000.00');
  // A part is possible, and the form says what it costs. Nonsense is explained, never sent.
  await field.fill('300');
  await says('Everyone will see 300.00, and that you save at most that much of it. Choose clearly more than you plan to save, or this number shows your plan. The other 700.00 stays public. All of it hides more.');
  // A look at another tab hides the numbers. The typed part comes back, not the whole balance.
  await s.away();
  await page.getByRole('button', { name: 'Connected', exact: true }).waitFor();
  await click('Show my numbers');
  await field.waitFor();
  assert.equal(await field.inputValue(), '300');
  for (const [typed, answer] of [['1000.01', 'You have 1000.00 public.'], ['-5', 'Enter an amount above zero with up to six decimal places.'], ['0', 'Enter an amount above zero with up to six decimal places.'], ['', 'Enter an amount above zero with up to six decimal places.']]) {
    await field.fill(typed);
    await says(answer);
    assert.ok(await page.getByRole('button', { name: 'Make this amount private' }).isDisabled());
  }
  // The link and the form take each other's place, so the keyboard goes to the heading above them.
  const heading = (name: string) => page.waitForFunction((n: string) => document.activeElement?.textContent === n && document.activeElement.tagName === 'H2', name);
  await click('Back');
  await heading('Deposit');
  await says('1000.00 in your wallet is public. Make it private first, and others can’t see how much of it you save.');
  await click('Make 1000.00 private');
  await heading('Make it private');
  assert.equal(await field.inputValue(), '1000.00');
  await field.fill('300');
  world.allow = 0;
  await confirm();
  await says('You cancelled in your wallet. Nothing was sent.');
  await field.waitFor();
  assert.equal(await field.inputValue(), '300', 'the amount is still there');
  world.allow = 1;
  await confirm();
  await says('You cancelled in your wallet. Your money did not move. The amount you allowed is public.');
  assert.deepEqual(await has(), [usd(1000), 0n]);
  assert.equal(await plain.read.allowance([owner, s.token.address]), usd(300));
  // The page is closed here. The next visit uses the equal permission, so one confirmation is left. Its answer gets lost.
  world.allow = Infinity;
  await s.connect();
  await open('1000.00');
  await field.fill('300');
  const before = world.data.length;
  world.lose = true;
  await confirm();
  await says(/^We can’t tell yet whether this went through/);
  world.lose = false;
  assert.equal(world.data.length, before + 1);
  assert.deepEqual(await has(), [usd(700), usd(300)], 'nothing is lost, and the next reading shows it');
  await says('300.00 is already private in your wallet and is used first.');
  assert.equal(await field.count(), 0, 'after an unknown result the form does not invite a repeat');
  // Whoever asks for the numbers again gets the offer back, and the open question stays.
  await reveal();
  await page.getByRole('button', { name: /^Make 700\.00 private/ }).waitFor();
  await says(/^We can’t tell yet whether this went through/);

  // While an earlier step of this wallet is still waiting, nothing new is sent.
  await open('700.00');
  const quiet = world.data.length;
  await s.automine(false);
  const waiting = await s.saver.sendTransaction({ to: owner, value: 0n });
  await confirm();
  await says('Your wallet still has an earlier step waiting on the network. Let it finish, or speed it up in your wallet. Nothing was sent.');
  await s.automine(true);
  await s.skip(1);
  await s.pub.waitForTransactionReceipt({ hash: waiting });
  // No fee money for both steps, an account that could never read, and a balance that fell meanwhile: all stop before the first confirmation.
  // This is enough for the first step alone.
  await s.gas(200_000n * await s.pub.getGasPrice());
  await field.waitFor();
  await confirm();
  await says(/^You need more tBNB for the network fee\..*Nothing was sent\.$/);
  await s.gas(10n ** 20n);
  await s.code('0x6001');
  await field.waitFor();
  await confirm();
  await says('This wallet is a smart contract account. This app could not read or move private money for it. Use an ordinary wallet. Nothing was sent.');
  await s.code('0x');
  await field.waitFor();
  // A permission to read starts and ends at a time, so a device with a wrong clock could not read what it made private.
  await page.evaluate(() => { const right = Date.now; (window as any).right = right; Date.now = () => right() - 13 * 3600_000; });
  await confirm();
  await says('The date or time of this device looks wrong, so this page may not be able to read private money. Correct it, then try again. Nothing was sent.');
  await page.evaluate(() => { Date.now = (window as any).right; });
  await field.waitFor();
  await plain.write.transfer([s.helper.account.address, usd(650)]);
  await confirm();
  await says('Your balance changed. Enter the amount again.');
  await field.waitFor();
  await page.waitForFunction(() => (document.querySelector('#private-amount') as HTMLInputElement)?.value === '50.00');
  assert.equal(world.data.length, quiet, 'none of these sent anything');

  // Deposits are paused. Making money private does not involve the vault, so it works. Both steps are sent again with a higher fee and followed.
  await s.vault.write.pauseDeposits({ account: s.helper.account });
  world.swaps = ['faster', 'faster'];
  await confirm();
  await says(/^Done\. This money is private/);
  assert.deepEqual(await has(), [0n, usd(350)], 'made private once, although each step was sent twice');
  await says(/^New deposits are paused until/);
  // With nothing public left, more test money can be claimed although private money is left. Waiting until that is used up would tell everyone.
  await click('Get 1,000 more test USDCMock');
  await says('1,000 USDCMock added. It has no cash value.');
  await open('1000.00');
  world.swaps = ['', 'cancel'];
  await confirm();
  await says('You cancelled this step in your wallet, so it changed nothing. Your money did not move. The amount you allowed is public.');
  // A call of the wallet to itself may have carried the step out, so that is never called cancelled.
  await open('1000.00');
  world.swaps = ['batch'];
  await confirm();
  await says(/^We can’t tell yet whether this went through/);
  // A step that only looks finished: nothing moved, and the page says so.
  await open('1000.00');
  world.swaps = ['hollow'];
  await confirm();
  await says('Your wallet finished this step, but your money did not move. The amount you allowed is public. Show your numbers before you repeat it.');
  // A limit that was raised in the wallet is not used. The next try replaces it with the exact amount.
  await open('1000.00');
  await field.fill('500');
  world.swaps = ['more'];
  await confirm();
  await says('Your wallet did not allow exactly this amount. Your money did not move. Try again and keep the amount your wallet suggests.');
  assert.deepEqual(await has(), [usd(1000), usd(350)]);
  // The step went through, but the private balance cannot be read, or shows something else. Neither is called done.
  await field.waitFor();
  await field.fill('400');
  world.late = 99;
  await confirm();
  // The app asks the service four times with pauses between, so this answer takes longer.
  await page.getByText('Your money is private now. This page could not check your private balance yet. Show your numbers to see it.').waitFor({ timeout: 45000 });
  world.late = 0;
  assert.deepEqual(await has(), [usd(600), usd(750)]);
  assert.equal(await plain.read.allowance([owner, s.token.address]), 0n, 'the raised limit is gone');
  // The public side is off by one unit, then the network takes the block back.
  await open('600.00');
  await field.fill('100');
  world.coins = 1n;
  await confirm();
  await says('The step went through, but your balances did not change by exactly this amount. Show your numbers before you repeat it.');
  world.coins = 0n;
  await open('500.00');
  await field.fill('100');
  world.fork = true;
  await confirm();
  await says('The network has not confirmed this step for good yet. Show your numbers in a minute before you repeat it.');
  assert.deepEqual(await has(), [usd(400), usd(950)]);
  await open('400.00');
  world.skew = 1n;
  // Only amounts opened from now on come out wrong, so the balance before is still the true one.
  await confirm();
  await says('The step went through, but your balances did not change by exactly this amount. Show your numbers before you repeat it.');
  world.skew = 0n;
  assert.deepEqual(await has(), [0n, usd(1350)]);

  // Anybody can send a speck. It is never offered, and it never changes what the big number means.
  await plain.write.mint([owner, 500_000n]);
  await s.connect();
  await reveal();
  await says('USDCMock · 0.50 public, 1350.00 private');
  assert.equal(await page.locator('.original-dashboard .amount').innerText(), '1350.500000');
  assert.equal(await page.getByRole('button', { name: /^Make .* private/ }).count(), 0);
  // A large balance works the same way. While a step runs, a look at another tab never takes its line away.
  await plain.write.mint([owner, usd(50_000)]);
  await open('50000.50');
  world.hush = true;
  await confirm();
  await says(/^Step 1 of 2: allow this amount only\. Waiting for the network…/);
  await page.evaluate(() => new MutationObserver(() => { if (!document.querySelector('.receipt-result')) (window as any).gone = true; }).observe(document.body, { childList: true, subtree: true }));
  await s.away();
  await page.getByRole('button', { name: 'Connected', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => (window as any).gone), undefined);
  assert.equal(await page.getByText(/^(New here|Show your wallet balance)/).count(), 0);
  // The wallet is connected anew while that step is open. When its answer comes, it must not touch the new form, and it must not ask for anything more.
  await click('Connected');
  await click('Disconnect from this page');
  await s.connect(true);
  await open('50000.50');
  await field.fill('120');
  const sent = world.data.length;
  world.hush = false;
  await s.skip(1);
  await page.waitForTimeout(4000);
  assert.equal(await field.inputValue(), '120');
  assert.equal(world.data.length, sent);
  await click('Use all');
  await confirm();
  await says(/^Done\. This money is private/);
  assert.deepEqual(await has(), [0n, usd(51_350) + 500_000n]);
  assert.equal(await plain.read.allowance([owner, s.token.address]), 0n, 'no permission is left open');
  // Activity names both public steps.
  await at('Activity');
  await says('Allow USDCMock');
  await says('Make private');
  await s.end();
});

test('live screens: a saver proves a lock with a private link, and the reader learns one number and yes or no', async () => {
  const s = await bench();
  const { world, page, click, says, at, reveal, viem, vault, token, plain, owner, saver, swap, fhevm, pub } = s;
  const me = { account: saver.account }, ACL = '0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D', LIST = '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36';
  const proof = await viem.deployContract('LockProof', [vault.address]);
  swap.push([LIST, ACL], ['0x' + '7'.repeat(40), proof.address], ['0x' + '8'.repeat(64), keccak256(await pub.getCode({ address: proof.address }))]);
  const box = page.locator('.prove-lock'), number = page.getByLabel('At least how much'), links = page.locator('.proof-link input'), link = links.first(), seen = page.locator('.proof-check');
  const sent = () => world.data.length, made = async () => (await proof.getEvents.Proved({}, { fromBlock: 0n })).length;
  await plain.write.mint([owner, usd(900)]);
  await s.connect();
  await s.goal('New laptop', 180);
  await at('Deposit');
  await reveal();
  await page.locator('#amount').fill('900');
  await page.locator('form button[type=submit]').click();
  await says('Deposited.');
  await at('Savings');
  await reveal();
  assert.equal(await box.count(), 0, 'Money that is not locked cannot be proved');
  await click('Start the 180-day lock');
  await click('Confirm lock');
  await says('The savings you chose are locked for 180 days.');
  await box.waitFor();
  if (process.env.JOURNEY_SHOTS) {
    const old = await page.addStyleTag({ content: '.prove-lock{display:none}' });
    await s.picture('50-proof-before');
    await old.evaluate((e: any) => e.remove());
  }
  await s.picture('51-proof-folded');
  await box.locator('summary').click();
  await says('Use the number they asked for, not your full amount.');
  for (const [wrong, why] of [['0', 'Enter an amount, such as 100.'], ['abc', 'Enter an amount, such as 100.'], ['-5', 'Enter an amount, such as 100.'], ['900.000001', 'This lock holds less than that.']]) {
    await number.fill(wrong);
    await says(why);
    assert.equal(await box.getByRole('button').count(), 0, 'No proof for ' + wrong);
  }
  await number.fill('900');
  await says(/That is your full amount\./);
  await number.fill('750');
  await says(/They will read: At least 750\.00 USDCMock is locked until /);
  assert.equal(await page.getByText('That is your full amount.').count(), 0);
  await s.fits();
  await s.picture('52-proof-form');

  // Another contract at that address, a declined step and an encryption service that is away all end without a proof.
  const before = sent();
  world.other = true;
  await click('Make the proof');
  await says('The proof contract could not be verified. Nothing was sent.');
  world.other = false;
  await reveal();
  assert.equal(await number.inputValue(), '750', 'A failed try keeps what was typed');
  world.mute = true;
  await click('Make the proof');
  await says('Encryption is not available right now. Nothing was sent.');
  world.mute = false;
  assert.equal(sent(), before, 'The wallet was not asked');
  assert.equal(await number.inputValue(), '750', 'A failed try keeps what was typed');
  world.refuse = 'eth_send';
  await click('Make the proof');
  await says('You cancelled in your wallet. Nothing was sent.');
  world.refuse = '';
  assert.equal(await number.inputValue(), '750', 'A failed try keeps what was typed');
  world.allow = 1;
  await click('Make the proof');
  await says('You cancelled in your wallet. No proof was made. The permission from step 1 stays. It shows nobody the amount.');
  world.allow = Infinity;
  assert.equal(await made(), 0);
  assert.equal(await link.count(), 0);

  // The permission is there already, so this time the wallet asks once.
  assert.equal(await number.inputValue(), '750', 'A failed try keeps what was typed');
  const last = sent();
  await click('Make the proof');
  await says('Proof made. Your link is in Savings.');
  assert.equal(sent(), last + 1);
  assert.equal(await made(), 1);
  const url = await link.inputValue();
  assert.match(url, /^https:\/\/review\.invalid\/proof#[\da-f]{40}\.[\da-f]{64}$/);
  world.keys.push('0x' + url.slice(-64) as any);
  assert.ok(!JSON.stringify(world.data).includes(url.slice(-64)), 'The key in the link never reaches the chain');
  // The local stand-in writes the plain number into its own fake encryption proof, so only the rest of the step can be checked here.
  const [, code, inside] = decodeFunctionData({ abi: proof.abi, data: world.data.at(-1)! as any }).args as string[], plainly = (750_000000).toString(16);
  assert.ok(!code.includes(plainly) && !world.data.at(-1)!.replace(inside.slice(2), '').includes(plainly), 'The number is not readable in the step');
  await click('Hide my numbers');
  assert.equal(await link.inputValue(), url, 'The link stays while the numbers are hidden');
  await s.fits();
  await s.picture('53-proof-made');

  // Lost in the last step: the link is kept, because its key exists nowhere else.
  await reveal();
  assert.equal(await number.isVisible(), false, 'A made proof leaves the form closed and empty');
  await box.locator('summary').click();
  assert.equal(await number.inputValue(), '');
  await number.fill('901');
  await says('This lock holds less than that.');
  await number.fill('100');
  world.lose = true;
  await click('Make the proof');
  await says('We can’t tell yet whether the proof was made. Open its link in Savings in a minute.');
  world.lose = false;
  const second = await link.inputValue();
  assert.notEqual(second, url);
  assert.deepEqual(await links.evaluateAll((all: any[]) => all.map(e => e.value)), [second, url], 'A new proof never costs the earlier link');
  await says('Not confirmed yet. Open it yourself before you send it.');
  await s.picture('53-proof-links');
  world.keys.push('0x' + second.slice(-64) as any, '0x' + 'cd'.repeat(32) as any);

  // The reader. No wallet is asked for anything, and nobody is contacted before the press.
  const asked = world.prompts.length;
  const visit = async (to: string) => { await page.goto('about:blank'); await page.goto(to); await seen.waitFor(); };
  const open = async () => { await click('Open the proof'); };
  await visit(HOME + '/proof');
  await says('This page needs the whole link you were given.');
  await visit(url.slice(0, -1));
  await says('This page needs the whole link you were given.');
  await visit(url);
  await says('Somebody gave you this link to show that they have money locked in Blintra');
  await s.picture('54-proof-closed');
  world.down = true;
  await open();
  await says('The test network or Zama’s test service did not answer, so this is not a result.');
  world.down = false;
  world.other = true;
  await open();
  await says('The answer does not come from our proof contract');
  world.other = false;
  world.late = 9;
  await open();
  await says('did not answer, so this is not a result.');
  // Zama's service can be a few seconds behind a new proof. The page asks again by itself.
  world.late = 2;
  assert.equal(await seen.getByText(/^Yes|^No,/).count(), 0, 'A failure is never an answer');
  await open();
  await page.getByRole('heading', { name: 'Yes, at least 750.00 USDCMock is locked' }).waitFor();
  assert.match(await page.evaluate(() => document.activeElement?.textContent ?? ''), /^Yes, at least/, 'The keyboard goes on with the answer');
  assert.doesNotMatch(await page.locator('main').innerText(), /900/, 'The full amount never appears');
  await says('Who owns the wallet. Anybody can pass this link on.');
  await s.fits();
  await s.picture('55-proof-yes');
  // The first stop of the keyboard jumps to the content. The key after the # has to survive that.
  await page.locator('.skip').focus();
  await page.keyboard.press('Enter');
  assert.equal(page.url(), url);
  await page.evaluate(() => { location.hash = '#main'; });
  await page.getByRole('heading', { name: 'Yes, at least 750.00 USDCMock is locked' }).waitFor();
  await visit(second);
  await open();
  await page.getByRole('heading', { name: 'Yes, at least 100.00 USDCMock is locked' }).waitFor();

  // A wrong key or another saver finds no proof. A proof made without this page can also say no.
  await visit(url.slice(0, -64) + 'ab'.repeat(32));
  await open();
  await says('There is no proof behind this link yet.');
  await visit(HOME + '/proof#' + '12'.repeat(20) + url.slice(-65));
  await open();
  await says('There is no proof behind this link yet.');
  const goal = (await s.held()).id, key = '0x' + 'cd'.repeat(32) as any;
  const e = await fhevm.helpers.encryptUint64({ contractAddress: proof.address, userAddress: owner, value: usd(901) });
  await proof.write.prove([goal, e.externalEuint64, e.inputProof, privateKeyToAccount(key).address], me);
  await visit(HOME + '/proof#' + owner.slice(2) + '.' + key.slice(2));
  await open();
  await page.getByRole('heading', { name: 'No, this lock holds less than 901.00 USDCMock' }).waitFor();
  await s.picture('56-proof-no');

  // After the end of the lock an old yes is no answer any more.
  await s.skip(181 * 86400);
  await visit(url);
  await open();
  await says('This proof is out of date. The lock ended on');
  assert.equal(await seen.getByText(/^Yes/).count(), 0);
  await s.picture('57-proof-over');
  assert.equal(world.prompts.length, asked, 'The reader’s wallet is never asked');
  assert.equal(BigInt(await token.read.confidentialBalanceOf([proof.address])), 0n);
  await s.end();
});

test('live screens: two locks give two separate proofs, and a link stays with its goal and its wallet', async () => {
  const s = await bench();
  const { world, page, click, says, at, reveal, viem, vault, plain, owner, helper, swap, pub } = s;
  const ACL = '0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D', LIST = '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36';
  const proof = await viem.deployContract('LockProof', [vault.address]);
  swap.push([LIST, ACL], ['0x' + '7'.repeat(40), proof.address], ['0x' + '8'.repeat(64), keccak256(await pub.getCode({ address: proof.address }))]);
  const box = page.locator('.prove-lock'), number = page.getByLabel('At least how much'), pick = page.getByLabel('Lock to prove');
  const rows = page.locator('.proof-link label'), links = page.locator('.proof-link input');
  const made = async () => (await proof.getEvents.Proved({}, { fromBlock: 0n })).length;
  const names = async () => (await rows.allInnerTexts()).map((t: string) => t.trim());
  await plain.write.mint([owner, usd(500)]);
  await s.connect();
  for (const [name, days, amount] of [['New laptop', 180, '300'], ['Moving out', 1, '200']] as const) {
    await s.goal(name, days);
    await at('Deposit');
    await reveal();
    await page.locator('#amount').fill(amount);
    await page.locator('form button[type=submit]').click();
    await says('Deposited.');
    await at('Savings');
    await reveal();
    await click('Start the ' + days + '-day lock');
    await click('Confirm lock');
    await says('The savings you chose are locked for ' + days + (days === 1 ? ' day.' : ' days.'));
    // The page reads the numbers again after a step, and adding a goal on the same page does not hide them.
    await click('Hide my numbers');
  }
  await reveal();

  // With two locks nothing is picked for the saver, and a declined step costs neither the choice nor the number.
  await box.locator('summary').click();
  assert.deepEqual(await pick.locator('option').allInnerTexts(), ['Choose a lock', 'New laptop · 300.00', 'Moving out · 200.00']);
  assert.equal(await number.count(), 0, 'No number before a lock is chosen');
  await pick.selectOption({ label: 'Moving out · 200.00' });
  await number.fill('250');
  await says('This lock holds less than that.');
  await pick.selectOption({ label: 'New laptop · 300.00' });
  await says(/At least 250\.00 USDCMock is locked until /);
  await pick.selectOption({ label: 'Moving out · 200.00' });
  await number.fill('150');
  await s.fits();
  await s.picture('60-two-locks');
  world.refuse = 'eth_send';
  await click('Make the proof');
  await says('You cancelled in your wallet. Nothing was sent.');
  world.refuse = '';
  await number.waitFor();
  assert.equal(await number.inputValue(), '150');
  assert.equal(await pick.locator('option:checked').innerText(), 'Moving out · 200.00');
  assert.equal(await links.count(), 0, 'A declined step leaves no link');

  // The link is there as soon as the step is on its way, so a page that is closed too early does not cost it.
  world.early = 3;
  world.asking = async () => { world.asking = async () => { world.hush = true; }; };
  await click('Make the proof');
  await links.first().waitFor();
  await says('Not confirmed yet. Open it yourself before you send it.');
  world.hush = false;
  await s.skip(1);
  await says('Proof made. Your link is in Savings.');
  assert.equal(await page.getByText('Not confirmed yet.').count(), 0);
  await reveal();
  await box.locator('summary').click();
  assert.equal(await pick.inputValue(), '', 'The next proof starts with a new choice');
  await pick.selectOption({ label: 'New laptop · 300.00' });
  await number.fill('250');
  await click('Make the proof');
  await page.waitForFunction(() => document.querySelectorAll('.proof-link input').length === 2);
  await says('Proof made. Your link is in Savings.');
  assert.equal(await made(), 2);
  await reveal();
  assert.deepEqual(await names(), ['New laptop · at least 250.00', 'Moving out · at least 150.00']);
  await s.fits();
  await s.picture('61-two-links');
  const [laptop, moving] = await links.evaluateAll((all: any[]) => all.map(e => e.value));
  world.keys.push('0x' + laptop.slice(-64) as any, '0x' + moving.slice(-64) as any);

  // Hidden numbers take the number out of the name, and a hidden plan takes the goal out.
  await click('Hide my numbers');
  assert.deepEqual(await names(), ['New laptop', 'Moving out']);
  await click('Hide plan');
  assert.doesNotMatch((await names()).join(), /New laptop|Moving out|250|150/);
  assert.equal(await links.count(), 2);
  await click('Show plan');

  // Each link tells about its own lock and nothing about the other one. The saver's page stays as it is.
  const ends = [await s.held(0n), await s.held(1n)].map(h => Number(h.unlockAt));
  const day = (at: number) => page.evaluate((at: number) => new Date(at * 1000).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' }), at);
  const reader = async (link: string, ahead = 0) => {
    const tab = await page.context().newPage();
    if (ahead) await tab.addInitScript((ms: number) => { const now = Date.now; Date.now = () => now() + ms; }, ahead * 1000);
    await tab.goto(link);
    await tab.getByRole('button', { name: 'Open the proof' }).click();
    return tab;
  };
  for (const [link, number, until, other] of [[laptop, '250.00', ends[0], ends[1]], [moving, '150.00', ends[1], ends[0]]] as const) {
    const tab = await reader(link);
    await tab.getByRole('heading', { name: 'Yes, at least ' + number + ' USDCMock is locked' }).waitFor();
    const text = await tab.locator('main').innerText();
    assert.ok(text.includes(await day(until)) && !text.includes(await day(other)), 'The end date belongs to this lock');
    assert.doesNotMatch(text, /New laptop|Moving out|300\.00|200\.00/);
    await tab.close();
  }

  // A wallet that changes network, or another wallet in the same tab, never shows or loses somebody's links.
  const event = async (name: string) => { await page.evaluate((name: string) => (window as any).fire(name), name); await says('Wallet changed. Reconnect to check the new account.'); assert.equal(await links.count(), 0); };
  const back = async () => { await page.locator('header').getByRole('button', { name: /wallet/i }).first().click(); await s.connect(true); await at('Savings'); };
  await event('chainChanged');
  // Closing the dialog without connecting is no goodbye either.
  await page.locator('header').getByRole('button', { name: /wallet/i }).first().click();
  await page.locator('dialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog[open]').waitFor({ state: 'detached' });
  await back();
  assert.deepEqual(await links.evaluateAll((all: any[]) => all.map(e => e.value)), [laptop, moving], 'The links came back with their wallet');
  world.who = helper.account.address.toLowerCase();
  await event('accountsChanged');
  await back();
  assert.equal(await links.count(), 0, 'Another wallet never sees the links');
  world.who = '';
  await event('accountsChanged');
  await back();
  assert.equal(await links.count(), 2);
  // Disconnecting forgets them, also the one that is still on its way.
  await reveal();
  await box.locator('summary').click();
  await pick.selectOption({ index: 1 });
  await number.fill('50');
  world.asking = async () => { world.hush = true; };
  await click('Make the proof');
  await says('Not confirmed yet. Open it yourself before you send it.');
  assert.equal(await links.count(), 3);
  await page.getByRole('button', { name: 'Connected', exact: true }).click();
  await click('Disconnect from this page');
  world.hush = false;
  await s.skip(1);
  await s.connect(true);
  await at('Savings');
  await page.waitForTimeout(4000);
  assert.equal(await links.count(), 0, 'Disconnecting forgets them');

  // A device whose clock is days off is told so, instead of waiting for an answer that cannot come.
  const wrong = await reader(moving, 3 * 86400);
  await wrong.getByText('The date or time of this device looks wrong. Correct it, then open the proof again.').waitFor();
  await wrong.close();
  // A lock that ends while the answer is on its way is over, not a yes.
  const now = Number((await pub.getBlock()).timestamp);
  await s.skip(ends[1] - now - 20);
  world.pause = 24000;
  const late = await reader(moving, ends[1] - 20 - Math.floor(Date.now() / 1000));
  await late.getByText('This proof is out of date. The lock ended on').waitFor({ timeout: 40000 });
  assert.equal(await late.getByText(/^Yes, at least/).count(), 0);
  world.pause = 0;
  await late.close();
  // The other lock still runs, and its link still says so.
  const still = await reader(laptop, ends[1] - Math.floor(Date.now() / 1000));
  await still.getByRole('heading', { name: 'Yes, at least 250.00 USDCMock is locked' }).waitFor();
  await still.close();
  await s.end();
});
