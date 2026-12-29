import { useState } from 'react'
import { formatAmount } from './amount'
import { checkReserve, reserveAmount } from './reserve'
import { Icon } from './ui'

type Props = {
  wallet?: bigint
  proposal?: bigint | null
  contribution?: bigint
  fill?: (text:string)=>void
}

const units = (amount: bigint) => formatAmount(amount, amount % 10000n !== 0n)
const fields = ['Available funds', 'Proposed contribution', 'Emergency reserve', 'Upcoming bills', 'Unexpected expense']
const initial = (contribution?:bigint) => ['', contribution ? units(contribution) : '', '', '0', '0']

export function ReserveCheck({ wallet, proposal, contribution, fill }: Props) {
  const linked = wallet !== undefined
  const [values, setValues] = useState(()=>initial(contribution))
  const [sample, mark] = useState(false)
  function reset() { setValues(initial(contribution)); mark(false) }
  const parsed = values.map(reserveAmount)
  const free = linked ? wallet : parsed[0]
  const amount = linked ? proposal : parsed[1]
  const [, , reserve, bills, shock] = parsed
  const result = free != null && amount && reserve != null && bills != null && shock != null
    ? checkReserve(free, amount, reserve, bills, shock) : null
  return <details className="price-check reserve-check" onToggle={event=>{if(!event.currentTarget.open)reset()}}>
    <summary>Reserve check <Icon name="down"/></summary>
    <p>How much can you set aside and still cover your reserve and bills?</p>
    <p>{linked ? 'Uses the public USDCMock balance and deposit amount above.' : 'Enter spendable USDCMock only. Exclude locked funds and pending transfers.'} Count each expense once.</p>
    {!linked && <button type="button" className="earn-shortcut" onClick={()=>{setValues(['2000','900','500','600','0']);mark(true)}}>Try sample numbers <Icon name="arrow"/></button>}
    {sample && <p>Sample scenario · USDCMock</p>}
    <div className="reserve-fields">
      {fields.map((label,i)=>{
        if (linked && i<2) return null
        const invalid = !!values[i] && (parsed[i]===null || (i===1 && parsed[i]===0n))
        return <label key={label}>{label}
          <input type="text" inputMode="decimal" autoComplete="off" placeholder="0.00" value={values[i]}
            aria-invalid={invalid} onChange={event=>{
              const text=event.currentTarget.value
              setValues(old=>old.map((v,j)=>i===j?text:v))
            }}/>
          {invalid && <small>{i===1?'Enter a positive amount.':'Enter zero or more.'} Use up to six decimal places within the token limit.</small>}
        </label>
      })}
    </div>
    <div className="reserve-result" role="status" aria-live="polite" aria-atomic="true">
      {result ? <>
        <strong>{result.fits?'Fits your reserve':result.baseFits?'The unexpected expense puts you over':'Over your limit'}</strong>
        <div className="goal-row"><span>Contribution limit</span><strong>{units(result.maximum)} USDCMock</strong></div>
        <p>{result.uncovered>0n
          ? 'Even without this contribution, you are short by '+units(result.uncovered)+' USDCMock.'
          : result.fits
            ? units(result.margin)+' USDCMock left beyond your reserve and expenses.'
            : 'Reduce the contribution by '+units(-result.margin)+' USDCMock to keep your reserve.'}</p>
      </> : <p>{linked && !amount?'Enter a positive deposit amount above.':'Complete all amounts to see your limit.'}</p>}
    </div>
    <div className="plan-links">
      {result && !result.fits && result.maximum>0n && <button className="goal-fill" type="button" onClick={()=>{
        const next=units(result.maximum)
        if(fill)fill(next)
        else setValues(old=>old.map((v,i)=>i===1?next:v))
      }}>Use limit in preview</button>}
      <button type="button" onClick={reset}>Reset check</button>
    </div>
    <p>Local estimate only. Your entries stay in this tab and clear when you close the check. No funds are reserved. This preview uses no encryption.</p>
  </details>
}
