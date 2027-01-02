import { CHAIN, amount, codeOf, connect, findWallets, reasonOf, switchNetwork } from '/flow.js'

const area = document.getElementById('action'), news = document.getElementById('news'), KEY = 'blintra-proof'
const wait = ms => new Promise(done => setTimeout(done, ms))
let wallets = [], wallet = null, busy = false, plan

function make(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}
const say = text => { news.textContent = text }
const button = (text, onclick, className = '') => make('button', { type: 'button', className, onclick }, text)
const draw = (title, ...rest) => {
  area.replaceChildren(make('h2', { id: 'action-title', tabIndex: -1 }, title), ...rest)
  for (const b of area.querySelectorAll('button')) b.disabled = busy
}
const short = code => code.slice(0, 6) + '…' + code.slice(-4)
const rows = list => make('dl', {}, ...list.map(([name, value]) => make('div', {}, make('dt', {}, name), make('dd', {}, value))))

async function work(words, job) {
  if (busy) return
  busy = true
  say(words)
  for (const b of area.querySelectorAll('button')) b.disabled = true
  let message = ''
  try { message = await job() ?? '' } catch (error) {
    message = codeOf(error) === 4001 ? 'You cancelled in your wallet. Nothing was sent.' :
      'That did not work. Check your wallet and connection, then try again. Reason: ' + (reasonOf(error) || 'none given')
  }
  busy = false
  for (const b of area.querySelectorAll('button')) b.disabled = false
  say(message)
}
const account = async () => (await wallet.request({ method: 'eth_accounts' }))?.[0]?.toLowerCase()

function start() {
  draw('Choose your wallet', make('p', {}, 'Any wallet with a little tBNB will do. It gets no power over the contract.'),
    wallets.length ? make('div', { className: 'wallets' }, ...wallets.map(w => button(w.name, () => work('Waiting for ' + w.name + '.', async () => {
      wallet = w.provider
      await connect(wallet)
      await ready()
    })))) : make('p', {}, 'No wallet was found in this browser.'))
}
async function ready() {
  if (await wallet.request({ method: 'eth_chainId' }) !== CHAIN) await switchNetwork(wallet, plan)
  const from = await account(), step = { from, data: plan.creation, value: '0x0' }
  const [gas, price, held] = (await Promise.all([wallet.request({ method: 'eth_estimateGas', params: [step] }),
    wallet.request({ method: 'eth_gasPrice' }), wallet.request({ method: 'eth_getBalance', params: [from, 'latest'] })])).map(BigInt)
  const limit = gas * 6n / 5n, back = button('Choose another wallet', () => { wallet = null; say(''); start() })
  const facts = rows([['Wallet', short(from)], ['Fee, about', amount(gas * price) + ' tBNB'], ['For the vault', short(plan.vault)]])
  if (held < limit * price) return draw('Not enough tBNB', facts, make('p', {}, 'Get free test BNB first, then choose the wallet again.'), back)
  draw('Check before you approve', facts, button('Create the contract', () => work('Check the request in your wallet, then approve it there.', async () => {
    // The wallet may have moved to another account or network since the page was drawn.
    if (await account() !== from || await wallet.request({ method: 'eth_chainId' }) !== CHAIN) { await ready(); return 'Your wallet changed. Check the details, then try again.' }
    const hash = (await wallet.request({ method: 'eth_sendTransaction', params: [{ ...step, gas: '0x' + limit.toString(16) }] })).toLowerCase()
    try { localStorage.setItem(KEY, hash) } catch { /* Only needed after a refresh. */ }
    return follow(hash)
  }), 'main'), back)
}
async function follow(hash) {
  draw('Sent', make('p', {}, 'Keep this page open.'), make('p', {}, make('a', { href: plan.scan + '/tx/' + hash, target: '_blank', rel: 'noreferrer' }, 'View on BscScan')))
  for (let i = 0; i < 60; i++) {
    say('Waiting for the network, then checking the code.')
    const answer = await fetch('/made/' + hash, { method: 'POST' }).then(r => r.ok ? r.json() : null).catch(() => null)
    if (answer?.state === 'done') { finished(answer.record); return '' }
    if (answer?.state === 'other') { forget(); draw('That did not create the proof contract', make('p', {}, answer.reason), button('Start again', () => { say(''); start() })); return '' }
    await wait(3000)
  }
  draw('Still waiting', make('p', {}, 'The network has not confirmed it yet. Do not send it again.'), button('Look again', () => work('Looking.', () => follow(hash)), 'main'),
    button('It was cancelled in my wallet', () => { forget(); say(''); start() }))
  return ''
}
const forget = () => { try { localStorage.removeItem(KEY) } catch { /* Nothing was kept. */ } }
function finished(record) {
  forget()
  draw('Done', make('p', {}, 'The contract is on the test network, and its code is exactly the code on this computer. The address was saved for the app. The website changes with the next update.'),
    rows([['Contract', record.proof]]), make('p', {}, 'You can close this window.'))
}
plan = await (await fetch('/plan')).json()
let sent = null
try { sent = localStorage.getItem(KEY) } catch { /* Nothing was kept. */ }
if (plan.record) finished(plan.record)
else {
  findWallets(window, found => { wallets = found; if (!wallet && !busy && !sent) start() })
  if (/^0x[0-9a-f]{64}$/.test(sent ?? '')) void work('Looking.', () => follow(sent))
  else { sent = null; start() }
}
