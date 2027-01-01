import { useEffect, useState } from 'react'
import SignClient from '@walletconnect/sign-client'
import { toDataURL } from 'qrcode'
import { createPublicClient, formatEther, http } from 'viem'
import { bscTestnet } from 'viem/chains'
import { pairedAddress, permissions, memoryStorage } from '../logic/pairing'
import { network } from '../logic/network'
import { Button } from './ui'

let opening: ReturnType<typeof SignClient.init> | undefined
function open(projectId: string) {
  if (!/^[a-f0-9]{32}$/i.test(projectId)) throw Error('Missing project')
  return opening ??= SignClient.init({
    projectId, storage: memoryStorage(), telemetryEnabled: false, logger: 'silent',
    relayUrl: 'wss://relay.walletconnect.org',
    metadata: { name: 'Blintra', description: 'Read test gas on BSC Testnet',
      url: location.origin, icons: [location.origin + '/img/mark.svg'] }
  }).catch(error => { opening = undefined; throw error })
}

export default function WalletPair({ projectId, cancel }: { projectId: string; cancel: () => void }) {
  const [qr, show] = useState('')
  const [message, say] = useState('Starting WalletConnect…')
  useEffect(() => {
    let active = true
    let cleanup = () => {}
    const timer = setTimeout(() => stop('Pairing expired. Start again.'), 120000)
    function stop(message: string) {
      if (!active) return
      active = false
      clearTimeout(timer)
      show('')
      say(message)
      cleanup()
    }
    const changed = () => stop('Wallet session changed. Start again.')
    const hide = () => { if (document.hidden) changed() }
    document.addEventListener('visibilitychange', hide)
    async function pair() {
      const client = await open(projectId)
      if (!active) return
      const { uri, approval } = await client.connect({ requiredNamespaces: permissions })
      const approved = approval()
      void approved.catch(() => {})
      if (active && uri) {
        const image = await toDataURL(uri, { width: 320, margin: 4 })
        if (active) {
          show(image)
          say('Scan with your wallet and select one BSC Testnet account. Never share this code.')
        }
      }
      const session = await approved
      const disconnect = () => {
        void client.disconnect({topic: session.topic, reason: {code: 6000, message: 'Check complete'}}).catch(() => {})
      }
      if (!active) return disconnect()
      show('')
      say('Reading test gas…')
      client.on('session_delete', changed)
      client.on('session_event', changed)
      client.on('session_update', changed)
      cleanup = () => {
        client.off('session_delete', changed)
        client.off('session_event', changed)
        client.off('session_update', changed)
        disconnect()
      }
      const address = pairedAddress(session.namespaces.eip155?.accounts)
      const rpc = createPublicClient({ chain: bscTestnet, ccipRead: false,
        transport: http(network.rpc, { retryCount: 0, timeout: 12000, fetchOptions: {
          redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' } }) })
      if (await rpc.getChainId() !== 97 || !active) throw Error()
      const balance = await rpc.getBalance({address, blockTag:'finalized'})
      if (await rpc.getChainId() !== 97) throw Error()
      stop(address.slice(0, 6) + '…' + address.slice(-4) + ' · ' + formatEther(balance) + ' tBNB')
    }
    void pair().catch(() => stop('Could not complete pairing. Check network 97 and try again.'))
    return () => {
      document.removeEventListener('visibilitychange', hide)
      clearTimeout(timer)
      active = false
      cleanup()
    }
  }, [projectId])
  return <>
    <p role="status">{message}</p>
    {qr && <img style={{maxWidth:'100%',margin:'auto'}} src={qr} alt="WalletConnect pairing code" />}
    <Button onClick={cancel}>Back to wallets</Button>
  </>
}
