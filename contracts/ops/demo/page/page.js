import { CHAIN, codeOf, connect, findWallets, reasonOf, switchNetwork } from '/flow.js'

const area = document.getElementById('action'), news = document.getElementById('news')
const wait = ms => new Promise(done => setTimeout(done, ms))
let wallets = [], wallet = null, busy = false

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
async function read(saver) {
  const answer = await fetch('/saver/' + saver, { method: 'POST' }), body = await answer.json()
  if (!answer.ok) throw Error(body.error)
  return body
}
const account = async () => (await wallet.request({ method: 'eth_accounts' }))?.[0]?.toLowerCase()

function start() {
  draw('Choose your demo wallet', make('p', {}, 'Use the separate demo account, never the account with your own savings.'),
    wallets.length ? make('div', { className: 'wallets' }, ...wallets.map(w => button(w.name, () => work('Waiting for ' + w.name + '.', async () => {
      wallet = w.provider
      await connect(wallet)
      await look()
    })))) : make('p', {}, 'No wallet was found in this browser.'))
}
async function look() {
  if (await wallet.request({ method: 'eth_chainId' }) !== CHAIN) await switchNetwork(wallet, await (await fetch('/plan')).json())
  const saver = await account(), found = await read(saver)
  if (found.saved) return finished(found.record)
  const again = button('Look again', () => work('Reading the goals.', look))
  // A wallet only names the accounts that were connected to this page, so the other one has to be connected first.
  const other = button('Use another account', () => work('Choose the demo account in your wallet.', async () => {
    await wallet.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] }).catch(error => {
      if (codeOf(error) === 4001) throw error
      return connect(wallet) // Some wallets do not know this request.
    })
    await look()
  }))
  const back = button('Choose another wallet', () => { wallet = null; say(''); start() })
  if (!found.ready) return draw('Not ready yet', make('p', {}, found.reason), rows([['Account', short(saver)]]),
    make('p', {}, 'Wrong account? Switch to the demo account in your wallet and connect it to this page.'), other, again, back)
  const { record, request } = found
  const sure = make('input', { type: 'checkbox', id: 'sure', style: 'width:24px;min-height:24px' })
  const go = button('Make this one amount public', () => {
    if (!sure.checked) return say('Tick the box first.')
    void work('Check the request in your wallet, then approve it there.', async () => {
      // The wallet may have moved to another account since the page was drawn.
      if (await account() !== saver || await wallet.request({ method: 'eth_chainId' }) !== CHAIN) { await look(); return 'Your wallet changed. Check the details, then try again.' }
      await wallet.request({ method: 'eth_sendTransaction', params: [{ from: saver, to: request.to, data: request.data, value: '0x0' }] })
      for (let i = 0; i < 40; i++) {
        say('Sent. Waiting for the network.')
        await wait(3000)
        const now = await read(saver).catch(() => null)
        if (now?.saved) { finished(now.record); return '' }
      }
      draw('Waiting for the network', make('p', {}, 'It was sent, but the network has not confirmed it yet. Press Look again in a minute.'), again)
      return ''
    })
  }, 'main')
  draw('Check before you approve', rows([['Account', short(saver)], ['Lock ends', new Date(record.until * 1000).toLocaleString()],
    ['Amount that becomes public', short(record.amount)], ['Goal that stays closed', short(record.closed)]]),
  make('label', { style: 'display:flex;gap:12px;align-items:center' }, sure, make('span', {}, 'This is my demo account. Everybody may read the amount in this lock, for ever.')), go, other)
}
function finished(record) {
  draw('Done', make('p', {}, 'Everybody can now read the amount in the lock that ends on ' + new Date(record.until * 1000).toLocaleString() + '. This is final on the test network. Only the Blintra website has not changed yet. It shows the lock after the next update.'),
    make('p', {}, 'Leave this demo account alone from now on, except for releasing a short lock. You can close this window.'))
}
findWallets(window, found => { wallets = found; if (!wallet) start() })
start()
