import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { Profile, SavingsMap } from './Profile'
import { SavingsBoard } from './SavingsBoard'
import { createRoot } from 'react-dom/client'
import vaults from 'virtual:vaults'
import {
  Button,
  Icon,
  Panel,
  Status,
  labels,
  Privacy,
  AmountField,
  Round,
} from './ui'
import { Shell, Wallet, type View } from './Shell'
import { Demo, Comparison } from './Demo'
import { initial, scenario, change, historyTotals, otherRequests, type Action } from './pool'
import { formatAmount } from './amount'
import { Evidence, Support } from './Evidence'
import { PrivacyReview, ReceiptCheck } from './PrivacyReview'
import { reconcile } from './network'
import './style.css'
import './dashboard.css'
import { Savings, GoalCard, Impact, WithdrawalEstimate } from './Savings.tsx'
import type { Plan } from './savings'

// Scenario shortcuts belong to the loopback review and isolated browser tests.
const localReview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const state = localReview ? new URLSearchParams(location.search).get('state') : null
const review = localReview && location.pathname === '/components'
const pathViews: Record<string, View> = {
  '/demo': 'Watch the demo',
  '/privacy': 'Privacy & help',
  '/network': 'On-chain checks',
  '/deposit': 'Deposit',
  '/request': 'Ask to withdraw',
  '/round/1': 'Round & result',
  '/withdraw': 'Collect',
  '/activity': 'Activity',
  '/savings': 'Savings',
}
const initialView = pathViews[location.pathname] ?? 'Dashboard'
const guide = [
  ['Deposit', 'Set an optional goal and move test dollars into the pool.'],
  ['Ask to withdraw', 'Choose an amount. Being early gives no advantage.'],
  [
    'Get your result',
    'After checking time, see your payout and what stays in the pool.',
  ],
  ['Collect', 'Move the payout to your wallet.'],
]

function Welcome({ wallet, demo }: { wallet: () => void; demo: () => void }) {
  return (
    <>
      <div className="welcome-grid">
        <Panel className="account welcome">
          <div className="intro">
            <h2>
              A privacy-first <span>savings platform.</span>
            </h2>
            <p>
              Set a goal and save at your own pace. When cash runs short,
              everyone gets the same share of their request. The unpaid part
              returns to your savings.
            </p>
            <img className="vaults" src={vaults} alt="" />
          </div>
          <div className="choices">
            <Button onClick={demo}>
              <Icon name="play" />
              Watch the demo
            </Button>
            <Button primary onClick={wallet}>
              Try sample wallet
              <Icon name="arrow" />
            </Button>
          </div>
        </Panel>
        <Panel className="guide">
          <h2>From saving to collecting</h2>
          {guide.map(([title, body], index) => (
            <div key={title}>
              <b>{index + 1}</b>
              <div>
                <strong>{title}</strong>
                <p>{body}</p>
              </div>
            </div>
          ))}
        </Panel>
      </div>
      <div className="block">
        <h2>Same requests. Same 300 in cash.</h2>
        <p>
          Compare the gap between the highest and lowest shares paid before
          fees. These sample amounts are visible only for the demonstration.
        </p>
        <Comparison step={3} />
      </div>
      <Privacy />
    </>
  )
}

function App() {
  const [connected, connect] = useState(
    review ||
      location.pathname === '/' ||
      (location.pathname !== '/app' &&
        location.pathname !== '/app/' &&
        !!state),
  )
  const [alias, setAlias] = useState('')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [pool, update] = useState(() => scenario(state, true))
  const [account, setAccount] = useState<'A' | 'B'>('A')
  const other = useRef<{ pool: typeof pool; alias: string; plan: Plan | null } | null>(null)
  const [view, setView] = useState<View>(
    connected ||
      ['Savings', 'Watch the demo', 'Privacy & help', 'On-chain checks'].includes(
        initialView,
      )
      ? initialView
      : 'Dashboard',
  )
  const [visible, show] = useState(false)
  const [exact, details] = useState(false)
  const [dialog, open] = useState(false)
  const intent = useRef<View>(initialView)
  const [busy, wait] = useState(state === 'loading' ? 'Loading' : '')
  const [fault, setFault] = useState(state)
  const [note, setNote] = useState(
    state === 'success' ? 'Deposited. Your sample balance is covered.' : '',
  )
  const [selected, select] = useState<number | null>(null)
  const timer = useRef<number | undefined>(undefined)
  function interruptSample() {
    if (timer.current === undefined) return
    window.clearTimeout(timer.current)
    timer.current = undefined
    wait('')
    setNote('Sample action cancelled. Nothing moved. Check Activity before trying again.')
  }
  const latest = pool.rounds.at(-1)!
  const unfinished = pool.rounds.find((r) => r.asked && !r.settled)
  const round =
    pool.rounds.find((r) => r.id === selected) ??
    unfinished ??
    [...pool.rounds].reverse().find((r) => r.settled) ??
    latest
  const pendingAmount = pool.rounds.reduce(
    (a, r) => (r.settled ? a : a + r.asked),
    0n,
  )
  const collected = pool.entries.find((e) => e.title === 'Collected in wallet')
  const totals = historyTotals(pool)
  function cover() {
    show(false)
    details(false)
  }
  const money = (amount: bigint) =>
    formatAmount(amount, exact || (amount > 0n && amount < 10000n))
  const number = (amount: bigint) =>
    visible ? (
      <span className={exact ? 'exact' : ''}>{money(amount)}</span>
    ) : (
      <span className="mask">
        <span className="sr">Hidden</span>
        <svg aria-hidden="true" viewBox="0 0 120 24">
          {[0, 24, 48, 72, 96].map((x) => (
            <path
              key={x}
              transform={'translate(' + x + ')'}
              d="M12 1Q13 11 23 12Q13 13 12 23Q11 13 1 12Q11 11 12 1"
              fill="currentColor"
            />
          ))}
        </svg>
      </span>
    )
  useEffect(() => {
    function lock() {
      if (document.hidden) {
        interruptSample()
        show(false)
        details(false)
      }
    }
    document.addEventListener('visibilitychange', lock)
    window.addEventListener('pagehide', cover)
    return () => {
      window.clearTimeout(timer.current)
      document.removeEventListener('visibilitychange', lock)
      window.removeEventListener('pagehide', cover)
    }
  }, [])
  useLayoutEffect(() => {
    document.querySelector('h1')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [view, connected, busy, account])
  useEffect(() => {
    function back(event: PopStateEvent) {
      const page = event.state?.page
      const next: View =
        typeof page === 'string' &&
        [
          'Dashboard',
          'Savings',
          'Savings goal',
          'Activity',
          'Deposit',
          'Collect',
          'Ask to withdraw',
          'Round & result',
          'Privacy & help',
          'On-chain checks',
          'Watch the demo',
        ].includes(page)
          ? (page as View)
          : initialView
      clearTimeout(timer.current)
      timer.current = undefined
      wait('')
      setNote('')
      setFault(null)
      select(null)
      open(false)
      show(false)
      details(false)
      setView(
        connected ||
          next === 'Savings' ||
          next === 'Watch the demo' ||
          next === 'Privacy & help' ||
          next === 'On-chain checks'
          ? next
          : 'Dashboard',
      )
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [connected])
  function go(next: View, access = connected) {
    if (view === 'Savings' || next === 'Savings') cover()
    clearTimeout(timer.current)
    timer.current = undefined
    wait('')
    setNote('')
    setFault(null)
    select(null)
    if (
      !access &&
      ![
        'Dashboard',
        'Savings',
        'Watch the demo',
        'Privacy & help',
        'On-chain checks',
      ].includes(next)
    ) {
      intent.current = next
      open(true)
      return
    }
    if (next !== view) history.pushState({ page: next }, '')
    setView(next)
  }
  function reset(enter: boolean) {
    other.current = null
    setAccount('A')
    open(false)
    connect(enter)
    update(initial())
    setPlan(null)
    setAlias('')
    show(false)
    details(false)
    go(enter ? intent.current : 'Dashboard', enter)
  }
  function switchSample() {
    const next = other.current
    other.current = { pool, alias, plan }
    update(next?.pool ?? initial())
    setAlias(next?.alias ?? '')
    setPlan(next?.plan ?? null)
    setAccount(account === 'A' ? 'B' : 'A')
    show(false)
    details(false)
    open(false)
    go('Dashboard')
  }
  function send(action: Action, amount = 0n, id = latest.id) {
    if (timer.current !== undefined) return
    const next = change(pool, action, amount, id)
    if (next === pool) return
    if (action === 'deposit' || action === 'ask' || action === 'collect') {
      const snapshot = (s: typeof pool) => ({
        wallet: s.wallet,
        owed: s.owed,
        balance: s.balance,
        asked: s.rounds.find((r) => r.id === id)!.asked,
      })
      const observation = reconcile(action, {
        before: snapshot(pool),
        after: snapshot(next),
        requested: action === 'collect' ? pool.owed : amount,
        confirmed: true,
        isolated: true,
      })
      if (observation !== 'moved') {
        setNote(
          'Could not confirm this sample change. Check your activity before trying again.',
        )
        return
      }
    }
    const labels: Record<Action, string> = {
      fund: 'Getting test dollars',
      deposit: 'Checking your sample amount',
      ask: 'Checking your sample amount',
      close: 'Closing the sample round',
      compute: 'Calculating the share',
      wait: 'Moving to the end of checking time',
      settle: 'Working out your result',
      collect: 'Sending to your wallet',
    }
    setNote('')
    show(false)
    details(false)
    wait(labels[action])
    timer.current = window.setTimeout(() => {
      const result = action === 'settle'
      update(next)
      go(
        result || ['close', 'compute', 'wait'].includes(action)
          ? 'Round & result'
          : action === 'fund'
            ? 'Deposit'
            : action === 'collect'
              ? 'Collect'
              : 'Dashboard',
      )
      if (result || ['close', 'compute', 'wait'].includes(action)) select(id)
      if (action === 'deposit')
        setNote('Deposited. Your sample balance is covered.')
      if (action === 'ask')
        setNote('Request added. Your money is set aside until settlement.')
      if (action === 'collect')
        setNote('Collected. Your payout is in your sample wallet.')
    }, 700)
  }
  const toggle = (
    <div
      className={
        'reveal' +
        (!visible &&
        ['Round & result', 'Deposit', 'Ask to withdraw', 'Collect'].includes(
          view,
        )
          ? ' highlight'
          : '')
      }
    >
      <button
        className="unlock"
        aria-pressed={visible}
        onClick={() => {
          show(!visible)
          details(false)
        }}
      >
        <Icon name={visible ? 'lock' : 'eye'} />
        {visible ? 'Hide my numbers' : 'Show my numbers'}
      </button>
      {visible && view !== 'Savings goal' && view !== 'Savings' && (
        <button
          aria-pressed={exact}
          className="unlock"
          onClick={() => details(!exact)}
        >
          Details
        </button>
      )}
    </div>
  )
  const wallet = () => {
    interruptSample()
    show(false)
    details(false)
    intent.current =
      view === 'Savings' ? 'Savings' :
      !connected && !['Watch the demo', 'Privacy & help', 'On-chain checks'].includes(initialView)
        ? initialView
        : 'Dashboard'
    open(true)
  }
  const roundLink = () => go('Round & result')
  const nextView: View = pool.owed
    ? 'Collect'
    : unfinished
      ? 'Round & result'
      : pool.balance
        ? 'Ask to withdraw'
        : pool.term && visible
          ? 'Savings'
          : 'Deposit'
  const nextText = pool.owed
    ? 'Your payout is ready. Collect it into your wallet.'
    : unfinished
      ? {
          Open: 'Your request is in. Follow the round to see when you can collect.',
          Closed: 'Requests have closed. Calculate the share for this round.',
          'Checking time':
            'Your request is being checked. Your result is still hidden.',
          Ready:
            'Checking time is over. Get your result to see how much you can collect.',
          Cancelled: 'Return your request to your pool balance.',
        }[unfinished.phase]
      : pool.balance
        ? 'You can keep saving or request a withdrawal. A payout may take more than one round.'
        : pool.term && visible
          ? 'Open Savings to manage your sample term. Only pool deposits can be requested.'
          : 'You have no money in the pool yet. Deposit or set a goal. Show your numbers to personalize your profile.'
  const nextLabel =
    nextView === 'Round & result' ? 'Track my request' : nextView
  const count = (r: typeof round) =>
    (r.id === 1 ? otherRequests.length : 0) + (r.asked ? 1 : 0)
  const activity = visible ? pool.entries : pool.entries.filter(item => item.round !== undefined)
  const ledger = (
    <section className="ledger">
      <h2>Your transactions</h2>
      <p>Sample wallet activity clears on refresh.</p>
      {toggle}
      {visible && pool.term && (
        <p>Separate sample term · {formatAmount(pool.term.amount, true)} test dollars outside the pool. Open Savings to manage it.</p>
      )}
      {!activity.length ? (
        <p className="blank">
          Your deposits, requests and payouts will appear here.
        </p>
      ) : (
        activity.map((item, i) => (
            <div className="entry" key={i}>
              <Icon name="activity" />
              <div>
                {!visible && item.title === 'Term to pool' ? 'Pool deposit' : item.title}
                <small>{item.round === undefined ? 'Outside the pool' : 'Round ' + item.round}</small>
              </div>
              {number(item.amount)}
            </div>
          ))
      )}
    </section>
  )

  const dashboard = (
    <>
      <div className="grid">
        <div>
          <Panel className="account">
            <div className="balance">
              <img className="vaults" src={vaults} alt="" />
              <Profile
                key={String(visible) + alias}
                alias={alias}
                save={setAlias}
                visible={visible}
              />
              <h2>Available savings</h2>
              <div className="amount" aria-live="polite">
                {number(pool.balance)}
              </div>
              <p>Test dollars</p>
              {toggle}
            </div>
            <div className="totals">
              <div>
                <p>Wallet balance</p>
                {number(pool.wallet)}
              </div>
              <div>
                <p>Set aside</p>
                {number(pendingAmount)}
              </div>
              <div>
                <p>Ready to collect</p>
                {number(pool.owed)}
              </div>
            </div>
            <div className="next">
              <strong>Your next step</strong>
              <p>{nextText}</p>
            </div>
            <div className="actions">
              <Button primary onClick={() => go(nextView)}>
                {nextLabel}
                <Icon name="arrow" />
              </Button>
              {nextView !== 'Deposit' && (
                <Button onClick={() => go('Deposit')}>
                  <Icon name="plus" />
                  Deposit
                </Button>
              )}
            </div>
          </Panel>
          {unfinished && unfinished.id !== latest.id && (
            <div className="extra">
              <Status phase={latest.phase} />
              Round {latest.id} is open while round {unfinished.id} finishes.
            </div>
          )}
        </div>
        <div className="goal-stack">
          <GoalCard
            plan={plan}
            balance={pool.balance}
            visible={visible}
            open={() => go('Savings goal')}
          />
          <Round
            id={(unfinished ?? latest).id}
            phase={(unfinished ?? latest).phase}
            people={count(unfinished ?? latest)}
          />
        </div>
      </div>
      {visible && pool.entries.length > 0 && (
        <button className="last-action" onClick={() => go('Activity')}>
          <Icon name="activity" />
          <span>Latest · {pool.entries[0].title}</span>
          {number(pool.entries[0].amount)}
          <Icon name="arrow" />
        </button>
      )}
      <button className="savings-map savings-link" aria-label="Plan my savings" onClick={() => go('Savings')}>
        <Icon name="goal" />
        <span>
          <strong>Plan my savings</strong>
          {visible && pool.term && <span>Separate term · {formatAmount(pool.term.amount, true)} test dollars</span>}
          <span>{!visible ? 'Compare Save, Lock and Earn'
            : !totals.balanced ? 'Check your activity'
            : !totals.saved ? 'Your first deposit will start your savings breakdown.'
            : 'Total deposited into the pool · ' + formatAmount(totals.saved, true)}</span>
        </span>
        <Icon name="arrow" />
      </button>
      <Privacy />
    </>
  )

  const deposit = view === 'Deposit'
  const available = deposit ? pool.wallet : pool.balance
  const form = (
    <div className="grid">
      <Panel className="form">
        <h2>{deposit ? 'Wallet to pool' : 'Pool to withdrawal request'}</h2>
        <p>
          {deposit
            ? 'Test dollars model a stablecoin. They have no cash value. Stablecoins can lose value even when amounts are encrypted.'
            : 'Your request sets savings aside until settlement. Collect your payout separately.'}
        </p>
        {deposit && <a href="/risks.html#currency" target="_blank" rel="noreferrer">Currency and savings risks <Icon name="arrow" /></a>}
        <details className="privacy">
          <summary>
            <Icon name="lock" />
            What others can see
            <Icon name="down" />
          </summary>
          <p>
            In the planned network flow, your address and timing are public.{' '}
            {deposit
              ? 'Converting public tokens to private ones reveals the amount. A nearby deposit may be linked to it.'
              : 'Repeated requests can be linked. In a small round, others may be able to estimate your amount.'}
          </p>
          <p>
            This preview uses sample numbers. No encrypted transaction is sent.
          </p>
        </details>
        {!available ? (
          <>
            {deposit ? (
              <>
                <p>
                  You need test dollars first. They are free and have no value.
                </p>
                <Button primary onClick={() => send('fund')}>
                  Get test dollars
                </Button>
              </>
            ) : (
              <>
                <p>You have nothing to withdraw.</p>
                <Button primary onClick={() => go('Deposit')}>
                  Deposit
                </Button>
              </>
            )}
          </>
        ) : !deposit && latest.phase !== 'Open' ? (
          <>
            <p>
              This round has closed. The next one opens after the share is
              calculated.
            </p>
            <Button primary onClick={roundLink}>
              See this round
            </Button>
          </>
        ) : !visible ? (
          <>
            <p>
              Show your {deposit ? 'wallet' : 'pool'} balance to choose an
              amount.
            </p>
            {toggle}
          </>
        ) : (
          <>
            {!deposit && latest.asked > 0n && (
              <p>
                You asked for {money(latest.asked)} this round. A new amount is
                added to it.
              </p>
            )}
            <AmountField
              key={view}
              impact={(amount, fill) => (
                <>
                  {plan && (
                    <Impact
                      plan={plan}
                      balance={pool.balance}
                      amount={amount}
                      deposit={deposit}
                      available={available}
                      fill={fill}
                    />
                  )}
                  {!deposit && amount && (
                    <WithdrawalEstimate
                      key={String(amount)}
                      pool={pool}
                      amount={amount}
                    />
                  )}
                </>
              )}
              available={available}
              deposit={deposit}
              onSend={(amount, capped) => {
                if (capped) wait('Review full balance')
                else send(deposit ? 'deposit' : 'ask', amount)
              }}
            />
            {toggle}
          </>
        )}
        <button className="back" onClick={() => go('Dashboard')}>
          Back to dashboard
        </button>
      </Panel>
      <Round phase={latest.phase} id={latest.id} people={count(latest)} />
    </div>
  )

  function resultBody() {
    const { phase, id, settled, asked } = round
    if (!asked)
      return (
        <>
          <h2>No request this round</h2>
          <p>You did not ask to withdraw in this round.</p>
          <Button
            primary
            onClick={() => go(pool.balance ? 'Ask to withdraw' : 'Deposit')}
          >
            {pool.balance ? 'Ask to withdraw' : 'Deposit'}
          </Button>
        </>
      )
    if (settled)
      return (
        <>
          <h2>
            {phase === 'Cancelled'
              ? 'Money returned'
              : !settled.net
                ? 'Nothing paid this round'
                : !round.collected
                  ? 'Your result is ready'
                  : 'Payout collected'}
          </h2>
          {!settled.net && (
            <p>
              {phase === 'Cancelled'
                ? 'Your full request is back in your balance.'
                : 'Nothing was allocated to you. Your full request is back in your pool balance. You can ask again in an open round.'}
            </p>
          )}
          {visible ? (
            <>
              <p>
                {settled.net > 0n && (
                  <>
                    {money(settled.net)}{' '}
                    {round.collected ? 'was collected' : 'is ready to collect'}{' '}
                    for this round.{' '}
                  </>
                )}
                {money(settled.returned)} returned to your pool balance.
              </p>
              <div className="receipt">
                {(
                  [
                    ['You asked for', asked],
                    ['Allocated before fee', settled.gross],
                    ['Returned to the pool', settled.returned],
                    ['Exit fee', settled.fee],
                    ['Your payout', settled.net],
                    ['Available in the pool now', pool.balance],
                  ] as const
                ).map(([name, amount]) => (
                  <div className="row" key={name}>
                    <span>{name}</span>
                    <strong>{money(amount)}</strong>
                  </div>
                ))}
              </div>
              <p>
                {exact
                  ? 'Full amounts in test dollars.'
                  : 'Values are cut to two decimals. Select Details for the full amounts.'}
              </p>
              <ReceiptCheck key={id} round={round} />
            </>
          ) : (
            <p>
              Your sample numbers are covered. In a live wallet this would
              require a free signature.
            </p>
          )}
          {toggle}
          {visible && (
            <Button
              primary
              onClick={() => go(pool.owed ? 'Collect' : 'Dashboard')}
            >
              {pool.owed ? 'Collect' : 'Back to dashboard'}
            </Button>
          )}
        </>
      )
    const action = (a: Action, label: string) => (
      <Button primary onClick={() => send(a, 0n, id)}>
        {label}
        <Icon name="arrow" />
      </Button>
    )
    switch (phase) {
      case 'Open':
        return (
          <>
            <h2>Your request is in</h2>
            <p>
              Requests are still coming in.{' '}
              {id === 1 ? 'This round closes at 14:05.' : ''} Being early gives
              no advantage.
            </p>
            <p>
              In this sample you can move time forward. This does not close a
              live round.
            </p>
            {action('close', 'Skip to round close')}
          </>
        )
      case 'Closed':
        return (
          <>
            <h2>Requests have closed</h2>
            <p>
              No more requests. The share is ready to be calculated. Anyone can
              start this step.
            </p>
            {action('compute', 'Calculate the share')}
          </>
        )
      case 'Checking time':
        return (
          <>
            <h2>Waiting for checking time</h2>
            <p>
              The share is set. {id === 1 ? 'Results open at 14:12.' : ''} This
              pause gives time to stop a theft. Your result cannot be read yet.
            </p>
            <p>
              Round {latest.id} is open for new requests. You can skip the wait
              in this sample.
            </p>
            {action('wait', 'Skip sample wait')}
          </>
        )
      case 'Ready':
        return (
          <>
            <h2>Work out your payout</h2>
            <p>
              Checking time is over. Get your result to return the unpaid part
              to your balance and set the rest aside for collection.
            </p>
            {action('settle', 'Get my result')}
          </>
        )
      case 'Cancelled':
        return (
          <>
            <h2>Round cancelled</h2>
            <p>
              This round was not calculated in time, so it was cancelled. Your
              request can return to your balance.
            </p>
            {action('settle', 'Return my money')}
          </>
        )
    }
  }
  const results = (
    <div className="grid">
      <Panel className="form">
        {pool.rounds.length > 1 && (
          <label className="picker">
            View round
            <select
              value={round.id}
              onChange={(e) => select(Number(e.target.value))}
            >
              {pool.rounds.map((r) => (
                <option key={r.id} value={r.id}>
                  Round {r.id} · {r.phase}
                </option>
              ))}
            </select>
          </label>
        )}
        {resultBody()}
      </Panel>
      <Round phase={round.phase} id={round.id} people={count(round)} />
    </div>
  )
  const withdraw = (
    <Panel className="form narrow">
      {pool.owed ? (
        <>
          <h2>Pool to wallet</h2>
          <p>
            Direct collection reveals the wallet and block time. Converting
            confidential tokens back to public tokens reveals the amount. A
            transaction alone does not confirm a payout.
          </p>
          <p>
            {pool.rounds.filter((r) => r.settled?.net && !r.collected).length >
            1
              ? 'This total includes earlier rounds. '
              : ''}
            Collect the available payout in your wallet. Money left in the pool
            stays there.
          </p>
          {visible && <h2>{money(pool.owed)} is ready.</h2>}
          {toggle}
          {visible && (
            <Button
              primary
              onClick={() =>
                send(
                  'collect',
                  0n,
                  [...pool.rounds].reverse().find((r) => r.settled?.net)!.id,
                )
              }
            >
              Collect
              <Icon name="arrow" />
            </Button>
          )}
        </>
      ) : collected ? (
        <>
          <h2>In your wallet</h2>
          <p>
            Your last payout has moved to your sample wallet. Any unpaid portion
            returned to the pool. It is not collected automatically. You can
            request it again in an open round. The next payout also depends on
            available cash.
          </p>
          {visible && (
            <>
              <p>
                {money(collected.amount)} collected. Your wallet now holds{' '}
                {money(pool.wallet)} test dollars.
              </p>
              <p>{money(pool.balance)} is available in the pool.</p>
            </>
          )}
          {toggle}
          <div className="choices">
            <Button primary onClick={() => go('Dashboard')}>
              Back to dashboard
            </Button>
            {pool.balance > 0n && latest.phase === 'Open' && (
              <Button onClick={() => go('Ask to withdraw')}>
                Request remaining balance
              </Button>
            )}
            <button onClick={() => go('Activity')}>See the transaction</button>
          </div>
        </>
      ) : (
        <>
          <h2>Nothing to collect yet.</h2>
          <p>
            {unfinished
              ? 'Finish your request before collecting.'
              : 'Ask to withdraw from your pool balance first.'}
          </p>
          <Button primary onClick={() => go(nextView)}>
            {nextLabel}
          </Button>
        </>
      )}
    </Panel>
  )
  const issues: Record<string, string> = {
    error: 'We cannot reach the network. Your money is not affected.',
    declined: 'You cancelled in your wallet. Nothing was sent.',
    'wrong-network': 'Your wallet is on another network.',
    paused: 'New deposits are paused. You can still withdraw.',
    full: 'The pool is full, so your deposit came back to you.',
    delayed: 'Reading is delayed. Your money is not affected.',
    'nothing-moved':
      'This payout has not moved yet. It is still recorded as yours.',
    'collect-declined':
      'You cancelled in your wallet. Your money is still ready to collect.',
  }
  const issue = fault && Object.hasOwn(issues, fault) ? issues[fault] : null
  function content() {
    if (busy === 'Review full balance')
      return (
        <Panel className="notice narrow">
          <h2>You asked for more than you have</h2>
          <p>
            Nothing has moved. You can request your full available balance
            instead. This leaves no available savings until settlement or a new
            deposit. Once submitted, the request cannot be cancelled.
          </p>
          {visible && (
            <p>
              Full available balance · {formatAmount(pool.balance, true)} test
              dollars
            </p>
          )}
          <div className="choices">
            <Button
              onClick={() => {
                show(false)
                details(false)
                go('Dashboard')
              }}
            >
              Cancel
            </Button>
            <Button onClick={() => wait('')}>Edit amount</Button>
            {visible ? (
              <Button primary onClick={() => send('ask', pool.balance)}>
                Request full balance
              </Button>
            ) : (
              toggle
            )}
          </div>
        </Panel>
      )
    if (busy)
      return (
        <Panel className="notice">
          <h2 role="status">{busy}</h2>
          <div className="skeleton" />
          <div className="skeleton short" />
          <Button onClick={() => go('Dashboard')}>Cancel</Button>
        </Panel>
      )
    if (issue)
      return (
        <Panel className="notice">
          <p role="alert">{issue}</p>
          <Button primary onClick={() => go(view)}>
            {fault === 'wrong-network'
              ? 'Switch to BSC testnet'
              : fault === 'nothing-moved'
                ? 'Check again'
                : 'Try again'}
          </Button>
        </Panel>
      )
    if (view === 'On-chain checks') return <Evidence />
    if (view === 'Watch the demo')
      return <Demo connect={connected ? () => go('Dashboard') : wallet} />
    if (view === 'Privacy & help')
      return (
        <>
          <Panel className="plan-help">
            <h2>Protect your savings</h2>
            <p>Stop if someone pressures you to move money to a safe wallet, promises a guaranteed return or asks for a code. Keep your wallet secrets private. This sample never asks you to send money.</p>
            <p>Check Activity before repeating an interrupted action. A pending request needs settlement. Only Collect moves an owed payout back to your wallet.</p>
            <a href="/risks.html#currency" target="_blank" rel="noreferrer">Currency and savings risks <Icon name="arrow" /></a>
            <div className="plan-links">
              <button onClick={() => go('Watch the demo')}>Watch the demo</button>
              <button onClick={() => go('On-chain checks')}>On-chain checks</button>
            </div>
          </Panel>
          <PrivacyReview />
          <Panel className="form narrow">
            <h2>What does each check tell me?</h2>
            <p>
              In the planned Zama flow, a zero-knowledge proof checks that an
              encrypted input was formed correctly. It does not check your
              balance. The pool separately limits your request to what you hold.
            </p>
            <p>
              The sample result checks the calculation on this device. A live
              transfer would still need a separate check that the amount owed
              went down. A withdrawal event alone can mean zero moved.
            </p>
            <p>
              In our simulations, hiding amounts helped when one large exit
              triggered a rush and hurt when a crowd triggered it. Who
              participates is still visible.
            </p>
            <h2>What happens to my money?</h2>
            <p>
              Wallet balance is what you can deposit. Available in the pool is
              what you can ask for. Set aside means you have asked to withdraw
              it. Ready to collect is what you can move back to your wallet.
            </p>
            {guide.map(([title, body]) => (
              <div key={title}>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}
            <p>
              The fairness comes from the equal-share rule. Hiding the amounts
              protects balances and big exits. It does not make the pool richer.
            </p>
            <Privacy />
            <p>
              Turning public test dollars into private ones or back reveals the
              amount. Someone may match that amount to a nearby deposit or
              payout. Avoid converting the exact amount.
            </p>
            <p>
              Round 1 uses a fixed shortage with 300 test dollars available.
              Your request joins three other sample requests. Later sample
              rounds use the remaining cash and new deposits, with no other
              savers requesting.
            </p>
            <p>
              The sample runs in this tab. Hiding a sample number only covers it
              on screen. No encryption or real wallet is involved.
            </p>
          </Panel>
        </>
      )
    if (view === 'Savings')
      return (
        <>
          <SavingsBoard
            key={account + String(visible) + String(connected)}
            pool={connected ? pool : null}
            plan={connected && visible ? plan : null}
            visible={visible}
            toggle={toggle}
            connect={wallet}
            deposit={(amount) => send('deposit', amount)}
            update={update}
            go={go}
          />
          {connected && visible && (
            <details className="pool-breakdown">
              <summary>Pool deposits, payouts and fees <Icon name="down" /></summary>
              <SavingsMap pool={pool} visible={visible} history={() => go('Activity')} />
            </details>
          )}
          <Privacy />
        </>
      )
    if (!connected)
      return <Welcome wallet={wallet} demo={() => go('Watch the demo')} />
    switch (view) {
      case 'Savings goal':
        return (
          <Savings
            key={visible ? 'shown' : 'masked'}
            plan={plan}
            update={setPlan}
            balance={pool.balance}
            visible={visible}
            toggle={toggle}
            pending={pendingAmount}
            owed={pool.owed}
            deposit={() => go('Deposit')}
            request={() => go('Ask to withdraw')}
            planner={() => go('Savings')}
            back={() => go('Dashboard')}
          />
        )
      case 'Dashboard':
        return dashboard
      case 'Deposit':
      case 'Ask to withdraw':
        return form
      case 'Round & result':
        return results
      case 'Collect':
        return withdraw
      case 'Activity':
        return (
          <>
            {ledger}
            <Support round={round} />
          </>
        )
    }
  }
  return (
    <Shell key={account} account={account} view={view} go={go} connected={connected} wallet={wallet}
      cover={cover} canCollect={connected && pool.owed > 0n}>
      {dialog && (
        <Wallet
          account={account}
          switchSample={switchSample}
          connected={connected}
          close={() => open(false)}
          connect={() => reset(true)}
          disconnect={() => reset(false)}
        />
      )}
      <div aria-live="polite">
        {note && (
          <p className="note">
            <Icon name={note.startsWith('Sample action cancelled') ? 'cancel' : 'check'} />
            {note}
          </p>
        )}
      </div>
      {content()}
      {review && (
        <section className="review">
          <h2>Sample states</h2>
          <div className="states">
            {labels.map((phase) => (
              <Status key={phase} phase={phase} />
            ))}
          </div>
          <nav className="states">
            {[
              'open',
              'loading',
              'empty',
              'error',
              'success',
              'no-funds',
              'paused',
              'full',
              'wrong-network',
              'declined',
              'already-asked',
              'closed',
              'checking',
              'ready',
              'locked',
              'nothing-paid',
              'cancelled',
              'delayed',
              'collect-declined',
              'nothing-moved',
              'collected',
            ].map((key) => (
              <a key={key} href={'/components?state=' + key}>
                {key}
              </a>
            ))}
          </nav>
        </section>
      )}
    </Shell>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
