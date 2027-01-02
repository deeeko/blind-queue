import {ended,listed,listFor,openRequests,recordReceipt} from '../logic/activity-history'
import {nextUp} from '../logic/next-step'
import {forget,recall,remember} from '../logic/activity-store'
import {ReserveCheck} from './ReserveCheck'
import {hasCopy,PlanCopy,usePlanCopies} from './PlanCopy'
import { useEffect, useLayoutEffect, useState } from 'react'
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
import { ProofCheck, ProofLinks, ProveLock, noDraft, type Proved } from './LockProof'
import { lockProof } from '../logic/lock-proof'
import { shownAmount } from '../logic/public-amount'
import { isEmergency } from '../logic/savings'
import { emergencyFund, plannedDeposit } from '../logic/reserve'
import type { Account } from '../logic/vault-client'

const SavingsBoard=lazy(()=>import('./SavingsBoard').then(m=>({default:m.SavingsBoard})).catch(()=>({
  default:()=> <Panel className="account-card"><p role="alert">Planner unavailable. Refresh to try again.</p></Panel>
})))
const routes = { Dashboard: '/app', Savings: '/savings', 'Watch the demo': '/demo',
  Deposit:'/deposit', 'Ask to withdraw':'/request', 'Round & result':'/round/1', Activity:'/activity',
  'Privacy & help': '/privacy', 'On-chain checks': '/network', 'Check a proof':'/proof' } as const
function current(): View {
  if (location.pathname==='/withdraw'||location.pathname==='/round/1') return 'Ask to withdraw'
  // Without a proof contract there is nothing to check, so that address shows the dashboard.
  return (Object.keys(routes) as (keyof typeof routes)[]).find(k => routes[k] === location.pathname && (k !== 'Check a proof' || lockProof)) ?? 'Dashboard'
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

/** The next step, also when it changes while the page stays open: a round ends, a payout becomes ready. Nothing is drawn again until it does. */
function useNext(account?:Account){
  const [later,turn]=useState<{of:Account;by:number}>()
  useEffect(()=>{
    if(!account)return
    const start=Date.now(), step=(by:number)=>JSON.stringify(nextUp(account,account.time+by))
    const timer=setInterval(()=>{
      const by=Math.floor((Date.now()-start)/1000)
      turn(old=>step(old?.of===account?old.by:0)===step(by)?old:{of:account,by})
    },1000)
    return()=>clearInterval(timer)
  },[account])
  return account && nextUp(account,account.time+(later?.of===account?later.by:0))
}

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
  // The last goal in a copy is the newest one, so that is the one to start with.
  const copies=usePlanCopies(goals,saved=>saveGoals(saved,saved.length-1))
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
  // A connected wallet gets its own list back. Steps that were still open are checked again where the list or its reminder is shown.
  useEffect(()=>{
    const owner=session.account
    if(!deployment||!owner)return
    let left=false
    void recall(owner).then(rows=>{
      if(left)return
      historyItems(old=>listFor(owner,old,rows))
      if(['Activity','Dashboard','Ask to withdraw'].includes(view))for(const row of rows.filter(r=>!ended(r.state)).slice(0,5))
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
  // The balance that the last deposit was sent to. Another goal can be picked while it is on its way.
  const sentTo=useRef<string>(undefined)
  // A named goal comes back on the next visit to Deposit. Without one, the picked balance stays picked.
  useEffect(()=>{live?.clear();showExact(undefined);choose(old=>goals.length?'':old)},[view])
  const [funded,mark]=useState(false)
  // Private links to proofs, and the wallet that made them. Another wallet never sees them.
  const [proved,keepLinks]=useState<(Proved & {owner?:string})[]>([])
  const proving=useRef(noDraft())
  // A wallet that locks itself or changes network often comes back. Its links wait for it, unseen, until the saver disconnects.
  const goodbyes=useRef(0)
  goodbyes.current=session.ended
  useEffect(()=>keepLinks([]),[session.ended])
  /** What a running step says about its link. After a disconnect nothing it says brings a link back. */
  function keeper(owner:string|undefined,since:number){
    return (row:Proved|{link:string;state:'gone'})=>{
      if(since!==goodbyes.current)return
      keepLinks(old=>row.state==='gone'?old.filter(o=>o.link!==row.link):old.some(o=>o.link===row.link)?old.map(o=>o.link===row.link?{...o,...row}:o):[{...row,owner},...old])
    }
  }
  // What the last look at this wallet showed. Help for a new wallet must never come back for one that holds something.
  const [seen,see]=useState<{owner?:string;empty:boolean}>()
  useEffect(()=>{
    if(!account)return
    const holds=account.positions.some(p=>p.flexible+p.locked>0n)
    mark(holds)
    // Nothing is open any more, so the reminder about a withdrawal ends here, also for the next visit.
    // A node can answer from before the request. Only a look from clearly after it counts, and no round ends within two minutes.
    if(!account.asks.length && !account.owed)for(const row of openRequests(items,session.account))
      if(account.time*1000>(row.sent??row.checked)+120_000)record({...row,over:true},true)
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
    if(chosen)return void live.run((v,tell)=>v.deposit(chosen.id,amount,shown,tell,()=>{sentTo.current=chosen.id}))
    if(!goal)return
    // A random public number stands for the goal. Its name and target never leave this device.
    const id=goal.id??'0x'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('') as `0x${string}`
    const fresh=!goal.id
    // The goal keeps its number only once the deposit itself reaches the wallet. An older number is never dropped.
    const unlocked=!!goal.days && !own?.unlockAt
    const outcome=await live.run(async(v,tell)=>await v.deposit(id,amount,shown,tell,()=>{
      sentTo.current=id
      if(fresh)setGoals(old=>old.map(g=>g===goal?{...g,id,kind:'pending'}:g))
    })+(!unlocked?'':goal.released?' This goal is not locked.':' The lock has not started yet.'))
    if(outcome==='done')setGoals(old=>old.map(g=>g.id===id?{...g,kind:'linked'}:g))
    if(outcome==='nothing' && fresh)setGoals(old=>old.map(g=>g.id===id && g.kind!=='linked'?{kind:'draft',plan:g.plan,days:g.days}:g))
  }
  function clearPlan(){copies.stop();settle();proving.current=noDraft();choose('');mark(false);saveGoals([],0);saveAlias('');conceal(undefined);jam(false);historyItems([])}
  // Drafts go when a wallet leaves. A connection that was declined never had one, so it takes nothing away.
  const used=useRef(false)
  // The link for a wallet that still waits for fee money leads to the sample round, not to the top of that page.
  const sample=useRef(false)
  if(session.account)used.current=true
  useEffect(()=>{
    if (!used.current || session.status?.state!=='changed' && (session.status || session.choice)) return
    used.current=false
    clearPlan()
  },[session.status,session.choice])
  useEffect(()=>{
    document.querySelector<HTMLElement>('main h1')?.focus({preventScroll:true})
    window.scrollTo({top:0,behavior:'instant'})
    const wanted=sample.current?'.withdraw-example':view==='Savings' && !calculator && location.hash==='#reserve'?'.reserve-check':''
    sample.current=false
    const fold=wanted && document.querySelector<HTMLDetailsElement>(wanted)
    if(fold){
      fold.open=true
      fold.scrollIntoView({block:wanted==='.reserve-check'?'center':'start'})
      fold.querySelector('summary')?.focus({preventScroll:true})
    }
  },[view,calculator])
  // Every page works on the same goal: the one the saver looked at last, or the one just made.
  function fund(){go('Deposit')}
  // The planner keeps numbers that were showing.
  function planner(){carry.current=visible;go('Savings',true)}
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
  // The dashboard shows the goal the saver looked at last. Its plan appears at once, its balance only with revealed numbers.
  const card=<GoalCard manual={!own} plan={goal?.plan??null} balance={own?own.flexible+own.locked:0n}
    visible={visible && !hidden} named={!hidden} count={goals.length} unit="USDCMock" open={()=>go('Savings')}/>
  // Before the first look, only a wallet without any steps on this device can be new, and no fee money at all is the sign of one.
  const unseen=seen?.owner!==session.account
  const maybeNew=!!live && !!ready && (unseen?!items.some(row=>row.own):seen!.empty && !items.some(row=>row.own && row.state==='success'))
  const dry=maybeNew && unseen && Number(ready!.gas)===0
  // A wallet that arrived without fee money is still new once the fee money is there.
  const [arrived,welcome]=useState<string>()
  useEffect(()=>{if(dry)welcome(session.account)},[dry,session.account])
  const newcomer=maybeNew && (!unseen || dry || arrived===session.account)
  // One place decides what comes next, so the sentence and the filled button always agree.
  const next=useNext(account)
  const start=!!account && !goal && saved===0n && !next && !newcomer
  // The names went with a refresh, the money did not. They come back only if this wallet kept a copy on this device.
  const unnamed=!!account && !goal && saved>0n && !next
  const [copied,find]=useState(false)
  useEffect(()=>{
    find(false)
    if(!session.account)return
    let left=false
    void hasCopy(session.account).then(found=>{if(!left)find(found)})
    return()=>{left=true}
  },[session.account,view])
  const restore=unnamed && copied
  const look=!!live && !!ready && !account && !newcomer
  // A withdrawal that is still open is easy to forget after closing the page. This browser's own list remembers that it was asked for.
  const [asked]=look?openRequests(items,session.account):[]
  const remind=asked && 'You asked to withdraw on '+new Date(asked.sent!).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})+'. Show your numbers to see if it is still open, before you ask again.'
  const fresh=newcomer && !unseen
  const caption=!live||account && !account.wallet?'USDCMock · Public balance':!account?'USDCMock in your wallet':
    account.plain?'USDCMock · '+units(account.plain)+' public, '+units(account.wallet)+' private':'USDCMock · Private, hidden from others'
  const ways=account && (offer>0n || account.wallet>0n) && <div className="private-wallet">
    {offer>0n && <button className="earn-shortcut" onClick={()=>{carry.current=wants.current=true;go('Deposit')}}>Make {units(offer)} private <Icon name="arrow"/></button>}
    {account.wallet>0n && <button className="earn-shortcut" onClick={()=>{carry.current=true;go('Ask to withdraw')}}>Keep {units(account.wallet)} private or convert it <Icon name="arrow"/></button>}
  </div>
  const note=live && <StepNote live={live} again={()=>void live.run(v=>v.recheck())}/>
  // A deposit that arrived is the only thing on the page until the saver moves on.
  const paid=!!live?.step?.paid && !hiding
  // It speaks about the goal that got the money, also when another one was picked meanwhile. On any other page the saver's own choice stays.
  useLayoutEffect(()=>{
    if(!paid || view!=='Deposit' || !sentTo.current)return
    const at=goals.findIndex(g=>g.id===sentTo.current)
    choose(at<0?sentTo.current:'')
    if(at>=0)pick(at)
  },[paid])
  const was=useRef(paid)
  useEffect(()=>{
    if(was.current===paid)return
    was.current=paid
    // A button that stays keeps the focus. Only one that vanished hands it to the heading.
    if(!paid && document.activeElement!==document.body)return
    formTitle.current?.scrollIntoView({block:'nearest',behavior:'instant'})
    formTitle.current?.focus({preventScroll:true})
  },[paid])
  // Fresh test money is said above the amount field. Below the form it looked like the result of a deposit.
  const early=!!hiding || live?.step?.state==='done' && live.step.text.startsWith('1,000 USDCMock added')
  const risks=<a href="/risks.html#currency" target="_blank" rel="noreferrer">Currency and savings risks</a>
  // In the open vault the amount comes first, and this stands below the button. The line about what is public stays beside the button.
  const rules=<>
    <p>{!live?'Use USDCMock on BSC Testnet. Keep tBNB for fees.':'Use USDCMock on BSC Testnet and keep tBNB for fees. You approve each step in your wallet.'+(making || moving?'':' One deposit can be up to 1,000 USDCMock.')} {risks}</p>
    <details className="price-check"><summary><Icon name="lock"/>{live?'What others can see in a deposit':'What others can see'} <Icon name="down"/></summary>
      <p>Wallet addresses, transaction times and gas fees are public. Wrapping or unwrapping tokens can reveal amounts. {live?'What you hold in each goal stays encrypted. Making money private shows an amount. If you make all of it private before you save, that is only a balance they could see already. Inside a deposit, Blintra shows a round amount, or your whole public balance when it is small. Others then know the most this deposit can be, not the amount itself. They can still guess, and repeated deposits make that easier. If you choose the exact amount, they can work out the deposit. How many goals you have, which one you use and any lock dates are public. Goal names and targets are not.':'This preview sends no transaction.'}</p>
    </details>
  </>
  // Who already has a goal needs the goal first. The explanation stays one press away.
  const settled=!!live && (saved>0n || !hidden && goals.length>0)
  const manual=<ul>
    <li><strong>Save</strong><p>Choose a contribution schedule without a fixed term. No interest.</p></li>
    <li><strong>Lock</strong><p>Plan a fixed term. {live?'A funded lock allows no early withdrawal and pays no interest.':'A funded lock would allow no early withdrawal or interest.'}</p></li>
    <li><strong>Plan</strong><p>Check how much to set aside each week or month. {!settled && <button className="earn-shortcut" onClick={()=>go('Savings',true)}>Savings Planner <Icon name="arrow"/></button>}</p></li>
  </ul>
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
              {!live?'Set a goal without a wallet, or connect to check your test funds.':!goal?'Set a goal without a wallet, or connect to save free test money with the amount encrypted.':
                goals.length>1?'Your goals are ready in this tab. Connect to save free test money toward them, with the amount encrypted.':'Your goal is ready in this tab. Connect to save free test money toward it, with the amount encrypted.'}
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
              {ways}
              <div className="reveal">
                <button type="button" className={look && numbers!=='loading'?'primary':'unlock'} aria-pressed={live?undefined:visible} onClick={()=>{
                  if (!ready) return wallet()
                  if (visible || numbers==='loading') reader.hide()
                  else { conceal(old=>old==='left'?undefined:old); reveal() }
                }}><Icon name={visible?'lock':'eye'}/>{visible?'Hide my numbers':numbers==='loading'?'Cancel check':ready?'Show my numbers':'Choose wallet'}</button>
              </div>
              {numbers==='error' && <p role="alert">Balance unavailable. Try again.</p>}
            </div>
            {!live && <div className="totals">
              <div><p>Private savings</p><span>{visible?'Vault unavailable':mask}</span></div>
              <div><p>Locked</p><span>{visible?'Unavailable':mask}</span></div>
              <div><p>Available to withdraw</p><span>{visible?'Unavailable':mask}</span></div>
            </div>}
            {/* One quiet line for the savings. The amount is always there, the split opens on request. */}
            {live && !fresh && <details className="price-check saved">
              <summary><span>Saved</span><strong>{visible?account?units(saved):'Unavailable':mask}</strong></summary>
              <p><span>Locked</span><span>{visible?account?units(fixed):'Unavailable':mask}</span></p>
              <p><span>Available to withdraw</span><span>{visible?account?units(saved-fixed):'Unavailable':mask}</span></p>
            </details>}
            <div className="next">
              <strong>Your next step</strong>
              <p><span role="status">{next?.text}</span>{next?'':newcomer?'Get your free test money.':look?remind??'Show your numbers to see your next step. If your wallet asks for a signature, it is free and lets this page read your amounts for one day. Sign it only here.':unnamed?restore?'Your savings are safe. Goal names clear on refresh. Open Savings to restore the copy you kept on this device. A goal you first paid into after that copy still shows a number.':'Your savings are safe. Only their names are missing here: names clear on refresh and are never stored in the vault. If you saved them to a file, restore it in Savings.'+(account.open && spendable>0n?' To save more, press Deposit.':''):!goal?'Choose a savings target and a weekly or monthly contribution.':numbers===0n && !live?'Your wallet has no USDCMock. You can still plan contributions.':!live?'Preview a contribution to your goal. Deposits are closed.':'Deposit into your goal. You approve each step in your wallet.'}</p>
              {newcomer && <TestMoney live={live!} account={session.account!} gas={ready!.gas} empty={!!account || !dry} first sample={()=>{sample.current=true;go('Watch the demo')}}/>}
              {note}
              {ready && visible && (!live || lowGas(ready.gas) && !newcomer) && <p>{ready.account} · {ready.gas.replace(/(\.\d{6})\d+$/,'$1')} tBNB for fees</p>}
            </div>
            {!fresh && <div className="actions">
              <Button primary={!live || !!account && !next && !start && !newcomer && !restore} onClick={fund}>Deposit <Icon name="arrow"/></Button>
              {next?.key?<Button primary onClick={()=>{carry.current=true;go('Ask to withdraw')}}>Open Withdrawals <Icon name="arrow"/></Button>:
                start?<Button primary onClick={()=>go('Savings')}>Set a savings goal <Icon name="arrow"/></Button>:<>
                {restore && <Button primary onClick={()=>go('Savings')}>Open Savings <Icon name="arrow"/></Button>}
                <Button onClick={()=>go('Ask to withdraw')}>{live?'Withdraw':'Check access'}</Button></>}
            </div>}
          </Panel>
        </div>
        <div className="goal-stack">
          {card}
          <button className="earn-shortcut" onClick={planner}>Savings Planner <Icon name="arrow"/></button>
          {!live && <WithdrawalPanel compact go={go} goal={visible && !hidden?goal:undefined}/>}
          {guide}
        </div>
      </div>
      {items.length>0 && <button className="last-action" onClick={()=>go('Activity')}><Icon name="activity"/>View activity<Icon name="arrow"/></button>}
      {!live && <button className="savings-map savings-link" onClick={()=>go('Savings')}><Icon name="goal"/><strong>Plan my savings</strong><Icon name="arrow"/></button>}
    </> : view === 'Watch the demo' ?
      <><RealLock/><WithdrawalPanel go={go}/></> :
      view === 'Check a proof' ? <ProofCheck/> :
      view === 'Deposit' ? <div className="grid deposit-board"><Panel className="form">
        <h2 ref={formTitle} tabIndex={-1}>{paid?'Deposited':making || moving?'Make it private':live?'Deposit':'Preview a deposit'}</h2>
        {paid && ready?<>
          {note}
          {position && <div className="goal-row"><span>Total in this goal</span><strong>{units(position.flexible+position.locked)} USDCMock</strong></div>}
          <button className="unlock" onClick={()=>visible || numbers==='loading' ? reader.hide() : reveal()}><Icon name={visible?'lock':'eye'}/>{visible?'Hide my numbers':numbers==='loading'?'Cancel check':'Show my numbers'}</button>
          {numbers==='error' && <p role="alert">Balance unavailable. Try again.</p>}
          {locker}
          {(lowGas(ready.gas) || broke) && <TestMoney live={live!} account={session.account!} gas={ready.gas} empty={broke} first={false}/>}
          <div className="withdraw-actions paid">
            <Button primary onClick={()=>go('Dashboard')}>Back to dashboard</Button>
            {!broke && <Button disabled={live!.busy} onClick={()=>live!.clear()}>Deposit more</Button>}
          </div>
        </>:<>
        {!live && rules}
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
          {early && note}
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
        {(!early || !ready) && note}
        {!making && !moving && locker}
        {live?rules:!making && !moving && <p>Deposits are closed until the vault is verified.</p>}
        {/* Claiming is public. It depends on the public balance alone, so it never tells that the private money is used up. */}
        {!making && !moving && account && account.plain<1_000_000n && spendable>0n && !live!.step?.again && <button className="earn-shortcut" disabled={live!.busy} onClick={()=>{settle();void live!.run((v,tell)=>v.mint(tell))}}>Get 1,000 more test USDCMock <Icon name="arrow"/></button>}
        <button className="earn-shortcut" onClick={()=>go('Dashboard')}>Back to dashboard <Icon name="arrow"/></button>
        </>}
      </Panel><Panel className="planner pool-overview"><div className="goal-heading"><Icon name="goal"/><h2>Deposit destination</h2></div>
        {position && !paid && <div className="goal-row"><span>Saved</span><strong>{units(position.flexible+position.locked)} USDCMock</strong></div>}
        {chosen || paid && other ? <p><strong>{nameOf(chosen?.id ?? other,[])}</strong></p> : goal && !hidden ? <><p><strong>{goal.plan.label}</strong></p><div className="goal-row"><span>Target</span><strong>{formatAmount(goal.plan.target,goal.plan.target%10000n!==0n)} USDCMock</strong></div><div className="goal-row"><span>Each {goal.plan.cadence}</span><strong>{formatAmount(goal.plan.contribution,goal.plan.contribution%10000n!==0n)} USDCMock</strong></div></> : <p>{hidden?"Your plan is hidden. Show it in Savings to choose a goal.":"Create a personal goal to plan your first contribution."}</p>}
        <p>{live?'The goal’s name and target stay on this device.':'Only a confirmed deposit can change your savings. This preview moves no tokens.'}</p><button className="earn-shortcut" onClick={()=>go("Savings")}>Manage goals <Icon name="arrow"/></button></Panel></div> :
      view === 'Ask to withdraw' || view === 'Round & result' ? <WithdrawalPanel go={go} goal={hidden?undefined:goal} steps={live?<>
        {!ready?<Button primary onClick={wallet}>Connect wallet</Button>:<button className="unlock" onClick={()=>visible || numbers==='loading' ? reader.hide() : reveal()}>
          <Icon name={visible?'lock':'eye'}/>{visible?'Hide my numbers':numbers==='loading'?'Cancel check':'Show my numbers'}</button>}
        {numbers==='error' && <p role="alert">Balance unavailable. Try again.</p>}
        {!account && ready && <p>{remind??'Show your numbers to ask for a withdrawal or follow one.'}</p>}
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
          {live && account && !hidden && <ProveLock key={'prove-'+revision} live={live} account={account} goals={goals} draft={proving.current} keep={keeper(session.account,session.ended)}/>}
          {note}
          <ProofLinks rows={proved.filter(row=>row.owner===session.account)} goals={hidden?[]:goals} visible={visible}/>
          {!hidden && session.account && session.choice && <PlanCopy key={session.account+revision} copies={copies} wallet={session.choice.provider} account={session.account} goals={goals}/>}
          {!hidden && <ReserveCheck key={JSON.stringify([revision,selected,goal?.plan.label,String(goal?.plan.contribution)])} contribution={goal?.plan.contribution} fund={emergencyHeld} building={building} locking={locking}/>}
          <div className="plan-intro">
            {hidden && <p>Show your plan to see or edit your goals.</p>}
            {settled?<>
              <button className="earn-shortcut" onClick={()=>go('Savings',true)}>Savings Planner <Icon name="arrow"/></button>
              <details className="price-check"><summary>How saving, locking and planning work <Icon name="down"/></summary>{manual}</details>
            </>:manual}
          </div>
          <div className="plan-foot"><Icon name="lock"/><p>{live?'Goal names and plans clear on refresh or disconnect, unless you keep a copy. Money you deposited stays in the vault. A lock starts only when you confirm it.':'Unsaved plans clear on refresh or disconnect. Only a verified deposit can fund a goal. A lock starts only when you confirm it.'}</p></div>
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
          <p>{live?'The testnet vault keeps an encrypted amount for each goal. Reading yours needs a free signature from your wallet. '+(lockProof?'You can prove that a lock holds at least some amount, in Savings.':'A proof of savings is not available.'):'The local Zama prototype tracks encrypted amounts for each wallet. Reading a private balance requires authorization. The testnet vault and proof of savings are not available here.'}</p>
          <p>{lockProof?'A proof is always your choice.':'A future eligibility check could confirm a threshold without revealing a full balance.'} No proof or third-party disclosure is needed to withdraw.</p>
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
