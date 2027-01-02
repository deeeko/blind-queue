import { lazy, Suspense, useState, useEffect } from 'react'
import { Button, Icon, Panel } from './ui'
import { checkInfrastructure, deployment, explorer, network, receiptRecord, receiptState } from '../logic/network'
import { example as fixture } from '../logic/pool'
import {describeReceipt} from '../logic/receipt-summary'
import {conversionIn, keep, waiting} from '../logic/conversions'
import {stepIn} from '../logic/own-step'
import type { Round } from '../logic/pool'

const Testnet = lazy(() => import('./Testnet'))

function Books() {
  const [stage, change] = useState<'before' | 'after' | 'end'>('before')
  const { cash, escrow, lent, room } = fixture[stage]
  const claims = 10n ** 15n - BigInt(room)
  const covered = claims <= BigInt(cash) + BigInt(escrow) + BigInt(lent)
  return (
    <>
      <p>
        Sample round only. Compare claims with cash, reserved payouts and
        unavailable sample funds.
      </p>
      <div className="choices">
        {(['before', 'after', 'end'] as const).map((s, i) => (
          <Button
            key={s}
            aria-pressed={s === stage}
            primary={s === stage}
            onClick={() => change(s)}
          >
            {['Before', 'Reserved', 'Collected'][i]}
          </Button>
        ))}
      </div>
      <p role="status">
        {covered
          ? 'Recorded assets cover the sample claims at face value.'
          : 'Recorded assets fall short of the sample claims.'}{' '}
        The sample has no independent token balance to compare.
      </p>
    </>
  )
}

// A conversion can be picked up again from its receipt, for example after this browser's site data was cleared.
async function explain(receipt:unknown, owner?:string) {
  const found=deployment && conversionIn(receipt)
  if(!found)return describeReceipt(receipt)
  const said='This started a conversion to USDCMock. '
  if(!owner)return said+'Connect the wallet it pays, then check again to finish it.'
  if(found.pays!==owner.toLowerCase())return said+'It pays another wallet, so it cannot be finished from this one.'
  return said+(await keep(waiting,owner,found.id,found.block)?'If it is unfinished, you can finish it in Withdrawals.':
    'This browser does not keep site data. Allow it for this site, then check again to finish it.')
}

export type Lookup = {hash:string; state:Awaited<ReturnType<typeof receiptState>>|'replaced'|'error'; checked:number;
  /** Set for steps a wallet sent from Blintra: that wallet, the contract function, when, and the hash it replaced. */
  own?:string; kind?:string; sent?:number; was?:string;
  /** A withdrawal request that a later look at the wallet showed to be finished. */
  over?:true}
type LogProps = {record?:(item:Lookup)=>void; owner?:string}
function Receipt({hash,record,owner}: {hash:string} & LogProps) {
  const [detail,describe]=useState('')
  const [lifetime] = useState(()=>new AbortController())
  useEffect(()=>()=>lifetime.abort(),[lifetime])
  const messages = {
    unknown: 'No receipt found. Check the hash and network before retrying. The request may still be pending.',
    pending: 'Included, awaiting finality. Check again before repeating the action.',
    success: 'Finalized successfully.',
    failed: 'Finalized with a failure. Gas may have been spent. Review the transaction before retrying.',
    error: 'Could not verify the receipt. Do not assume it failed.',
    loading: 'Checking receipt…',
  }
  const [state, set] = useState<keyof typeof messages>()
  return <>
    <Button disabled={state === 'loading'} onClick={async () => {
      set('loading')
      describe('')
      const result=await receiptRecord(hash,fetch).then(async row=>{
        // An earlier step of the connected wallet joins its list again, with its name and time.
        const kind=row.transaction && stepIn(await row.transaction().catch(()=>undefined),owner)
        const step=row.transaction && kind?{own:owner,kind,sent:Number(row.canonical.timestamp)*1000}:{}
        return {state:row.state,detail:row.state==='success'?await explain(row.receipt,owner):'',step}
      }).catch(()=>({state:'error' as const,detail:'',step:{}}))
      if (lifetime.signal.aborted || document.hidden) return
      set(result.state)
      describe(result.detail)
      record?.({hash,state:result.state,checked:Date.now(),...result.step})
    }}>{state==='loading'?'Checking...':state ? 'Check again' : 'Check receipt'}</Button>
    {state && <p className="receipt-result" role="status">{messages[state]} {detail}</p>}
  </>
}

export function TransactionLookup({record,owner}:LogProps) {
  const [hash, enter] = useState('')
  useEffect(() => {
    const clear = () => {
      if (document.hidden) enter('')
    }
    document.addEventListener('visibilitychange', clear)
    return () => document.removeEventListener('visibilitychange', clear)
  }, [])
  const link = explorer('tx', hash.trim())
  return (
      <Panel>
        <h2>Read a transaction</h2>
        <p>
          Use a public BSC testnet transaction hash only. Checking shares the hash with the public RPC.
          Opening the explorer shares it with BscScan. Switching tabs
          clears the field. {record && 'Checks appear in Activity for this tab.'}
        </p>
        <label>
          Transaction hash
          <input
            autoComplete="off"
            spellCheck={false}
            value={hash}
            maxLength={128}
            placeholder="0x…"
            onChange={(e) => enter(e.target.value)}
          />
        </label>
        {link && <Receipt key={hash} hash={hash.trim()} record={record} owner={owner} />}
        {link ? (
          <a href={link} target="_blank" rel="noreferrer">
            Open on BscScan
            <Icon name="request" />
          </a>
        ) : hash ? (
          <p role="status">Use 0x followed by 64 hexadecimal characters.</p>
        ) : null}
        <details>
          <summary>
            Did the money arrive?
            <Icon name="down" />
          </summary>
          {deployment ? <p>
            Your balance is the best answer. Choose Show my numbers on Dashboard
            or in Withdrawals. Confirmed means that the network carried out the
            step. It does not prove an amount.
          </p> : <p>
            Confirmation means the call succeeded. A withdrawal could still
            transfer zero. To confirm collection, compare the fall in your
            amount owed with the rise in your private wallet balance. If other
            activity overlaps, leave the outcome unconfirmed.
          </p>}
        </details>
        {deployment && <details>
          <summary>
            Is a conversion missing?
            <Icon name="down" />
          </summary>
          <p>
            Copy the transaction hash of the conversion from your wallet’s activity
            and check it here. Then show your numbers in Withdrawals to finish it.
          </p>
        </details>}
      </Panel>
  )
}

export function Evidence({record,owner}:LogProps) {
  const [status, setStatus] = useState('idle')
  async function check() {
    setStatus('pending')
    try {
      setStatus(String(await checkInfrastructure()))
    } catch {
      setStatus('error')
    }
  }
  return (
    <div className="protocol">
      <Panel>
        <div className="row">
          <h2>What a public transaction reveals</h2>
          <span className="sample">
            <Icon name="round" />
            BNB Smart Chain Testnet · 97
          </span>
        </div>
        <p>
          BscScan can show the sending wallet, block time and gas fees. The
          queue also identifies the saver in its events. A relayer alone would
          still leave that link. A confidential request sends an encrypted
          reference and an input proof. The reference is not a readable balance.
        </p>
        <p>
          Public BNB and ordinary token balances remain public. A nearby
          conversion can reveal the amount. Only an authorized reader can open a
          protected value.
        </p>
        <div className="summary-note">
          {deployment
            ? 'The Blintra vault runs on this test network. Its address is listed below.'
            : 'Blintra has no verified testnet address configured. Deposits and withdrawals are unavailable.'}
        </div>
        <details>
          <summary>What did the vault rehearsal prove?<Icon name="down" /></summary>
          <p>
            Local simulation only, of an earlier design. Two operators opened deposits. After they paused
            new deposits, the saver could still withdraw.
          </p>
          <p>
            Of 10.000000 sample tokens, the saver received 9.960938 and the vault
            retained a 0.039062 fee. After an interruption, the test used the
            receipt to resume the conversion and rejected a second payout.
          </p>
          <p>
            This example shows no activity from your wallet. On BSC Testnet, one wallet has completed the whole journey: a deposit, a round, a collection and the conversion back. Not audited.
          </p>
        </details>
      </Panel>
      <Panel>
        <h2>Check the infrastructure</h2>
        <p>
          {deployment ? 'Blintra’s own contract comes first. The others are the test tokens and the privacy infrastructure.'
            : 'These addresses belong to the test token and privacy infrastructure. They are not the pool.'}
        </p>
        {(
          [
            ...(deployment ? [['Blintra vault', deployment.queue] as const] : []),
            ['Confidential token', network.token],
            ['Underlying test token', network.plain],
            ['Access permissions', network.acl],
            ['Input verifier', network.verifier],
          ] as const
        ).map(([title, address]) => (
          <div key={address} className="row">
            <a
              href={explorer('address', address)!}
              rel="noreferrer"
              target="_blank"
            >
              {title}
              <Icon name="request" />
            </a>
            <small>
              {address.slice(0, 6)}…{address.slice(-4)}
            </small>
          </div>
        ))}
        <p>
          Check the four token and privacy contracts and the token conversion. The public RPC provider sees
          your network connection. No wallet address or amount is sent.
        </p>
        <Button onClick={check} disabled={status === 'pending'}>
          {status === 'pending'
            ? 'Checking…'
            : status === 'error'
              ? 'Try again'
              : 'Check testnet'}
        </Button>
        <p role="status">
          {status === 'error'
            ? 'Could not confirm the contracts and token settings. Check the network before retrying.'
            : /^\d+$/.test(status)
              ? 'Four contracts found. Both tokens use six decimals and convert 1:1 at finalized block ' +
                status +
                '. This checks token units only. No dollar value or vault balance is implied.'
              : ''}
        </p>
      </Panel>
      <TransactionLookup record={record} owner={owner} />
      <Panel>
        <h2>Pool accounting</h2>
        <p>Token coverage · Unavailable</p>
        <p>Claims backed on the books · Unavailable</p>
        <details>
          <summary>
            Check the sample books
            <Icon name="down" />
          </summary>
          <Books />
        </details>
        <p>
          The queue can check recorded holdings against its obligations. A
          positive answer cannot guarantee immediate
          withdrawals.
        </p>
        <details>
          <summary>
            Why two answers?
            <Icon name="down" />
          </summary>
          <p>
            One compares recorded cash and reserved payouts with the token
            balance. Another checks whether assets cover claims. Neither
            shows the pool’s private balances.
          </p>
        </details>
      </Panel>
      <Panel>
        <h2>Who receives data?</h2>
        <p>
          The sample ledger runs in this tab. Following an explorer link shares
          the lookup with BscScan. Network checks contact a public RPC. In a
          live round the wallet, RPC and Zama services handle different parts of
          the request.
        </p>
        {deployment ? <p>
          When you deposit, withdraw or show your private numbers, Zama’s
          service handles the encrypted request. Your browser also reads an
          Ethereum test network to verify the encryption keys. Both can see your
          IP address.
        </p> : <p>
          The installed encryption software needs a separate Ethereum read to
          verify public parameters. That check is outside the current testnet
          settings. Encrypted submissions are disabled.
        </p>}
        <p>
          Amount encryption does not hide your IP address. No private routing
          service is enabled.
        </p>
      </Panel>
      {deployment && (
        <Suspense fallback={<p>Loading testnet controls…</p>}>
          <Testnet target={deployment} />
        </Suspense>
      )}
    </div>
  )
}

export function Support({ round }: { round: Round }) {
  const [include, allow] = useState(false)
  const [copied, setCopied] = useState('')
  const text =
    'Blintra · Sample only' +
    (include ? ' · Round ' + round.id + ' · ' + round.phase : '')
  return (
    <Panel className="support">
      <h2>Private support summary</h2>
      <p>
        Review the exact text below. No address, balance, amount, transaction
        hash or wallet access is included. A round and its stage may help
        someone link activity.
      </p>
      <label>
        <input
          type="checkbox"
          checked={include}
          onChange={(e) => {
            allow(e.target.checked)
            setCopied('')
          }}
        />
        Include round number and stage
      </label>
      <p className="summary-note">{text}</p>
      <Button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text)
            setCopied('Copied. Nothing was sent.')
          } catch {
            setCopied('Select the summary above to copy it.')
          }
        }}
      >
        Copy summary
      </Button>
      <p role="status">{copied}</p>
      <details>
        <summary>
          What if someone asks for my balance?
          <Icon name="down" />
        </summary>
        <p>
          The reference contract allows a viewer to see a specific balance
          snapshot permanently. Future balances are separate. No permission is
          granted here. Never send credentials or recovery words.
        </p>
      </details>
    </Panel>
  )
}
