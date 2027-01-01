import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { network } from 'hardhat';
import { encodeDeployData, keccak256, stringToHex, toEventSelector, toFunctionSelector, zeroHash } from 'viem';

// The deployment page is plain JavaScript, so it runs with node alone.
const load = (file: string): Promise<any> => import(new URL('../ops/deploy/' + file, import.meta.url).href);
const { createSite } = await load('server.mjs');
const { loadBuild, expectedRuntime, checkBuild } = await load('build.mjs');
const { inspect } = await load('verify.mjs');
const flow = await load('page/flow.js');
const { compare } = await load('match.mjs');

const TOKEN = '0xbD875FBC6048461f703691793049Da082CeF9e78', PLAIN = '0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc';
const build = loadBuild();
let chain: any, accounts: string[], folder: string;
const rpc = (method: string, params: any[] = []) => chain.provider.request({ method, params });

// An in-process chain that answers as chain 97. The vault's own creation code runs unchanged.
// The token and the encryption service are stand-ins: they return fixed words and hold no money.
before(async () => {
  folder = mkdtempSync(join(tmpdir(), 'blintra-deploy-'));
  chain = await network.create({ override: { chainId: 97 } } as any);
  assert.equal(await rpc('eth_chainId'), '0x61');
  const answer = (value: string) => value + '60005260206000f3';
  for (const service of ['0x9Adac873Ae2f737AF011f0778305Cff0B220ac36', '0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08'])
    await rpc('hardhat_setCode', [service, '0x' + answer('6001')]);
  const size = (code: string) => code.length / 2;
  const one = answer('6001'), six = '5b' + answer('6006'), plain = '5b' + answer('73' + PLAIN.slice(2)), start = '60003560e01c';
  const sixAt = size(start) + 20 + size(one), plainAt = sixAt + size(six);
  const jump = (selector: string, to: number) => '8063' + selector + '1460' + to.toString(16).padStart(2, '0') + '57';
  const token = '0x' + start + jump('313ce567', sixAt) + jump('6f307dc3', plainAt) + one + six + plain;
  for (const address of [TOKEN, PLAIN]) await rpc('hardhat_setCode', [address, token]);
  accounts = await rpc('eth_accounts');
});
after(async () => {
  await chain?.close();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

type Fault = (method: string, params: any[], next: () => Promise<any>) => Promise<any>;
const straight: Fault = (_m, _p, next) => next();
let folders = 0;

async function bench({ fault = straight, answerWallet = straight, account = accounts[0], wallet }:
  { fault?: Fault; answerWallet?: Fault; account?: string; wallet?: string } = {}) {
  const place = join(folder, String(++folders));
  const recordFile = join(place, 'deployment.json'), stateFile = join(place, 'local/progress.json');
  mkdirSync(join(place, 'local'), { recursive: true });
  const world = { fault, answerWallet, sent: 0, clock: Date.now() };
  const read = (method: string, params: any[] = []) => {
    assert.ok(['eth_chainId', 'eth_getTransactionByHash', 'eth_getTransactionReceipt', 'eth_getBlockByNumber', 'eth_getCode', 'eth_call'].includes(method));
    return world.fault(method, params, () => rpc(method, params));
  };
  const make = () => createSite({ build, read, recordFile, stateFile, wallet, automatic: false, now: () => world.clock });
  let site = make();
  let address: string = await site.start(0);
  const api = {
    status: async () => (await fetch(address + 'status')).json() as Promise<any>,
    submit: async (hash: string) => {
      const answer = await fetch(address + 'transaction', { method: 'POST', body: JSON.stringify({ hash }),
        headers: { origin: address.slice(0, -1), 'content-type': 'application/json' } });
      return { ok: answer.ok, code: answer.status, ...await answer.json() as any };
    },
  };
  const provider = { request: ({ method, params = [] }: { method: string; params?: any[] }) =>
    world.answerWallet(method, params, async () => {
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [account];
      if (method === 'eth_sendTransaction') world.sent++;
      return rpc(method, params);
    }) };
  const kept = new Map<string, string>();
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  const locks = { request: (_n: string, _o: unknown, job: (lock: unknown) => unknown) => job({}) };
  const plan: any = await (await fetch(address + 'plan')).json();
  return { world, api, provider, storage, plan, recordFile, stateFile, account, get site() { return site; }, get address() { return address; },
    notes: flow.notebook(storage),
    send: (over = {}) => flow.sendOnce({ provider, account: account.toLowerCase(), plan, notes: flow.notebook(storage), api, locks, ...over }),
    record: () => existsSync(recordFile) ? JSON.parse(readFileSync(recordFile, 'utf8')) : null,
    async restart() { await site.stop(); site = make(); address = await site.start(0); },
    stop: () => site.stop() };
}
type Bench = Awaited<ReturnType<typeof bench>>;
const deliver = async (b: Bench, hash: string) => { const a = await flow.report({ hash, notes: b.notes, api: b.api }); await b.site.tick(); return a; };

test('match tool: a changed comment is not changed code, and one changed instruction is', () => {
  const code = expectedRuntime(build, '0x' + '1'.repeat(40), '0x' + '2'.repeat(40));
  const change = (at: number) => code.slice(0, at) + (code[at] === '0' ? '1' : '0') + code.slice(at + 1);
  assert.equal(compare(code, code), 'exact');
  assert.equal(compare(change(code.length - 60), code), 'program', 'only the record of the source text');
  for (const at of [2, 4000, code.length - 107]) assert.equal(compare(change(at), code), 'different');
  for (const broken of ['0x', code.slice(0, -2), code + '00', change(code.length - 3)]) assert.throws(() => compare(broken, code), /source record/);
});

test('deploy page: one approval creates the vault, and the check records it', async () => {
  const b = await bench();
  assert.equal((await b.api.status()).phase, 'ready');
  assert.equal(b.plan.creationHash, keccak256(b.plan.creation));
  const view = await flow.survey(b.provider, b.plan);
  assert.equal(view.state, 'ready');
  assert.ok(view.fee > 0n && view.limit < 16_000_000n);
  const { outcome, hash } = await b.send();
  assert.equal(outcome, 'sent');
  assert.equal(b.notes.read().hash, hash, 'noted before anything else happens');
  assert.equal((await deliver(b, hash)).ok, true);
  assert.equal(b.notes.read(), null);
  const receipt = await rpc('eth_getTransactionReceipt', [hash]);
  const code = await rpc('eth_getCode', [receipt.contractAddress, 'latest']);
  const record = b.record();
  assert.deepEqual(Object.keys(record), ['chainId', 'vault', 'deployer', 'transaction', 'block', 'runtimeHash', 'creationHash']);
  assert.equal(record.vault.toLowerCase(), receipt.contractAddress);
  assert.deepEqual({ ...record, vault: 0, deployer: record.deployer.toLowerCase() }, { chainId: 97, vault: 0, deployer: b.account,
    transaction: hash, block: String(BigInt(receipt.blockNumber)), runtimeHash: keccak256(code), creationHash: build.creationHash });
  assert.equal(code, expectedRuntime(build, record.deployer, record.vault), 'every fixed value matches the local calculation');
  const s = await b.api.status();
  assert.deepEqual([s.phase, s.canSend, s.depositsOpen], ['done', false, true]);
  // Nothing can send or replace it now.
  assert.equal((await b.send()).outcome, 'known');
  assert.equal((await b.api.submit('0x' + '12'.repeat(32))).code, 409);
  assert.equal(b.world.sent, 1);
  await b.restart();
  assert.equal((await b.api.status()).phase, 'done');
  await b.stop();
});

test('deploy page: a cancelled request sends nothing and can be tried again', async () => {
  const b = await bench({ answerWallet: async (m, _p, next) => { if (m === 'eth_sendTransaction') throw { code: 4001 }; return next(); } });
  assert.equal((await b.send()).outcome, 'declined');
  assert.equal(b.notes.read(), null);
  assert.equal((await b.api.status()).phase, 'ready');
  b.world.answerWallet = straight;
  assert.equal((await b.send()).outcome, 'sent');
  assert.equal(b.world.sent, 1);
  await b.stop();
});

test('deploy page: a wallet that cannot count transactions still gets the request, and an unclear outcome stays unclear', async () => {
  for (const odd of [async () => { throw { code: -32000, message: 'missing trie node' }; }, async () => 4, async () => '0x04', async () => null, () => new Promise<never>(() => {})]) {
    const b = await bench({ answerWallet: (m, _p, next) => m === 'eth_getTransactionCount' ? odd() : next() });
    assert.equal((await b.send()).outcome, 'sent');
    assert.equal(b.world.sent, 1);
    await b.stop();
  }
  const b = await bench({ answerWallet: async (m, _p, next) => {
    if (m === 'eth_getTransactionCount' || m === 'eth_sendTransaction') throw { code: -32603, message: 'internal' };
    return next();
  } });
  assert.equal((await b.send()).outcome, 'unknown');
  assert.equal(await flow.movedSince(b.provider, b.notes.read()), 'unclear');
  assert.equal((await b.send()).outcome, 'unknown', 'still never repeated');
  b.notes.clear();
  b.world.answerWallet = async (m, _p, next) => { if (m === 'eth_sendTransaction') throw { code: -32602, message: 'Bad  field\n' + 'x'.repeat(300) }; return next(); };
  const { outcome, reason } = await b.send();
  assert.equal(outcome, 'refused');
  assert.match(reason, /^Bad field x+ \(-32602\)$/);
  assert.ok(reason.length < 180);
  await b.stop();
});

test('deploy page: every other network is refused, and a switch is offered', async () => {
  let id = '0x38', known = false;
  const asked: string[] = [];
  const b = await bench({ answerWallet: async (m, p, next) => {
    if (m === 'eth_chainId') return id;
    if (m === 'wallet_switchEthereumChain') { asked.push(m); assert.deepEqual(p, [{ chainId: '0x61' }]); if (!known) throw { code: 4902 }; id = '0x61'; return null; }
    if (m === 'wallet_addEthereumChain') { asked.push(m); assert.equal(p[0].chainId, '0x61'); known = true; id = '0x61'; return null; }
    return next();
  } });
  assert.equal((await flow.survey(b.provider, b.plan)).state, 'wrong');
  assert.equal((await b.send()).outcome, 'changed');
  assert.equal(b.world.sent, 0);
  assert.equal(await flow.switchNetwork(b.provider, b.plan, async () => {}), true);
  assert.deepEqual(asked, ['wallet_switchEthereumChain', 'wallet_addEthereumChain']);
  assert.equal((await flow.survey(b.provider, b.plan)).state, 'ready');
  // The network changes between the review and the click.
  id = '0x1';
  assert.equal((await b.send()).outcome, 'changed');
  assert.equal(b.world.sent, 0);
  await b.stop();
});

test('deploy page: a reload and a restarted checker resume without sending twice', async () => {
  let final = false;
  const b = await bench({ fault: async (m, p, next) => m === 'eth_getBlockByNumber' && p[0] === 'finalized' && !final
    ? rpc(m, ['0x1', false]) : next() });
  const { hash } = await b.send();
  // The page closes before the checker hears about it. The note survives.
  assert.equal(flow.notebook(b.storage).read().hash, hash);
  assert.equal((await b.send()).outcome, 'unknown', 'a note blocks a second request');
  await deliver(b, hash);
  assert.equal((await b.api.status()).state, 'confirming');
  await b.restart();
  await b.site.tick();
  const s = await b.api.status();
  assert.deepEqual([s.hash, s.state, s.canSend], [hash, 'confirming', false]);
  assert.equal((await b.send()).outcome, 'known');
  assert.equal((await b.api.submit('0x' + '34'.repeat(32))).code, 409);
  assert.equal(b.record(), null, 'nothing is written before the block is final');
  final = true;
  await b.site.tick();
  assert.equal(b.record().transaction, hash);
  assert.equal(b.world.sent, 1);
  await b.stop();
});

test('deploy page: a failed transaction records nothing and allows one new attempt', async () => {
  const b = await bench();
  const lowGas = await rpc('eth_sendTransaction', [{ from: accounts[0], data: build.creation, gas: '0x2dc6c0' }])
    .catch(async () => (await rpc('eth_getBlockByNumber', ['latest', false])).transactions[0]);
  assert.equal((await rpc('eth_getTransactionReceipt', [lowGas])).status, '0x0');
  await deliver(b, lowGas);
  const s = await b.api.status();
  assert.deepEqual([s.phase, s.state, s.canSend], ['over', 'failed', true]);
  assert.equal(b.record(), null);
  const { hash } = await b.send();
  await deliver(b, hash);
  assert.equal(b.record().transaction, hash);
  await b.stop();
});

async function created(b: Bench) {
  const { outcome, hash } = await b.send();
  assert.equal(outcome, 'sent');
  return hash as string;
}

test('deploy page: altered code, fixed values, readings and receipts never switch the app on', async () => {
  const b = await bench();
  const hash = await created(b);
  const flip = (code: string, byte: number) => code.slice(0, 2 + byte * 2) + (code.slice(2 + byte * 2, 4 + byte * 2) === '01' ? '02' : '01') + code.slice(4 + byte * 2);
  const code: Fault = async (m, _p, next) => m === 'eth_getCode' ? flip(await next(), 100) : next();
  const cases: [string, Fault][] = [['one changed byte', code],
    ...Object.entries(build.slots as Record<string, number[]>).flatMap(([name, starts]) => starts.map((start): [string, Fault] =>
      [name + ' at ' + start, async (m, _p, next) => m === 'eth_getCode' ? flip(await next(), start + 31) : next()])),
    ['longer code', async (m, _p, next) => m === 'eth_getCode' ? await next() + '00' : next()],
    ['another sender in the receipt', async (m, _p, next) => m === 'eth_getTransactionReceipt' ? { ...await next(), from: accounts[5] } : next()],
    ['another contract in the receipt', async (m, _p, next) => m === 'eth_getTransactionReceipt' ? { ...await next(), contractAddress: accounts[5] } : next()],
    ['a role still held', async (m, _p, next) => { const r = await next(); if (m !== 'eth_getTransactionReceipt') return r;
      return { ...r, logs: r.logs.filter((l: any) => l.topics[0] !== toEventSelector('RoleRevoked(bytes32,address,address)')) }; }],
    ['a role in the readings', async (m, p, next) => m === 'eth_call' && p[0].data.startsWith('0x91d14854') ? '0x' + '1'.padStart(64, '0') : next()],
    ['another steward', async (m, p, next) => m === 'eth_call' && p[0].data === keccak256(stringToHex('steward()')).slice(0, 10) ? '0x' + accounts[5].slice(2).padStart(64, '0') : next()],
    ['deposits closed without a pause', async (m, p, next) => m === 'eth_call' && p[0].data === keccak256(stringToHex('depositsOpen()')).slice(0, 10) ? zeroHash : next()]];
  for (const [name, fault] of cases) {
    const answer = await inspect((m: string, p: any[] = []) => fault(m, p, () => rpc(m, p)), hash, build);
    assert.equal(answer.state, 'altered', name);
    assert.equal(answer.record, undefined, name);
  }
  assert.equal(cases.length > 25, true);
  // Through the running checker: it stops, and never offers to send again.
  b.world.fault = code;
  await deliver(b, hash);
  const s = await b.api.status();
  assert.deepEqual([s.phase, s.state, s.canSend, b.record()], ['watching', 'altered', false, null]);
  assert.equal((await b.send()).outcome, 'known');
  b.world.fault = straight;
  await deliver(b, hash);
  assert.equal(b.record().transaction, hash);
  await b.stop();
});

test('deploy page: incomplete network answers are retried, not believed', async () => {
  const b = await bench();
  const hash = await created(b);
  const change = (method: string, patch: object): Fault => async (m, _p, next) => m === method ? { ...await next(), ...patch } : next();
  for (const fault of [change('eth_getTransactionReceipt', { blockHash: '0x' + '56'.repeat(32) }), change('eth_getTransactionByHash', { hash: '0x' + '56'.repeat(32) }),
    change('eth_getBlockByNumber', { transactions: [] }), change('eth_getTransactionReceipt', { status: undefined }),
    (async (m, _p, next) => m === 'eth_getCode' ? '0x' : next()) as Fault, (async (m, _p, next) => m === 'eth_chainId' ? '0x38' : next()) as Fault,
    (async (m, _p, next) => { if (m === 'eth_call') throw Error('down'); return next(); }) as Fault]) {
    b.world.fault = fault;
    await deliver(b, hash);
    const s = await b.api.status();
    assert.ok(s.trouble);
    assert.equal(s.canSend, false);
    assert.equal(b.record(), null);
  }
  b.world.fault = straight;
  await b.site.tick();
  assert.equal(b.record().transaction, hash);
  await b.stop();
});

test('deploy page: changed input, a normal payment and a wrong sender are not accepted', async () => {
  const b = await bench();
  const payment = await rpc('eth_sendTransaction', [{ from: accounts[0], to: accounts[1], value: '0x1' }]);
  // Same contract with one changed byte in the trailing compiler note.
  const input = build.creation.slice(0, -8) + (build.creation.slice(-8, -6) === 'ff' ? '00' : 'ff') + build.creation.slice(-6);
  const changed = await rpc('eth_sendTransaction', [{ from: accounts[0], data: input, gas: '0x5f5e10' }]);
  for (const hash of [payment, changed]) {
    await deliver(b, hash);
    const s = await b.api.status();
    assert.deepEqual([s.phase, s.state, s.canSend, b.record()], ['over', 'other', true, null]);
  }
  // The page asks the wallet's network who sent a pasted hash.
  const hash = await rpc('eth_sendTransaction', [{ from: accounts[1], data: build.creation, gas: '0x5f5e10' }]);
  assert.equal(await flow.sentByMe(b.provider, hash), 'no');
  assert.equal(await flow.sentByMe(b.provider, changed), 'yes');
  assert.equal(await flow.sentByMe(b.provider, '0x' + '78'.repeat(32)), 'missing');
  await b.stop();
  // With an address named at the start, the checker refuses any other sender by itself.
  const pinned = await bench({ wallet: accounts[0] });
  await deliver(pinned, hash);
  assert.deepEqual([(await pinned.api.status()).state, pinned.record()], ['other', null]);
  await pinned.stop();
});

test('deploy page: an unknown outcome is never repeated, and a found hash settles it', async () => {
  let lost = '';
  const b = await bench({ answerWallet: async (m, _p, next) => {
    if (m !== 'eth_sendTransaction') return next();
    lost = await next();
    throw { code: -32603, message: 'connection lost' };
  } });
  assert.equal((await b.send()).outcome, 'unknown');
  assert.equal(b.notes.read().step, 'asking');
  assert.equal(await flow.movedSince(b.provider, b.notes.read()), 'yes');
  assert.equal((await b.send()).outcome, 'unknown');
  await b.restart();
  assert.equal((await b.send()).outcome, 'unknown', 'a restart does not forget');
  assert.equal(b.world.sent, 1);
  const pasted = flow.cleanHash(' https://testnet.bscscan.com/tx/' + lost + ' ');
  assert.equal(pasted, lost);
  await deliver(b, pasted);
  assert.equal(b.record().transaction, lost);
  assert.equal(b.notes.read(), null);
  await b.stop();
  for (const odd of [undefined, '0x12', { hash: 1 }]) {
    const c = await bench({ answerWallet: async (m, _p, next) => m === 'eth_sendTransaction' ? odd : next() });
    assert.equal((await c.send()).outcome, 'unknown');
    assert.equal(await flow.movedSince(c.provider, c.notes.read()), 'no');
    await c.stop();
  }
});

test('deploy page: a hash the network never shows can be replaced only by a visible vault, or after ten minutes', async () => {
  const b = await bench();
  const missing = '0x' + '9a'.repeat(32), other = '0x' + 'bc'.repeat(32);
  await deliver(b, missing);
  assert.deepEqual([(await b.api.status()).state, (await b.api.status()).canSend], ['unseen', false]);
  assert.equal((await b.api.submit(other)).code, 409);
  const faster = await rpc('eth_sendTransaction', [{ from: accounts[0], data: build.creation, gas: '0x5f5e10' }]);
  await deliver(b, faster);
  assert.equal(b.record().transaction, faster);
  await b.stop();
  const c = await bench();
  await deliver(c, missing);
  c.world.clock += 11 * 60 * 1000;
  const s = await c.api.status();
  assert.deepEqual([s.lost, s.canSend], [true, true]);
  assert.equal((await c.send()).outcome, 'sent');
  assert.equal(c.world.sent, 1);
  await c.stop();
});

test('deploy page: two tabs, a missing notebook and a poor wallet cannot cause a send', async () => {
  const b = await bench();
  assert.equal((await b.send({ locks: { request: (_n: string, _o: unknown, job: any) => job(null) } })).outcome, 'busy');
  await assert.rejects(b.send({ notes: flow.notebook({ getItem: () => null, setItem() {}, removeItem() {} }) }), /cannot keep/);
  b.world.answerWallet = async (m, _p, next) => m === 'eth_getBalance' ? '0x1' : next();
  assert.equal((await flow.survey(b.provider, b.plan)).state, 'poor');
  assert.equal((await b.send()).outcome, 'changed');
  b.world.answerWallet = async (m, _p, next) => { if (m === 'eth_estimateGas') throw Error('reverted'); return next(); };
  assert.equal((await flow.survey(b.provider, b.plan)).state, 'noFee');
  assert.equal((await b.send({ plan: { ...b.plan, creationHash: zeroHash } })).outcome, 'newPlan');
  assert.equal(b.world.sent, 0);
  await b.stop();
});

test('deploy page: other sites, other names and other content are turned away', async () => {
  const b = await bench();
  const { port } = new URL(b.address), here = '127.0.0.1:' + port, hash = '0x' + 'de'.repeat(32);
  const ask = (method: string, path: string, headers: Record<string, string>, body = '') => new Promise<any>((done, fail) => {
    const r = httpRequest({ host: '127.0.0.1', port, method, path, headers: { host: here, ...headers } }, answer => {
      let text = ''; answer.on('data', d => text += d); answer.on('end', () => done({ code: answer.statusCode, headers: answer.headers, text }));
    });
    r.on('error', fail); r.end(body);
  });
  const good = { origin: 'http://' + here, 'content-type': 'application/json' }, body = JSON.stringify({ hash });
  for (const host of ['evil.example', 'evil.example:' + port, 'localhost:' + port, '127.0.0.1'])
    for (const [method, path] of [['GET', '/'], ['GET', '/status'], ['GET', '/plan'], ['POST', '/transaction']])
      assert.equal((await ask(method, path, { ...good, host }, method === 'POST' ? body : '')).code, 421, host + path);
  const bad: Record<string, string>[] = [{ ...good, origin: 'https://evil.example' }, { ...good, origin: 'null' }, { 'content-type': 'application/json' },
    { ...good, 'content-type': 'text/plain' }, { ...good, 'sec-fetch-site': 'cross-site' }, { ...good, origin: 'http://localhost:' + port }];
  for (const headers of bad) assert.equal((await ask('POST', '/transaction', headers, body)).code, 403);
  assert.equal((await ask('GET', '/status', { 'sec-fetch-site': 'cross-site' })).code, 403);
  for (const content of ['', '{', 'null', '[]', '{}', JSON.stringify({ hash: 'x' }), JSON.stringify({ hash: [hash] }), JSON.stringify({ hash, vault: TOKEN }),
    JSON.stringify({ hash, path: '../x' }), JSON.stringify({ hash: hash + ' '.repeat(300) })])
    assert.equal((await ask('POST', '/transaction', good, content)).code, 400, content.slice(0, 40));
  for (const path of ['/../server.mjs', '/local/progress.json', '/page/page.js', '/%2e%2e/server.mjs', '/status?x=1', '//evil.example/'])
    assert.equal((await ask('GET', path, {})).code, 404, path);
  for (const method of ['PUT', 'DELETE', 'OPTIONS']) assert.equal((await ask(method, '/transaction', good)).code, 405);
  const page = await ask('GET', '/', {});
  assert.equal(page.code, 200);
  assert.match(page.headers['content-security-policy'], /default-src 'none'; script-src 'self';.*frame-ancestors 'none'/);
  assert.equal(page.headers['access-control-allow-origin'], undefined);
  assert.doesNotMatch(page.text, /<script(?! type="module" src="\/page\.js")|style=|https?:/);
  assert.equal((await b.api.status()).phase, 'ready');
  assert.equal(existsSync(b.stateFile), false);
  await b.stop();
});

test('deploy page: damaged local files stop it instead of being guessed at', async () => {
  const b = await bench();
  writeFileSync(b.recordFile, '{"chainId":97}');
  const s = await b.api.status();
  assert.deepEqual([s.phase, s.canSend], ['blocked', false]);
  assert.equal((await b.api.submit('0x' + '12'.repeat(32))).code, 409);
  assert.equal(readFileSync(b.recordFile, 'utf8'), '{"chainId":97}');
  await b.stop();
  writeFileSync(b.recordFile, 'null');
  const options = { build, read: rpc, recordFile: b.recordFile, stateFile: b.stateFile, automatic: false };
  assert.equal(createSite(options).status().phase, 'ready');
  writeFileSync(b.stateFile, '{"hash":"0x12"}');
  assert.throws(() => createSite(options), /cannot be read/);
});

test('the retired council vaults cannot be created on chain 97', async () => {
  const seats = Array.from({ length: 9 }, (_, i) => '0x' + String(i + 1).padStart(40, 'c'));
  const refusal = toFunctionSelector('LocalOnly()');
  for (const [file, name] of [['SavingsVault', 'SavingsVault'], ['GoalVault', 'GoalVault']]) {
    const { abi, bytecode } = JSON.parse(readFileSync(new URL('../artifacts/contracts/' + file + '.sol/' + name + '.json', import.meta.url), 'utf8'));
    const data = encodeDeployData({ abi, bytecode, args: [TOKEN, seats, [300, 60, 3600, 86400, 86400], 3600, 1800] });
    await assert.rejects(rpc('eth_call', [{ from: accounts[0], data, gas: '0xf42400' }, 'latest']), (error: any) =>
      JSON.stringify([error.message, error.data, error.cause?.message]).match(/LocalOnly/) !== null || JSON.stringify(error.data ?? '').includes(refusal));
  }
});

test('deploy page: a build with unknown or filled fixed values is refused', () => {
  assert.throws(() => checkBuild({ ...build, slots: { ...build.slots, council: [1] } }), /fixed value names/);
  const start = build.slots.token[0];
  assert.throws(() => checkBuild({ ...build, runtime: build.runtime.slice(0, 2 + start * 2) + '01' + build.runtime.slice(4 + start * 2) }), /fixed value place/);
});

test('deploy page: wallets are found by announcement first, then the older way', () => {
  const host: any = new EventTarget();
  const provider = { request() {} }, second = { request() {} };
  host.ethereum = { request() {}, isMetaMask: true };
  let list: any[] = [];
  host.addEventListener('eip6963:requestProvider', () => {
    for (const p of [provider, provider, second]) host.dispatchEvent(Object.assign(new Event('eip6963:announceProvider'),
      { detail: { provider: p, info: { name: p === second ? '<b>x</b>' : 'Test Wallet', icon: 'https://evil.example/x.png' } } }));
    host.dispatchEvent(Object.assign(new Event('eip6963:announceProvider'), { detail: null }));
  });
  flow.findWallets(host, (found: any[]) => { list = found; });
  assert.deepEqual(list.map(w => [w.name, w.icon]), [['Test Wallet', null], ['Browser wallet', null]]);
  const old: any = new EventTarget();
  old.ethereum = { request() {}, isMetaMask: true };
  flow.findWallets(old, (found: any[]) => { list = found; });
  assert.deepEqual(list.map(w => w.name), ['MetaMask']);
});
