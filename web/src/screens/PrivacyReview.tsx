import { useState } from 'react'
import { Button, Icon, Panel } from './ui'
import { otherRequests, type Round } from '../logic/pool'
import { validSample } from '../logic/statement'
import { checkReceipt } from '../logic/receipt'
import { formatAmount } from '../logic/amount'
import { example } from '../logic/pool'
import '../styles/privacy.css'

export function ReceiptCheck({ round }: { round: Round }) {
  const [checked, setChecked] = useState(false)
  const checks = checkReceipt(round, round.id === 1 ? otherRequests : [])
  if (!checks) return null
  return (
    <div className="receipt-check">
      <button
        type="button"
        aria-expanded={checked}
        onClick={() => setChecked(!checked)}
      >
        <Icon name="check" />
        {checked ? 'Close calculation' : 'Check my result'}
        <Icon name="down" />
      </button>
      {checked && (
        <div>
          <strong role="status">
            {Object.values(checks).every(Boolean)
              ? 'The sample arithmetic matches.'
              : 'The sample arithmetic does not match.'}
          </strong>
          {(
            [
              ['share', 'Largest share the sample cash can cover'],
              ['allocation', 'Your request × that share, rounded down'],
              ['fee', 'Exit fee rounded down to a whole unit'],
              ['balance', 'Payout + fee + returned money = request'],
            ] as const
          ).map(([key, text]) => (
            <div className="line-check" key={key}>
              <span>{text}</span>
              <strong>{checks[key] ? 'Matches' : 'Mismatch'}</strong>
            </div>
          ))}
          <p>
            Checked on this device using six decimals. One unit is 0.000001 test
            dollars. This checks the allocation only. It cannot confirm a wallet
            transfer or produce a zero-knowledge proof.
          </p>
        </div>
      )}
    </div>
  )
}

const saver = example.rows.find((row) => row.name === 'Amara')!
const fixture: Round = {
  id: 1,
  phase: 'Ready',
  asked: BigInt(saver.request),
  reserved: BigInt(example.before.cash),
  sampleShare: BigInt(example.j),
  settled: {
    request: BigInt(saver.request),
    gross: BigInt(saver.gross),
    net: BigInt(saver.net),
    fee: BigInt(saver.fee),
    returned: BigInt(saver.left),
  },
}
const roles = ['Public', 'Saver', 'Reviewer'] as const
function Substitution() {
  const [swap, toggle] = useState(false)
  const r = example.rows[swap ? 1 : 0]
  const valid = validSample(
    [
      r.request,
      example.j,
      r.gross,
      r.fee,
      r.net,
      BigInt(r.request) - BigInt(r.gross),
    ].map(BigInt),
  )
  return (
    <>
      <Button onClick={() => toggle(!swap)}>
        {swap ? 'Restore original' : 'Replace sample receipt'}
      </Button>
      <p role="status">
        {valid ? 'Arithmetic matches.' : 'Arithmetic failed.'}{' '}
        {swap
          ? 'Different receipt. A reviewer still needs a trusted link to the original round and saver.'
          : 'Original sample receipt.'}
      </p>
    </>
  )
}

export function PrivacyReview() {
  const [role, setRole] = useState<(typeof roles)[number]>('Public')
  const [changed, setChanged] = useState(false)
  const original = fixture.settled!
  // Move one unit between columns so the total still adds up.
  const receipt = changed
    ? { ...original, fee: original.fee + 1n, net: original.net - 1n }
    : original
  const checks = checkReceipt({ ...fixture, settled: receipt }, otherRequests)!
  return (
    <div className="privacy-review">
      <Panel className="audience">
        <h2>One request, three views</h2>
        <p>
          Example with sample numbers. Explore what each person could learn
          about the same withdrawal.
        </p>
        <div className="view-controls" role="group" aria-label="Whose view">
          {roles.map((name) => (
            <button
              key={name}
              aria-pressed={role === name}
              onClick={() => setRole(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <div aria-live="polite" className="perspective">
          {role === 'Public' ? (
            <>
              <h3>What a chain observer sees</h3>
              <dl>
                <dt>Visible</dt>
                <dd>
                  Direct calls expose the wallet address, round, action and
                  block time. The exact time you started planning stays off
                  chain.
                </dd>
                <dt>Hidden by design</dt>
                <dd>Balance, amount requested, fee and payout.</dd>
                <dt>Possible clues</dt>
                <dd>
                  Repeated requests from one wallet can be linked. A public
                  conversion nearby can give away the amount.
                </dd>
              </dl>
              <p>
                Combine amounts in a local draft before sending one request. The
                public ledger shows the final action. The draft and its edits
                stay in your browser.
              </p>
            </>
          ) : role === 'Saver' ? (
            <>
              <h3>Amara’s sample receipt</h3>
              <dl>
                {(
                  [
                    ['Requested', original.request],
                    ['Payout', original.net],
                    ['Exit fee', original.fee],
                    ['Returned to pool', original.returned],
                  ] as const
                ).map(([label, amount]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{formatAmount(amount, true)}</dd>
                  </div>
                ))}
              </dl>
              <p>
                This is a public teaching example. Your own dashboard amounts
                stay covered until you open them.
              </p>
            </>
          ) : (
            <>
              <h3>What a future reviewer could check</h3>
              <p>
                Did one receipt follow the agreed share and fee rules? A
                zero-knowledge proof could answer that question without
                including the saver’s balance or payout.
              </p>
              <p>
                It would need trustworthy records from that round. It would not
                establish that every request was included or that money reached
                a wallet.
              </p>
              <strong>Concept only. No proof generated or sent.</strong>
              <details>
                <summary>What can a sample SP1 check miss?</summary>
                <p>
                  Try replacing one receipt with another. The fee and return can
                  still add up for the wrong saver.
                </p>
                <Substitution />
              </details>
            </>
          )}
        </div>
      </Panel>
      <Panel className="challenge">
        <h2>Can a wrong receipt still add up?</h2>
        <p>
          Try moving 0.000001 test dollars from Amara’s payout to the fee. The
          total stays the same. The fee rule catches the change.
        </p>
        <div className="copy">
          <strong>{changed ? 'Edited sample copy' : 'Original sample'}</strong>
          <div className="line-check">
            <span>Payout</span>
            <b>{formatAmount(receipt.net, true)}</b>
          </div>
          <div className="line-check">
            <span>Fee</span>
            <b>{formatAmount(receipt.fee, true)}</b>
          </div>
          <div className="line-check">
            <span>Returned</span>
            <b>{formatAmount(receipt.returned, true)}</b>
          </div>
          <div className="line-check">
            <strong>Total</strong>
            <b>
              {formatAmount(receipt.net + receipt.fee + receipt.returned, true)}
            </b>
          </div>
        </div>
        <div role="status" className="check-summary">
          <Icon name={checks.fee ? 'check' : 'cancel'} />
          {checks.balance ? 'Total matches.' : 'Total mismatch.'}{' '}
          {checks.fee ? 'Fee matches.' : 'Fee mismatch.'}
        </div>
        <Button onClick={() => setChanged(!changed)}>
          {changed ? 'Restore sample' : 'Change the fee by one unit'}
        </Button>
        <p>
          Local arithmetic only. Your wallet and actual sample receipt stay
          unchanged.
        </p>
      </Panel>
    </div>
  )
}
