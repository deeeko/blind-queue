import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Consent } from './Consent'
import mark from '../../landing/img/mark.svg'
import bnb from './bnb.svg'
import { Button, Icon } from './ui'

const menu = {
  Dashboard: 'dashboard',
  Savings: 'goal',
  Deposit: 'deposit',
  'Ask to withdraw': 'request',
  'Round & result': 'round',
  Collect: 'wallet',
  Activity: 'activity',
  'Privacy & help': 'help',
} as const
export type View = keyof typeof menu | 'Savings goal' | 'Watch the demo' | 'On-chain checks'
export function Shell({
  cover,
  canCollect,
  account,
  view,
  go,
  wallet,
  connected,
  children,
}: {
  cover: () => void
  canCollect: boolean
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
  const section = view === 'Savings goal' ? 'Savings' :
    view === 'Watch the demo' || view === 'On-chain checks' ? 'Privacy & help' : view
  const links = (
    <nav aria-label="Dashboard navigation">
      {(Object.keys(menu) as (keyof typeof menu)[]).filter(name =>
        name !== 'Collect' || canCollect || view === name
      ).map((name) => (
        <button
          key={name}
          title={name}
          aria-label={name}
          aria-current={section === name ? 'page' : undefined}
          onClick={() => {
            closeDrawer()
            go(name)
          }}
        >
          <Icon name={menu[name]} />
          <span>{name}</span>
        </button>
      ))}
    </nav>
  )
  return (
    <div className={'workspace' + (collapsed ? ' compact' : '')}>
      <a className="skip" href="#main">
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
            blind queue
          </a>
          <div className="network">
            <img alt="" src={bnb} />
            BSC Testnet
          </div>
          <Button onClick={wallet}>
            <Icon name="wallet" />
            {connected ? 'Sample wallet' : 'Connect wallet'}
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
          <strong>Blind Queue</strong>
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
            <h1 tabIndex={-1}>{view}</h1>
            <span className="sample">
              <Icon name="round" />
              Example with sample numbers{connected && ' · Wallet ' + account}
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
  account,
  switchSample,
  connected,
  close,
  connect,
  disconnect,
}: {
  connected: boolean
  close: () => void
  connect: () => void
  disconnect: () => void
  account: 'A' | 'B'
  switchSample: () => void
}) {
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
          {switching ? 'Switch to wallet ' + target : connected
            ? 'Sample wallet ' + account
            : agreed
              ? 'Connect wallet'
              : 'Before you connect'}
        </h2>
        <button onClick={close} aria-label="Close">
          <Icon name="cancel" />
        </button>
      </div>
      {switching ? (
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
          <p>
            Try Blind Queue with 100.00 test dollars. You’ll deposit them, ask
            to withdraw and see what comes back.
          </p>
          <p>
            Start with wallet A. Open Sample wallet to try wallet B.
            Refreshing clears both wallets.
          </p>
          <Button primary onClick={connect}>
            Use sample wallet
            <Icon name="arrow" />
          </Button>
          <button onClick={close}>Cancel</button>
        </>
      )}
    </dialog>
  )
}
