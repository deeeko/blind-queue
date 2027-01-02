import { useEffect, useRef, useState } from 'react'
import { parseAmount } from '../logic/amount'
import { Doubt, lockProof, openProof, readCard, type Found } from '../logic/lock-proof'
import { explorer } from '../logic/network'
import type { Account } from '../logic/vault-client'
import type { Goal } from './AccountTools'
import { nameOf, units, type Live } from './Live'
import { Button, Icon, Panel } from './ui'

const day = (seconds: number) => new Date(seconds * 1000).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })
const short = (code: string) => code.slice(0, 6) + '…' + code.slice(-4)

/** What the saver has filled in. It outlives the form, which goes away whenever the numbers are hidden or read again. */
export type ProofDraft = { open: boolean; chosen: string; typed: string }
export const noDraft = (): ProofDraft => ({ open: false, chosen: '', typed: '' })
/** For the saver: one number about one running lock becomes one private link. */
export function ProveLock({ live, account, goals, draft, keep }: { live: Live; account: Account; goals: Goal[]; draft: ProofDraft; keep: (row: Proved | { link: string; state: 'gone' }) => void }) {
  const [chosen, choose] = useState(draft.chosen)
  const [typed, type] = useState(draft.typed)
  const locks = account.positions.filter(p => p.locked > 0n && p.unlockAt > account.time)
  if (!lockProof || !locks.length) return null
  // With several locks the saver has to choose, because a proof cannot be taken back.
  const position = locks.length === 1 ? locks[0] : locks.find(p => p.id === chosen)
  const amount = parseAmount(typed)
  const over = !!position && !!amount && amount > position.locked
  const good = position && amount && !over
  function make() {
    if (!position || !amount) return
    const row = { goal: position.id, atLeast: amount }
    void live.run((v, tell) => v.prove(position, amount, (link, state) => {
      if (state === 'ready') Object.assign(draft, noDraft())
      keep(state === 'gone' ? { link, state } : { ...row, link, state })
    }, tell))
  }
  return <details className="price-check lock-saved prove-lock" open={draft.open} onToggle={e => { draft.open = e.currentTarget.open }}>
    <summary>Prove a lock without showing the amount <Icon name="down" /></summary>
    <p>Choose a number. Your link shows that at least this much is locked, until when, and your wallet address.</p>
    {locks.length === 1 ? <div className="goal-row"><span>{nameOf(locks[0].id, goals)}</span><strong>{units(locks[0].locked)} USDCMock</strong></div> :
      <label>Lock to prove <select value={position?.id ?? ''} onChange={e => choose(draft.chosen = e.target.value)}>
        <option value="">Choose a lock</option>
        {locks.map(p => <option key={p.id} value={p.id}>{nameOf(p.id, goals)} · {units(p.locked)}</option>)}
      </select></label>}
    {position && <>
      <label>At least how much <input inputMode="decimal" autoComplete="off" aria-invalid={!!typed && !good} aria-describedby="prove-note" value={typed} onChange={e => type(draft.typed = e.target.value)} /></label>
      <p id="prove-note" role="status">{over ? 'This lock holds less than that.' : !amount ? typed ? 'Enter an amount, such as 100.' : 'Use the number they asked for, not your full amount.' :
        <>They will read: <strong>At least {units(amount)} USDCMock is locked until {day(position.unlockAt)}.</strong>{amount === position.locked && ' That is your full amount.'}</>}</p>
      {good && <>
        <p>Others can see that you made a proof for this goal, but not the number or your amount. You can’t take it back.</p>
        <Button disabled={live.busy} onClick={make}>Make the proof</Button>
      </>}
    </>}
  </details>
}

/** One proof: which goal, which number, and the only copy of its link. */
export type Proved = { goal: string; atLeast: bigint; link: string; state: 'waiting' | 'ready' }
/** The links live only here. They stay on the page while the numbers are hidden, because they cannot be shown a second time. */
export function ProofLinks({ rows, goals, visible }: { rows: Proved[]; goals: Goal[]; visible: boolean }) {
  if (!rows.length) return null
  return <section className="proof-link" aria-labelledby="proof-link">
    <h3 id="proof-link">{rows.length > 1 ? 'Your private links' : 'Your private link'}</h3>
    <p>Send it only to the person who needs it. Anybody who has it can open the proof. This page forgets your links when you refresh or disconnect.</p>
    {rows.map(row => <ProofLink key={row.link} link={row.link} ready={row.state === 'ready'} name={nameOf(row.goal, goals) + (visible ? ' · at least ' + units(row.atLeast) : '')} />)}
  </section>
}
function ProofLink({ link, name, ready }: { link: string; name: string; ready: boolean }) {
  const [told, tell] = useState<'copied' | 'blocked'>()
  const field = useRef<HTMLInputElement>(null)
  return <div>
    <label>{name} <input ref={field} readOnly value={link} onFocus={e => e.target.select()} /></label>
    {!ready && <p role="status">Not confirmed yet. Open it yourself before you send it.</p>}
    <div className="plan-links">
      <Button onClick={() => navigator.clipboard.writeText(link).then(() => tell('copied')).catch(() => { tell('blocked'); field.current?.focus() })}>{told === 'copied' ? 'Copied' : 'Copy link'}</Button>
      <a href={link} target="_blank" rel="noreferrer">See what they see</a>
    </div>
    {told && <p role="status" className={told === 'copied' ? 'sr' : undefined}>{told === 'copied' ? 'Copied.' : 'This browser did not allow copying. The link is selected, so copy it yourself.'}</p>}
  </div>
}

type Result = { found: Found; looked: number; enough: boolean; atLeast: bigint }
/** How long after the look the lock still runs, in milliseconds, by whichever clock is ahead. */
const lasts = ({ found, looked }: Result) => found.until * 1000 - Math.max(found.now * 1000, looked)
/** For the person who got the link. Needs no wallet, and contacts nobody before the press. */
export function ProofCheck() {
  const [hash, move] = useState(() => location.hash)
  useEffect(() => {
    // Another link opened in this tab. Any other change after the # must not take the proof away.
    const moved = () => { if (readCard(location.hash)) move(location.hash) }
    window.addEventListener('hashchange', moved)
    return () => window.removeEventListener('hashchange', moved)
  }, [])
  return <Check key={hash} hash={hash} />
}
function Check({ hash }: { hash: string }) {
  const [card] = useState(() => readCard(hash))
  const [proof] = useState(() => card && lockProof ? openProof(card) : null)
  const [busy, work] = useState(false)
  const [slow, drag] = useState(false)
  const [result, show] = useState<Result>()
  const [trouble, say] = useState('')
  const gone = useRef(false), title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { gone.current = false; return () => { gone.current = true } }, [])
  // The button is gone once there is an answer, so the keyboard goes on with the answer.
  useEffect(() => { if (result) title.current?.focus({ preventScroll: true }) }, [result])
  // An answer about a running lock must not stay on the page after the lock has ended.
  const left = result ? lasts(result) : 0
  const [over, end] = useState(false)
  useEffect(() => {
    if (!result) return
    // Counted from the look at the network, not from the moment the answer was open.
    const look = () => { if (Date.now() - result.looked >= left) end(true) }
    look()
    const timer = setInterval(look, 1000)
    return () => clearInterval(timer)
  }, [result, left])
  const ended = (until: number) => 'This proof is out of date. The lock ended on ' + day(until) + ', so the money may be gone by now.'

  async function open() {
    work(true); drag(false); say('')
    const timer = setTimeout(() => { if (!gone.current) drag(true) }, 10000)
    let next: Result | undefined, text = ''
    try {
      const found = await proof!.look(), looked = Date.now()
      if (!found) text = 'There is no proof behind this link yet. If it was made a minute ago, try again. If not, ask for a new link.'
      else if (found.until <= found.now) text = ended(found.until)
      // A permission to read lasts one day by both clocks. Far apart, it opens nothing and a new try would not help.
      else if (Math.abs(looked / 1000 - found.now) > 43_200) text = 'The date or time of this device looks wrong. Correct it, then open the proof again.'
      // Two clocks that disagree about the end of the lock: the later one counts, because a wrong yes is worse than a missing one.
      else if (found.until * 1000 <= looked) text = ended(found.until)
      else next = { found, looked, ...await proof!.open(found) }
    } catch (error) {
      text = error instanceof Doubt ? 'The answer does not come from our proof contract, so this page does not show it as a result.' :
        'The test network or Zama’s test service did not answer, so this is not a result. Try again in a minute, or reload this page.'
    }
    clearTimeout(timer)
    if (gone.current) return
    if (next && Date.now() - next.looked >= lasts(next)) end(true)
    show(next); say(text); work(false); drag(false)
  }
  const shown = result && !over && result
  return <Panel className="account-card real-lock proof-check">
    <div className="goal-heading"><Icon name={shown ? shown.enough ? 'check' : 'cancel' : 'lock'} />
      <h2 ref={title} tabIndex={-1}>{shown ? shown.enough ? 'Yes, at least ' + units(shown.atLeast) + ' USDCMock is locked' : 'No, this lock holds less than ' + units(shown.atLeast) + ' USDCMock' : 'Is the money really there?'}</h2></div>
    {!card ? <p>This page needs the whole link you were given. Open it again, or ask for a new one.</p> : result && over ? <p role="status">{ended(result.found.until)}</p> : !shown ? <>
      <p>Somebody gave you this link to show that they have money locked in Blintra, without showing how much. You need no wallet.</p>
      <div className="withdraw-actions"><Button primary disabled={busy} onClick={() => void open()}>{busy ? 'Opening…' : 'Open the proof'}</Button></div>
      <p role="status">{busy ? slow && 'Still trying. The test service is slow right now.' : trouble}</p>
    </> : <>
      <p>{shown.enough ? 'The vault has no way to release this money early. The full amount stays private.' : 'The full amount stays private.'}</p>
      <div className="goal-row"><span>Locked until</span><strong>{day(shown.found.until)}</strong></div>
      <div className="goal-row"><span>Saver’s wallet</span><strong><a href={explorer('address', card.saver)!} target="_blank" rel="noreferrer">{short(card.saver)}</a></strong></div>
      <div className="goal-row"><span>Proof made</span><strong>{day(shown.found.made)}</strong></div>
      <section aria-labelledby="proof-limits">
        <h3 id="proof-limits">What this does not tell you</h3>
        <p>Who owns the wallet. Anybody can pass this link on.</p>
        <p>That the money is meant for you. They can show the same lock to others, and spend it once the lock ends.</p>
        <p>Any real value. This is test money, and the contracts are not audited.</p>
      </section>
    </>}
    {card && lockProof && <details className="price-check"><summary>How this works</summary>
      <p><a href={explorer('address', lockProof.address)!} target="_blank" rel="noreferrer">A small contract</a> compared the saver’s number with the encrypted amount in their lock. This link opens the number and the answer, never the amount. It can’t move money.</p>
      <p>Opening it contacts the BNB test network and Zama’s test service. Both can see your internet address.</p>
    </details>}
  </Panel>
}
