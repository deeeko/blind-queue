import {ended,listed,listFor,recordReceipt} from '../logic/activity-history'
import {forget,recall,remember} from '../logic/activity-store'
import {ReserveCheck} from './ReserveCheck'
import {PlanCopy,usePlanCopies} from './PlanCopy'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {GoalCard} from './Savings.tsx'
import {PoolOverview,GoalPanel,WithdrawalPanel,ActivityPanel,type Goal} from './AccountTools'
import {Profile} from './Profile'
import { balanceSession, liveReading, type Display } from '../logic/private-account'
import { formatAmount } from '../logic/amount'
import { Shell, type View } from './Shell'
import { AmountField, Button, Panel, Icon } from './ui'
import { InstalledWallets, useInstalledWallet } from './InstalledWallets'
import {lazy, Suspense, useRef} from 'react'
import '../styles/rush.css'
import { Evidence, type Lookup } from './Evidence'
import '../styles/savings-options.css'
import vaults from 'virtual:vaults'
import '../styles/style.css'
import '../styles/dashboard.css'
import '../styles/account-tools.css'
import { deployment, receiptState } from '../logic/network'
import { depositLimit } from '../logic/goal-deposit'
import { inDays, LockControl, LockSaved, lowGas, MakePrivate, nameOf, PublicPart, StepNote, TestMoney, units, useLive, WithdrawSteps } from './Live'
import { RealLock } from './RealLock'
import { shownAmount } from '../logic/public-amount'
import { isEmergency } from '../logic/savings'
import { emergencyFund, plannedDeposit } from '../logic/reserve'
import type { Account } from '../logic/vault-client'

const SavingsBoard=lazy(()=>import('./SavingsBoard').then(m=>({default:m.SavingsBoard})).catch(()=>({
  default:()=> <Panel className="account-card"><p role="alert">Planner unavailable. Refresh to try again.</p></Panel>
})))
const routes = { Dashboard: '/app', Savings: '/savings', 'Watch the demo': '/demo',
  Deposit:'/deposit', 'Ask to withdraw':'/request', 'Round & result':'/round/1', Activity:'/activity',
  'Privacy & help': '/privacy', 'On-chain checks': '/network' } as const
function current(): View {
  if (location.pathname==='/withdraw'||location.pathname==='/round/1') return 'Ask to withdraw'
  return (Object.keys(routes) as (keyof typeof routes)[]).find(k => routes[k] === location.pathname) ?? 'Dashboard'
}

const mask = (<span className="mask">
        <span className="sr">Hidden</span>
        <svg aria-hidden="true" viewBox="0 0 120 24">
          {[0, 24, 48, 72, 96].map((x) => (
            <path
              key={x}
              transform={'translate(' + x + ')'}
              d="M12 1Q13 11 23 12Q13 13 12 23Q11 13 1 12Q11 11 12 1"
              fill="currentColor"
            />
          ))}
        </svg>
      </span>
)

function TestnetDashboard() {
  const [view, setView] = useState<View>(current)
  const [calculator, plan] = useState(()=>location.search==='?view=calculator')
  const session = useInstalledWallet()
  const ready = session.status?.state === 'ready' ? session.status : undefined
  const [shown,setShown]=useState<Display<bigint | Account>>('hidden')
  const [reader]=useState(()=>deployment?balanceSession<bigint | Account>(setShown,liveReading.timeout,liveReading.lifetime):balanceSession<bigint | Account>(setShown))
  const account=typeof shown==='object'?shown:undefined
  const numbers=typeof shown==='object'?shown.plain:shown
  const visible=typeof numbers==='bigint'
  const [checked,setChecked]=useState<string>()
  useEffect(()=>{
    if(!session.account)setChecked(undefined)
    else if(visible)setChecked(session.account)
  },[visible,session.account])
  // Opening a page hides the numbers. The convert link is about a number on screen, so it reads them again on arrival.
  const carry=useRef(false)
  useEffect(()=>{
    reader.hide()
    if(carry.current){carry.current=false;reveal()}
    return reader.discard
  },[ready,view,reader])
  // Making money private: 'open' shows its form, 'running' shows only the step, 'sent' keeps the result there until the next step or page.
  const [hiding,hide]=useState<'open'|'running'|'sent'>()
  const wants=useRef(false)
  // The form goes whenever the numbers are hidden. It must not come back with the whole balance in place of a typed part.
  const typed=useRef<string>(undefined)
  // Which try the page shows. One that ends after the page or the wallet changed must not touch the new one.
  const turn=useRef<object>(undefined)
  const settle=(next?:'open')=>{hide(next);typed.current=undefined;turn.current=undefined}
  useEffect(()=>{settle(wants.current?'open':undefined);wants.current=false},[view])
  // The link and the form take each other's place, so the focus moves to the heading above both.
  const formTitle=useRef<HTMLHeadingElement>(null),earlier=useRef(hiding)
  useEffect(()=>{
    const before=earlier.current
    earlier.current=hiding
    if(before===hiding || before==='running' || before==='sent' && !hiding)return
    formTitle.current?.scrollIntoView({block:'nearest',behavior:'instant'})
    formTitle.current?.focus({preventScroll:true})
  },[hiding])
  const [revision, reset] = useState(0)
  const [goals,setGoals]=useState<Goal[]>([])
  const [selected,pick]=useState(0)
  const goal=goals[selected]
  function saveGoals(next:Goal[],index:number){setGoals(next);pick(index)}
  const copies=usePlanCopies(goals,saved=>saveGoals(saved,0))
  useEffect(()=>{if(view!=='Savings')copies.left()},[view])
  const [alias,saveAlias]=useState('')
  // 'left' hides the plan because the tab was left. 'chosen' stays until the saver shows it again.
  const [covered,conceal]=useState<'left'|'chosen'>()
  const hidden=!!covered
  const [items,historyItems]=useState<Lookup[]>([])
  const [stuck,jam]=useState(false)
  const connected=useRef(session.account)
  connected.current=session.account
  /** `known` marks the result of a step already listed. It never brings back a list that was cleared meanwhile. */
  function record(item:Lookup,known=false) {
    const own=item.own??items.find(row=>row.hash.toLowerCase()===item.hash.toLowerCase())?.own
    if(own)void remember(own,item,known)
    // A late answer for another wallet is kept for that wallet and never shown here.
    if(!own||own===connected.current)historyItems(old=>known && !listed(old,item)?old:recordReceipt(old,item))
  }
  async function clearHistory(){
    cover()
    const owners=new Set(items.flatMap(row=>row.own??[]))
    if(session.account)owners.add(session.account)
    const done=await Promise.all([...owners].map(forget))
    historyItems([])
    jam(done.includes(false))
  }
  // A connected wallet gets its own list back. Steps that were still open are checked again when Activity is shown.
  useEffect(()=>{
    const owner=session.account
    if(!deployment||!owner)return
    let left=false
    void recall(owner).then(rows=>{
      if(left)return
      historyItems(old=>listFor(owner,old,rows))
      if(view==='Activity')for(const row of rows.filter(r=>!ended(r.state)).slice(0,5))
        void receiptState(row.hash).then(state=>{
          if(state===row.state)return
          const next={...row,state,checked:Date.now()}
          void remember(owner,next,true)
          if(!left)historyItems(old=>listed(old,next)?recordReceipt(old,next):old)
        }).catch(()=>{})
    })
    return()=>{left=true}
  },[session.account,view])
  const looking=useRef(false)
  looking.current=visible||numbers==='loading'
  const live=useLive(session,record,()=>{if(looking.current)reveal()})
  function reveal(){
    if(!ready)return
    reader.hide()
    void reader.reveal(live?live.read:ready.publicBalance)
  }
  // A deposit shows a round public amount unless the saver picks the exact one for this visit to the page.
  // The choice belongs to one wallet, so a look at another tab keeps it and another account never inherits it.
  const [exactFor,showExact]=useState<string>()
  const exact=!!session.account && exactFor===session.account
  const [other,choose]=useState('')
  // A named goal comes back on the next visit to Deposit. Without one, the picked balance stays picked.
  useEffect(()=>{live?.clear();showExact(undefined);choose(old=>goals.length?'':old)},[view])
  const [funded,mark]=useState(false)
  // What the last look at this wallet showed. Help for a new wallet must never come back for one that holds something.
  const [seen,see]=useState<{owner?:string;empty:boolean}>()
  useEffect(()=>{
    if(!account)return
    const holds=account.positions.some(p=>p.flexible+p.locked>0n)
    mark(holds)
    see({owner:session.account,empty:!holds && account.plain+account.wallet+account.owed===0n && !account.asks.length && !account.conversions.length})
    setGoals(old=>old.map(g=>g.id && g.kind!=='linked' && account.positions.some(p=>p.id===g.id)?{...g,kind:'linked'}:g))
  },[account])
  const strangers=account?.positions.filter(p=>!goals.some(g=>g.id===p.id))??[]
  // Only Deposit works on an unnamed balance. Every other page is about the selected goal.
  const chosen=view==='Deposit'?strangers.find(p=>p.id===other):undefined
  const position=chosen??account?.positions.find(p=>p.id===goal?.id)
  const saved=account?.positions.reduce((sum,p)=>sum+p.flexible+p.locked,0n)??0n
  const fixed=account?.positions.reduce((sum,p)=>sum+p.locked,0n)??0n
  // What the goal really holds, for the planner. Unknown while the numbers or the plan are hidden.
  const own=goal?.id?account?.positions.find(p=>p.id===goal.id):undefined
  const known=account && goal && !hidden?(own?own.flexible+own.locked:0n):undefined
  // Emergency goals count toward a reserve, but only the part that is not locked.
  const emergencies=hidden?[]:goals.filter(g=>g.id && isEmergency(g.plan.label)).map(g=>g.id)
  const emergencyHeld=!emergencies.length||!live?0n:account && emergencyFund(emergencies,account.positions)
  const building=!chosen && !!goal && !hidden && isEmergency(goal.plan.label)
  // A lock that already runs leaves later deposits flexible. One that is only planned will take them too.
  const locking=building && !!goal?.days && !goal.released && !own?.unlockAt
  const spendable=account?account.plain+account.wallet:visible?numbers:0n
  // Anybody can send a speck of public money, so less than one is not offered. A deposit that still waits for its check goes first.
  const offer=live && account && account.plain>=1_000_000n && !live.step?.again?account.plain:0n
  // Nothing may push a deposit that still waits for its check off the page.
  const broke=!!account && spendable===0n && !live?.step?.again
  const making=hiding==='open' && !!ready && (!account || offer>0n)
  const moving=hiding==='running'
  const offered=offer>0n && !hiding && <p>{units(offer)} in your wallet is public. Make it private first, and others can’t see how much of it you save. <button type="button" className="earn-shortcut" disabled={live?.busy} onClick={()=>{live?.clear();settle('open')}}>Make {units(offer)} private <Icon name="arrow"/></button></p>
  async function hideMoney(amount:bigint){
    if(!live)return
    const mine=turn.current={}
    hide('running')
    const outcome=await live.run((v,tell)=>v.makePrivate(amount,tell))
    if(turn.current!==mine)return
    // If nothing moved, the form comes back under the reason.
    if(outcome==='nothing')return hide('open')
    typed.current=undefined
    hide('sent')
  }
  /** Numbers that are asked for again start fresh: the old result goes, and money that is public now can be made private. */
  function showAgain(){
    if(hiding==='sent'){settle();if(live?.step?.state==='done')live.clear()}
    reveal()
  }
  async function deposit(amount:bigint){
    if(!live||!account)return
    settle()
    const shown=shownAmount(amount,account,exact)
    if(chosen)return void live.run((v,tell)=>v.deposit(chosen.id,amount,shown,tell))
    if(!goal)return
    // A random public number stands for the goal. Its name and target never leave this device.
    const id=goal.id??'0x'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('') as `0x${string}`
    const fresh=!goal.id
    // The goal keeps its number only once the deposit itself reaches the wallet. An older number is never dropped.
    const unlocked=!!goal.days && !own?.unlockAt
    const outcome=await live.run(async(v,tell)=>await v.deposit(id,amount,shown,tell,()=>{
      if(fresh)setGoals(old=>old.map(g=>g===goal?{...g,id,kind:'pending'}:g))
    })+(!unlocked?'':goal.released?' This goal is not locked.':' The lock has not started yet.'))
    if(outcome==='done')setGoals(old=>old.map(g=>g.id===id?{...g,kind:'linked'}:g))
    if(outcome==='nothing' && fresh)setGoals(old=>old.map(g=>g.id===id && g.kind!=='linked'?{kind:'draft',plan:g.plan,days:g.days}:g))
  }
  function clearPlan(){copies.stop();settle();choose('');mark(false);saveGoals([],0);saveAlias('');conceal(undefined);jam(false);historyItems([])}
  // Drafts go when a wallet leaves. A connection that was declined never had one, so it takes nothing away.
  const used=useRef(false)
  if(session.account)used.current=true
  useEffect(()=>{
    if (!used.current || session.status?.state!=='changed' && (session.status || session.choice)) return
    used.current=false
    clearPlan()
  },[session.status,session.choice])
  useEffect(()=>{
    document.querySelector<HTMLElement>('main h1')?.focus({preventScroll:true})
    window.scrollTo({top:0,behavior:'instant'})
    if(view==='Savings' && !calculator && location.hash==='#reserve'){
      const reserve=document.querySelector<HTMLDetailsElement>('.reserve-check')
      if(reserve){
        reserve.open=true
        reserve.scrollIntoView({block:'center'})
        reserve.querySelector('summary')?.focus({preventScroll:true})
      }
    }
  },[view,calculator])
  /** From the dashboard, a deposit goes to the goal its card shows. */
  function fund(){if(goals.length)pick(goals.length-1);go('Deposit')}
  // The dashboard shows the newest goal, so its planner opens with that one and keeps numbers that were showing.
  function planner(){if(goals.length)pick(goals.length-1);carry.current=visible;go('Savings',true)}
  const cover = () => {reader.hide();reset(n => n + 1)}
  function wallet() { cover(); session.show(true) }
  function go(next: View, planning=false) {
    const route = routes[next as keyof typeof routes] ?? routes.Dashboard
    history.pushState(null, '', route + (planning ? '?view=calculator' : ''))
    plan(planning)
    setView(current())
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    const pop = () => { session.show(false); setView(current()); plan(location.search==='?view=calculator') }
    const hide = () => { if (document.hidden) { cover();conceal(old=>old??'left');historyItems(old=>old.filter(row=>row.own)) } }
    window.addEventListener('popstate', pop)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('popstate', pop)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  const controls=<button className="plan-toggle" aria-pressed={!hidden} onClick={()=>{cover();conceal(hidden?undefined:'chosen')}}>
    <Icon name={hidden?'eye':'lock'}/>{hidden?'Show plan':'Hide plan'}
  </button>
  const locker=live && goal && position && !chosen && !hidden && <LockControl key={position.id+goal.days} live={live} position={position} days={goal.days} label={goal.plan.label} again={!!goal.released} time={account!.time}/>
  const goalCard=<GoalPanel key={'goal-'+revision} goals={goals} selected={selected} pick={i=>{choose('');pick(i)}} save={saveGoals} go={go}
    funding={live?{seen:!!account,saved:position && !chosen?position.flexible+position.locked:undefined,unlockAt:position && !chosen?position.unlockAt:0,over:!!account && !!position && account.time>=position.unlockAt,
      extra:locker}:undefined}/>
  // The dashboard shows the goal created last. Its plan appears at once, its balance only with revealed numbers.
  const last=goals.at(-1)
  const lastPosition=last?.id?account?.positions.find(p=>p.id===last.id):undefined
  const newest=<GoalCard manual={!lastPosition} plan={last?.plan??null} balance={lastPosition?lastPosition.flexible+lastPosition.locked:0n}
    visible={visible && !hidden} named={!hidden} count={goals.length} unit="USDCMock" open={()=>go('Savings')}/>
  // Before the first look, only a wallet without any steps on this device can be new, and no fee money at all is the sign of one.
  const unseen=seen?.owner!==session.account
  const maybeNew=!!live && !!ready && (unseen?!items.some(row=>row.own):seen!.empty && !items.some(row=>row.own && row.state==='success'))
  const dry=maybeNew && unseen && Number(ready!.gas)===0
  // A wallet that arrived without fee money is still new once the fee money is there.
  const [arrived,welcome]=useState<string>()
  useEffect(()=>{if(dry)welcome(session.account)},[dry,session.account])
  const newcomer=maybeNew && (!unseen || dry || arrived===session.account)
  const matured=!!account?.positions.some(p=>p.unlockAt && account.time>=p.unlockAt)
  const caption=!live||account && !account.wallet?'USDCMock · Public balance':!account?'USDCMock in your wallet':
    account.plain?'USDCMock · '+units(account.plain)+' public, '+units(account.wallet)+' private':'USDCMock · Private, hidden from others'
  const note=live && <StepNote live={live} again={()=>void live.run(v=>v.recheck())}/>
  const steps=[
    {label:'Connect your wallet',done:!!ready},
    {label:'Check available funds',done:!!session.account && checked===session.account},
    {label:'Create your first savings goal',done:!!goal},
    {label:'Fund your goal',done:funded,closed:!live},
    {label:'Verify your private balance',done:funded,closed:!live}
  ]
  const completed=steps.filter(step=>step.done).length
  const guide=completed<steps.length && <details className="setup-guide">
    <summary>How it works · {completed} of {steps.length}</summary>
    <ol>{steps.map((step,i)=><li key={step.label}>{i+1}. {step.label}
      {(step.done || step.closed) && <span>{step.done?'Done':'Not available yet'}</span>}</li>)}</ol>
    <p>Start with a goal or connect to check your test funds. {live?'Then deposit and check your private balance.':'A preview never funds a goal.'}</p>
    {!ready?<button className="unlock" onClick={wallet}>Choose a wallet</button>:
      !steps[1].done?<button className="unlock" disabled={numbers==='loading'} onClick={reveal}>{live?'Show my numbers':'Check public funds'}</button>:
      !goal?<button className="unlock" onClick={()=>go('Savings')}>Start a goal</button>:live?<button className="unlock" onClick={fund}>Deposit</button>:null}
  </details>
  return <Shell testnet cover={cover} connected={!!ready} canCollect={false} mode="vault" account="A"
    view={view} go={go} wallet={wallet}>
    {session.status?.state==='changed' && <p role="status">Wallet changed. Reconnect to check the new account.</p>}
    {view === 'Dashboard' && !ready ? <div className="welcome-grid">
        <Panel className="account welcome">
          <div className="intro">
            <h2>
              Start <span>saving.</span>
            </h2>
            <p>
              {live?'Set a goal without a wallet, or connect to save free test money with the amount encrypted.':'Set a goal without a wallet, or connect to check your test funds.'}
            </p>
            <img className="vaults" src={vaults} alt="" />
          </div>
          <div className="choices">
            <Button primary onClick={wallet}>
              Connect wallet
              <Icon name="arrow" />
            </Button>
            <Button onClick={()=>go('Savings')}>
              <Icon name="goal" />
              {goal?'My goals':'Plan savings'}
            </Button>
          </div>
          <button className="earn-shortcut" onClick={planner}>Savings Planner <Icon name="arrow"/></button>
        </Panel>
        {guide}
      </div> : view === 'Dashboard' ? <>
      <div className="grid original-dashboard">
        <div>
          <Panel className="account">
            <div className="balance">
              <img className="vaults" src={vaults} alt="" />
              <Profile key={String(visible)+alias} alias={alias} save={saveAlias} visible={visible}/>
              <h2>Wallet balance</h2>
              <div className="amount" aria-live="polite">{visible?<span className="vault-state">{formatAmount(spendable,true)}</span>:mask}</div>
              <p>{caption}</p>
              {account && (offer>0n || account.wallet>0n) && <div className="private-wallet">
                {offer>0n && <button className="earn-shortcut" onClick={()=>{carry.current=wants.current=true;go('Deposit')}}>Make {units(offer)} private <Icon name="arrow"/></button>}
                {account.wallet>0n && <button className="earn-shortcut" onClick={()=>{carry.current=true;go('Ask to withdraw')}}>Keep {units(account.wallet)} private or convert it <Icon name="arrow"/></button>}
              </div>}
              <div className="reveal">
                <button className="unlock" aria-pressed={visible} onClick={()=>{
                  if (!ready) return wallet()
                  if (visible || numbers==='loading') reader.hide()
                  else { conceal(old=>old==='left'?undefined:old); reveal() }
                }}><Icon name={visible?'lock':'eye'}/>{visible?'Hide my numbers':numbers==='loading'?'Cancel check':ready?'Show my numbers':'Choose wallet'}</button>
              </div>
              {numbers==='error' && <p role="alert">Balance unavailable. Try again.</p>}
            </div>
            <div className="totals">
              <div><p>Private savings</p><span>{visible?account?units(saved):'Vault unavailable':mask}</span></div>
              <div><p>Locked</p><span>{visible?account?units(fixed):'Unavailable':mask}</span></div>
              <div><p>Available to withdraw</p><span>{visible?account?units(saved-fixed):'Unavailable':mask}</span></div>
            </div>
            <div className="next">
              <strong>Your next step</strong>
              <p>{account?.asks.length?'Your withdrawal is in progress. Open Withdrawals to follow it.':account && account.owed>0n?'A payout is ready. Open Withdrawals to collect it.':account?.conversions.length?'A conversion is waiting for its last step. Open Withdrawals to finish it.':matured?'Your lock is over. Open Withdrawals to release the money.':newcomer?'Get your free test money.':!goal && saved>0n?'Your savings are safe. Goal names clear on refresh. If you kept them on this device, open Savings to bring them back.':!goal?'Choose a savings target and a weekly or monthly contribution.':numbers===0n && !live?'Your wallet has no USDCMock. You can still plan contributions.':!live?'Preview a contribution to your goal. Deposits are closed.':'Deposit into your goal. You approve each step in your wallet.'}</p>
              {newcomer && <TestMoney live={live!} account={session.account!} gas={ready!.gas} empty={!!account || !dry} first/>}
              {note}
              {ready && visible && <p>{ready.account} · {ready.gas.replace(/(\.\d{6})\d+$/,'$1')} tBNB for fees</p>}
            </div>
            <div className="actions">
              <Button primary={!newcomer} onClick={fund}>Deposit <Icon name="arrow"/></Button>
              <Button onClick={()=>go('Ask to withdraw')}>{live?'Withdraw':'Check access'}</Button>
            </div>
          </Panel>
        </div>
        <div className="goal-stack">
          {newest}
          <button className="earn-shortcut" onClick={planner}>Savings Planner <Icon name="arrow"/></button>
          <WithdrawalPanel compact go={go} goal={visible && !hidden?goal:undefined} summary={live?account?account.asks.length?'A request is in progress.':units(saved-fixed)+' USDCMock available to withdraw.':'Show your numbers to see what you can withdraw.':undefined}/>
          {guide}
        </div>
      </div>
      {items.length>0 && <button className="last-action" onClick={()=>go('Activity')}><Icon name="activity"/>View activity<Icon name="arrow"/></button>}
      <button className="savings-map savings-link" onClick={()=>go('Savings')}><Icon name="goal"/><strong>Plan my savings</strong><Icon name="arrow"/></button>
    </> : view === 'Watch the demo' ?
      <><RealLock/><WithdrawalPanel go={go}/></> :
      view === 'Deposit' ? <div className="grid deposit-board"><Panel className="form">
        <h2 ref={formTitle} tabIndex={-1}>{making || moving?'Make it private':live?'Deposit':'Preview a deposit'}</h2>
        <p>Use USDCMock on BSC Testnet. Keep tBNB for fees. <a href="/risks.html#currency" target="_blank" rel="noreferrer">Currency and savings risks</a></p>
        <details className="price-check"><summary><Icon name="lock"/>What others can see <Icon name="down"/></summary>
          <p>Wallet addresses, transaction times and gas fees are public. Wrapping or unwrapping tokens can reveal amounts. {live?'What you hold in each goal stays encrypted. Making money private shows an amount. If you make all of it private before you save, that is only a balance they could see already. Inside a deposit, Blintra shows a round amount, or your whole public balance when it is small. Others then know the most this deposit can be, not the amount itself. They can still guess, and repeated deposits make that easier. If you choose the exact amount, they can work out the deposit. How many goals you have, which one you use and any lock dates are public. Goal names and targets are not.':'This preview sends no transaction.'}</p>
        </details>
        {!making && !moving && (chosen || strangers.length>0 || goal && !hidden) && <div className="plan-links"><label>Goal <select value={chosen?.id??selected} onChange={e=>{
          if(e.target.value.startsWith('0x'))return choose(e.target.value)
          choose('');if(!live)cover();pick(Number(e.target.value))}}>
          {hidden?!chosen && <option value={selected}>Choose savings</option>:goals.map((g,i)=><option key={g.plan.label} value={i}>{g.plan.label}</option>)}
          {!goal && !chosen && !hidden && <option value={selected}>Choose savings</option>}
          {strangers.map(p=><option key={p.id} value={p.id}>{nameOf(p.id,[])}</option>)}
        </select></label><span>{live && account && position?.unlockAt && (chosen||!hidden)?account.time>=position.unlockAt?'The lock has ended. Release the money in Withdrawals. New deposits stay flexible.':'Locked. New deposits to this goal stay flexible.':chosen||!goal||hidden?'':goal.days?live?goal.id && !account?'Made for a lock of '+inDays(goal.days)+'. Show your numbers to see if it is running.':goal.released?'The last lock is over. This goal is not locked.':'Planned lock · '+inDays(goal.days)+'. Not locked until you start it after your deposit.':'Planned lock · '+inDays(goal.days)+' after funding. No early withdrawal or interest.':live && goal.id && !account?'Made as a flexible goal. Show your numbers to see if a lock is running.':'Flexible'}</span></div>}

        {!ready ? <>{live && !hiding && <p>New here? After you connect, you can get 1,000 test USDCMock for free.</p>}<Button primary onClick={wallet}>Connect wallet</Button></> : <>
          {!visible && !moving && <p>{making?'Show your numbers to choose how much to make private.':'Show your wallet balance to choose an amount.'}{maybeNew?' If you have no USDCMock, you can get 1,000 for free after that.':''}</p>}
          <button className="unlock" onClick={()=>visible || numbers==='loading' ? reader.hide() : showAgain()}>
            <Icon name={visible?'lock':'eye'}/>{visible?'Hide my numbers':numbers==='loading'?'Cancel check':'Show my numbers'}
          </button>
          {numbers==='error' && <p role="alert">Balance unavailable. Try again.</p>}
          {live && (lowGas(ready.gas) || broke) && <TestMoney live={live} account={session.account!} gas={ready.gas} empty={broke} first={maybeNew}/>}
          {!live && numbers===0n && <p>Your wallet has no USDCMock. tBNB only covers network fees.</p>}
          {hiding && note}
          {making && account && <MakePrivate key={String(offer)} live={live!} held={offer} typed={typed.current} type={text=>{typed.current=text}} back={()=>settle()} send={amount=>void hideMoney(amount)}/>}
          {!making && !moving && <>
          {account && account.wallet>0n && <p>{units(account.wallet)} is already private in your wallet and is used first.</p>}
          {account && !account.open && <p role="status">New deposits are paused until {new Date(account.pausedUntil*1000).toLocaleString()}. Withdrawals still work.</p>}
          {visible && live && !chosen && (!goal || hidden) && <><p>{hidden?'Show your plan to choose a goal.':strangers.length?'Choose your savings above to add to them, or set a new goal.':'Create a savings goal first. It takes a few seconds.'}</p><Button onClick={()=>go('Savings')}>{hidden?'Open Savings':'Set a savings goal'}</Button></>}
          {visible && (!live || spendable>0n && account?.open && (chosen || goal && !hidden)) && <AmountField deposit preview={!live} live={!!live} busy={live?.busy} limit={live?depositLimit:undefined} available={spendable} unseen={account?.wallet} onSend={amount=>void deposit(amount)} impact={(amount,fill)=>{
            const numbers=spendable
            const reserve=<>
              <ReserveCheck wallet={numbers} proposal={amount} both={!!account} fund={emergencyHeld} building={building} locking={locking} fill={fill}/>
              {!amount && offered}
              {account && amount && amount<=numbers && amount<=depositLimit && <PublicPart account={account} amount={amount} exact={exact} busy={!!live?.busy} choose={on=>showExact(on?session.account:undefined)}/>}
            </>
            if (!goal || hidden || !numbers || chosen) return reserve
            const {contribution}=goal.plan
            const already=position?position.flexible+position.locked:0n
            const target=goal.plan.target>already?goal.plan.target-already:0n
            const remaining=amount && amount<target?target-amount:0n
            const planned=plannedDeposit(contribution,target,live?depositLimit:undefined)
            return <div className="goal-preview">
              {planned>0n && planned<=numbers && <button type="button" className="goal-fill" onClick={()=>fill(formatAmount(planned,true))}>Use planned contribution</button>}
              {amount && amount<=numbers && <p role="status">{amount>=target?(live?'This covers your target.':'This preview covers your target.'):(live?'This leaves ':'This preview leaves ')+formatAmount(remaining,remaining%10000n!==0n)+' USDCMock to reach your target.'}</p>}
              {reserve}
            </div>
          }}/>}
          {!(spendable>0n && account?.open && (chosen || goal && !hidden)) && offered}
          </>}
        </>}
        {(!hiding || !ready) && note}
        {!making && !moving && locker}
        {!making && !moving && <p>{live?'You approve each step in your wallet. One deposit can be up to 1,000 USDCMock.':'Deposits are closed until the vault is verified.'}</p>}
        {/* Claiming is public. It depends on the public balance alone, so it never tells that the private money is used up. */}
        {!making && !moving && account && account.plain<1_000_000n && spendable>0n && !live!.step?.again && <button className="earn-shortcut" disabled={live!.busy} onClick={()=>{settle();void live!.run((v,tell)=>v.mint(tell))}}>Get 1,000 more test USDCMock <Icon name="arrow"/></button>}
        <button className="earn-shortcut" onClick={()=>go('Dashboard')}>Back to dashboard <Icon name="arrow"/></button>
      </Panel><Panel className="planner pool-overview"><div className="goal-heading"><Icon name="goal"/><h2>Deposit destination</h2></div>
        {position && <div className="goal-row"><span>Saved</span><strong>{units(position.flexible+position.locked)} USDCMock</strong></div>}
        {chosen ? <p><strong>{nameOf(chosen.id,[])}</strong></p> : goal && !hidden ? <><p><strong>{goal.plan.label}</strong></p><div className="goal-row"><span>Target</span><strong>{formatAmount(goal.plan.target,goal.plan.target%10000n!==0n)} USDCMock</strong></div><div className="goal-row"><span>Each {goal.plan.cadence}</span><strong>{formatAmount(goal.plan.contribution,goal.plan.contribution%10000n!==0n)} USDCMock</strong></div></> : <p>{hidden?"Your plan is hidden. Show it in Savings to choose a goal.":"Create a personal goal to plan your first contribution."}</p>}
        <p>Only a confirmed deposit can change your savings. {live?'Its name and target stay on this device.':'This preview moves no tokens.'}</p><button className="earn-shortcut" onClick={()=>go("Savings")}>Manage goals <Icon name="arrow"/></button></Panel></div> :
      view === 'Ask to withdraw' || view === 'Round & result' ? <WithdrawalPanel go={go} goal={hidden?undefined:goal} steps={live?<>
        {!ready?<Button primary onClick={wallet}>Connect wallet</Button>:<button className="unlock" onClick={()=>visible || numbers==='loading' ? reader.hide() : reveal()}>
          <Icon name={visible?'lock':'eye'}/>{visible?'Hide my numbers':numbers==='loading'?'Cancel check':'Show my numbers'}</button>}
        {numbers==='error' && <p role="alert">Balance unavailable. Try again.</p>}
        {!account && ready && <p>Show your numbers to ask for a withdrawal or follow one.</p>}
        {note}
        {account && <WithdrawSteps live={live} account={account} goals={hidden?[]:goals} released={id=>setGoals(old=>old.map(g=>g.id===id?{...g,released:true}:g))}/>}
      </>:undefined}/> :
      view === 'Activity' ? <ActivityPanel key={revision} go={go} items={items} record={record} owner={session.account} stuck={stuck} clear={()=>void clearHistory()}/> :
      view === 'Savings' && !calculator ? <>
        <Panel className="planner savings-home">
          <div className="planner-head"><h2>Plan your savings</h2>{controls}</div>
          {live && ready && <button className="unlock" onClick={()=>visible || numbers==='loading' ? reader.hide() : reveal()}><Icon name={visible?'lock':'eye'}/>{visible?'Hide my numbers':numbers==='loading'?'Cancel check':'Show my numbers'}</button>}
          {numbers==='error' && <p role="alert">Balance unavailable. Try again.</p>}
          {!hidden && goalCard}
          {live && account && !hidden && <LockSaved key={'lock-'+revision} live={live} account={account} goals={goals}/>}
          {note}
          {!hidden && session.account && session.choice && <PlanCopy key={session.account+revision} copies={copies} wallet={session.choice.provider} account={session.account} goals={goals}/>}
          {!hidden && <ReserveCheck key={JSON.stringify([revision,selected,goal?.plan.label,String(goal?.plan.contribution)])} contribution={goal?.plan.contribution} fund={emergencyHeld} building={building} locking={locking}/>}
          <div className="plan-intro">
            {hidden && <p>Show your plan to see or edit your goals.</p>}
            <ul>
              <li><strong>Save</strong><p>Choose a contribution schedule without a fixed term. No interest.</p></li>
              <li><strong>Lock</strong><p>Plan a fixed term. {live?'A funded lock allows no early withdrawal and pays no interest.':'A funded lock would allow no early withdrawal or interest.'}</p></li>
              <li><strong>Plan</strong><p>Check how much to set aside each week or month. <button className="earn-shortcut" onClick={()=>go('Savings',true)}>Savings Planner <Icon name="arrow"/></button></p></li>
            </ul>
          </div>
          <div className="plan-foot"><Icon name="lock"/><p>Unsaved plans clear on refresh or disconnect. Only a verified deposit can fund a goal. A lock starts only when you confirm it.</p></div>
        </Panel>
        <div className="plan-links page-tools"><button onClick={()=>go('Deposit')}>Deposit <Icon name="arrow"/></button><button onClick={()=>go('Dashboard')}>Back to dashboard</button></div>
      </> :
      view === 'Savings' ? <Suspense fallback={<p role="status">Loading planner…</p>}><SavingsBoard key={revision} calculator pool={null} plan={hidden ? null : goal?.plan ?? null} known={known}
        control={live && ready && goal?.id && !hidden && <>
          <button className="unlock" onClick={()=>visible || numbers==='loading' ? reader.hide() : reveal()}><Icon name={visible?'lock':'eye'}/>{visible?'Hide my numbers':numbers==='loading'?'Cancel check':'Show my numbers'}</button>
          {numbers==='error' && <p role="alert">Balance unavailable. Try again.</p>}
        </>} lockDays={hidden ? 0 : goal?.days}
        visible toggle={null} connect={wallet} update={() => {}} deposit={() => {}} go={go} /></Suspense> :
      view === 'Privacy & help' ? <><Panel className="plan-help">
        <h2>Protect your savings</h2>
        <p>Your plan stays in this tab. Hide plan, in Savings, covers it on screen. It does not encrypt the plan.</p>
        {live && <details className="price-check"><summary>What keeping money private means</summary>
          <p>The money is still yours and still in your wallet. Only its amount is encrypted. Show my numbers reads it for you. Your wallet app may not show it. What you save from it later shows no amount and takes one confirmation.</p>
          <p>Others still see your address, when you move it, and each amount you turn private or back. They don’t see how much is left or how much of it you save, but they can guess.</p>
          <p>It is not saved in a goal until you deposit it. It isn’t locked and earns nothing. To spend it, convert it back in Withdrawals. That takes two steps and shows the amount.</p>
        </details>}
        <details className="price-check"><summary>{live?'How private balances work':'How private balances would work'}</summary>
          <p>{live?'The testnet vault keeps an encrypted amount for each goal. Reading yours needs a free signature from your wallet. A proof of savings is not available.':'The local Zama prototype tracks encrypted amounts for each wallet. Reading a private balance requires authorization. The testnet vault and proof of savings are not available here.'}</p>
          <p>A future eligibility check could confirm a threshold without revealing a full balance. No proof or third-party disclosure is needed to withdraw.</p>
        </details>
        <details className="price-check"><summary>About Blintra</summary>
          <p>Blintra Savings helps you plan goals. Blintra Reserve checks a withdrawal against your plans locally. {live?'Blintra Vault is open for test money. It is not audited.':'Blintra Vault is a prototype with deposits closed.'}</p>
          <p>Blintra Pay and Blintra Business are planned. Neither is available here.</p>
        </details>
        <details className="price-check"><summary>Deposit and withdrawal guide</summary>
          <p>Blintra Vault uses a public token at each end. Wrapping moves a visible USDCMock amount into confidential tokens. An encrypted unwrap request needs a verified public payout before you receive USDCMock. Never retry a pending request blindly.</p>
          <p>Keep USDCMock for deposits and tBNB for fees. Check permissions before wrapping. Never send real funds.</p>
          <p>The reference contract handles requests in rounds. After closing and checking, collect the confirmed amount. A receipt alone cannot prove payment.</p>
          <button onClick={()=>go('Watch the demo')}>Technical withdrawal demo <Icon name="play"/></button>
        </details>
        <p>Wallet addresses, transaction times and gas fees are public. Wrapping or unwrapping tokens can reveal amounts. Connecting shares your public address to check test gas. You can also request a public test token balance. {live?'Never share a recovery phrase. Approve only steps you started, with test money.':'Never share a recovery phrase or approve a payment here.'}</p>
        <p>To remove access, disconnect here and revoke site permissions in your wallet.</p>
        <div className="plan-links">
          <a href="/privacy.html">Privacy</a>
          <a href="/risks.html#currency">Currency and savings risks</a>
          <button onClick={() => go('On-chain checks')}>On-chain checks</button>
        </div>
      </Panel><PoolOverview go={go}/></> : <Evidence key={revision} record={record} owner={session.account} />}
    {session.open && <InstalledWallets session={session} />}
  </Shell>
}
createRoot(document.getElementById('root')!).render(<TestnetDashboard />)
