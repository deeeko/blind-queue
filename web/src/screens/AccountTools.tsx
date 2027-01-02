import {deleteDraft,type PlanState} from '../logic/goal-deletion'
import {calculate,cash,fullCash,start,otherRequests} from '../logic/pool'
import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Editor} from './Savings.tsx'
import {Button,Icon,Panel} from './ui'
import {formatAmount} from '../logic/amount'
import {progress,type Plan} from '../logic/savings'
import type {View} from './Shell'
import {TransactionLookup,type Lookup} from './Evidence'
import {deployment,explorer} from '../logic/network'
import {demoLock} from '../logic/demo-lock'
import {ended,steps} from '../logic/activity-history'
import {inDays} from './Live'

const units=(amount:bigint)=>formatAmount(amount,amount%10000n!==0n)
type Go=(view:View)=>void
/** `released` marks a goal whose lock ran its full time. It can be locked again, but nothing is waiting to start. */
export type Goal=PlanState & {plan:Plan;days:number;released?:boolean;id?:`0x${string}`}

export function GoalPanel({goals,selected,save,pick,go,funding}:{
  funding?:{seen:boolean;saved?:bigint;unlockAt:number;over:boolean;extra:ReactNode}
  goals:Goal[];selected:number;save:(next:Goal[],index:number)=>void;pick:(i:number)=>void;go:Go
}) {
  const [mode,change]=useState<'summary'|'edit'|'add'|'remove'>('summary')
  const [days,edit]=useState('')
  const [ack,agree]=useState(false)
  const [error,tell]=useState('')
  const goal=goals[selected]
  const [confirmed,confirmGoal]=useState<Goal>()
  const locked=days!==''
  const valid=!locked || (/^[1-9]\d{0,2}$/.test(days)&&Number(days)<=365)
  function startEdit(add:boolean){
    edit(add || !goal?.days?'':String(goal.days))
    agree(false);tell('');change(add?'add':'edit')
  }
  // The form is longer than the goal it makes. Without this the page stays at its end, as if nothing had happened.
  const name=useRef<HTMLSelectElement>(null),before=useRef(mode)
  useEffect(()=>{
    const wrote=before.current==='add'||before.current==='edit'
    before.current=mode
    if(!wrote||mode!=='summary')return
    name.current?.scrollIntoView({block:'start',behavior:'instant'})
    name.current?.focus({preventScroll:true})
  },[mode])
  if(mode==='add'||(mode==='edit'&&goal?.kind==='draft')) return <Editor planning plan={mode==='edit'?goal.plan:null} balance={0n}
    emergency={mode==='add'?()=>{edit('');agree(false);tell('')}:undefined}
    options={<>
      <div className="cadence" role="group" aria-label="Access to savings">
        <button type="button" aria-pressed={!locked} onClick={()=>{edit('');agree(false);tell('')}}>Flexible</button>
        <button type="button" aria-pressed={locked} onClick={()=>{if(!locked)edit('90')}}>Locked</button>
      </div>
      {locked ? <>
        <label htmlFor="term-days">Days to lock</label>
        <input id="term-days" inputMode="numeric" value={days===' '?'':days} onChange={e=>{edit(e.target.value||' ');agree(false);tell('')}}/>
        <p role="status">{valid?funding?'This only plans the lock. It starts when you confirm it after your deposit. Started now, the earliest release is '+new Date(Date.now()+Number(days)*86400000).toLocaleString()+'.':'If funded now, earliest release '+new Date(Date.now()+Number(days)*86400000).toLocaleString()+'. The contract sets the exact time at funding.':'Choose 1 to 365 whole days.'}</p>
        <p>A lock covers only the money in the goal when it starts. Later deposits stay unlocked.</p>
        <label className="term-check"><input type="checkbox" checked={ack} onChange={e=>agree(e.target.checked)}/>I understand that funded locks cannot be withdrawn early. After release I must request a withdrawal. Locking pays no interest.</label>
      </> : <p>Request available funds in an open round. No interest is paid.</p>}
      {error && <p role="alert">{error}</p>}
    </>}
    save={plan=>{
      if(!valid || (locked&&!ack))return tell('Check the term and acknowledge the lock conditions.')
      if(goals.some((g,i)=>(mode==='add'||i!==selected)&&g.plan.label.trim().toLowerCase()===plan.label.trim().toLowerCase()))return tell('Choose a different goal name.')
      const next={kind:'draft' as const,plan,days:Number(days)}
      if(mode==='add')save([...goals,next],goals.length)
      else save(goals.map((g,i)=>i===selected?next:g),selected)
      change('summary')
    }} cancel={()=>change('summary')}/>
  if(!goal)return <div className="planner-goal"><button onClick={()=>startEdit(true)}><Icon name="goal"/>Set a savings goal <Icon name="arrow"/></button></div>
  const {plan}=goal
  const stats=progress(funding?.saved??0n,plan)
  return <div className="goal-summary">
    <div className="planner-goal goal-picker">
      <Icon name="goal"/>
      <select ref={name} aria-label="Selected savings goal" value={selected} onChange={e=>{pick(Number(e.target.value));change('summary')}}>
        {goals.map(({plan:p},i)=><option key={p.label} value={i}>{p.label}</option>)}
      </select>
      <button onClick={()=>startEdit(true)}>+ Add goal</button>
    </div>
    <dl className="goal-stats">
      <div><dt>Target</dt><dd>{units(plan.target)} USDCMock</dd></div>
      <div><dt>Contribution</dt><dd>{units(plan.contribution)} per {plan.cadence}</dd></div>
      <div><dt>Time to target</dt><dd>{stats.periods===0n?'Reached':<>{stats.periods} {plan.cadence}{stats.periods===1n?'':'s'} {funding?.saved===undefined?'from zero':'to go'}</>}</dd></div>
    </dl>
    <p className="goal-term"><Icon name={goal.days||funding?.unlockAt?'lock':'wallet'}/>{funding?.unlockAt?(funding.over?'Lock ended ':'Locked until ')+new Date(funding.unlockAt*1000).toLocaleString():funding && goal.id && !funding.seen?goal.days?'Made for a lock of '+inDays(goal.days):'Made as a flexible goal':goal.released?'Lock finished':goal.days?'Planned lock · '+inDays(goal.days)+(funding?' · Not started':' from funding'):'Flexible'} · {funding?.saved!==undefined?units(funding.saved)+' USDCMock saved':goal.kind==='draft'?'No funds assigned':funding?.seen?'No confirmed deposit yet':funding?'Show your numbers to see the '+(goal.days?'lock and the balance':'balance'):'Balance verification required'}</p>
    {mode==='summary' && funding?.extra}
    {mode==='remove' && confirmed===goal && goal.kind==='draft'?<>
      <p role="alert">Delete “{plan.label}”? This plan has no funds. You can’t undo this.</p>
      <div className="plan-links"><Button onClick={()=>{const next=deleteDraft(goals,selected,confirmed);if(next)save(next,Math.max(0,Math.min(selected,next.length-1)));confirmGoal(undefined);change('summary')}}>Confirm deletion</Button>
      <Button onClick={()=>change('summary')}>Cancel</Button></div>
    </>:<>
      <div className="plan-links">
        <Button primary onClick={()=>go('Deposit')}>{funding?'Deposit':'Preview funding'} <Icon name="arrow"/></Button>
        <Button disabled={goal.kind!=='draft'} onClick={()=>startEdit(false)}>Edit goal</Button>
        <button disabled={goal.kind!=='draft'} onClick={()=>{confirmGoal(goal);change('remove')}}>Delete goal</button>
        <button onClick={()=>go('Ask to withdraw')}>Withdrawals</button>
      </div>
    </>}
  </div>
}

export function PoolOverview({go}:{go:Go}){
  const [limited,compare]=useState(false)
  const total=otherRequests.reduce((sum,r)=>sum+r,start)
  const liquid=limited?cash:fullCash
  const payout=calculate(liquid,[start,...otherRequests]).results[0]
  return <Panel className="planner pool-overview">
    <div className="goal-heading"><Icon name="round"/><h2>Technical example</h2></div>
    <p>Compare normal settlement with a simulated shortfall. The personal savings vault never lends. Each wallet can request only its own available funds.</p>
    <details className="price-check">
      <summary>How five members share a pool <Icon name="down"/></summary>
      <p>Sample only · Five deposits of 100, 60, 140, 200 and 500. Four members request {units(total)} in total.</p>
      <div className="cadence" role="group" aria-label="Sample pool">
        <button aria-pressed={!limited} onClick={()=>compare(false)}>Savings vault</button>
        <button aria-pressed={limited} onClick={()=>compare(true)}>Limited cash</button>
      </div>
      <p>{limited?'Stress test only. Simulated unavailable cash: '+units(fullCash-cash)+'.':'The savings vault does not lend. This example has no locks.'}</p>
      <div aria-live="polite">
        <div className="goal-row"><span>Cash available</span><strong>{units(liquid)} of {units(fullCash)}</strong></div>
        <div className="goal-meter" aria-hidden="true"><span style={{width:Number(liquid*100n/fullCash)+'%'}}/></div>
        <p>For a request of {units(start)}</p>
        <div className="goal-row"><span>Ready after fees</span><strong>{units(payout.net)}</strong></div>
        <div className="goal-row"><span>Fee</span><strong>{units(payout.fee)}</strong></div>
        <div className="goal-row"><span>Back to savings</span><strong>{units(payout.returned)}</strong></div>
      </div>
    </details>
    <button className="earn-shortcut" onClick={()=>go('Ask to withdraw')}>View withdrawals <Icon name="arrow"/></button>
  </Panel>
}

export function WithdrawalPanel({go,compact=false,goal,steps}:{go:Go;compact?:boolean;goal?:Goal;steps?:ReactNode}) {
  const [index,select]=useState(0)
  const [scenario,setScenario]=useState<'limited'|'full'|'empty'>('full')
  const requests=scenario==='full'?[start]:[start,...otherRequests]
  const total=requests.reduce((a,b)=>a+b,0n)
  const available=scenario==='full'?start:scenario==='empty'?0n:cash
  const result=calculate(available,requests).results[0]
  const payable=result.net>0n
  const phases=['Open','Closed','Checking time',payable?'Ready':'Returned','Collected']
  const notes=[
    'A request reserves your available funds from one goal. A locked amount must mature and be released first.',
    'New requests wait for the next round. The amount below is an estimate until the allocation is calculated.',
    'The allocation is calculated. Settlement must wait until the checking period ends.',
    payable?'Settlement records your payout. Any unpaid part returns to the same goal. Your wallet has not been credited yet.':
      'The full request returns to the same goal. No fee is charged and there is nothing to collect.',
    'The payout reaches your confidential wallet. Converting it to public USDCMock is a separate step.',
  ]
  const last=payable?4:3
  const action=index===last?'Start over':['Close round','Check allocation','Settle request','Collect sample'][index]
  if(compact) return <aside><Panel className="round compact-round">
    <h2>Access to savings</h2><p>{goal?.days ? "Planned lock · "+inDays(goal.days)+". No lock has started." : "No verified funds to withdraw."}</p>
    <button className="unlock" onClick={()=>go('Ask to withdraw')}>View withdrawals <Icon name="arrow"/></button>
  </Panel></aside>
  return <>
    <Panel className="form">
      <h2>Withdrawal access</h2>
      {steps ?? <>{goal && <p>{goal.plan.label} · Unfunded plan. {goal.days?'Release the locked amount to this goal after maturity.':''}</p>}
      <p>{deployment?(demoLock?'The round below is a sample.':'This page shows samples only.')+' Your own requests are in Withdrawals.':'No verified vault is connected. Requests and collection are closed.'}</p></>}
      <details className="price-check"><summary>{steps?<>How rounds work <Icon name="down"/></>:'Round status'}</summary>
        {steps && <p>Everyone in a round gets the same share. Being early gives no advantage. Anyone can finish a round. Anyone can cancel one that stays unfinished for an hour after it was closed. The fee stays in the pool.</p>}
        <p>{steps||deployment?'':'No verified round yet. '}You can request from one source per round, up to your available savings. Requests from the same source add up. The fee is 1/256 of the gross payout, rounded down.</p>
        <p>Settlement returns any unallocated amount to its source. A voided round returns the full request at settlement. Collection pays all ready amounts together. If only part arrives, the rest stays owed.</p>
      </details>
      <button className="earn-shortcut" onClick={()=>go('Savings')}>Review my goals <Icon name="arrow"/></button>
    </Panel>
    <details className="withdraw-example">
      <summary>Try a sample withdrawal round</summary>
      <Panel className="account-card">
        <div className="goal-heading"><Icon name="round"/><h2>{scenario==='full'?'Personal savings':'Liquidity comparison'}</h2></div>
        <p>Sample only · No wallet activity</p>
        <ol className="withdraw-steps" aria-label="Sample withdrawal stages">
          {phases.slice(0,last+1).map((phase,i)=><li key={phase} aria-current={index===i?'step':undefined}>{phase}</li>)}
        </ol>
        <div role="status" aria-atomic="true">
          <p>{notes[index]}</p>
          <div className="goal-row"><span>Requested</span><strong>{units(start)} cUSDCMock</strong></div>
          {index>0 && <>
            <div className="goal-row"><span>Gross share</span><strong>{units(result.gross)}</strong></div>
            <div className="goal-row"><span>Fee</span><strong>{units(result.fee)}</strong></div>
            <div className="goal-row"><span>{index===4?'Collected':index===3?(payable?'Ready to collect':'Nothing to collect'):'Estimated payout'}</span><strong>{units(result.net)}</strong></div>
            <p>{index<3?'Estimated · ':''}Back to savings · {units(result.returned)}</p>
          </>}
        </div>
        <div className="withdraw-actions">
          <Button disabled={!index} onClick={()=>select(index-1)}>Previous</Button>
          <Button primary onClick={()=>select(index===last?0:index+1)}>{action}</Button>
        </div>
        <details className="price-check" onToggle={e=>{if(!e.currentTarget.open && scenario!=='full'){setScenario('full');select(0)}}}>
          <summary>Compare liquidity scenarios</summary>
          <p>The personal vault does not lend. These stress tests simulate unavailable cash.</p>
          <div className="plan-links" role="group" aria-label="Sample liquidity">
            {(['full','limited','empty'] as const).map((s,i)=><button key={s} aria-pressed={scenario===s}
              onClick={()=>{setScenario(s);select(0)}}>{['Full cash','Limited cash','No cash'][i]}</button>)}
          </div>
          {scenario!=='full' && <p>{units(total)} requested · {units(available)} available. Each request receives the same fraction before rounding and fees.</p>}
        </details>
      </Panel>
    </details>
  </>
}

const statusLabels={success:'Finalized',failed:'Failed',pending:'Awaiting finality',unknown:'No receipt yet',replaced:'Cancelled or replaced',error:'Check unavailable'}
// A step is confirmed once it is in a block. Finality is only claimed after a separate check.
const stepLabels={...statusLabels,success:'Confirmed',pending:'Waiting for the network'}
export function ActivityPanel({go,compact=false,items,record,clear,owner,stuck}:{
  go:Go;compact?:boolean;items:Lookup[];record:(item:Lookup)=>void;clear:()=>void;owner?:string;stuck?:boolean
}) {
  const [clearing,ask]=useState(false)
  // The newest five stay open, and so does any step that has no result yet.
  const open=(row:Lookup,i:number)=>i<5 || !!row.own && !ended(row.state)
  const older=items.filter((row,i)=>!open(row,i))
  const list=(rows:Lookup[])=><ul className="receipt-log">{rows.map(({hash,state,checked,own,kind,sent})=>
    <li key={hash}>
      {own && <strong>{steps[kind!]}</strong>}
      <a href={explorer('tx',hash)!} target="_blank" rel="noreferrer" title={hash} aria-label={'View '+hash+' on BscScan'}>{hash.slice(0,8)}…{hash.slice(-6)} <Icon name="request"/></a>
      {own?<span>{stepLabels[state]}</span>:<strong>{statusLabels[state]}</strong>}
      {own?<time dateTime={new Date(sent!).toISOString()}>{new Date(sent!).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}</time>:
        <time dateTime={new Date(checked).toISOString()}>Checked {new Date(checked).toLocaleTimeString()}</time>}
    </li>)}</ul>
  const summary=<Panel className="account-card">
    <div className="goal-heading"><Icon name="activity"/><h2>Your activity</h2></div>
    {!items.length ? <p>{deployment?'Nothing here yet. Every step you approve in your wallet appears here.':'No receipt checks in this tab. Vault history is unavailable.'}</p> :
      compact ? <p>{items[0].own?<>Latest: {steps[items[0].kind!]} · {stepLabels[items[0].state]}</>:<>{items.length} checked in this tab · Latest check: {statusLabels[items[0].state]}</>}</p> :
      <>
        <p>{deployment?'Every step this wallet took in Blintra on this browser, newest first. It holds no amounts. The list is encrypted, but anyone who can use this browser can open it. Anything you look up shows until you leave the tab.':
          'Last 10 public hashes checked in this tab. These may belong to any wallet. A finalized call alone cannot confirm an amount received.'}</p>
        {list(items.filter(open))}
        {older.length>0 && <details className="price-check"><summary>{older.length} older {older.length===1?'step':'steps'}</summary>{list(older)}</details>}
        {clearing?<>
          <p role="alert">Clear this list from this browser? The steps stay on the blockchain and your money does not change. You can’t undo this.</p>
          <div className="plan-links"><Button onClick={()=>{ask(false);clear()}}>Clear list</Button><Button onClick={()=>ask(false)}>Keep list</Button></div>
        </>:<button className="earn-shortcut" onClick={()=>ask(true)}>Clear history</button>}
      </>}
    {stuck && !compact && <p role="alert">This browser did not confirm that its stored copy was deleted. Clear this site’s data in your browser settings to be sure.</p>}
    {compact && <div className="plan-links"><Button onClick={()=>go('Activity')}>{items.length?'View activity':'Check a transaction'} <Icon name="arrow"/></Button></div>}
  </Panel>
  return compact ? summary : <div className="protocol">{summary}<TransactionLookup record={record} owner={owner}/></div>
}
