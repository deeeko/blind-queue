import { poolNames, type SamplePool } from '../logic/pool'
import { deployment } from '../logic/network'
import { demoLock } from '../logic/demo-lock'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Consent } from './Consent'
import { WalletCheck } from './WalletCheck'
import mark from '../../../landing/img/mark.svg'
import bnb from '../bnb.svg'
import { Button, Icon } from './ui'

const menu = {
  Dashboard: 'dashboard',
  Savings: 'goal',
  Deposit: 'deposit',
  'Ask to withdraw': 'request',
  'Round & result': 'round',
  Collect: 'wallet',
  Activity: 'activity',
  'On-chain checks': 'round',
  'Privacy & help': 'help',
} as const
export type View = keyof typeof menu | 'Savings goal' | 'Watch the demo' | 'On-chain checks' | 'Check a proof'
export function Shell({
  testnet = false,
  mode,
  cover,
  canCollect,
  account,
  view,
  go,
  wallet,
  connected,
  children,
}: {
  testnet?: boolean
  cover: () => void
  canCollect: boolean
  mode: SamplePool
  view: View
  go: (next: View) => void
  wallet: () => void
  connected: boolean
  children: ReactNode
  account: 'A' | 'B'
}) {
  const [collapsed, collapse] = useState(false)
  const drawer = useRef<HTMLDialogElement>(null)
  const [expanded, setExpanded] = useState(false)
  const closeDrawer = () => {
    setExpanded(false)
    drawer.current?.close()
  }
  const title=(name:View)=>testnet && name==='Ask to withdraw'?'Withdrawals':name
  const section = view === 'Savings goal' ? 'Savings' :
    view === 'Watch the demo' || view === 'On-chain checks' || view === 'Check a proof' ? 'Privacy & help' : view
  const links = (
    <nav aria-label="Dashboard navigation">
      {(Object.keys(menu) as (keyof typeof menu)[]).filter(name =>
        testnet ? ['Dashboard', 'Savings', 'Deposit', 'Ask to withdraw', 'Activity', 'Privacy & help'].includes(name) :
          name !== 'On-chain checks' && (name !== 'Collect' || canCollect || view === name)
      ).map((name) => (
        <button
          key={name}
          title={title(name)}
          aria-label={title(name)}
          aria-current={section === name ? 'page' : undefined}
          onClick={() => {
            closeDrawer()
            go(name)
          }}
        >
          <Icon name={menu[name]} />
          <span>{title(name)}</span>
        </button>
      ))}
    </nav>
  )
  return (
    <div className={'workspace' + (collapsed ? ' compact' : '')}>
      <a className="skip" href="#main" onClick={e => {
        // The address stays as it is, because a link to a proof holds its key there.
        e.preventDefault()
        const main = document.getElementById('main')
        main?.focus()
      }}>
        Skip to content
      </a>
      <header>
        <div className="mast">
          <button
            className="nav-toggle"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => collapse(!collapsed)}
          >
            <Icon name="sidebar" />
          </button>
          <button
            className="nav-mobile"
            aria-label="Menu"
            aria-expanded={expanded}
            onClick={() => {
              cover()
              setExpanded(true)
              drawer.current?.showModal()
            }}
          >
            <Icon name="menu" />
          </button>
          <a href="/" className="brand">
            <img src={mark} alt="" />
            blintra
          </a>
          <div className="network">
            <img alt="" src={bnb} />
            BSC Testnet
          </div>
          <Button onClick={wallet}>
            <Icon name="wallet" />
            {import.meta.env.MODE === 'simulation' && connected ? 'Sample wallet' : connected ? 'Connected' : 'Connect wallet'}
          </Button>
        </div>
      </header>
      <dialog
        ref={drawer}
        className="drawer"
        aria-label="Navigation"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            closeDrawer()
          }
        }}
        onClose={() => setExpanded(false)}
      >
        <div className="row">
          <strong>Blintra</strong>
          <button aria-label="Close menu" onClick={closeDrawer}>
            <Icon name="cancel" />
          </button>
        </div>
        {links}
      </dialog>
      <div className="layout">
        <div className="rail">
          {links}
          <div className="rail-foot">
            <Icon name="lock" />
            <span>
              Test money only.
              <br />
              Not audited.
            </span>
          </div>
        </div>
        <main id="main" tabIndex={-1}>
          <div className="title">
            <h1 tabIndex={-1}>{title(view)}</h1>
            <span className="sample">
              <Icon name="round" />
              {testnet ? (view === 'Watch the demo' && !demoLock ? 'Illustration · sample numbers' : deployment ? 'Testnet · Test money' : 'Testnet · Read only') : connected && view !== 'Watch the demo'
                ? 'Example with sample numbers · Wallet ' + account + ' · ' + poolNames[mode]
                : 'Example with sample numbers'}
            </span>
          </div>
          {children}
          <footer>
            <span>BNB Smart Chain Testnet (97)</span>
            <a href="/terms.html" target="_blank" rel="noreferrer">
              Withdrawal terms
            </a>
            <span>Test money only. Not audited.</span>
          </footer>
        </main>
      </div>
    </div>
  )
}

export function Wallet({
  suggestedPool,
  account,
  switchSample,
  connected,
  close,
  connect,
  disconnect,
}: {
  connected: boolean
  close: () => void
  suggestedPool: SamplePool
  connect: (mode: SamplePool) => void
  disconnect: () => void
  account: 'A' | 'B'
  switchSample: () => void
}) {
  const [mode, selectPool] = useState(suggestedPool)
  const [checking, check] = useState(false)
  function showCheck(next: boolean) {
    check(next)
    ref.current?.scrollTo(0, 0)
    document.getElementById('wallet-title')?.focus()
  }
  const [switching, setSwitching] = useState(false)
  const target = account === 'A' ? 'B' : 'A'
  const [agreed, agree] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className={
        switching || (!connected && !agreed) ? 'wallet-dialog agreement' : 'wallet-dialog'
      }
      aria-labelledby="wallet-title"
      onCancel={close}
    >
      <div className="row">
        <h2 id="wallet-title" tabIndex={-1}>
          {checking ? 'Check test gas' : switching ? 'Switch to wallet ' + target : connected
            ? 'Sample wallet ' + account
            : agreed
              ? 'Connect wallet'
              : 'Before you connect'}
        </h2>
        <button onClick={close} aria-label="Close">
          <Icon name="cancel" />
        </button>
      </div>
      {checking ? <WalletCheck back={() => showCheck(false)} /> : switching ? (
        <Consent decline={close} accept={switchSample} />
      ) : !connected && !agreed ? (
        <Consent
          decline={close}
          accept={() => {
            agree(true)
            ref.current?.scrollTo(0, 0)
            document.getElementById('wallet-title')?.focus()
          }}
        />
      ) : connected ? (
        <>
          <p>
            Each sample wallet has its own savings, history and optional profile.
            Anyone in this tab can switch. Disconnect or refresh to clear both.
          </p>
          <Button primary onClick={() => {
            setSwitching(true)
            ref.current?.scrollTo(0, 0)
            document.getElementById('wallet-title')?.focus()
          }}>Switch to wallet {target}</Button>
          <Button onClick={disconnect}>Disconnect and reset</Button>
        </>
      ) : (
        <>
          <p>Start with 100.00 test dollars. Refreshing resets both wallets.</p>
          <h3>What do you want to try?</h3>
          <p>Pick a withdrawal example. Both sample wallets use it.</p>
          <div className="rush-controls" role="group" aria-label="Sample pool">
            {(['vault', 'loan', 'delayed'] as const).map(value => (
              <button key={value} className="pool-choice" aria-label={poolNames[value]} aria-describedby={'payout-' + value} aria-pressed={mode === value} onClick={() => selectPool(value)}>
                <strong id={'payout-' + value}>{value === 'vault' ? 'Full payout' : value === 'loan' ? 'Partial payout' : 'Zero payout'}</strong>
                {poolNames[value]}
              </button>
            ))}
          </div>
          <p aria-live="polite">{mode === 'vault'
            ? 'Deposits stay available. You get your request minus the fee.'
            : mode === 'loan' ? 'While a loan is outstanding, savers share 300. The unpaid part stays saved.'
            : 'Repayment is delayed. Your entire request returns to savings.'}</p>
          <Button primary onClick={() => connect(mode)}>
            Use sample wallet
            <Icon name="arrow" />
          </Button>
          <Button onClick={() => showCheck(true)}>Check test gas</Button>
          <button onClick={close}>Cancel</button>
        </>
      )}
    </dialog>
  )
}
