import { useState, useEffect } from 'react'
import { Button, Icon, Panel } from './ui'
import { cash, change, initial, start, poolNames, type SamplePool } from './pool'
import { compareRound, orders, scenarios, modeFor, collectionTrial } from './rush'
import { formatAmount } from './amount'
import './rush.css'

const checks = ['Collect twice', 'Skip the checking time', 'Ask for a million', "Copy someone's request"]

function check(index: number, available: bigint) {
  if (index === 3)
    return 'Design rule only. A live encrypted input needs proof for the correct sender and contract. This browser cannot verify that proof.'
  if (index === 2) {
    const funded = change(initial(), 'deposit', start)
    const asked = change(funded, 'ask', 1_000_000n * 1_000_000n)
    return 'Sample ledger · Asked for 1,000,000 with 100 saved. Set aside ' +
      formatAmount(asked.rounds[0].asked) + '.'
  }
  const trial = collectionTrial(available)
  if (index === 1)
    return trial.earlyBlocked
      ? 'Sample ledger · Early settlement blocked. The request stays set aside until checking ends.'
      : 'Unexpected early settlement. Stop and review this round.'
  if (trial.second || trial.remaining || trial.first !== trial.due)
    return 'Collection mismatch. Stop and review this round.'
  return trial.first === 0n
    ? 'Sample ledger · Nothing due. Both collection attempts moved 0.00.'
    : 'Sample ledger · First credit ' + formatAmount(trial.first, true) +
      '. Second credit 0.00. The payout was already worked out and collected.'
}

type Round = ReturnType<typeof compareRound>
function Breakdown({ round }: { round: Round }) {
  return (
    <div className="rush-list">
      <div><span>Arrival order</span><span>First come</span><span>Blind Queue</span></div>
      {round.people.map(p => (
        <div key={p.name}>
          <span>{p.name === 'Whale' ? 'Large holder' : p.name}<small>Asked {Number(p.request / 1000000n)}</small></span>
          {([p.first, p.gross]).map((amount, i) => (
            <span key={i}>{formatAmount(amount)}
              <span className="meter"><span style={{ width: Number(amount * 10000n / p.request) / 100 + '%' }} /></span>
            </span>
          ))}
        </div>
      ))}
      <p>Dina didn’t ask. Her 200 stays saved. Figures are cut to two decimals before fees.</p>
    </div>
  )
}

function Visibility({ round }: { round: Round }) {
  const [owner, setOwner] = useState(false)
  const a = round.amara
  return (
    <div className="visibility">
      <div className="rush-controls" role="group" aria-label="Choose a viewer">
        <button aria-pressed={!owner} onClick={() => setOwner(false)}>Public observer</button>
        <button aria-pressed={owner} onClick={() => setOwner(true)}>Amara</button>
      </div>
      <p>Privacy preview · Fictional amounts. This page runs locally without encryption.</p>
      <div aria-live="polite">
        {owner ? (
          <>
            <p>In the Zama design, Amara can read her own result. Test dollars shown in full.</p>
            <dl>
              {([['Requested', a.request], ['Ready to collect', a.net], ['Back in savings', a.returned], ['Exit fee', a.fee]] as const)
                .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{formatAmount(value, true)}</dd></div>)}
            </dl>
            <p>{a.net ? 'Ready means she can collect. Her wallet has not been credited yet.' : 'Nothing to collect. Her entire request returns to savings.'}</p>
          </>
        ) : (
          <>
            <dl>
              <div><dt>Wallet and time</dt><dd>Public</dd></div>
              <div><dt>Request amount</dt><dd>Encrypted in design</dd></div>
              <div><dt>Individual payout</dt><dd>Encrypted in design</dd></div>
            </dl>
            <p>The same calculation on public amounts would expose each request. Zama lets the contract compute on encrypted amounts. The common share can be made public after a delay.</p>
          </>
        )}
      </div>
    </div>
  )
}

export function Demo({ connect, network }: { connect: (mode: SamplePool) => void; network: () => void }) {
  const [step, set] = useState(0)
  const [answer, choose] = useState(-1)
  const [index, order] = useState(0)
  const [available, fund] = useState(cash)
  const mode = modeFor(available)
  const round = compareRound(index, available)
  const a = round.amara
  const done = step === 3
  useEffect(() => {
    if (step === 0 || step === 3) return
    const t = setTimeout(() => set(step + 1), 1500)
    return () => clearTimeout(t)
  }, [step])
  const leader = round.people[0].name
  const name = leader === 'Whale' ? 'The large holder' : leader
  return (
    <div className="rush">
      <Panel className="rush-stage">
        <div className="rush-head">
          <div>
            <h2>Does arriving first matter?</h2><p>Technical example only. This loan scenario is separate from the personal savings vault, which does not lend.</p>
            <p>700 requested · {mode === 'vault' ? '1,000' : String(available / 1000000n)} available · 4 requests</p>
          </div>
          <Button primary onClick={() => {
            if (done) { choose(-1); order(0); fund(cash) }
            set(done ? 1 : step + 1)
          }}>
            <Icon name="play" />
            {['Start the rush', 'Show Blind Queue', 'Compare results', 'Run it again'][step]}
          </Button>
        </div>
        <div className="rush-result">
          <strong>Amara asks for 100</strong> · Before fees
          <div className="rush-pair">
            {(['First come', 'Blind Queue'] as const).map((label, i) => (
              <div key={label}>
                <span>{label}</span>
                <b>{step > i ? formatAmount(i ? a.gross : a.first) : '—'}</b>
                <div className="meter"><div style={{transform: 'scaleX(' + (step > i ? Number(i ? a.gross : a.first) / Number(a.request) : 0) + ')'}} /></div>
                <small>{step > i ? (i ? round.commonGap : round.firstGap) + ' points' : '—'} gap</small>
              </div>
            ))}
          </div>
        </div>
        <p className="rush-message" role="status">
          {!step ? 'The large holder asks for 500 first. See what’s left for Amara.'
            : step === 1 ? 'The large holder takes all 300. Amara gets nothing.'
            : available === 0n ? 'No cash this round. Both rules pay zero. A zero gap alone doesn’t mean people got paid.'
            : available !== cash ? 'There’s enough for everyone. Both rules cover every request before fees.'
            : name + ' goes first. Blind Queue gives everyone the same fraction, whichever order they arrive in.'}
        </p>
        {done && <p className="rush-note" aria-live="polite">
          {round.people.map(p => p.name === 'Whale' ? 'Large holder' : p.name).join(' → ')}
        </p>}
        {done && (
          <div className="rush-controls" role="group" aria-label="Change the arrival order">
            <button onClick={() => order((index + 1) % orders.length)}>Next order · {index + 1}/{orders.length}</button>
            <button onClick={() => order(orders.length - 1 - index)}>Reverse order</button>
          </div>
        )}
      </Panel>
      <p className="rush-note">The gap measures the difference between the highest and lowest percentages paid.</p>
      {done && <div className="rush-controls" role="group" aria-label="Pool scenarios">
        {scenarios.map(value => <button key={modeFor(value)} aria-pressed={available === value}
          onClick={() => { fund(value); choose(-1) }}>{poolNames[modeFor(value)]}</button>)}
      </div>}
      <p className="rush-note" aria-live="polite">
        {mode === 'vault' ? 'No loans. All 1,000 test dollars stay in the savings vault. A rush alone doesn’t cause a shortage.'
          : mode === 'delayed' ? 'Stress test only. All 1,000 test dollars are out on loan and repayment is delayed. No cash can be paid now.'
          : 'Loan example · Of 1,000 test dollars saved, 700 are on loan. Only 300 can be paid now. The separate savings vault never lends.'}
      </p>
      {done && <>
        <div className="rush-sections">
          <details>
            <summary>All four savers and the calculation<Icon name="down" /></summary>
            <Breakdown round={round} />
            <p>The pool rounds down to {String(round.share)}/256 of each request. That leaves {formatAmount(round.unallocated, true)} unallocated before fees. The unpaid part returns to savings. You can request it in another round.</p>
          </details>
          <details>
            <summary>Who can see Amara’s receipt?<Icon name="down" /></summary>
            <Visibility round={round} />
          </details>
        </div>
        <section className="rush-checks">
          <h2>Now try to cheat</h2>
          <p>Run a separate example with Amara’s 100. No funds move.</p>
          <div className="rush-controls">
            {checks.map((title,i) => <button key={title} aria-pressed={answer === i} onClick={() => choose(i)}>{title}</button>)}
          </div>
          <div role="status">{answer >= 0 && <p className="rush-message">{check(answer, available)}</p>}</div>
        </section>
        <div className="choices">
          <Button primary onClick={() => connect(modeFor(available))}>{import.meta.env.MODE === 'simulation' ? 'Try the saver journey' : 'Open dashboard'}<Icon name="arrow" /></Button>
          <Button onClick={network}>On-chain checks</Button>
        </div>
        <p className="rush-note">This comparison uses illustrative amounts. It never changes a wallet.</p>
      </>}
    </div>
  )
}
