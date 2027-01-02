import {Consent} from './Consent'
﻿import { useEffect, useRef, useState } from 'react'
import { Button, Icon } from './ui'
import { checkWallet, discover, selectTestnet, type Choice, type Status } from '../logic/wallet-read'
import '../styles/wallet-picker.css'
import { deployment, network } from '../logic/network'
import { formatAmount } from '../logic/amount'
import { fundingNotes, type Funding } from '../logic/funding'

export function FundingBalance({read, inspect}: {read:(signal:AbortSignal)=>Promise<bigint>; inspect:(signal:AbortSignal)=>Promise<Funding>}) {
  const [value, set] = useState<string>()
  const [snapshot, show] = useState<Funding>()
  const [amount, edit] = useState('')
  const current = useRef<AbortController | null>(null)
  useEffect(()=>()=>current.current?.abort(),[])
  async function check(full:boolean) {
    if (current.current) return
    const controller = current.current = new AbortController()
    set('Checking…')
    show(undefined)
    const timer = setTimeout(()=>{
      controller.abort()
      current.current = null
      set('Check timed out. Try again.')
    },12000)
    try {
      const result = full ? await inspect(controller.signal) : await read(controller.signal)
      if (!controller.signal.aborted) {
        if (typeof result !== 'bigint') show(result)
        set(formatAmount(typeof result === 'bigint' ? result : result.balance,true) + ' USDCMock')
      }
    } catch {
      if (!controller.signal.aborted) set(full ? 'Could not verify finalized balances and token settings. Try again.' : 'Public balance unavailable. Try again.')
    } finally {
      clearTimeout(timer)
      if (current.current === controller) current.current = null
    }
  }
  return <details className="price-check">
    <summary>Public test tokens</summary>
    <p>Your wallet provider sees the address. USDCMock has no cash value. This check excludes private savings.</p>
    <Button disabled={value==='Checking…'} onClick={()=>check(false)}>Check USDCMock balance</Button>
    <button className="earn-shortcut" disabled={value==='Checking…'} onClick={()=>check(true)}>Check funding and permissions</button>
    <p role="status" style={{overflowWrap:'anywhere'}}>{value}</p>
    {snapshot && <>
      <p>Finalized block {String(snapshot.block)} · cUSDCMock can spend {formatAmount(snapshot.allowance,true)} USDCMock.</p>
      {snapshot.allowance > 0n && <p>Disconnecting does not revoke this token permission.</p>}
      <label>Planned USDCMock amount
        <input inputMode="decimal" autoComplete="off" maxLength={21} value={amount} onChange={e=>edit(e.target.value)} />
      </label>
      {amount && <div role="status">{fundingNotes(amount,snapshot).map(line=><p key={line}>{line}</p>)}</div>}
      <p>Local estimate only. Gas cost and vault capacity are unverified. No approval, wrapping or deposit will be sent.</p>
    </>}
  </details>
}

const messages = {
  changed: 'Your wallet changed. Choose an account again.',
  wrong: 'Account shared. Switch to BSC Testnet (97) to view test gas.',
  error: 'Check that the wallet is unlocked and has permission to open on this site.',
  declined: 'Request declined. Choose a wallet to try again.',
  busy: 'Finish the open request in your extension, then refresh the connection.',
  locked: 'Unlock your wallet and choose it again.',
  timeout: 'The wallet took too long. Check the open prompt before trying again.',
}

export function useInstalledWallet() {
  const [ended, end] = useState(0)
  const [status, set] = useState<Status>()
  const [choice, pick] = useState<Choice>()
  const [open, show] = useState(false)
  const [missing, setMissing] = useState(false)
  const [switching, setSwitching] = useState(false)
  const stop = useRef<(() => void) | undefined>(undefined)
  const generation = useRef(0)
  // Keep only the consented provider and identity in memory. Never cache a balance.
  const verified = useRef<{item:Choice; account:string} | undefined>(undefined)
  function clear() {
    verified.current = undefined
    ++generation.current
    stop.current?.()
    stop.current = undefined
    setMissing(false)
    setSwitching(false)
    set(undefined)
    pick(undefined)
  }
  function connect(item: Choice, resume = false) {
    if (status?.state === 'pending' && !resume) return
    clear()
    start(item,resume)
  }
  function start(item:Choice,resume:boolean,expected?:string) {
    const id = generation.current
    pick(item)
    stop.current = checkWallet(item.provider, next => {
      if (id !== generation.current) return
      if (next.state !== 'ready' && next.state !== 'pending') {
        verified.current = undefined
        if (expected) {
          pick(undefined)
          set({state:'changed'})
          return
        }
      }
      set(next)
      if (next.state === 'ready') show(false)
    }, expected ? 12000 : 60000, resume, true, {
      expected,
      verified(account) { if (generation.current === id) verified.current = {item,account} },
    })
  }
  async function switchToTestnet() {
    if (!choice || status?.state !== 'wrong') return
    const id = ++generation.current
    const controller = new AbortController()
    setSwitching(true)
    set({ state: 'pending' })
    const timer = setTimeout(() => {
      if (generation.current !== id) return
      ++generation.current
      controller.abort()
      setSwitching(false)
      set({ state: 'timeout' })
    }, 60000)
    stop.current = () => { controller.abort(); clearTimeout(timer) }
    try {
      const confirmed = await selectTestnet(choice.provider, controller.signal, missing ? network : undefined)
      if (generation.current !== id) return
      setMissing(false)
      if (confirmed) connect(choice, true)
      else set({state: 'wrong'})
    } catch (error) {
      if (generation.current !== id) return
      const e = error as {code?: number; cause?: {code?: number}; data?: {originalError?: {code?: number}}} | null
      const codes = [e?.code, e?.cause?.code, e?.data?.originalError?.code]
      setMissing(codes.includes(4902))
      set({ state: codes.includes(4001) ? 'declined' : codes.includes(-32002) ? 'busy' :
        codes.includes(4902) ? 'wrong' : 'error' })
    } finally {
      clearTimeout(timer)
      if (generation.current === id) setSwitching(false)
    }
  }
  useEffect(() => {
    let away = false
    const hide = () => {
      if (!document.hidden) {
        if (!away) return
        away = false
        const prior = verified.current
        if (prior) start(prior.item,true,prior.account)
        return
      }
      away = true
      if (verified.current) show(false)
      ++generation.current
      stop.current?.()
      stop.current = undefined
      setSwitching(false)
      set(undefined)
    }
    const leave = () => { away = false; disconnect(); show(false) }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', hide)
      ++generation.current
      stop.current?.()
    }
  }, [])
  // Only this is the saver's own goodbye. A wallet that locks itself or a closed dialog can look the same for a moment.
  function disconnect() { clear(); end(n => n + 1) }
  function close() {
    if (status?.state !== 'ready') clear()
    show(false)
  }
  return { account: status?.state==='ready' ? verified.current?.account : undefined, status, choice, open, connect, switchToTestnet, close, clear, disconnect, ended, show, missing, switching }
}

export function InstalledWallets({ session }: { session: ReturnType<typeof useInstalledWallet> }) {
  const { status, choice, connect, clear, disconnect, close, switchToTestnet } = session
  const [accepted,accept]=useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const [choices, update] = useState<Choice[]>([])
  const [refresh, rescan] = useState(0)
  useEffect(() => {
    dialog.current?.showModal()
    if (accepted) {
      dialog.current?.querySelector<HTMLElement>('#wallet-title')?.focus()
      return discover(window, update)
    }
  }, [refresh,accepted])
  const ready = status?.state === 'ready'
  const busy = status?.state === 'pending'
  return <dialog ref={dialog} className={ready || accepted ? "wallet-dialog installed" : "wallet-dialog installed agreement"} aria-labelledby="wallet-title" onCancel={close}>
    <div className="row">
      <h2 id="wallet-title" tabIndex={-1}>{ready ? 'Connected wallet' : accepted ? 'Connect wallet' : 'Before you connect'}</h2>
      <button onClick={close} aria-label="Close"><Icon name="cancel" /></button>
    </div>
    {ready ? <>
      <p>{choice?.name} · {status.account}</p>
      <p>{status.gas.replace(/(\.\d{6})\d+$/,'$1')} tBNB · BSC Testnet</p>
      <FundingBalance read={status.publicBalance} inspect={status.funding} />
      <Button onClick={disconnect}>Disconnect from this page</Button>
      <p>Disconnecting clears this page’s session. Revoke site access in your wallet.</p>
    </> : !accepted ? <Consent network decline={close} accept={()=>{accept(true);dialog.current?.scrollTo(0,0)}}/> : <>
      {status && <p role="status">{status.state === 'pending' ?
        session.switching ? 'Confirm in your wallet. Waiting for BSC Testnet…' : 'Check your ' + choice?.name + ' prompt.'
        : status.state === 'wrong' && session.missing ? 'Add BSC Testnet (97) to your wallet to view test gas in tBNB.' : messages[status.state]}</p>}
      {busy ? <Button onClick={clear}>Cancel</Button> : <>
        {status?.state === 'wrong' && <Button primary onClick={switchToTestnet}>{session.missing ? 'Add BSC Testnet' : 'Switch to BSC Testnet'}</Button>}
        {choice && (!status || status.state === 'busy') &&
          <Button onClick={() => connect(choice, true)}>Refresh connection</Button>}
        <p className="picker-note">By choosing a wallet you agree to the <a href="/terms.html" target="_blank" rel="noreferrer">terms</a> and share your public address. {deployment?'Connecting needs no':'Read only. No'} signature or payment.</p>
        {choices.length > 0 ? <div className="installed-list">
          {choices.map((item, i) => {
            const name = item.name + (choices.some((other,j) => i !== j && other.name === item.name) ? ' ' + (i+1) : '')
            return <button key={i} aria-label={name} onClick={() => connect(item)}>
              {item.icon ? <img alt="" width="30" height="30" src={item.icon} /> : <Icon name="wallet" />}
              <strong>{name}</strong><small>Detected</small><Icon name="arrow" />
            </button>
          })}
        </div> : <>
          <h3>No browser wallets detected</h3>
          <p>Enable your wallet extension for this site. On a phone, open this link inside your wallet’s browser. Regular mobile browsers can’t list every installed app.</p>
          <p>No wallet yet? Get one such as <a href="https://metamask.io/download/" target="_blank" rel="noreferrer">MetaMask from its official site</a>, then refresh this page. Use a new wallet for testing, never one that holds real money.</p>
        </>}
        <Button onClick={() => { update([]); rescan(n => n + 1) }}>Check again</Button>
        <div className="policy-links">
          <a href="/risks.html" target="_blank" rel="noreferrer">Risks</a>
          <a href="/privacy.html" target="_blank" rel="noreferrer">Privacy</a>
        </div>
      </>}
    </>}
  </dialog>
}
