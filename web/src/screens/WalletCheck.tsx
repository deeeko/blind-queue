import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Button } from './ui'
import { checkWallet, discover, type Choice, type Status } from '../logic/wallet-read'

const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID
const Pair = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ? lazy(() => import('./WalletPair')) : null

const messages = {
  pending: 'Check your wallet to continue. No signature is needed.',
  wrong: 'Select BNB Smart Chain Testnet (97) in your wallet, then try again.',
  changed: 'Wallet or network changed. Choose a wallet again.',
  declined: 'Connection declined. You can still explore the site.',
  timeout: 'The wallet did not respond in time. Close any pending prompt before retrying.',
  locked: 'No account is shared. Unlock your wallet and select it below to connect.',
  busy: 'A request is already open. Finish it in your wallet, then resume here.',
  error: 'Could not verify the account and test gas. Unlock your wallet and try again.',
}

export function WalletCheck({ back, live = false }: { back: () => void; live?: boolean }) {
  const [choices, setChoices] = useState<Choice[]>([])
  const [status, setStatus] = useState<Status>()
  const [previous, remember] = useState<Choice>()
  const [pairing, pair] = useState(false)
  const stop = useRef<(() => void) | undefined>(undefined)
  function clear(forget = true) {
    stop.current?.()
    stop.current = undefined
    setStatus(undefined)
    if (forget) remember(undefined)
  }
  useEffect(() => {
    const remove = discover(window, setChoices)
    function hide() { if (document.hidden) clear(false) }
    function leave() { clear() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', leave)
    return () => {
      remove()
      stop.current?.()
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', leave)
    }
  }, [])
  function start(choice: Choice, resume = false) {
    if (stop.current) return
    remember(choice)
    stop.current = checkWallet(choice.provider, next => {
      if (next.state !== 'pending' && next.state !== 'ready') stop.current = undefined
      if (next.state === 'declined' || next.state === 'locked' || next.state === 'wrong') remember(undefined)
      setStatus(next)
    }, 60000, resume)
  }
  if (live && pairing && Pair) return <Suspense fallback={<p>Loading WalletConnect…</p>}>
    <Pair projectId={projectId} cancel={() => pair(false)} />
  </Suspense>
  return <>
    <p>BNB Smart Chain Testnet (97) · Read only. Choosing a wallet shares your public address with this page. Your wallet checks gas with its network provider. No payments or signatures.</p>
    {status && <p role="status" style={{ overflowWrap: 'anywhere' }}>
      {status.state === 'ready'
        ? <>{status.account} · {status.gas} tBNB<br />{status.gas === '0' ? 'No test gas yet. ' : ''}Test gas pays network fees. Savings transfers are unavailable.</>
        : messages[status.state]}
    </p>}
    {status?.state === 'ready' || status?.state === 'pending' ?
      <Button onClick={() => clear()}>{status.state === 'ready' ? 'Clear wallet details' : 'Cancel check'}</Button>
      : choices.length ? <>
        {previous && <Button primary onClick={() => start(previous, true)}>Resume gas check</Button>}
        <p>Wallet names come from extensions. Check the prompt in your trusted wallet.</p>
        {choices.map((choice, i) => <Button key={i} style={{ overflowWrap: 'anywhere', height: 'auto', minHeight: 44 }}
          onClick={() => start(choice)}>{choice.name}{choices.some((other, j) => i !== j && other.name === choice.name) ? ' ' + (i + 1) : ''}</Button>)}
      </> : <p>No wallet detected. On a phone, copy this page’s link into your wallet’s browser. On a laptop, enable the MetaMask, Rainbow, OKX or other compatible wallet extension and refresh.</p>}
    {live && Pair && status?.state !== 'ready' && status?.state !== 'pending' && <>
      <p>Pairing uses WalletConnect. The BSC testnet provider receives your public address to check gas.</p>
      <Button onClick={() => pair(true)}>WalletConnect QR</Button>
    </>}
    <p>Closing clears the display. Manage site permissions in your wallet.</p>
    <Button onClick={back}>{live ? 'Return to dashboard' : 'Back to sample options'}</Button>
  </>
}
