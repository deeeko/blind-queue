import { useState } from 'react'
import { Button, Icon } from './ui'
import { example } from '../logic/pool'
import { deployment } from '../logic/network'
import { formatAmount } from '../logic/amount'
import '../styles/protocol.css'

const row = example.rows.find((r) => r.name === 'Amara')!
export function Consent({
  accept,
  decline,
  network = false,
}: {
  accept: () => void
  decline: () => void
  network?: boolean
}) {
  const [agreed, setAgreed] = useState(false)
  return (
    <div className="consent">
      <p>
        {network
          ? 'BNB Smart Chain Testnet (97). The wallet check reads your address and test gas. No payment or signature. You can decline and still create a plan.'
          : 'The example uses sample numbers. Sample data is masked on screen, not encrypted. Checking test gas requires separate wallet permission.'}{' '}
        Not audited.
      </p>
      {network ? <div className="conditions">
        <h3>What your wallet shares</h3><p>Wallet addresses, transaction times and gas fees are public. Wrapping or unwrapping tokens can reveal amounts. Connecting shares your address and network to check test gas. You can request a USDCMock balance check. {deployment?'Reading your private savings later needs a free signature. It lets this page read your amounts for one day and shows them only in this tab. Never give it to another site. It could read every amount you save.':'No private balance is decrypted.'}</p>
        <h3>What stays local</h3><p>Unsaved plans clear on refresh or disconnect. Do not enter identifying details. Saving a plan never locks funds.{deployment?' Your steps stay in Activity on this browser, encrypted, until you clear them.':''}</p>
        <h3>Access and risk</h3><p>{deployment?'You approve every deposit and withdrawal step in your wallet.':'Deposits and withdrawals are closed.'} USDCMock has no cash value. No interest is paid. A funded lock {deployment?'prevents':'would prevent'} early access. {deployment?'Withdrawals':'Reference withdrawals'} use rounds, can be delayed and carry a fee of about 0.39%.</p>
      </div> : <div className="conditions">
        <h3>
          <Icon name="time" />
          When you can withdraw
        </h3>
        <p>
          Requests lock funds and can’t be cancelled. Wait for the round to
          close, calculation and checking time. There’s no fixed payout date.
        </p>
        <h3>
          <Icon name="round" />
          What you may receive
        </h3>
        <p>
          The savings vault doesn’t lend. The stress tests show
          how a cash shortfall would affect withdrawals.
          Your share may be full, partial or zero. The pool keeps about 0.39% of
          the gross payout. Collect after checks, manually or with optional sample auto-collection.
        </p>
        <h3>
          <Icon name="wallet" />
          What happens to the rest
        </h3>
        <p>
          Settlement returns the unallocated amount to your pool balance, or the
          whole request if voided. Ask again in a later round. Full payout isn’t
          guaranteed.
        </p>
        <details>
          <summary>
            See a sample withdrawal
            <Icon name="down" />
          </summary>
          <p>Limited cash · 700 requested, 300 available.</p>
          <dl>
            {[
              ['Requested', row.request],
              ['Ready to collect', row.net],
              ['Back in the pool', row.left],
              ['Exit fee', row.fee],
            ].map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{formatAmount(BigInt(value), true)}</dd>
              </div>
            ))}
          </dl>
        </details>
        <h3>
          <Icon name="lock" />
          Privacy and risk
        </h3>
        <p>
          Test dollars model a stablecoin with no cash value here. A real
          stablecoin can lose its dollar value. Encryption cannot prevent
          losses. No interest is paid.
        </p>
        <p>
          Direct calls reveal the wallet, block time and gas fees. Public conversions
          reveal amounts. A freeze can delay collection. Unsent payouts stay
          owed. Software failures can cause losses. This is not a bank
          account.
        </p>
      </div>}
      <div className="policy-links">
        <a target="_blank" rel="noreferrer" href="/terms.html">
          Terms
        </a>
        <a target="_blank" rel="noreferrer" href="/risks.html">
          Risks
        </a>
        <a target="_blank" rel="noreferrer" href="/privacy.html">
          Privacy
        </a>
      </div>
      <label>
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.currentTarget.checked)}
        />
        I understand the withdrawal limits and risks and agree to the terms.
      </label>
      <div className="decide">
        <Button onClick={decline}>Decline</Button>
        <Button
          disabled={!agreed}
          primary
          onClick={() => {
            if (agreed) accept()
          }}
        >
          Agree and continue
        </Button>
      </div>
    </div>
  )
}
