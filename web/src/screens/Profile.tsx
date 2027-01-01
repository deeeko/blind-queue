import { useState } from 'react'
import { Icon, Panel, Button } from './ui'
import { formatAmount } from '../logic/amount'
import { historyTotals, type PoolSource } from '../logic/pool'
import '../styles/profile.css'

export function Profile({
  alias,
  save,
  visible,
}: {
  alias: string
  save: (name: string) => void
  visible: boolean
}) {
  const [edit, editing] = useState(false)
  const [text, type] = useState(alias)
  const valid =
    !/[\u202a-\u202e\u2066-\u2069]/.test(text) && text.trim().length > 0
  return (
    <div className="saver">
      <div className="saver-head">
        <span className="avatar">
          {alias && visible ? (
            Array.from(alias)[0].toUpperCase()
          ) : (
            <Icon name="lock" />
          )}
        </span>
        <strong>{visible && alias ? 'Hi, ' + alias : 'My savings'}</strong>
        {visible && (
          <button
            onClick={() => {
              type(alias)
              editing(!edit)
            }}
            aria-expanded={edit}
          >
            {edit ? 'Cancel' : alias ? 'Edit profile' : 'Personalize'}
          </button>
        )}
      </div>
      {visible && edit && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) {
              save(text.trim())
              editing(false)
            }
          }}
        >
          <label htmlFor="nickname">Sample display name</label>
          <p>
            Only in this tab. Use a nickname, never a wallet address or personal
            details.
          </p>
          <input
            id="nickname"
            autoComplete="off"
            spellCheck={false}
            maxLength={24}
            value={text}
            onChange={(e) => type(e.target.value)}
          />
          <Button primary type="submit" disabled={!valid}>
            Save name
          </Button>
          {alias && (
            <button
              type="button"
              onClick={() => {
                type('')
                save('')
                editing(false)
              }}
            >
              Clear name
            </button>
          )}
        </form>
      )}
    </div>
  )
}
const items = [
  [
    'Available savings',
    'You can request this amount in an open round. The final payout depends on available cash.',
  ],
  [
    'Set aside',
    'These requests are waiting for settlement. Any unallocated amount goes back to savings.',
  ],
  [
    'Ready to collect',
    'After fees, this amount is owed to you. Collect it to move it into your wallet.',
  ],
  [
    'Collected',
    'This is the total already received in your sample wallet, including earlier rounds.',
  ],
  [
    'Fees',
    'The pool keeps the exit fee from each gross payout. A zero payout has no fee.',
  ],
]
export function SavingsMap({
  pool,
  visible,
  history,
}: {
  pool: PoolSource
  visible: boolean
  history: () => void
}) {
  const [index, choose] = useState(0)
  const { saved, fees, pending, collected, balanced } = historyTotals(pool)
  const values = [pool.balance, pending, pool.owed, collected, fees]
  let offset = 0
  return (
    <Panel className="savings-map">
      <div className="map-top">
        <h2>Where your pool deposits went</h2>
        <button onClick={history}>
          Savings history
          <Icon name="arrow" />
        </button>
      </div>
      {!visible ? (
        <p>Show your numbers to see your deposits, payouts and fees.</p>
      ) : !balanced ? (
        <p role="status">
          We couldn’t match your savings to the activity. Check the history
          before continuing.
        </p>
      ) : !saved ? (
        <p>Your first deposit will start your savings breakdown.</p>
      ) : (
        <>
          <p>
            Follow your sample deposits from savings to collection. Depositing
            money again counts as a new deposit.
          </p>
          <div className="breakdown">
            <div className="chart">
              <svg viewBox="0 0 220 220" aria-hidden="true">
                <circle className="base" cx="110" cy="110" r="92" />
                {values.map((amount, i) => {
                  const size = Number((amount * 10000000n) / saved) / 100000
                  const at = offset
                  offset += size
                  return amount ? (
                    <circle
                      key={i}
                      className={'slice s' + i + (index === i ? ' chosen' : '')}
                      pathLength="100"
                      cx="110"
                      cy="110"
                      r="92"
                      strokeDasharray={size + ' ' + (100 - size)}
                      strokeDashoffset={-at}
                      transform="rotate(-90 110 110)"
                    />
                  ) : null
                })}
              </svg>
              <div>
                <small>Total deposited</small>
                <strong>{formatAmount(saved, saved % 10000n !== 0n)}</strong>
                <small>test dollars</small>
              </div>
            </div>
            <div className="segments">
              {items.map(([title], i) => (
                <button
                  key={title}
                  aria-pressed={index === i}
                  onClick={() => choose(i)}
                >
                  <span className={'dot s' + i} />
                  <span>{title}</span>
                  <strong>{formatAmount(values[i], true)}</strong>
                </button>
              ))}
            </div>
          </div>
          <p className="segment-info" role="status">
            {items[index][1]}
          </p>
        </>
      )}
    </Panel>
  )
}
