import { useEffect, useRef, useState } from 'react'
import { demoLock, Mismatch, openDemo, type Seen, type Shown } from '../logic/demo-lock'
import { deployment, explorer } from '../logic/network'
import { units } from './Live'
import { Button, Icon, Panel } from './ui'

type Step = 'look' | 'early' | 'amount' | 'closed'
type Answer = { text: string; good: boolean; value?: bigint }
const short = (code: string) => code.slice(0, 6) + '…' + code.slice(-4)
// A plain date means the same day everywhere.
const day = (value: string) => new Date(value).toLocaleDateString(undefined, { dateStyle: 'long', timeZone: 'UTC' })
const moment = (seconds: number) => new Date(seconds * 1000).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })
const money = (value: bigint) => units(value) + ' USDCMock'

/** A real lock in the live vault, for a visitor without a wallet. Contacts nobody before the first press. */
export function RealLock({ lock = demoLock }: { lock?: Shown | null }) {
  const [demo] = useState(() => lock && deployment ? openDemo(lock) : null)
  const [seen, see] = useState<Seen>()
  const [answers, answer] = useState<Partial<Record<Step, Answer>>>({})
  const [busy, work] = useState<Step>()
  const [slow, drag] = useState(false)
  const gone = useRef(false), first = useRef<HTMLHeadingElement>(null)
  useEffect(() => { gone.current = false; return () => { gone.current = true } }, [])
  // The button that was pressed is gone now, so the keyboard goes on with what it brought.
  const found = !!seen
  useEffect(() => { if (found) first.current?.focus({ preventScroll: true }) }, [found])
  if (!lock || !demo) return null
  const until = moment(lock.until)

  async function run(step: Step, job: () => Promise<Answer>) {
    work(step); drag(false)
    answer(old => ({ ...old, [step]: undefined }))
    const timer = setTimeout(() => { if (!gone.current) drag(true) }, 10000)
    let result: Answer
    try { result = await job() } catch (error) { result = failed(step, error) }
    clearTimeout(timer)
    if (gone.current) return
    answer(old => ({ ...old, [step]: result })); work(undefined); drag(false)
  }
  function failed(step: Step, error: unknown): Answer {
    if (error instanceof Mismatch) return { good: false, text: 'The answer does not match the lock we set up, so this page does not show it as a result.' }
    const before = lock!.saved && step !== 'closed' ? ' When we last checked, on ' + day(lock!.saved.on) + ', ' +
      (step === 'amount' ? 'it was ' + money(lock!.saved.value) : 'the lock ran until ' + until) + '.' : ''
    return { good: false, text: (step === 'amount' ? 'The amount could not be read right now' : 'The test network did not answer') +
      ', so this is not a result. The lock itself is not affected. Try again in a minute.' + before }
  }
  const ends = (state: Seen['state']) => state === 'over' ? 'This lock has ended, so the saver can release the money. Until ' + until + ' the vault refused.' :
    'This lock has ended, and the saver has released the money.'
  const look = () => run('look', async () => {
    const now = await demo!.look()
    if (!gone.current) see(now)
    return { good: true, text: now.state === 'locked' ? 'Read from the test network at ' + moment(now.now) + ', block ' + now.block + '.' : ends(now.state) }
  })
  const early = () => run('early', async () => {
    const { seen: now, refused } = await demo!.early()
    if (!gone.current) see(now)
    return { good: true, text: refused ? 'Refused. We asked as the saver, and the vault says no until ' + until + '. It was only a question, nothing was sent.' : ends(now.state) }
  })
  const amount = () => run('amount', async () => {
    const now = await demo!.look()
    if (!gone.current) see(now)
    return { good: true, value: await demo!.amount(), text: 'The saver made this one amount public, so anybody can read it.' }
  })
  const closed = () => run('closed', async () => { await demo!.stranger(seen!.closed); return { good: true,
    text: 'Closed. The saver kept this amount private. The network has a list of who may read it: the saver and the vault are on it, a new visitor is not.' } })

  const next: Step | undefined = !answers.early?.good && seen?.state === 'locked' ? 'early' : !answers.amount?.good && seen?.state !== 'released' ? 'amount' : !answers.closed?.good ? 'closed' : undefined
  const waiting = { look: 'Reading…', early: 'Asking the vault…', amount: 'Reading…', closed: 'Asking the network…' }
  const press = (step: Step, label: string, act: () => void) =>
    <Button primary={next === step} disabled={!!busy} onClick={act}>{busy === step ? waiting[step] : label}</Button>
  const said = (step: Step) => <p role="status">{busy === step && slow ? 'Still trying. The test service is slow right now.' :
    answers[step] && <><Icon name={answers[step]!.good ? step === 'amount' || step === 'look' ? 'check' : 'lock' : 'time'} /> {step === 'amount' && answers.amount!.good && seen?.state === 'locked' && 'The money is still locked. '}{answers[step]!.text}</>}</p>
  return <Panel className="account-card real-lock">
    <div className="goal-heading"><Icon name="lock" /><h2>Try to open a real lock</h2></div>
    <p>A private wallet hides the amount. Blintra can also lock the money, so not even its owner can spend it early. Check it here on two goals in our live test vault. You need no wallet.</p>
    {!seen && <div className="withdraw-actions"><Button primary disabled={!!busy} onClick={look}>{busy ? waiting.look : 'Find the lock'}</Button></div>}
    {said('look')}
    {seen && <>
      <section aria-labelledby="real-first">
        <h3 id="real-first" ref={first} tabIndex={-1}>First goal</h3>
        <div className="goal-row"><span>{seen.state === 'locked' ? 'Locked until' : 'Lock ended'}</span><strong>{until}</strong></div>
        <div className="goal-row"><span>Amount, as the network shows it</span><strong>{short(lock.amount)}</strong></div>
        {answers.amount?.value !== undefined && <div className="goal-row"><span>The real amount</span><strong>{money(answers.amount.value)}</strong></div>}
        {seen.state !== 'released' && <div className="withdraw-actions">
          {seen.state === 'locked' && press('early', 'Take the money out early', early)}
          {press('amount', 'Show the amount', amount)}
        </div>}
        {said('early')}{said('amount')}
      </section>
      <section aria-labelledby="real-second">
        <h3 id="real-second">Second goal</h3>
        <div className="goal-row"><span>Lock</span><strong>None</strong></div>
        <div className="goal-row"><span>Amount, as the network shows it</span><strong>{short(seen.closed)}</strong></div>
        <div className="withdraw-actions">{press('closed', 'Show this amount too', closed)}</div>
        {said('closed')}
      </section>
    </>}
    <details className="price-check"><summary>What this shows, and how to repeat it</summary>
      <p>We set up this saver with test money. Nobody else’s savings are shown. <a href={explorer('address', deployment!.queue)!} target="_blank" rel="noreferrer">The vault</a> and <a href={explorer('address', lock.saver)!} target="_blank" rel="noreferrer">the saver</a> are on BscScan.</p>
      <p>A lock alone does not prove that money is in it, because an empty goal can be locked too. That is why this saver made the amount public.</p>
      <p>To repeat it without this page, ask the vault for <b>goalTerms</b> with the saver’s address {lock.saver} and the goal number {lock.lock}. The second part of the answer is the end date.</p>
      <p>For the second goal, this page looks up a new random address. It is not kept.</p>
      <p>Each button contacts the BNB test network. Showing the first amount also contacts Zama’s test service. Both can see your internet address.</p>
    </details>
  </Panel>
}
