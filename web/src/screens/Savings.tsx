import { useState, type ReactNode } from 'react'
import { formatAmount, parseAmount } from '../logic/amount'
import { isEmergency, limit, progress, type Plan } from '../logic/savings'
import { Button, Icon, Panel } from './ui'
import { previewWithdrawal, type PoolSource } from '../logic/pool'
import '../styles/savings.css'

type Props = { plan: Plan | null; balance: bigint; visible: boolean }
const units = (n: bigint) => formatAmount(n, n % 10000n !== 0n)
export function Meter({ percent }: { percent: number }) {
  return (
    <div
      className="goal-meter"
      role="progressbar"
      aria-label="Savings goal progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <span style={{ width: percent + '%' }} />
    </div>
  )
}
export function GoalCard({
  plan,
  balance,
  visible,
  open,
  manual=false,
  named=visible,
  count=1,
  unit='test dollars',
}: Props & { open: () => void; manual?:boolean; named?:boolean; count?:number; unit?:string }) {
  const result = plan && visible ? progress(balance, plan) : null
  return (
    <Panel className="goal-card">
      <div className="goal-heading">
        <Icon name="goal" />
        <h2>{plan && named ? plan.label : 'Savings goal'}</h2>
      </div>
      {manual && plan && visible ? <p>Target · {units(plan.target)} USDCMock. No funds assigned.</p> : result && plan ? (
        <>
          <Meter percent={result.percent} />
          <p>
            {manual && "Manual plan · "}{units(balance)} of {units(plan.target)} {manual ? "USDCMock" : unit}
          </p>
          <strong>
            {result.remaining === 0n
              ? 'Goal reached'
              : units(result.remaining) + ' to go'}
          </strong>
        </>
      ) : (<>
        <p>
          {plan
            ? 'Show your numbers to see your progress.'
            : 'Choose what you’re saving for and plan your next deposit.'}
        </p>
      </>)}
      <Button onClick={open}>
        {plan ? count > 1 ? 'See all ' + count + ' goals' : 'View savings goal' : 'Set a savings goal'}
        <Icon name="arrow" />
      </Button>
    </Panel>
  )
}
export function Editor({
  plan,
  balance,
  save,
  cancel,
  planning = false,
  emergency,
  options,
}: {
  plan: Plan | null
  balance: bigint
  save: (p: Plan) => void
  cancel: () => void
  planning?: boolean
  emergency?: () => void
  options?:ReactNode
}) {
  const [label, name] = useState(plan?.label ?? '')
  const [targetText, amount] = useState(plan ? units(plan.target) : '')
  const [paceText, pace] = useState(plan ? units(plan.contribution) : '')
  const [cadence, setCadence] = useState<Plan['cadence']>(
    plan?.cadence ?? 'week',
  )
  const [attempted, check] = useState(false)
  const target = parseAmount(targetText)
  const contribution = parseAmount(paceText)
  const invalidTarget = !target || target > limit
  const invalidPace = !contribution || (!!target && contribution > target)
  const invalidName =
    !label.trim() || /[\u202a-\u202e\u2066-\u2069]/.test(label)
  const valid = !invalidName && !invalidTarget && !invalidPace
  const candidate = valid
    ? { label: label.trim(), target, contribution, cadence }
    : null
  const result = candidate && progress(balance, candidate)
  return (
    <Panel className="goal-editor">
      <h2>{plan ? 'Edit your goal' : 'What are you saving for?'}</h2>
      <p>
        {planning ? 'Plan only. Unsaved changes clear on refresh or disconnect.' :
          'Use sample details. Your plan stays in this tab and clears on refresh or disconnect.'}
      </p>
      <form
        noValidate
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          check(true)
          if (candidate) return save(candidate)
          // Go to the field that needs work. A button that turned grey looked frozen, with the reason off the screen.
          const wrong = invalidName ? 'purpose' : invalidTarget ? 'target' : 'pace'
          e.currentTarget.querySelector<HTMLInputElement>('#' + wrong)?.focus()
        }}
      >
        {emergency && <button type="button" className="earn-shortcut" onClick={()=>{
          name('Emergency fund')
          emergency()
        }}>Use emergency fund preset</button>}
        <label htmlFor="purpose">Goal name</label>
        <input
          id="purpose"
          placeholder="A new laptop"
          value={label}
          maxLength={36}
          spellCheck={false}
          onChange={(e) => name(e.target.value)}
          aria-invalid={attempted && invalidName}
          aria-describedby="goal-hint"
        />
        {planning && isEmergency(label) && <p>Keep this goal flexible. Requests still wait for settlement. A lock prevents early access, even in an emergency.</p>}
        <label htmlFor="target">Target in {planning ? "USDCMock" : "test dollars"}</label>
        <input
          id="target"
          inputMode="decimal"
          placeholder="0.00"
          value={targetText}
          onChange={(e) => amount(e.target.value)}
          aria-invalid={!!(attempted || targetText) && invalidTarget}
          aria-describedby="goal-hint"
        />
        <div
          className="cadence"
          role="group"
          aria-label="Contribution schedule"
        >
          {(['week', 'month'] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={c === cadence}
              onClick={() => setCadence(c)}
            >
              {c === 'week' ? 'Weekly' : 'Monthly'}
            </button>
          ))}
        </div>
        <label htmlFor="pace">{planning ? "USDCMock" : "Test dollars"} per {cadence}</label>
        <input
          id="pace"
          inputMode="decimal"
          placeholder="0.00"
          value={paceText}
          onChange={(e) => pace(e.target.value)}
          aria-invalid={!!(attempted || paceText) && invalidPace}
          aria-describedby="goal-hint"
        />
        <p role="status" id="goal-hint">
          {attempted && invalidName
            ? 'Enter a short name for your goal.'
            : (attempted || targetText) && invalidTarget
              ? 'Enter a positive target up to 1 billion, with at most six decimals.'
              : (attempted || paceText) && invalidPace
                ? paceText
                  ? 'Enter a positive amount up to your target with at most six decimals.'
                  : 'Enter how much you plan to save each ' + cadence + '.'
                : result
                  ? result.periods
                    ? periods(result.periods, cadence)
                    : planning ? 'Your manual progress covers this goal.' : 'Your current pool balance already covers this goal.'
                  : 'You choose when to deposit. No automatic payments.'}
        </p>
        {options}
        <div className="choices">
          <Button type="submit" primary>
            {plan ? 'Save changes' : 'Create goal'}
          </Button>
          <Button onClick={cancel}>Cancel</Button>
        </div>
      </form>
    </Panel>
  )
}
function periods(count: bigint, cadence: Plan['cadence']) {
  return (
    'At this pace, ' +
    count +
    ' more ' +
    cadence +
    (count === 1n ? '' : 's') +
    ' of manual deposits. The last deposit may be smaller.'
  )
}
export function Savings({
  plan,
  planner,
  visible,
  balance,
  toggle,
  update,
  back,
  deposit,
  request,
  pending,
  owed,
}: Props & {
  toggle: ReactNode
  update: (p: Plan | null) => void
  planner: () => void
  back: () => void
  deposit: () => void
  request: () => void
  pending: bigint
  owed: bigint
}) {
  const [edit, setEdit] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [notice, notify] = useState('')
  const result = plan && visible ? progress(balance, plan) : null
  return (
    <div className="grid savings">
      {!visible ? (
        <Panel className="goal-detail">
          <div className="goal-heading">
            <Icon name="lock" />
            <h2>Your savings plan</h2>
          </div>
          <p>
            Show your numbers to plan a goal and see your sample balance. Goal
            details stay in this tab.
          </p>
          {toggle}
        </Panel>
      ) : !plan || edit ? (
        <div>
          <Editor
            key={plan ? 'editing' : 'new'}
            plan={plan}
            balance={balance}
            save={(p) => {
              update(p)
              setEdit(false)
              notify('Goal saved in this tab.')
            }}
            cancel={() => (plan ? setEdit(false) : back())}
          />
          <div className="goal-lock">{toggle}</div>
          <p role="status">{notice}</p>
        </div>
      ) : (
        <Panel className="goal-detail">
          <div className="goal-heading">
            <Icon name="goal" />
            <h2>{plan.label}</h2>
          </div>
          <p role="status">{notice}</p>
          <p>Available in the pool</p>
          <strong className="goal-amount">{units(balance)}</strong>
          <p>of {units(plan.target)} test dollars</p>
          <Meter percent={result!.percent} />
          <div className="goal-row">
            <strong>
              {result!.remaining
                ? units(result!.remaining) + ' to go'
                : 'Goal reached'}
            </strong>
            <strong>{result!.percent}%</strong>
          </div>
          {toggle}
          <div className="goal-forecast">
            <h3>
              {units(plan.contribution)} each {plan.cadence}
            </h3>
            <p>
              {result!.remaining
                ? periods(result!.periods, plan.cadence)
                : 'You can keep saving or ask to withdraw. The queue still applies.'}
            </p>
            {result!.next > 0n && (
              <p>Next planned deposit · {units(result!.next)}</p>
            )}
            {result!.excess > 0n && (
              <p>
                {units(result!.excess)} above your goal. You can request just
                that amount.
              </p>
            )}
          </div>
          <div className="choices">
            <Button primary onClick={deposit}>
              Make a deposit
              <Icon name="plus" />
            </Button>
            {balance > 0n && (
              <Button onClick={request}>Review withdrawal</Button>
            )}
          </div>
          {confirm ? (
            <div className="goal-remove">
              <p>
                Remove this plan? Your balance and pending requests stay the
                same.
              </p>
              <Button
                onClick={() => {
                  update(null)
                  setConfirm(false)
                  notify('Goal removed. Your pool balance is unchanged.')
                }}
              >
                Yes, remove goal
              </Button>
              <Button onClick={() => setConfirm(false)}>Keep goal</Button>
            </div>
          ) : (
            <div className="choices">
              <button
                onClick={() => {
                  notify('')
                  setEdit(true)
                }}
              >
                Edit goal
              </button>
              <button onClick={() => setConfirm(true)}>Remove goal</button>
            </div>
          )}
        </Panel>
      )}
      <Panel className="goal-info">
        <div className="goal-heading">
          <Icon name="round" />
          <h2>What counts?</h2>
        </div>
        <p>
          Your goal tracks the money available in the pool. It’s a plan for one
          balance. It doesn’t lock funds or earn interest.
        </p>
        {visible && (
          <dl>
            {[
              ['Available', balance],
              ['Set aside', pending],
              ['Ready to collect', owed],
            ].map(([title, value]) => (
              <div className="goal-row" key={String(title)}>
                <dt>{String(title)}</dt>
                <dd>{units(value as bigint)}</dd>
              </div>
            ))}
          </dl>
        )}
        <h3>When you withdraw</h3>
        <p>
          Requests reduce progress straight away. After settlement, any
          unallocated money counts again. Collect moves only the ready payout to
          your wallet.
        </p>
        <p>
          Withdrawals can be delayed or pay zero. Test money only. Not audited.
        </p>
        <div className="choices">
          <Button onClick={planner}>Back to savings</Button>
          <button onClick={back}>Back to dashboard</button>
        </div>
      </Panel>
    </div>
  )
}
export function WithdrawalEstimate({
  pool,
  amount,
}: {
  pool: PoolSource
  amount: bigint
}) {
  const [mode, select] = useState<'current' | 'full' | 'zero'>('current')
  const r = previewWithdrawal(pool, amount, mode)
  if (!r) return null
  return (
    <div className="estimate">
      <h3>What could I receive?</h3>
      <p>
        Sample estimate for your whole round. Other requests and cash can change
        before calculation.
      </p>
      <div
        className="cadence"
        role="group"
        aria-label="Compare payout scenarios"
      >
        {(['current', 'full', 'zero'] as const).map((v, i) => (
          <button
            type="button"
            key={v}
            aria-pressed={v === mode}
            onClick={() => select(v)}
          >
            {['Current', 'Full share', 'No cash'][i]}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        <p>
          {mode === 'current'
            ? 'If calculated now'
            : mode === 'full'
              ? 'If there is enough cash'
              : 'If there is no cash'}{' '}
          · {String((Number(r.share) * 100) / 256)}% before fees
        </p>
        <strong className="estimate-net">{formatAmount(r.net, true)}</strong>{' '}
        <span>to collect after settlement</span>
        <dl>
          {(
            [
              ...(r.previous > 0n
                ? ([
                    ['Already requested', r.previous],
                    ['Adding now', r.added],
                  ] as const)
                : []),
              ['Total requested', r.request],
              ['Before fee', r.gross],
              ['Exit fee', r.fee],
              ['Untouched savings', r.untouched],
              ['Returned to savings', r.returned],
              ['Savings after settlement', r.savings],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="goal-row">
              <dt>{label}</dt>
              <dd>{formatAmount(value, true)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p>
        These scenarios don’t change your request. Only the final result becomes
        ready to collect.
      </p>
    </div>
  )
}

export function Impact({
  plan,
  balance,
  amount,
  deposit,
  available,
  fill,
}: {
  plan: Plan
  balance: bigint
  amount: bigint | null
  deposit: boolean
  available: bigint
  fill: (n: string) => void
}) {
  const current = progress(balance, plan)
  const suggested = deposit ? current.next : current.excess
  const used = amount && amount > available ? available : amount
  const after =
    used && (!deposit || (amount !== null && amount <= available))
      ? balance + (deposit ? used : -used)
      : balance
  const result = progress(after, plan)
  return (
    <div className="goal-impact">
      <strong>{plan.label}</strong>
      <Meter percent={result.percent} />
      <p aria-live="polite">
        {units(after)} of {units(plan.target)}{' '}
        {after === balance
          ? 'in the pool'
          : deposit
            ? 'after deposit'
            : 'left while you wait'}
      </p>
      {!deposit && after < plan.target && after < balance && (
        <p>
          This takes you below your target. Any unallocated amount counts again
          after settlement.
        </p>
      )}
      {suggested > 0n && suggested <= available && (
        <Button onClick={() => fill(units(suggested))}>
          {deposit ? 'Use planned deposit' : 'Use amount above goal'} ·{' '}
          {units(suggested)}
        </Button>
      )}
    </div>
  )
}
