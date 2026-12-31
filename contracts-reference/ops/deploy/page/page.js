import { amount, cleanHash, codeOf, connect, findWallets, movedSince, notebook, reasonOf, report, sendOnce, sentByMe,
  survey, switchNetwork } from '/flow.js'

const area = document.getElementById('action')
const news = document.getElementById('news')
const REFRESH = 2000
let plan = null
let server = null // Last answer from the local checker.
let wallets = []
let wallet = null
let view = null // What the chosen wallet told us.
let busy = null // Words shown while something is running.
let problem = null // A request that ended without a clear answer, or a browser without notes.
let sending = false
let drawn = ''
let moved = null
let notes = null

const api = {
  async status() {
    const answer = await fetch('/status')
    if (!answer.ok) throw Error('No answer')
    return answer.json()
  },
  async submit(hash) {
    const answer = await fetch('/transaction', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hash }) })
    const body = await answer.json()
    if (answer.ok) server = body
    return { ok: answer.ok, conflict: answer.status === 409, error: body.error }
  },
}

function make(tag, props = {}, ...children) {
  const { dataset, className, ...rest } = props
  const node = Object.assign(document.createElement(tag), rest)
  if (className) node.className = className
  node.append(...children.filter(child => child !== null && child !== undefined))
  return node
}
const say = text => { if (news.textContent !== text) news.textContent = text }
const button = (text, onclick, className = '') => make('button', { type: 'button', onclick, className, disabled: !!busy }, text)
const link = (text, path) => make('a', { href: plan.scan + path, target: '_blank', rel: 'noopener noreferrer', className: 'link' }, text)
const short = address => address.slice(0, 6) + '…' + address.slice(-4)
const rows = list => make('dl', {}, ...list.map(([name, value]) =>
  make('div', {}, make('dt', {}, name), make('dd', {}, value))))
const title = text => make('h2', { id: 'action-title', tabIndex: -1 }, text)
const p = text => make('p', {}, text)

function draw(key, build) {
  const full = key + '|' + busy
  if (full === drawn) return
  drawn = full
  const held = area.contains(document.activeElement)
  const typed = area.querySelector('input')?.value
  area.replaceChildren(...build().filter(Boolean))
  const input = area.querySelector('input')
  if (input && typed) input.value = typed
  if (held) document.getElementById('action-title')?.focus()
}

async function work(words, job) {
  if (busy) return
  busy = words
  say(words)
  render()
  let message = ''
  try { message = await job() ?? '' } catch (error) {
    const code = codeOf(error)
    message = code === 4001 ? 'You cancelled in your wallet. Nothing was sent.' :
      code === -32002 ? 'Your wallet already has a window open. Finish or close it first.' :
        'That did not work. Check your wallet and connection, then try again. Reason: ' + (reasonOf(error) || 'none given')
  }
  busy = null
  say(message)
  render()
}

async function look() {
  view = null
  const answer = await survey(wallet.provider, plan)
  view = answer.state === 'changed' ? await survey(wallet.provider, plan) : answer
}
const choose = next => work('Waiting for ' + next.name + '.', async () => {
  if (wallet) for (const name of ['accountsChanged', 'chainChanged']) wallet.provider.removeListener?.(name, refresh)
  wallet = next
  view = null
  for (const name of ['accountsChanged', 'chainChanged']) wallet.provider.on?.(name, refresh)
  try { await connect(wallet.provider) } catch (error) { wallet = null; throw error }
  await look()
})
function refresh() {
  if (!wallet || sending || busy) return
  void work('Reading your wallet again.', look)
}

function send() {
  sending = true
  void work('Check the request in your wallet, then approve it there.', async () => {
    let answer
    try { answer = await sendOnce({ provider: wallet.provider, account: view.account, plan, notes, api, locks: navigator.locks }) }
    finally { sending = false }
    if (answer.outcome === 'sent') { await deliver(answer.hash); return '' }
    if (answer.outcome === 'newPlan') { await start(); return 'The contract on this computer changed. Read the new fingerprint, then try again.' }
    if (answer.outcome === 'changed') { await look(); return 'Your wallet changed. Check the details, then try again.' }
    return { declined: 'You cancelled in your wallet. Nothing was sent.',
      refused: 'Your wallet refused this request. Nothing was sent. Reason: ' + (answer.reason || 'none given'),
      busy: 'Another tab of this page is already asking your wallet. Finish there.',
      known: 'A transaction is already being checked.' }[answer.outcome] ?? ''
  })
}
async function deliver(hash) {
  try {
    const answer = await report({ hash, notes, api })
    problem = answer.ok ? null : answer.error
    return answer
  } catch {
    problem = 'The local checker did not answer. Your transaction is noted in this browser and will be passed on when the checker is back.'
    return { ok: false }
  }
}

function paste() {
  const input = make('input', { id: 'hash', autocomplete: 'off', spellcheck: false, placeholder: '0x…' })
  const form = make('form', { className: 'stack', onsubmit(event) {
    event.preventDefault()
    const hash = cleanHash(input.value)
    if (!hash) return say('A transaction hash starts with 0x and has 64 characters after it.')
    void work('Looking for that transaction.', async () => {
      const found = await sentByMe(wallet.provider, hash)
      if (found !== 'yes') return { locked: 'Unlock your wallet first.', wrong: 'Switch your wallet to BNB Smart Chain Testnet first.',
        missing: 'The network does not know that transaction yet. Wait a minute, then try again.',
        no: 'That transaction came from another address, so it was not used.' }[found]
      const answer = await deliver(hash)
      return answer.ok ? '' : problem
    })
  } }, make('label', { htmlFor: 'hash' }, 'Transaction hash from your wallet', input),
  make('button', { type: 'submit', disabled: !!busy }, 'Check this transaction'))
  return form
}

const pickWallet = lead => wallets.length
  ? [p(lead), make('div', { className: 'wallets' }, ...wallets.map(w =>
      make('button', { type: 'button', disabled: !!busy, onclick: () => choose(w) },
        w.icon ? make('img', { src: w.icon, alt: '' }) : null, w.name)))]
  : [p('No wallet was found in this browser. Open this page in the browser where your wallet is installed, then reload it.')]

function ready() {
  const failed = server.phase === 'over'
    ? p(server.state === 'failed' ? 'The last transaction failed on the network, so no vault was created. You can try again.'
      : 'The last transaction did not create the vault. ' + server.reason)
    : null
  if (!wallet || !view) return draw('pick' + wallets.length + server.phase + wallets.map(w => w.name), () =>
    [title('Choose your wallet'), failed, ...pickWallet('Use the wallet you want to deploy from. Connecting does not send anything.')])
  const other = wallets.length > 1 || view.state === 'locked' ? button('Use another wallet', () => { wallet = view = null; say(''); render() }, 'text') : null
  if (view.state === 'locked') return draw('locked', () => [title('Your wallet is locked'), p('Unlock it, then connect again.'),
    button('Connect ' + wallet.name, () => choose(wallet), 'main'), other])
  if (view.state === 'wrong') return draw('wrong' + view.account, () => [title('Your wallet is on another network'),
    rows([['Your address', view.account], ['Network', 'Not BNB Smart Chain Testnet']]),
    p('The vault can only be created on BNB Smart Chain Testnet, chain 97.'),
    button('Switch network', () => work('Approve the switch in your wallet.', async () => {
      const done = await switchNetwork(wallet.provider, plan)
      await look()
      return done ? '' : 'Your wallet is still on another network.'
    }), 'main'), other])
  const facts = [['Network', 'BNB Smart Chain Testnet'], ['Your address', view.account],
    ['Your balance', amount(view.balance) + ' tBNB'],
    ['Estimated fee', view.fee ? 'About ' + amount(view.fee) + ' tBNB' : 'Not available']]
  return draw([view.state, view.account, view.balance, view.fee, server.phase].join(), () => [
    title(view.state === 'ready' ? 'Ready to deploy' : view.state === 'poor' ? 'You need a little test BNB' : 'The fee cannot be estimated'),
    failed, rows(facts),
    ...view.state === 'ready'
      ? [button('Deploy the vault', send, 'main'), p('Your wallet shows the final fee before you approve. It asks once.')]
      : view.state === 'poor'
        ? [p('Test BNB is free and has no value. Get some for the address above, then check again.'),
          button('Check again', refresh, 'main'),
          make('a', { href: 'https://www.bnbchain.org/en/testnet-faucet', target: '_blank', rel: 'noopener noreferrer', className: 'link' }, 'Open the BNB Chain faucet')]
        : [p('The network did not accept a trial run of this contract, so nothing can be sent now. Check your connection, then try again.'),
          button('Try again', refresh, 'main')], other])
}

function steps(level) {
  return make('ol', { className: 'steps' }, ...['Sent', 'In a block', 'Final', 'Checked'].map((name, i) =>
    make('li', { className: i < level ? 'done' : i === level ? 'now' : '' }, make('i'), name,
      make('span', { className: 'hidden' }, i < level ? ', done' : ', not yet'))))
}

function watching() {
  const s = server
  if (s.state === 'altered') return draw('altered' + s.reason, () => [title('Do not use this contract'),
    p('A contract was created, but it did not pass the check. The app stays off.'), p(s.reason),
    rows([['Transaction', s.hash], ['Contract', s.vault ?? 'Unknown']]),
    button('Check again', () => work('Checking again.', async () => { await api.submit(s.hash); return '' }), 'main'),
    link('See the transaction on BscScan', '/tx/' + s.hash)])
  const level = { waiting: 1, confirming: 2 }[s.state] ?? 0
  const words = { checking: 'Reading the network.', unseen: 'The network has not shown your transaction yet.',
    waiting: 'The network has your transaction. It is waiting for a block.', confirming: 'It is in a block. Waiting until that block is final.' }[s.state]
  if (!busy) say(s.trouble ?? '')
  return draw(['watch', s.state, s.hash, s.lost, !!wallet, wallets.length, moved].join(), () => [title('Your transaction is sent'), steps(level), p(words),
    p('You can close or reload this page. The check carries on, and nothing is sent again.'),
    rows([['Transaction', s.hash]]), link('See it on BscScan', '/tx/' + s.hash),
    ...s.lost ? recovery('More than ten minutes have passed. If you sped the transaction up in your wallet, it now has a new hash.', false) : []])
}

function recovery(lead, unanswered) {
  if (!wallet) return [p(lead), ...pickWallet('Connect the wallet you used, so this page can look with you.')]
  const again = () => work('Reading your address.', async () => {
    moved = unanswered ? await movedSince(wallet.provider, notes.read()) : 'unclear'
    return moved === 'wrong' ? 'Switch your wallet to BNB Smart Chain Testnet first.' : ''
  })
  return [p(lead), paste(),
    moved && moved !== 'wrong' ? make('div', { className: 'stack' },
      p(moved === 'no' ? 'Your address has sent nothing since that request.'
        : 'Your address may have sent something since that request. Look at its list on BscScan for a contract creation.'),
      p('Only start again if no wallet window is open and your wallet shows no waiting transaction.'),
      button('Nothing was sent, start again', () => { startOver() })) : button('My wallet shows nothing was sent', again)]
}
let restarted = null
function startOver() {
  moved = null
  restarted = server.hash
  notes.clear()
  say('')
  render()
}

function unknown() {
  const note = notes.read()
  draw('unknown' + moved + !!wallet + wallets.length + note?.from, () => [title('Did your wallet send it?'),
    p('The wallet request ended without a clear answer. Nothing will be sent again until this is settled.'),
    p('Open your wallet and look at its activity. If a wallet window is still waiting, finish it there.'),
    note?.from ? link('See your address on BscScan', '/address/' + note.from) : null,
    ...recovery('If there is a new transaction, copy its hash and paste it here.', true)])
}

function done() {
  const r = server.record
  draw('done' + r.vault + server.depositsOpen, () => [title('The vault is on'), steps(4),
    p('The network holds exactly the contract built on this computer. The app has its address.'),
    rows([['Vault', r.vault], ['Deployed by', r.deployer], ['Block', r.block],
      ...server.depositsOpen === null ? [] : [['New deposits', server.depositsOpen ? 'Open' : 'Paused']],
      ['Code on the network', r.runtimeHash]]),
    link('See the vault on BscScan', '/address/' + r.vault),
    p('Next: reload the Blintra app on this computer and try a small deposit. The public site changes only after a new release.')])
  if (!busy) say('')
}

function render() {
  if (!server || !plan) return draw('offline', () => [title('The local checker is not answering'),
    p('Go back to the window where you started this page. Start it again if it stopped. This page reconnects by itself.')])
  if (server.phase === 'blocked') return draw('blocked', () => [title('The app’s record needs attention'), p(server.reason)])
  if (server.phase === 'done') return done()
  if (server.phase === 'watching' && !(server.lost && restarted === server.hash)) return watching()
  if (sending) return draw('sending', () => [title('Look at your wallet'),
    p('Approve or cancel the request there. Keep this page open.'),
    p('The request creates one contract and sends no tBNB beyond the network fee.')])
  let note
  try { note = notes.read() } catch { note = null; problem ??= 'storage' }
  if (problem === 'storage') return draw('storage', () => [title('This browser cannot keep a note'),
    p('The page needs to remember a sent transaction, so that it never sends twice. Leave private browsing or allow site data for this address, then reload.')])
  if (note?.step === 'sent') return draw('sent' + problem, () => [title('Your transaction is sent'), steps(0),
    p(problem ?? 'Passing it to the local checker.'), rows([['Transaction', note.hash]]), link('See it on BscScan', '/tx/' + note.hash),
    button('Try again now', () => work('Passing it on.', async () => { await deliver(note.hash); return '' }))])
  if (note) return unknown()
  return ready()
}

async function poll() {
  try {
    server = await api.status()
    if (plan?.creationHash !== server.creationHash && !sending) await start()
    const note = notes.read()
    if (note && (server.phase === 'done')) notes.clear()
    else if (note?.step === 'sent' && !busy && server.phase !== 'watching') await deliver(note.hash)
    else if (note?.step === 'sent' && server.hash === note.hash) notes.clear()
  } catch { server = null }
  render()
  setTimeout(poll, document.hidden ? REFRESH * 3 : REFRESH)
}
async function start() {
  const answer = await fetch('/plan')
  if (!answer.ok) throw Error('No plan')
  plan = await answer.json()
  document.getElementById('fingerprint').textContent = plan.creationHash
  if (wallet && !busy) await look()
}

try {
  localStorage.setItem('blintra-check', '1')
  localStorage.removeItem('blintra-check')
  if (!navigator.locks) throw Error()
  notes = notebook(localStorage)
} catch {
  problem = 'storage'
  notes = { read: () => null, write() { throw Error() }, clear() {} }
}
window.addEventListener('storage', render)
findWallets(window, list => { wallets = list; render() })
void poll()
