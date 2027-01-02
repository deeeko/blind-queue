import type { Account, VaultRound } from './vault-client'
import type { Phase } from '../screens/ui'

const left = (seconds: number) => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
/** A moment on the network as a clock time. Rounded up to a full minute, so it is never too early. */
const clock = (seconds: number) => new Date(Math.ceil(seconds / 60) * 60000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** What is true now, and what the saver does next. The hour to cancel only starts once somebody has closed the round. */
export function stage(round: VaultRound, now: number): { phase: Phase; text: string; help?: string; next?: 'finish' | 'collect' } {
  if (round.phase === 'Open' && now < round.closesAt) return { phase: 'Open', text: 'Closes in ' + left(round.closesAt - now), help: 'Nothing to do until ' + clock(round.closesAt) + '. You can leave this page, your money stays set aside. Then come back and press Finish round, best within an hour. If you come later, no money is lost.' }
  if (round.phase === 'Open' || round.phase === 'Closed') return { phase: 'Closed', text: 'This round is over.', help: 'Finish it to work out the payout. You can do it yourself, or anyone else can.', next: 'finish' }
  if (round.phase === 'Void') return { phase: 'Cancelled', text: 'The full amount goes back to your goal.', help: 'Nobody finished this round in time, so it was cancelled. You pay no withdrawal fee.', next: 'collect' }
  if (now < round.payableAt) return { phase: 'Checking time', text: 'Ready in ' + left(round.payableAt - now), help: 'The payout is worked out. You can collect it after this short check.' }
  return { phase: 'Ready', text: 'You can collect this now.', next: 'collect' }
}

/** The oldest round is always the furthest along, so it stands first. */
export const oldestFirst = (asks: Account['asks']) => [...asks].sort((a, b) => a.round.id < b.round.id ? -1 : a.round.id > b.round.id ? 1 : 0)
export const roundKey = (id: bigint) => 'round ' + id

/** The one thing a saver does next, the same on the dashboard and in Withdrawals. Money that can move comes first.
 *  Without a key there is nothing to press yet. */
export function nextUp(account: Pick<Account, 'asks' | 'owed' | 'conversions' | 'positions'>, now: number): { key?: string; text: string } | undefined {
  const asks = oldestFirst(account.asks).map(({ round }) => ({ round, next: stage(round, now).next }))
  const pay = asks.find(a => a.next === 'collect')?.round
  if (pay) return { key: roundKey(pay.id), text: pay.phase === 'Void' ? 'Your round was cancelled. Open Withdrawals to return the full amount to your goal.' : 'A payout is ready. Open Withdrawals to collect it.' }
  if (account.owed > 0n) return { key: 'owed', text: 'A payout is ready. Open Withdrawals to collect it.' }
  const over = asks.find(a => a.next === 'finish')?.round
  if (over) return { key: roundKey(over.id), text: 'Your round is over. Open Withdrawals to finish it.' }
  if (account.conversions.length) return { key: account.conversions[0], text: 'A conversion is waiting for its last step. Open Withdrawals to finish it.' }
  const lock = account.positions.find(p => p.unlockAt && now >= p.unlockAt)
  if (lock) return { key: lock.id, text: 'Your lock is over. Open Withdrawals to release the money.' }
  const first = asks[0]?.round
  return first && { text: 'Your withdrawal is in progress. Nothing to do until ' + (first.phase === 'Open' ? clock(first.closesAt) + '. Then open Withdrawals to finish it.' : clock(first.payableAt) + '. Then open Withdrawals to collect it.') }
}
