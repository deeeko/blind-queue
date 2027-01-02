import { useState, type ReactNode, type ComponentProps } from 'react'
import { parseAmount, formatAmount } from '../logic/amount.ts'

const paths = {
  goal: 'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12l8-8m-4 0h4v4',
  dashboard: 'M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z',
  sidebar: 'M2 4h20v16H2zM9 4v16M16 9l-3 3 3 3',
  deposit: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  request: 'M6 18 18 6M7 6h11v11',
  activity: 'M2 12h5l3-8 4 16 3-8h5',
  play: 'M6 4v16l14-8z',
  help: 'M12 2a10 10 0 1 1-.01 0M9 9a3 3 0 1 1 5 2l-2 2v1M12 17v.2',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
  open: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0M12 15v2',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  plus: 'M5 12h14M12 5v14',
  people:
    'M3 20v-2a6 6 0 0 1 12 0v2M9 4a3 3 0 1 0 .01 0M16 4a3 3 0 0 1 0 6m1 3q5 1 4 7',
  time: 'M12 2a10 10 0 1 1-.01 0M12 6v6l4 2',
  check: 'M4 13l5 5L20 6',
  cancel: 'M6 6l12 12M18 6 6 18',
  wallet: 'M20 9V6H4v14h16v-4M4 6l13-4v4M22 10h-7v5h7z',
  round: 'M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5M12 12v10',
  eye: 'M2 12Q12-3 22 12 12 27 2 12ZM12 9a3 3 0 1 0 .01 0',
  down: 'M5 9l7 7 7-7',
  menu: 'M3 8h18M3 16h18',
}
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
      <path d={paths[name]} />
    </svg>
  )
}

export function Button({
  primary,
  ...props
}: ComponentProps<'button'> & { primary?: boolean }) {
  return (
    <button
      type="button"
      className={primary ? 'primary' : 'secondary'}
      {...props}
    />
  )
}

export function Panel({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return <section className={'panel ' + className}>{children}</section>
}

const phases = {
  Open: ['open', 'open'],
  Closed: ['closed', 'lock'],
  'Checking time': ['checking', 'time'],
  Ready: ['ready', 'check'],
  Cancelled: ['cancelled', 'cancel'],
} as const
export type Phase = keyof typeof phases
export const labels = Object.keys(phases) as Phase[]
export function Status({ phase }: { phase: Phase }) {
  const [style, icon] = phases[phase]
  return (
    <span className={'status ' + style}>
      <Icon name={icon} />
      {phase}
    </span>
  )
}

/** With real money, adding several amounts together is a choice few people need, so it waits behind its name. */
function Draft({ live, open, children }: { live: boolean; open: boolean; children: ReactNode }) {
  return live ? <details className="price-check" open={open || undefined}><summary>Combine several amounts <Icon name="down" /></summary>{children}</details> :
    <div className="local-plan">{children}</div>
}

export function AmountField({
  live=false,
  quiet=false,
  busy=false,
  limit,
  preview=false,
  impact,
  available,
  unseen,
  deposit,
  onSend,
}: {
  live?: boolean
  /** Something else on the page comes first, so this button is not the filled one. */
  quiet?: boolean
  busy?: boolean
  limit?: bigint
  preview?: boolean
  impact?: (amount: bigint | null, fill: (value: string) => void) => ReactNode
  available: bigint
  /** The part that is private already. Beside public money, the button fills in only this. */
  unseen?: bigint
  deposit: boolean
  onSend: (amount: bigint, capped: boolean) => void
}) {
  const some = unseen && unseen < available ? unseen : undefined
  const [raw, setRaw] = useState('')
  const [edited, setEdited] = useState(false)
  const [parts, setParts] = useState<bigint[]>([])
  const entered = parseAmount(raw)
  const subtotal = parts.reduce((sum, part) => sum + part, 0n)
  const amount = parts.length ? subtotal : entered
  const draftError = !!raw && (!entered || subtotal + entered > available)
  const over = amount !== null && amount > available
  const beyond = limit !== undefined && amount !== null && amount > limit
  const invalid =
    !amount || beyond || (deposit && over) || !available || (parts.length > 0 && !!raw)
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        setEdited(true)
        if (!preview && !busy && !invalid) onSend(over ? available : amount, over)
      }}
    >
      <label htmlFor="amount">{preview || live ? "USDCMock" : "Test dollars"}</label>
      <div className="field">
        <input
          id="amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={raw}
          aria-invalid={edited && invalid}
          aria-describedby="hint"
          onChange={(e) => {
            setEdited(true)
            setRaw(e.target.value)
          }}
        />
        <button
          type="button"
          disabled={preview && available===0n}
          onClick={() => {
            setRaw(formatAmount(some ?? available - subtotal, true))
            setEdited(true)
          }}
        >
          {parts.length ? 'Use rest' : some ? 'Use private' : 'Use all'}
        </button>
      </div>
      <p role="status" id="hint">
        {parts.length
          ? draftError
            ? 'Enter a positive amount within the remaining balance.'
            : raw
              ? 'Add this part or clear the field before submitting.'
              : 'Still available to plan · ' +
                formatAmount(available - subtotal, true)
          : edited && !amount
            ? 'Enter an amount above zero with up to six decimal places.'
            : beyond && !over
              ? 'One deposit can be up to ' + formatAmount(limit!) + ' USDCMock.'
            : over
              ? 'You have ' +
                formatAmount(available) +
                '.' +
                (deposit
                  ? ''
                  : ' We will ask for all of it only if you confirm.')
              : (live ? 'Available' : deposit ? 'Wallet balance' : 'In the pool') +
                ' ' +
                formatAmount(available, true) + (preview || live ? ' USDCMock' : '')}
      </p>
      {!deposit && (
        <Draft live={live} open={parts.length > 0}>
          <div className="row">
            {!live && <strong>Plan one request</strong>}
            <Button
              disabled={!entered || draftError}
              onClick={() => {
                if (!entered || draftError) return
                setParts([...parts, entered])
                setRaw('')
                setEdited(false)
              }}
            >
              Add to draft
            </Button>
          </div>
          <p>
            Combine amounts here before sending one request. Drafts stay in this
            tab. Leaving the form or hiding your numbers clears them.
          </p>
          {parts.length > 0 && (
            <>
              {parts.map((value, i) => (
                <div key={i} className="row">
                  <span>
                    Part {i + 1} · {formatAmount(value, true)}
                  </span>
                  <button
                    type="button"
                    aria-label={'Remove part ' + (i + 1)}
                    onClick={() => {
                      setParts(parts.filter((_, index) => index !== i))
                      setEdited(false)
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <div className="row">
                <strong role="status">
                  Draft total · {formatAmount(subtotal, true)}
                </strong>
                <button
                  type="button"
                  onClick={() => {
                    setRaw('')
                    setParts([])
                    setEdited(false)
                  }}
                >
                  Discard draft
                </button>
              </div>
              <p>
                Nothing has moved. The estimate uses the draft total. Earlier
                submitted requests stay in your history.
              </p>
            </>
          )}
        </Draft>
      )}
      {impact?.(amount, (value) => {
        setRaw(value)
        setEdited(true)
      })}
      {deposit ? (
        <p>
          {preview ? 'A preview does not fund a goal or start a lock.' : live ? 'Withdrawals go through a round and take a few minutes.' : 'Withdrawals may be partial and delayed when the pool is short of cash.'}
        </p>
      ) : live ? (
        <p>You cannot cancel a request. A fee of about 0.39% is taken from what you are paid.</p>
      ) : (
        <>
          <p>
            Everyone in this round gets the same share. Being early gives no
            advantage.
          </p>
          <p>
            A fee of about 0.39% applies to what you are paid. It stays in the
            pool.
          </p>
          <p>
            You cannot cancel a request. Whatever is not paid returns to your
            balance.
          </p>
        </>
      )}
      <p className="exposure-note">
        {preview ? 'No tokens will move.' : live ? (deposit ? 'Your wallet, the time and the network fee are public.' : 'Your wallet, the time and the network fee are public. The amount you ask for is encrypted.') : 'On a public network, a direct transaction shows the wallet and block time. This sample sends nothing to the network.'}
      </p>
      <Button
        primary={!quiet}
        type="submit"
        disabled={preview || busy || ((edited || parts.length > 0) && invalid)}
      >
        {deposit
          ? live && amount && !invalid ? 'Deposit ' + formatAmount(amount, amount % 10000n !== 0n) : 'Deposit'
          : parts.length
            ? live ? 'Submit one request' : 'Submit one sample request'
            : 'Ask to withdraw'}
        <Icon name="arrow" />
      </Button>
    </form>
  )
}

export function Round({
  compact = false,
  timing = '',
  phase,
  people,
  id = 1,
}: {
  phase: Phase
  compact?: boolean
  timing?: string
  people: number
  id?: number
}) {
  if (compact)
    return (
      <aside id="round" tabIndex={-1}>
        <Panel className="round compact-round">
          <div className="row"><h2>Round {id}</h2><Status phase={phase} /></div>
          {timing && <p role="timer">{timing}</p>}
          <details>
            <summary>{people === 1 ? '1 person has asked' : people + ' people have asked'}<Icon name="down" /></summary>
            <p>Counted by wallet. One person can use several. Request times are public.</p>
          </details>
        </Panel>
      </aside>
    )
  const steps =
    phase === 'Cancelled' ? [labels[0], labels[1], phase] : labels.slice(0, 4)
  return (
    <aside id="round" tabIndex={-1}>
      <Panel className="round">
        <div className="row">
          <h2>Round {id}</h2>
          <Status phase={phase} />
        </div>
        <div className="timing">
          <Icon name="time" />
          {timing ? <span role="timer">{timing}</span> : phase === 'Ready'
                ? 'Checking time has ended'
                : phase === 'Closed'
                  ? 'No more requests'
                  : 'Requests can be returned'}
        </div>
        <ol>
          {steps.map((step) => (
            <li key={step} aria-current={step === phase ? 'step' : undefined}>
              <Icon name="round" />
              {step}
            </li>
          ))}
        </ol>
        <div className="public">
          <Icon name="people" />
          {people === 1 ? '1 person has asked' : people + ' people have asked'}
        </div>
        <p>
          The public count tracks wallets. One person can use several. Request
          times are public.
        </p>
      </Panel>
    </aside>
  )
}

export function Privacy() {
  return (
    <details className="privacy">
      <summary>
        <Icon name="lock" />
        What stays hidden
        <Icon name="down" />
      </summary>
      <dl>
        <dt>You</dt>
        <dd>
          Your balance, request and payout. The reference contract also lets you
          give someone access to a balance snapshot. That permission cannot be
          taken back.
        </dd>
        <dt>Encrypted in the design</dt>
        <dd>
          Total requests and available pool cash. Small rounds can still reveal
          clues.
        </dd>
        <dt>The people in the round</dt>
        <dd>The share. Everyone else can see it once it is published.</dd>
        <dt>Everyone</dt>
        <dd>
          Direct calls reveal the wallet and block time. Drafts stay off chain.
        </dd>
      </dl>
    </details>
  )
}
