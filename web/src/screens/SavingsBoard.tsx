import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {deployment, network, explorer} from '../logic/network'
import { formatAmount, parseAmount, sampleBnb } from '../logic/amount'
import { historyTotals, depositTerm, type PoolSource } from '../logic/pool'
import { limit, progress, type Plan } from '../logic/savings'
import { Meter } from './Savings.tsx'
import {
  annualRate,
  forecast,
  startTerm,
  advanceTerm,
  prices,
  priceScenario,
  type Option,
} from '../logic/savings-options'
import type { View } from './Shell'
import { Button, Icon, Panel } from './ui'
import '../styles/savings-options.css'

const options = {
  Save: [
    'Private Savings',
    'Deposit into the pool. Ask to withdraw in any open round. No interest.',
  ],
  Lock: [
    'Lock only',
    'Keep a fixed amount separate until the term ends. No interest or early access.',
  ],
  Earn: [
    'Private Earn',
    'Explore a locked investment. Rates can change, access can be delayed and you could lose your entire amount.',
  ],
} as const
const units = (n: bigint) => formatAmount(n, n % 10000n !== 0n)
const duration = (days: number) => days + (days === 1 ? ' day' : ' days')

function ManualPrice({value}: {value: bigint}) {
  const [manual, edit] = useState('')
  const price = parseAmount(manual)
  return <>
    <label>Assumed USD price of 1 BNB
      <input inputMode="decimal" autoComplete="off" maxLength={21} value={manual}
        aria-invalid={!!manual && !price} onChange={e=>edit(e.target.value)} />
    </label>
    {price ? <div role="status">Sample equivalent · {sampleBnb(value,price)} BNB</div> :
      <p>Enter a positive BNB price with up to six decimal places.</p>}
  </>
}

function PriceCheck({ start, total, calculator }: { start: bigint; total: bigint; calculator: boolean }) {
  const [cents, changePrice] = useState(calculator ? 100 : 95)
  const [bnb, selectBnb] = useState(false)
  const scenario = priceScenario(start, total, cents)
  return (
    <details className="price-check" onToggle={e=>{if (!e.currentTarget.open) selectBnb(false)}}>
      <summary>
        {calculator ? 'Compare USD / BNB' : 'What if the price changes?'} <Icon name="down" />
      </summary>
      <p>
        Assume each token starts at $1.00. Try a sample price before fees or
        local exchange costs.
      </p>
      <label>
        Final price per token
        <select
          value={cents}
          onChange={(e) => changePrice(Number(e.target.value))}
        >
          {prices.map((price) => (
            <option key={price} value={price}>
              ${(price / 100).toFixed(2)}
            </option>
          ))}
        </select>
      </label>
      {calculator && <>
        <div className="rate-examples" role="group" aria-label="Sample currency">
          <button type="button" aria-pressed={!bnb} onClick={() => selectBnb(false)}>USD</button>
          <button type="button" aria-pressed={bnb} onClick={() => selectBnb(true)}>BNB</button>
        </div>
        <p>Manual estimate only. No exchange or live prices.</p>
      </>}
      {scenario && bnb && <ManualPrice value={scenario.value} />}
      {scenario && !bnb && (
        <div role="status">
          Sample value · ${units(scenario.value)} USD
          <p>
            {scenario.difference === 0n
              ? 'The same as'
              : '$' +
                units(
                  scenario.difference < 0n
                    ? -scenario.difference
                    : scenario.difference,
                ) +
                (scenario.difference < 0n ? ' less than' : ' more than')}{' '}
            the starting value of ${units(start)}.
          </p>
        </div>
      )}
    </details>
  )
}

function SavingsPlanner({plan,known,control,lockDays,back,go}:{
  plan:Plan|null
  known?:bigint
  control?:ReactNode
  lockDays:number
  back:'Dashboard'|'Savings'
  go:(view:View)=>void
}) {
  const [target,setTarget]=useState(plan ? units(plan.target) : '')
  // Starts from the goal's real savings while the numbers are showing, until the saver types something else.
  const [typed,setSaved]=useState<string>()
  const saved=typed ?? (known===undefined ? '' : units(known))
  // An edited figure started as the real one, so hiding the numbers takes it back as well.
  const showing=useRef(known!==undefined)
  useLayoutEffect(()=>{
    if(showing.current && known===undefined)setSaved(undefined)
    showing.current=known!==undefined
  },[known])
  const [cadence,setCadence]=useState(plan?.cadence ?? 'month')
  const [duration,setDuration]=useState('')
  const [amount,setAmount]=useState(plan ? units(plan.contribution) : '')
  const [byAmount,chooseAmount]=useState(!!plan)
  const [days,setDays]=useState(lockDays ? String(lockDays) : '')
  const goal=parseAmount(target)
  const balance=saved==='' || /^0+(?:[.]0{1,6})?$/.test(saved) ? 0n : parseAmount(saved)
  const count=/^[1-9][0-9]{0,2}$/.test(duration) ? BigInt(duration) : null
  const validGoal=goal && goal<=limit ? goal : null
  const left=validGoal && balance!==null && balance<=limit ? (validGoal>balance ? validGoal-balance : 0n) : null
  const payment=byAmount ? parseAmount(amount) : count && left ? (left+count-1n)/count : null
  const periods=left && payment && payment<=limit ? (left+payment-1n)/payment : null
  const term=/^[1-9][0-9]{0,2}$/.test(days) && Number(days)<=365
  const error=target && !validGoal ? 'Enter a positive target up to 1,000,000,000 with at most six decimals.'
    : saved && left===null && validGoal ? 'Check the saved amount. Use zero or a positive amount up to 1,000,000,000.'
    : left!==0n && (byAmount ? amount && (!payment || payment>limit) : duration && !count)
      ? (byAmount ? 'Enter a positive contribution up to 1,000,000,000.' : 'Enter 1 to 999 whole periods.') : ''
  return <Panel className="planner">
    <div className="planner-head"><h2>Savings Planner</h2></div>
    <p>Blintra pays no interest on savings or locks. Estimates only. Nothing here changes your goals or moves money.</p>
    {plan && <p>Based on <strong>{plan.label}</strong></p>}
    <div className="plan-step">
      <div className="term-fields">
        <label>Target in USDCMock<input inputMode="decimal" value={target} onChange={e=>setTarget(e.target.value)}/></label>
        <label>Already saved (optional)<input inputMode="decimal" placeholder="0" value={saved} onChange={e=>setSaved(e.target.value)}/></label>
      </div>
      {typed===undefined && known!==undefined && <p>Already saved comes from this goal. You can change it.</p>}
      {control}
      <div className="rate-examples" role="group" aria-label="Frequency">
        {(['week','month'] as const).map(c=><button key={c} aria-pressed={c===cadence} onClick={()=>setCadence(c)}>{c==='week'?'Weekly':'Monthly'}</button>)}
      </div>
      <div className="rate-examples" role="group" aria-label="Calculate">
        <button aria-pressed={!byAmount} onClick={()=>chooseAmount(false)}>How much?</button>
        <button aria-pressed={byAmount} onClick={()=>chooseAmount(true)}>How long?</button>
      </div>
      {byAmount ? <label>Contribution per {cadence}<input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        : <label>Number of {cadence}s<input inputMode="numeric" value={duration} onChange={e=>setDuration(e.target.value)}/></label>}
      {error && <p role="alert">{error}</p>}
      {left!==null && validGoal && <div role="status">
        <Meter percent={Number((validGoal-left)*10000n/validGoal)/100}/>
        {left===0n ? <strong>Target reached in this estimate.</strong> : <>
          <p>{units(left)} USDCMock to go</p>
          {periods && payment && <><strong>{units(payment>left ? left : payment)} USDCMock per {cadence} for {String(periods)} {cadence}{periods===1n?'':'s'}</strong>
            {left%payment!==0n && periods>1n && <p>Final contribution · {units(left%payment)} USDCMock</p>}</>}
        </>}
      </div>}
      {validGoal && <p>Withdrawing costs a fee of 1/256. From the full target you would receive {units(validGoal-validGoal/256n)} USDCMock.</p>}
      <details className="price-check" open={!!lockDays}>
        <summary>Plan a lock <Icon name="down"/></summary>
        <label>Days to lock<input inputMode="numeric" value={days} onChange={e=>setDays(e.target.value)}/></label>
        <p role="status">{term ? 'If funded now, earliest release '+new Date(Date.now()+Number(days)*86400000).toLocaleString()+'. No early access. Only a confirmed deposit can be locked. Later deposits stay unlocked.' : 'Choose 1 to 365 whole days.'}</p>
      </details>
      <details className="price-check funding-guide">
          <summary>What can I save? <Icon name="down" /></summary>
          <p>BSC Testnet only. Keep USDCMock for savings and tBNB for fees. {deployment?'Deposits use test money only. Deposit shows whether they are open.':'Deposits are closed.'} Do not buy or send real USDC, USDT or BNB.</p>
          <p>{deployment?'Deposits use':'The planned route uses'} <a href={explorer('address', network.plain)!} target="_blank" rel="noreferrer">USDCMock</a> in your wallet.
            Wrapping it creates <a href={explorer('address', network.token)!} target="_blank" rel="noreferrer">cUSDCMock</a> at one unit per token.
            Both are test tokens with no cash value.</p>
          <p>{deployment?'Wrapping shows a public amount. Do it before you save, or let Deposit use a round one.':'Wrapping can reveal the public amount.'} Wrapping does not stake funds, earn interest or exchange BNB for dollars.
            Never send assets directly to a contract.</p>
          <button className="earn-shortcut" onClick={()=>go('On-chain checks')}>Check token contracts <Icon name="arrow" /></button>
        </details>
      {validGoal && <PriceCheck start={validGoal} total={validGoal} calculator/>}
      <Button onClick={()=>go(back)}>{back==='Savings'?'Back to savings':'Back to dashboard'}</Button>
    </div>
  </Panel>
}

export function SavingsBoard({
  calculator = false,
  lockDays = 0,
  calculatorReturn = 'Savings',
  pool,
  plan,
  known,
  control,
  visible,
  toggle,
  connect,
  update,
  deposit,
  go,
}: {
  calculator?: boolean
  lockDays?: number
  calculatorReturn?: 'Dashboard' | 'Savings'
  pool: PoolSource | null
  plan: Plan | null
  known?: bigint
  control?: ReactNode
  visible: boolean
  toggle: ReactNode
  connect: () => void
  update: (next: PoolSource) => void
  deposit: (amount: bigint) => void
  go: (view: View) => void
}) {
  const [kind, choose] = useState<Option>('Save')
  const [raw, type] = useState('')
  const [period, setPeriod] = useState('90')
  const [percent, rate] = useState('')
  const [review, check] = useState(false)
  const [accepted, accept] = useState(false)
  const [allConfirmed, confirmAll] = useState(false)
  const [released, finish] = useState(false)
  const [error, fail] = useState(false)
  const step = useRef<HTMLHeadingElement>(null)
  const term = visible && pool?.term
  const goal = pool && visible && plan ? progress(pool.balance, plan) : null
  const heading = released
    ? 'Added to available savings'
    : term
      ? term.mature
        ? 'Your sample term has ended'
        : 'Your sample term'
      : review
        ? 'Review your choice'
        : 'Plan your savings'
  useLayoutEffect(() => {
    if (review || term || released) step.current?.focus()
  }, [heading])
  const amount = parseAmount(raw)
  const days =
    kind === 'Save' ? 0 : /^\d{1,3}$/.test(period) ? Number(period) : 0
  const points = kind === 'Earn' ? annualRate(percent) : 0n
  const validDays = kind === 'Save' || (days >= 1 && days <= 365)
  const result =
    amount && validDays && points !== null
      ? forecast(amount, days || 1, points)
      : null
  const over = !!(pool && amount && amount > pool.wallet)
  const lockingAll = kind !== 'Save' && amount === pool?.wallet
  const approved =
    (!lockingAll || allConfirmed) && (kind !== 'Earn' || accepted)
  const ready = !!(result && pool && !over && historyTotals(pool).balanced)
  function confirm() {
    if (!pool || !amount || !ready || !review || !approved) return
    if (kind === 'Save') return deposit(amount)
    const next = startTerm(pool, kind, amount, days, accepted)
    if (next === pool) return fail(true)
    update(next)
    check(false)
    accept(false)
    confirmAll(false)
    type('')
    rate('')
    setPeriod('90')
    choose('Save')
  }
  if (calculator) return <SavingsPlanner plan={plan} known={known} control={control} lockDays={lockDays} back={calculatorReturn} go={go}/>
  return (
    <>
      <Panel className="planner">
        <div className="planner-head">
          <h2 ref={step} tabIndex={-1}>
            {heading}
          </h2>
          {toggle}
        </div>
        {!calculator && !review && (
          <div className="planner-goal">
            <button onClick={() => go('Savings goal')}>
              <Icon name="goal" />
              {goal ? 'View savings goal' : !visible && pool ? 'Savings goal' : 'Set a savings goal'}
              <Icon name="arrow" />
            </button>
            {goal && plan && (
              <div className="planner-progress">
                <div>
                  <strong>{plan.label}</strong>
                  <span>{goal.remaining ? goal.percent + '%' : 'Goal reached'}</span>
                </div>
                <Meter percent={goal.percent} />
              </div>
            )}
          </div>
        )}
        {!visible ? (
          <div className="plan-intro">
            <p>
              Show your numbers to plan your savings or check a term. Use test
              dollars only.
            </p>
            <ul>
              {(Object.keys(options) as Option[]).filter(key=>import.meta.env.MODE==='simulation'||key!=='Earn').map((key) => (
                <li key={key}>
                  <strong>{key}</strong>
                  <p>{options[key][1]}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : released && pool ? (
          <div className="plan-step">
            <p role="status">
              Your pool now holds {units(pool.balance)} available test dollars.
              No interest was credited. Your wallet has {units(pool.wallet)}.
            </p>
            <p>
              Ask in an open round. A payout can be delayed, partial or zero.
            </p>
            <div className="choices">
              <Button primary onClick={() => go('Ask to withdraw')}>
                Ask to withdraw
              </Button>
              <button onClick={() => finish(false)}>Plan again</button>
            </div>
          </div>
        ) : term && pool ? (
          <div className="plan-step">
            <span>
              {options[term.kind][0]} · {duration(term.days)}
            </span>
            <strong className="projection">
              {units(term.amount)} test dollars
            </strong>
            <p>
              Held outside the pool. Your wallet has {units(pool.wallet)} and{' '}
              {units(pool.balance)} is available in the pool.
            </p>
            {term.kind === 'Earn' && (
              <p>
                This example assumes no gain or loss. A real investment could
                lose money.
              </p>
            )}
            {term.mature ? (
              <>
                <p>
                  Move the original amount to savings. You still need to request
                  a withdrawal and collect separately.
                </p>
                <Button
                  primary
                  onClick={() => {
                    const next = depositTerm(pool)
                    if (next === pool) return fail(true)
                    update(next)
                    finish(true)
                  }}
                >
                  Move to savings
                </Button>
              </>
            ) : (
              <>
                <p>
                  One term at a time. Skip {duration(term.days)} to see what
                  happens at the end. This only advances the sample term.
                </p>
                <Button primary onClick={() => update(advanceTerm(pool))}>
                  Skip to end of term
                </Button>
              </>
            )}
          </div>
        ) : (
          <>
            {!calculator && !review && (
              <div
                className="plan-switch"
                role="group"
                aria-label="Savings options"
              >
                {(Object.keys(options) as Option[]).filter(key=>import.meta.env.MODE==='simulation'||key!=='Earn').map((key) => (
                  <button
                    key={key}
                    aria-pressed={key === kind}
                    onClick={() => {
                      choose(key)
                      accept(false)
                      if (key !== 'Earn') rate('')
                    }}
                  >
                    {key}
                  </button>
                ))}
              </div>
            )}
            <div className="plan-grid">
              <div className="plan-step">
                {calculator ? <p>Planning only. Blintra pays no interest on savings or locks. Enter your own rate to explore a possible gain or loss. This calculator cannot save, swap or invest your money.</p> :
                  <><strong>{options[kind][0]}</strong><p>{options[kind][1]}</p></>}
                {!review ? (
                  <>
                    <label>
                      Amount in {calculator ? "USDCMock" : "test dollars"}
                      <input
                        autoComplete="off"
                        inputMode="decimal"
                        value={raw}
                        placeholder="0.00"
                        aria-invalid={!!raw && (!amount || amount > limit)}
                        onChange={(e) => type(e.target.value)}
                      />
                    </label>
                    {raw && (!amount || amount > limit) && (
                      <p role="alert">
                        Use a positive amount up to {units(limit)} with at most
                        six decimal places.
                      </p>
                    )}
                    {kind === 'Save' && goal && pool && goal.next > 0n && (
                      goal.next <= pool.wallet ? (
                        <button className="goal-fill" onClick={() => type(units(goal.next))}>
                          Use planned deposit · {units(goal.next)}
                        </button>
                      ) : (
                        <p>Next planned deposit · {units(goal.next)}. You can save a smaller amount.</p>
                      )
                    )}
                    {kind !== 'Save' && (
                      <div className="term-fields">
                        <label>
                          {calculator ? 'Days' : 'Days to lock'}
                          <input
                            autoComplete="off"
                            inputMode="numeric"
                            value={period}
                            aria-invalid={!validDays}
                            onChange={(e) => setPeriod(e.target.value)}
                          />
                        </label>
                        {kind === 'Earn' && (
                          <label>
                            Annual rate (%)
                            <input
                              autoComplete="off"
                              inputMode="text"
                              value={percent}
                              placeholder="e.g. 7.25"
                              aria-describedby="rate-range"
                              aria-invalid={!!percent && points === null}
                              onChange={(e) => rate(e.target.value.replace(/%$/, ''))}
                            />
                          </label>
                        )}
                      </div>
                    )}
                    {!validDays && (
                      <p role="alert">Choose 1 to 365 whole days.</p>
                    )}
                    {kind === 'Earn' && (
                      <>
                        <div className="rate-examples" role="group" aria-label="Example annual rates">
                          {['-5', '0', '5'].map(value => (
                            <button type="button" key={value}
                              aria-pressed={points === annualRate(value)}
                              onClick={() => rate(value)}>
                              {value === '-5' ? '−5%' : value === '5' ? '+5%' : '0%'}
                            </button>
                          ))}
                        </div>
                        <p id="rate-range" role={percent && points === null ? 'alert' : undefined}>
                          Enter −100% to 100% with up to two decimals. This is your assumption for one year. No return is guaranteed.
                        </p>
                      </>
                    )}
                  </>
                ) : (
                  import.meta.env.MODE === 'simulation' && pool &&
                  amount && (
                    <>
                      <p>
                        From your sample wallet · {units(amount)} test dollars
                      </p>
                      <p>Wallet after · {units(pool.wallet - amount)}</p>
                      <p>
                        Available savings after ·{' '}
                        {units(pool.balance + (kind === 'Save' ? amount : 0n))}
                      </p>
                      {kind !== 'Save' && (
                        <p>
                          Separate term · {duration(days)}. No early access or
                          automatic renewal. Keep emergency money outside the
                          lock.
                        </p>
                      )}
                      {lockingAll && (
                        <label className="risk-check">
                          <input
                            type="checkbox"
                            checked={allConfirmed}
                            onChange={(e) => confirmAll(e.target.checked)}
                          />
                          I want to lock my entire sample wallet and leave
                          nothing available in it.
                        </label>
                      )}
                      {kind === 'Earn' && (
                        <label className="risk-check">
                          <input
                            type="checkbox"
                            checked={accepted}
                            onChange={(e) => accept(e.target.checked)}
                          />
                          I understand the rate is hypothetical. I could lose
                          money. This sample invests nothing and pays no interest.
                        </label>
                      )}
                    </>
                  )
                )}
                <p className="currency-note">
                  {calculator ? 'USDCMock models a stablecoin.' : 'Test dollars model a stablecoin.'} A real token can fall below
                  $1. Encryption cannot prevent losses.{' '}
                  <a
                    href="/risks.html#currency"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Read savings risks
                  </a>
                </p>
              </div>
              <div className="plan-result">
                <div aria-live="polite" aria-atomic="true">
                  <span>
                    {kind === 'Save'
                      ? 'New deposit'
                      : validDays
                        ? 'After ' + duration(days)
                        : 'At the end'}{' '}
                    · Sample
                  </span>
                  {result && amount ? (
                    <>
                      <strong className="projection">
                        {units(result.total)}
                      </strong>
                      <p>{kind === 'Earn' ? (calculator ? 'Estimated USDCMock before fees' : 'Estimated test dollars before fees') : 'Test dollars before withdrawal fees'}</p>
                      {kind === 'Earn' && (
                        <>
                          <p><strong>No guaranteed return.</strong> {calculator ? 'A negative rate models a loss.' :
                            <>This sample pays no interest. Only your original {units(amount)} test dollars can move to savings at maturity.</>}</p>
                          <div className="projection-line" aria-hidden="true">
                            <span
                              style={{
                                width:
                                  String(
                                    Number(
                                      ((amount < result.total
                                        ? amount
                                        : result.total) *
                                        10000n) /
                                        (amount > result.total
                                          ? amount
                                          : result.total),
                                    ) / 100,
                                  ) + '%',
                              }}
                            />
                          </div>
                          <dl>
                            <div>
                              <dt>Starting amount</dt>
                              <dd>{units(amount)}</dd>
                            </div>
                            <div>
                              <dt>
                                {result.difference < 0n
                                  ? 'Possible loss'
                                  : 'Possible interest'}{' '}
                                at {percent}%
                              </dt>
                              <dd>
                                {result.difference < 0n
                                  ? '−' + units(-result.difference)
                                  : units(result.difference)}
                              </dd>
                            </div>
                            <div>
                              <dt>At 0% instead</dt>
                              <dd>{units(amount)}</dd>
                            </div>
                          </dl>
                          <p>
                            Starting amount × annual rate × days ÷ 365. No compounding.
                          </p>
                        </>
                      )}
                    </>
                  ) : (
                    <p>
                      Enter an amount
                      {kind === 'Earn' && ', days and an annual rate'} to see
                      your estimate.
                    </p>
                  )}
                </div>
                {result && amount && (
                  <PriceCheck start={amount} total={result.total} calculator={calculator} />
                )}
                {!calculator && <p>
                  {kind === 'Save'
                    ? 'The payout depends on cash in the round.'
                    : 'Only the starting amount can move to savings. Withdrawals can be partial or zero.'}
                </p>}
                {import.meta.env.MODE !== 'simulation' || calculator ? (
                  <Button onClick={() => go(calculator ? calculatorReturn : 'Dashboard')}>{calculator && calculatorReturn === 'Savings' ? 'Back to savings' : 'Back to dashboard'}</Button>
                ) : !pool ? (
                  <>
                    <p>Starting a sample wallet clears these inputs.</p>
                    <Button primary onClick={connect}>
                      Try sample wallet
                    </Button>
                  </>
                ) : review ? (
                  <>
                    <p>
                      Stop if someone asks you to move money for safety or pay
                      to unlock it. This sample never asks for a transfer or a
                      code.
                    </p>
                    <Button
                      primary
                      disabled={!ready || !approved}
                      onClick={confirm}
                    >
                      {kind === 'Save'
                        ? 'Confirm sample deposit'
                        : 'Start sample term'}
                    </Button>
                    <button
                      onClick={() => {
                        check(false)
                        accept(false)
                        confirmAll(false)
                      }}
                    >
                      Edit choice
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      Sample wallet · {units(pool.wallet)} available
                      {amount && !over
                        ? ' · ' + units(pool.wallet - amount) + ' left after'
                        : ''}
                    </p>
                    {over && (
                      <p role="status">
                        This amount is for planning only. Choose an amount
                        within your wallet to continue.
                      </p>
                    )}
                    {!pool.wallet ? (
                      <Button onClick={() => go('Deposit')}>
                        Get test dollars
                      </Button>
                    ) : (
                      <Button
                        primary
                        disabled={!ready}
                        onClick={() => check(true)}
                      >
                        Review choice <Icon name="arrow" />
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          </>
        )}
        {(error || (visible && pool && !historyTotals(pool).balanced)) && (
          <p role="alert">
            Could not match the sample balances. Check Activity before
            continuing.
          </p>
        )}
        <div className="plan-foot">
          <Icon name="lock" />
          {calculator ? <p>Calculations stay in this tab. Prices are your assumptions. Hiding the page clears your inputs.</p> : <p>
            The Zama design calculates shares on encrypted amounts. This sample
            uses unencrypted test dollars with no cash value. Hiding clears
            drafts. Refresh clears the sample.
          </p>}
        </div>
      </Panel>
      {pool && (
        <div className="plan-links">
          <button onClick={() => go('Deposit')}>Deposit</button>
          <button onClick={() => go('Dashboard')}>Back to dashboard</button>
        </div>
      )}
    </>
  )
}
