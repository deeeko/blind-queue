import { useLayoutEffect, useState } from 'react'
import { formatAmount } from '../logic/amount'
import { afterFee, checkReserve, reserveAmount } from '../logic/reserve'
import { Icon } from './ui'

type Props = {
  wallet?: bigint
  proposal?: bigint | null
  contribution?: bigint
  /** The wallet amount includes private money. */
  both?: boolean
  /** Flexible money in the emergency goals. Undefined while the numbers are hidden. */
  fund?: bigint
  /** The money goes into an emergency goal. */
  building?: boolean
  /** That goal has a lock planned, and it has not started as far as this page knows. */
  locking?: boolean
  fill?: (text:string)=>void
}

const units = (amount: bigint) => formatAmount(amount, amount % 10000n !== 0n)
const fields = ['Available funds', 'Proposed contribution', 'Emergency reserve', 'Upcoming bills', 'Unexpected expense']
const initial = (contribution?:bigint) => ['', contribution ? units(contribution) : '', '', '0', '0']

export function ReserveCheck({ wallet, proposal, contribution, both, fund, building, locking, fill }: Props) {
  const linked = wallet !== undefined
  const [values, setValues] = useState(()=>initial(contribution))
  const [sample, mark] = useState(false)
  // A limit that counts the private fund must not stay in the form once the numbers are hidden.
  const [derived, derive] = useState(false)
  function reset() { setValues(initial(contribution)); mark(false); derive(false) }
  useLayoutEffect(()=>{
    if(fund !== undefined || !derived)return
    setValues(old=>old.map((v,i)=>i===1?initial(contribution)[1]:v))
    derive(false)
  },[fund])
  const parsed = values.map(reserveAmount)
  const free = linked ? wallet : parsed[0]
  const amount = linked ? proposal : parsed[1]
  const [, , reserve, bills, shock] = parsed
  const counted = fund ?? 0n
  const expenses = bills != null && shock != null && bills + shock > 0n
  const result = free != null && amount && reserve != null && bills != null && shock != null
    ? checkReserve(free, amount, reserve, bills, shock, fund, building) : null
  return <details className="price-check reserve-check" onToggle={event=>{if(!event.currentTarget.open)reset()}}>
    <summary>Reserve check <Icon name="down"/></summary>
    <p>How much can you set aside and still cover your reserve and bills?</p>
    <p>{linked ? (both ? 'Uses all the USDCMock in your wallet, public and private, and the deposit amount above.' : 'Uses the public USDCMock balance and deposit amount above.') : 'Enter only the USDCMock in your wallet. Leave out your savings and pending transfers.'} Count each expense once.</p>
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
    {fund === undefined ? <p>Show your numbers to count what is already in your emergency fund.</p> : fund > 0n && <>
      <div className="goal-row"><span>Already in your emergency fund</span><strong>{units(fund)} USDCMock</strong></div>
      <p>Withdrawing it takes a few minutes and pays {units(afterFee(fund))} after the fee. That part counts toward your reserve.</p>
    </>}
    <div className="reserve-result" role="status" aria-live="polite" aria-atomic="true">
      {result ? <>
        <strong>{result.fits?(!building?'Fits your reserve':locking?'Within your funds':'Adds to your emergency money'):result.baseFits?'The unexpected expense puts you over':'Over your limit'}</strong>
        <div className="goal-row"><span>Contribution limit</span><strong>{units(result.maximum)} USDCMock</strong></div>
        <p>{result.uncovered>0n
          ? (result.keep === 0n && counted > 0n
            ? 'Even without this contribution, your wallet is short by '+units(result.uncovered)+' USDCMock.'+(afterFee(counted) >= result.uncovered ? ' Your emergency fund can cover that.' : '')
            : 'Even without this contribution, you are short by '+units(result.uncovered)+' USDCMock.')
          : !result.fits
            ? 'Reduce the contribution by '+units(-result.margin)+' USDCMock to '+(result.keep>0n?'keep your reserve.':expenses?'keep enough for your expenses.':'stay within your funds.')
          : building
            ? locking
              ? 'Your plan locks this goal. Locked money does not count as emergency money.'
            : fund === undefined
              ? 'This deposit stays emergency money. Show your numbers to check it against your reserve.'
              : result.missing>0n
                ? 'This deposit stays emergency money. You are still '+units(result.missing)+' USDCMock short of your reserve.'
                : 'This deposit stays emergency money. Your reserve is covered.'
          : units(result.margin)+' USDCMock left beyond your reserve and expenses.'}</p>
      </> : <p>{linked && !amount?'Enter a positive deposit amount above.':'Complete all amounts to see your limit.'}</p>}
    </div>
    <div className="plan-links">
      {result && !result.fits && result.maximum>0n && <button className="goal-fill" type="button" onClick={()=>{
        const next=units(result.maximum)
        if(fill)fill(next)
        else { setValues(old=>old.map((v,i)=>i===1?next:v)); if(counted>0n)derive(true) }
      }}>Use limit in preview</button>}
      <button type="button" onClick={reset}>Reset check</button>
    </div>
    <p>Local estimate only. Your entries stay in this tab and clear when you close the check. No funds are reserved. This preview uses no encryption.</p>
  </details>
}
