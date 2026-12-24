import { useState, useEffect } from 'react'
import { Button, Icon, Panel } from './ui'
import { cash, rows, calculate } from './pool'
import { formatAmount } from './amount'

const tests = [
  [
    'Ask for a million',
    'The request is capped at the available balance. The requested amount stays encrypted in the contract design.',
  ],
  ['Collect twice', 'This payout was already worked out and collected. Collecting again pays nothing more.'],
  [
    "Copy someone's request",
    'Refused. A hidden amount only works for the person who made it.',
  ],
  ['Skip the checking time', 'Settlement must wait until the checking period ends.'],
]
const requests = rows.map((row) => BigInt(row.request))
const { results } = calculate(cash, requests)
const ordinary = requests.map((request, i) => {
  const left = cash - requests.slice(0, i).reduce((a, b) => a + b, 0n)
  return left < 0n ? 0n : left > request ? request : left
})
export function Comparison({ step }: { step: number }) {
  return (
    <div className="comparison">
      {[ordinary, results.map((r) => r.gross)].map((paid, i) => {
        const active = step > i
        const rates = paid.map(
          (value, n) => Number((value * 10000n) / requests[n]) / 100,
        )
        return (
          <Panel key={i} className="compare">
            <h2>{i ? 'Blind Queue' : 'Ordinary pool'}</h2>
            <p>
              {i ? 'The same share for everyone' : 'First come, first served'}
            </p>
            <div className="gap">
              {active
                ? Math.max(...rates) - Math.min(...rates) + ' points'
                : '—'}{' '}
              <small>gap</small>
            </div>
            {rows.map((row, n) => (
              <div className="saver" key={row.name}>
                <div className="row">
                  <span>
                    {row.name === 'Whale' ? 'Large holder' : row.name}
                  </span>
                  <b>
                    {active ? formatAmount(paid[n]) : '—'}{' '}
                    <small>of {requests[n] / 1000000n}</small>
                  </b>
                </div>
                <div className="meter">
                  <div
                    style={{
                      transform:
                        'scaleX(' + (active ? rates[n] / 100 : 0) + ')',
                    }}
                  />
                </div>
              </div>
            ))}
            <p>Dina did not ask.</p>
          </Panel>
        )
      })}
    </div>
  )
}
export function Demo({ connect }: { connect: () => void }) {
  const [step, set] = useState(0)
  const [answer, choose] = useState(-1)
  useEffect(() => {
    if (step === 0 || step === 3) return
    const t = setTimeout(() => set(step + 1), 1900)
    return () => clearTimeout(t)
  }, [step])
  return (
    <>
      <div className="row demo-head">
        <div>
          <h2>700 asked for. 300 in the pool.</h2>
          <p>
            Five savers. Four requests. See how much each person gets before the
            exit fee.
          </p>
        </div>
        <Button
          primary
          onClick={() => {
            choose(-1)
            set(step === 3 ? 1 : step + 1)
          }}
        >
          <Icon name="play" />
          {
            [
              'Start the rush',
              'Show Blind Queue',
              'Compare results',
              'Run it again',
            ][step]
          }
        </Button>
      </div>
      <p className="explain" role="status">
        {
          [
            'Compare the highest and lowest percentages paid. A smaller gap means more equal treatment.',
            'The large holder takes all 300. The other three people who asked get nothing.',
            'Blind Queue pays the same share of each request. Speed changes nothing.',
            'The gap falls from 60 points to 0. The pool still has only 300 to pay out.',
          ][step]
        }
      </p>
      <Comparison step={step} />
      <p className="caption">
        Example with sample numbers. The comparison uses local arithmetic.
        Figures are cut to two decimals.
      </p>
      {step === 3 && (
        <section className="block">
          <h2>Now try to cheat</h2>
          <div className="states">
            {tests.map(([title], i) => (
              <Button
                key={title}
                aria-pressed={answer === i}
                onClick={() => choose(i)}
              >
                {title}
              </Button>
            ))}
          </div>
          <div role="status">
            {answer >= 0 && (
              <>
                <p>Expected behavior in the reference contract</p>
                <strong>{tests[answer][1]}</strong>
              </>
            )}
          </div>
          <p className="caption">
            These examples explain the rules. They do not run live checks or send transactions.
          </p>
          <Button onClick={connect}>
            Try the saver journey
            <Icon name="arrow" />
          </Button>
        </section>
      )}
    </>
  )
}
