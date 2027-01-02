import { useEffect, useRef, useState } from 'react'
import { AmountField, Button, Icon, Status } from './ui'
import { deployment, explorer, type Address } from '../logic/network'
import { formatAmount, parseAmount } from '../logic/amount'
import { above, nearlyAll, roundParts, roundUp } from '../logic/public-amount'
import { isEmergency } from '../logic/savings'
import { nextUp, oldestFirst, roundKey, stage } from '../logic/next-step'
import type { Goal } from './AccountTools'
import type { Lookup } from './Evidence'
import type { Provider } from '../logic/wallet-read'
import type { useInstalledWallet } from './InstalledWallets'
import type { Account, Position, Tell, Vault } from '../logic/vault-client'

export const units = (amount: bigint) => formatAmount(amount, amount % 10000n !== 0n)
export const nameOf = (id: string, goals: Goal[]) => goals.find(g => g.id === id)?.plan.label ?? 'Savings ' + id.slice(0, 8) + '…'
export const inDays = (days: number) => days + (days === 1 ? ' day' : ' days')
export type Outcome = 'done' | 'nothing' | 'maybe'
/** `paid` marks a deposit that arrived. Starting a lock right after it keeps the mark, and any other step clears it. */
type Step = { text: string; hash?: string; state: 'working' | 'done' | 'stopped'; again?: boolean; paid?: boolean }

/** Null while no verified vault is recorded, so the app stays a read-only planner. */
export function useLive(session: ReturnType<typeof useInstalledWallet>, record: (item: Lookup, known?: boolean) => void, refresh: () => void) {
  const [step, show] = useState<Step>()
  const [busy, work] = useState(false)
  const held = useRef<{ account: string; provider: Provider; vault: Promise<Vault> } | undefined>(undefined)
  const running = useRef<object | undefined>(undefined)
  const latest = useRef({ record, refresh })
  latest.current = { record, refresh }
  function drop() {
    held.current?.vault.then(v => v.close(), () => {})
    held.current = undefined
    running.current = undefined
    work(false)
    show(undefined)
  }
  // Leaving the tab hides numbers but must not lose a step that is already with the wallet.
  useEffect(() => {
    if (session.status?.state === 'changed' || (!session.status && !session.choice)) drop()
  }, [session.status, session.choice])
  useEffect(() => drop, [])
  function open() {
    const { account, choice } = session
    if (!deployment || !account || !choice) return Promise.reject(Error('No wallet'))
    const now = held.current
    if (now?.account === account && now.provider === choice.provider) return now.vault
    drop()
    const target = deployment
    const vault = import('../logic/vault-client').then(m => m.openVault(choice.provider, account as Address, target,
      (hash, state, kind, was) => latest.current.record({ hash, state, checked: Date.now(), sent: Date.now(), own: account, kind, was }, state !== 'pending')))
    held.current = { account, provider: choice.provider, vault }
    vault.catch(() => { if (held.current?.vault === vault) held.current = undefined })
    return vault
  }
  async function run(job: (vault: Vault, tell: Tell) => Promise<string>, keep = false): Promise<Outcome> {
    if (running.current) return 'nothing'
    if (!session.account || !session.choice) {
      // The wallet is being checked again. Keep an unconfirmed deposit on screen so it can still be checked.
      show(old => ({ ...old, text: 'Your wallet is not ready. Connect it, then try again.', state: 'stopped' }))
      return 'nothing'
    }
    const mine = open()
    // Changing the wallet drops this step, and a dropped step must not touch the next one.
    const turn = running.current = {}
    const after = keep && !!step?.paid
    const current = () => running.current === turn
    let hash: string | undefined
    // A lock that follows a deposit keeps "Deposited" on the page, so a lock that stops must not sound like the deposit.
    // Leaving the page ends "Deposited", also while the lock is still on its way.
    const put = (next: Step) => show(old => ({ ...next, paid: next.paid || after && !!old?.paid,
      text: after && next.state === 'stopped' ? 'Your deposit arrived. This is only about the lock: ' + next.text : next.text }))
    try {
      work(true)
      put({ text: 'Checking the vault…', state: 'working' })
      const text = await job(await mine, (text, next) => { hash = next ?? hash; if (current()) put({ text, hash, state: 'working' }) })
      if (!current()) return 'maybe'
      put({ text, hash, state: 'done', paid: text.startsWith('Deposited.') })
      return 'done'
    } catch (error) {
      if (!current()) return 'maybe'
      const stop = error as { message?: string; again?: boolean; maybe?: boolean }
      const said = typeof stop?.again === 'boolean'
      put({ text: said ? stop.message! : 'This step could not finish. Show your numbers again before you repeat it.', hash, state: 'stopped', again: said && stop.again })
      return !said || stop.maybe ? 'maybe' : 'nothing'
    } finally {
      if (current()) { running.current = undefined; work(false); latest.current.refresh() }
    }
  }
  if (!deployment) return null
  return { step, busy, run, clear: () => show(old => running.current ? old && { ...old, paid: undefined } : old?.again ? old : undefined), read: async (signal: AbortSignal) => (await open()).read(signal) }
}
export type Live = NonNullable<ReturnType<typeof useLive>>

export function StepNote({ live, again }: { live: Live; again?: () => void }) {
  const { step } = live
  if (!step) return null
  const link = step.hash && explorer('tx', step.hash)
  return <div className="receipt-result" role={step.state === 'stopped' ? 'alert' : 'status'}>
    <p>{step.text}</p>
    {(link || (step.again && again)) && <div className="plan-links">
      {link && <a href={link} target="_blank" rel="noreferrer">View on BscScan</a>}
      {step.again && again && <button onClick={again}>Check again</button>}
    </div>}
  </div>
}

// BNB Chain's own page, not a chat address. If they replace their bot, or lose it to somebody, this link still leads to the right place.
const asking = 'https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/#request-tbnb-via-discord-or-telegram'
/** A first deposit took about 0.0002 tBNB on the testnet. Below this, a step may stop halfway for want of a fee. */
export const lowGas = (gas: string) => Number(gas) < 0.0005

/** A wallet without fee money cannot send anything, not even a claim, so a person has to ask. This writes the message for them. */
function AskForGas({ account, first }: { account: string; first: boolean }) {
  const [told, tell] = useState<'copied' | 'blocked'>()
  const request = 'I would like to get tBNB to my wallet ' + account
  return <>
    <p role="status"><strong>{first ? 'First, tBNB for network fees.' : 'You are low on tBNB for network fees.'}</strong> It is free. It is the test coin that pays for each step, so never buy it.</p>
    <p>This button copies a request and opens BNB Chain’s own page. Paste it into their Telegram bot or Discord, then come back here.</p>
    <p>They will see your account name beside this wallet address. Never give anybody your recovery phrase, a password or a payment.</p>
    <Button primary={first} onClick={() => navigator.clipboard.writeText(request).then(() => { tell('copied'); window.open(asking, '_blank', 'noopener,noreferrer') }).catch(() => tell('blocked'))}>Ask for free tBNB</Button>
    {told && <p role="status">{told === 'copied' ? 'Copied. Paste it into their chat. ' : 'This browser did not allow copying. Send this message: ' + request + ' '}<a href={asking} target="_blank" rel="noreferrer">Open BNB Chain’s page</a></p>}
  </>
}

/** What a wallet needs before its first deposit. The fee balance is known at once, the rest only with revealed numbers.
 *  `first` marks a saver with nothing anywhere, for whom this is the main step on the page. */
export function TestMoney({ live, account, gas, empty, first, sample }: { live: Live; account: string; gas: string; empty: boolean; first: boolean; sample?: () => void }) {
  const dry = lowGas(gas)
  return <div className="test-money">
    {dry && <AskForGas account={account} first={first} />}
    {empty && <>
      <p>{first ? <><strong>{dry ? 'Then, USDCMock to save.' : 'You need USDCMock to save.'}</strong> It is free test money with no cash value. Approve it in your wallet and it arrives in a few seconds.</> :
        'Your wallet has no USDCMock. tBNB only covers network fees.'}</p>
      <Button primary={first && !dry} disabled={live.busy} onClick={() => live.run((v, tell) => v.mint(tell))}>Get 1,000 test USDCMock</Button>
    </>}
    {first && dry && sample && <button className="earn-shortcut" onClick={sample}>Try a sample round first <Icon name="arrow" /></button>}
  </div>
}

/** Network time, carried forward on this device between readings. */
function useClock(time: number) {
  const [now, tick] = useState(time)
  useEffect(() => {
    const start = Date.now()
    tick(time)
    const timer = setInterval(() => tick(time + Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [time])
  return now
}
/** What a deposit shows to everyone. Only money that has to be made private first has a public amount. */
export function PublicPart({ account, amount, exact, busy, choose }: { account: Account; amount: bigint; exact: boolean; busy: boolean; choose: (exact: boolean) => void }) {
  const needed = amount - account.wallet
  if (needed <= 0n) return <p role="status">This deposit uses money that is already private, so it shows no amount. Others only know that it is at most what you made private before, minus what you converted back.{needed === 0n &&
    ' It uses all of it, and that is the easiest guess.'}</p>
  // Using up the private money tells a watcher that everything made private so far is now saved.
  const spent = account.wallet > 0n && 'This uses all your private money, so others can work out more about your total savings.'
  const shown = roundUp(needed, account.plain) ?? needed
  const low = above(shown, account.plain)
  // Private money that goes in as well makes the whole deposit larger than the public part.
  const learn = (spent ? 'They can guess a range, not the exact amount you save.' :
    'They can tell that you save ' + (low ? 'more than ' + units(low) + ' and at most ' : 'at most ') + units(shown) + ', not how much.') +
    (shown - low < 10_000_000n ? ' That range is small, so guessing is easy.' : nearlyAll(needed, shown) ? ' You are close to the top, and that is the easiest guess.' : '')
  if (shown === needed) return <p role="status">Others will see {units(needed)} USDCMock made private. {learn}{spent ? ' ' + spent : ''}</p>
  return <><p>Only {units(amount)} goes into your goal.</p>
  <fieldset className="seen" disabled={busy}>
    <legend>What others will see</legend>
    <label><input type="radio" name="seen" checked={!exact} onChange={() => choose(false)} />
      <span><strong>{units(shown)} USDCMock{shown === account.plain ? ', all your public money' : ''}</strong><small>The other {units(shown - needed)} stays yours, private in your wallet. {learn} If you convert all of it back later, others can work out what you saved.</small></span></label>
    <label><input type="radio" name="seen" checked={exact} onChange={() => choose(true)} />
      <span><strong>{units(needed)} USDCMock, {spent ? 'only the missing part' : 'the exact amount'}</strong><small>{spent || 'They can work out this deposit.'}</small></span></label>
  </fieldset></>
}

/** Public money becomes private before anything is saved. It starts with the whole balance, because everybody can read that number already. */
export function MakePrivate({ live, held, typed, type, back, send }: { live: Live; held: bigint; typed?: string; type: (typed?: string) => void; back: () => void; send: (amount: bigint) => void }) {
  const [raw, write] = useState(typed ?? units(held))
  const amount = parseAmount(raw)
  const fits = amount !== null && amount <= held
  return <form noValidate id="make-private" onSubmit={e => { e.preventDefault(); if (fits && !live.busy) send(amount) }}>
    <p>This is not a deposit. The money stays in your wallet. <a href="/privacy.html#private-money" target="_blank" rel="noreferrer">What private means</a></p>
    <label htmlFor="private-amount">USDCMock to make private</label>
    <div className="field">
      <input id="private-amount" inputMode="decimal" autoComplete="off" placeholder="0.00" value={raw} aria-invalid={!!raw && !fits}
        aria-describedby="private-hint" onChange={e => { write(e.target.value); type(e.target.value) }} />
      <button type="button" onClick={() => { write(units(held)); type() }}>Use all</button>
    </div>
    <p role="status" id="private-hint">{amount === null ? 'Enter an amount above zero with up to six decimal places.' :
      !fits ? 'You have ' + units(held) + ' public.' :
      amount === held ? 'Everyone will see that you made ' + units(amount) + ' private. They can already see that balance. They won’t see how much of it you save.' :
      'Everyone will see ' + units(amount) + ', and that you save at most that much of it. Choose clearly more than you plan to save, or this number shows your plan. The other ' + units(held - amount) + ' stays public. All of it hides more.'}</p>
    <p>You confirm twice. If your wallet asks for a signature first, it is free and lets this page read your amounts for one day. Converting back later shows an amount again.</p>
    <div className="withdraw-actions">
      <Button onClick={back}>Back</Button>
      <Button primary type="submit" disabled={live.busy || !fits}>Make this amount private</Button>
    </div>
  </form>
}

function ConvertPart({ live, held, close }: { live: Live; held: bigint; close: () => void }) {
  const [raw, write] = useState('')
  const amount = parseAmount(raw)
  const fits = amount !== null && amount <= held
  return <form noValidate id="convert-part" onSubmit={e => {
    e.preventDefault()
    if (!fits || live.busy) return
    close()
    void live.run((v, tell) => v.convert(amount, tell))
  }}>
    <label htmlFor="convert">USDCMock to make public</label>
    <div className="field">
      <input id="convert" inputMode="decimal" autoComplete="off" placeholder="0.00" value={raw} aria-invalid={!!raw && !fits}
        aria-describedby="convert-hint" onChange={e => write(e.target.value)} />
      <button type="button" onClick={() => write(formatAmount(held, true))}>Use all</button>
    </div>
    <div className="plan-links" role="group" aria-label="Round amounts">
      {roundParts(held).map(n => <button type="button" key={String(n)} aria-pressed={amount === n} onClick={() => write(units(n))}>{units(n)}</button>)}
    </div>
    <p role="status" id="convert-hint">{!raw ? 'Everyone will see the amount you convert, and can add up all of them. A round part gives less away than everything at once.' :
      amount === null ? 'Enter an amount above zero with up to six decimal places.' :
      !fits ? 'You have ' + units(held) + '.' :
      nearlyAll(amount, held) ? 'Everyone will see ' + units(amount) + ', which is ' + (amount === held ? '' : 'nearly ') + 'all your private money. Others can compare it with your earlier public amounts and work out what you saved.' :
      'Everyone will see ' + units(amount) + '. The other ' + units(held - amount) + ' stays private.'}</p>
    <Button primary type="submit" disabled={live.busy || !fits}>Convert this amount</Button>
  </form>
}

/** `released` hears that a lock has run its course, so the screens stop calling it planned. */
export function WithdrawSteps({ live, account, goals, released }: { live: Live; account: Account; goals: Goal[]; released: (id: string) => void }) {
  const now = useClock(account.time)
  const sources = account.positions.filter(p => p.flexible > 0n)
  const [chosen, choose] = useState<string>()
  const [review, check] = useState<{ source: Position; amount: bigint }>()
  const [opened, convert] = useState(false)
  const [sending, send] = useState(false)
  const converting = opened && account.wallet > 0n
  const source = sources.find(p => p.id === chosen) ?? sources[0]
  const { round } = account
  const stuck = round.phase === 'Closed' || (round.phase === 'Open' && round.people > 0 && now >= round.closesAt)
  const asked = account.asks.find(a => a.round.id === round.id)
  const blocked = asked && source && asked.goal !== source.id
  // After a request or a payout, a second withdrawal waits in its own fold. An open form there looks as if the first one got lost.
  const over = useRef(false)
  if (live.step?.state !== 'working') over.current = live.step?.state === 'done' && /^(Collected|Converted)\./.test(live.step.text)
  const later = account.asks.length > 0 || account.owed > 0n || account.conversions.length > 0 || over.current
  // Only the next step is filled, so there is never a choice between two bright buttons.
  const due = converting ? 'convert' : nextUp(account, now)?.key
  // The review stands alone. Whatever was typed stays behind it, and Back leads there.
  const first = useRef<HTMLDivElement>(null), rest = useRef<HTMLDivElement>(null), before = useRef(review)
  useEffect(() => {
    if (review) {
      first.current?.focus({ preventScroll: true })
      first.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    } else if (before.current && !sending) (rest.current?.querySelector<HTMLElement>('form button[type=submit]') ?? rest.current?.querySelector<HTMLElement>('button.primary:not(:disabled)') ?? rest.current?.querySelector('button'))?.focus()
    before.current = review
  }, [review])
  const planned = source && !source.unlockAt && goals.find(g => g.id === source.id && !g.released)?.days
  const finish = (primary: boolean) => <Button primary={primary} disabled={live.busy} onClick={() => live.run((v, tell) => v.finish(tell))}>Finish round {String(round.id)}</Button>
  const form = !source ? null : <>
    {sources.length > 1 && <div className="plan-links"><label>Goal <select value={source.id} onChange={e => choose(e.target.value)}>
      {sources.map(p => <option key={p.id} value={p.id}>{nameOf(p.id, goals)}</option>)}
    </select></label></div>}
    {!!planned && <p role="status">You planned to lock “{nameOf(source.id, goals)}” for {inDays(planned)}, but no lock is running. You can withdraw this money now. To lock it instead, open Savings.</p>}
    {stuck ? asked ? <p>Finish round {String(round.id)} first. Then you can ask again.</p> : <><p>Round {String(round.id)} has ended. Finish it to open the next one. This moves nobody’s money without a request.</p>{finish(!due)}</> :
      blocked ? <p>You already asked from {nameOf(asked.goal, goals)} in this round. Use that goal, or wait for the next round.</p> : <>
        {asked && <p>You asked for {units(asked.amount)} this round. A new amount is added to it.</p>}
        <AmountField key={source.id} live quiet={!!due} busy={live.busy} deposit={false} available={source.flexible}
          onSend={amount => check({ source, amount })} />
      </>}
  </>
  return <>
    <div ref={rest} className="withdraw-state" hidden={!!review}>
      {oldestFirst(account.asks).map(({ round: r, goal, amount }) => {
        const s = stage(r, now), primary = due === roundKey(r.id)
        return <div key={String(r.id)}>
          <div className="goal-row"><span>Round {String(r.id)} · {nameOf(goal, goals)}</span><strong>{units(amount)} USDCMock</strong></div>
          {r.phase === 'Computed' && <div className="goal-row"><span>Expected after the fee</span><strong>{units(amount - amount / 256n)} USDCMock</strong></div>}
          <div className="row"><span role="timer">{s.text}</span><Status phase={s.phase} /></div>
          {s.help && <p>{s.help}</p>}
          {s.next === 'finish' ? finish(primary) : s.next === 'collect' &&
            <Button primary={primary} disabled={live.busy} onClick={() => live.run((v, tell) => v.collect(r.id, r.phase === 'Void', tell))}>{r.phase === 'Void' ? 'Return to savings' : 'Collect'}</Button>}
        </div>
      })}
      {account.owed > 0n && <div>
        <div className="goal-row"><span>Ready to collect</span><strong>{units(account.owed)} USDCMock</strong></div>
        <Button primary={due === 'owed'} disabled={live.busy} onClick={() => live.run((v, tell) => v.collectOwed(tell))}>Collect</Button>
      </div>}
      {account.positions.filter(p => p.locked > 0n || p.unlockAt).map(p => <div key={p.id}>
        <div className="goal-row"><span>{nameOf(p.id, goals)} · {now >= p.unlockAt ? 'Lock ended' : 'Locked'}</span><strong>{units(p.locked)} USDCMock</strong></div>
        {now >= p.unlockAt ? <>
          <p>The lock is over. Release the money to this goal first. Then you can withdraw it or keep saving.</p>
          <Button primary={due === p.id} disabled={live.busy} onClick={async () => { if (await live.run((v, tell) => v.release(p.id, tell)) === 'done') released(p.id) }}>Release to this goal</Button>
        </> :
          <p>Locked until {new Date(p.unlockAt * 1000).toLocaleString()}.</p>}
      </div>)}
      {account.wallet > 0n && <div>
        <div className="goal-row"><span>Private wallet balance</span><strong>{units(account.wallet)} cUSDCMock</strong></div>
        <p>Keep it private, deposit it again, or convert it. Converting makes the amount public. <a className="why" href="/privacy.html#private-money" target="_blank" rel="noreferrer">What private means</a></p>
        <Button disabled={live.busy} aria-expanded={converting} onClick={() => convert(!converting)}>Convert to USDCMock</Button>
        {converting && <ConvertPart live={live} held={account.wallet} close={() => convert(false)} />}
      </div>}
      {account.conversions.map(id => <div key={id}>
        <p>A conversion is waiting for its last step.</p>
        <Button primary={due === id} disabled={live.busy} onClick={() => live.run((v, tell) => v.complete(id, tell))}>Finish conversion</Button>
      </div>)}
      {converting || sending ? null : !form ? <p>{account.asks.length || account.owed ? 'Nothing else is available to withdraw.' : 'Nothing to withdraw right now.'}</p> :
        later ? <details className="withdraw-example"><summary>Withdraw more <Icon name="down" /></summary>{form}</details> : form}
    </div>
    {review && <div className="withdraw-review">
      <div className="goal-row" ref={first} tabIndex={-1}><span>Withdraw from {nameOf(review.source.id, goals)}</span><strong>{units(review.amount)} USDCMock</strong></div>
      <div className="goal-row"><span>Fee, about 0.39%</span><strong>{units(review.amount / 256n)} USDCMock</strong></div>
      <div className="goal-row"><span>Expected after the fee</span><strong>{units(review.amount - review.amount / 256n)} USDCMock</strong></div>
      {stuck ? <p role="status"><strong>Round {String(round.id)} has ended.</strong> Go back and finish it first. Then you can ask again.</p> : <>
        {asked && asked.goal === review.source.id && <p>This is added to the {units(asked.amount)} you already asked for.</p>}
        <p><strong>You cannot cancel a request.</strong></p>
        <p>Round {String(round.id)} closes within 5 minutes. Then come back and finish it here, best within an hour. One minute later you can collect.</p>
        <p>If nobody finishes a round in time, it can be cancelled. Then the full amount returns to this goal without a fee.</p>
        <p>Others can see that you asked, when, and the number of the goal. Not its name and not the amount.</p>
      </>}
      <div className="withdraw-actions">
        <Button onClick={() => check(undefined)}>Back</Button>
        <Button primary={!stuck} disabled={live.busy || stuck} onClick={() => { const { source: s, amount } = review; send(true); check(undefined); void live.run((v, tell) => v.ask(s, amount, tell)).then(() => send(false)) }}>Confirm request</Button>
      </div>
    </div>}
  </>
}

export function LockControl({ live, position, days, label, again, time }: { live: Live; position: Position; days: number; label: string; again: boolean; time: number }) {
  const [asking, ask] = useState(false)
  const [back, cancel] = useState(false)
  if (!days || position.unlockAt || !position.flexible) return null
  const term = inDays(days)
  return asking ? <>
    <div role="alert" className="lock-question">
      <p><strong>Lock all {units(position.flexible)} USDCMock in “{label}” for {term}, until about {new Date((time + days * 86400) * 1000).toLocaleDateString(undefined, { dateStyle: 'long' })}?</strong></p>
      <p>You can’t withdraw early, not even in an emergency. Others can see when the lock ends. The amount stays encrypted.</p>
    </div>
    <div className="plan-links">
      <Button disabled={live.busy} onClick={() => { ask(false); void live.run((v, tell) => v.lock(position, days, tell), true) }}>Confirm lock</Button>
      <Button autoFocus onClick={() => { ask(false); cancel(true) }}>Cancel</Button>
    </div>
  </> : <>
    {!live.busy && <p role="status">{again ? <><strong>The last lock is over.</strong> This money can be withdrawn, or you can lock it again.</> :
      <><strong>Not locked yet.</strong> This money can still be withdrawn. Start the lock to keep it in until it ends.</>}</p>}
    <Button autoFocus={back} disabled={live.busy} onClick={() => ask(true)}><Icon name="lock" />Start the {days}-day lock</Button>
  </>
}

/** A planned lock has its own button. This one is for money whose plan is gone, and for goals that were made flexible. */
export function LockSaved({ live, account, goals }: { live: Live; account: Account; goals: Goal[] }) {
  const [chosen, choose] = useState('')
  const [typed, type] = useState('')
  const free = account.positions.filter(p => p.flexible > 0n && !p.unlockAt && !goals.find(g => g.id === p.id)?.days)
  // With several goals the saver has to choose, because a lock on the wrong one cannot be undone.
  const position = free.length === 1 ? free[0] : free.find(p => p.id === chosen)
  const days = /^[1-9]\d{0,2}$/.test(typed) && Number(typed) <= 365 ? Number(typed) : 0
  if (!free.length) return null
  const named = position && goals.find(g => g.id === position.id)?.plan.label
  return <details className="price-check lock-saved" open={!goals.length}>
    <summary>Lock money already saved <Icon name="down" /></summary>
    {free.length === 1 ? <div className="goal-row"><span>{nameOf(free[0].id, goals)}</span><strong>{units(free[0].flexible)} USDCMock</strong></div> :
      <label>Savings to lock <select value={position?.id ?? ''} onChange={e => choose(e.target.value)}>
        <option value="">Choose savings</option>
        {free.map(p => <option key={p.id} value={p.id}>{nameOf(p.id, goals)} · {units(p.flexible)}</option>)}
      </select></label>}
    {position && <>
      {!named ? <p>This page doesn’t know what this money is for. If it could be your emergency fund, {goals.length ? 'don’t lock it yet. To see its name, open this page in a new tab and restore your plan there.' : 'restore your plan first, under “Keep plans on this device”.'}</p> :
        isEmergency(named) && <p>Keep this goal flexible. A lock prevents early access, even in an emergency.</p>}
      <label>How many days <input inputMode="numeric" aria-invalid={!!typed && !days} aria-describedby="lock-days" value={typed} onChange={e => type(e.target.value)} /></label>
      {days ? <LockControl key={position.id + days} live={live} position={position} days={days} label={nameOf(position.id, goals)} again={false} time={account.time} /> :
        <p id="lock-days" role="status">Choose 1 to 365 whole days.</p>}
    </>}
  </details>
}
