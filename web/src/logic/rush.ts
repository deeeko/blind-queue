import { calculate, cash, fullCash, change, initial, rows, start } from './pool.ts'

function permutations(items: number[]): number[][] {
  if (items.length === 0) return [[]]
  return items.flatMap((item, i) =>
    permutations(items.filter((_, j) => j !== i)).map(rest => [item, ...rest]))
}

// This is the four-request teaching fixture only. Never enumerate live requests.
export const orders = permutations(rows.map((_, i) => i))
export const scenarios = [cash, fullCash, 0n]
export const modeFor = (available: bigint) =>
  available === fullCash ? 'vault' : available === cash ? 'loan' : 'delayed'

export function compareRound(order: number, available: bigint) {
  const sequence = orders[order]
  if (!sequence || !scenarios.includes(available)) throw Error('Unknown sample round')
  const requests = sequence.map(index => BigInt(rows[index].request))
  const { share, results } = calculate(available, requests)
  let left = available
  const people = results.map((result, i) => {
    const first = result.request < left ? result.request : left
    left -= first
    return { ...result, first, name: rows[sequence[i]].name }
  })
  function gap(field: 'first' | 'gross') {
    const rates = people.map(p => Number(p[field] * 10000n / p.request))
    return (Math.max(...rates) - Math.min(...rates)) / 100
  }
  return { people, share, firstGap: gap('first'), commonGap: gap('gross'),
    amara: people.find(p => p.name === 'Amara')!,
    unallocated: available - people.reduce((sum, p) => sum + p.gross, 0n) }
}

// Replay only the sample ledger. A check cannot move funds in the visitor's wallet.
export function collectionTrial(available: bigint) {
  const source = initial(false, modeFor(available))
  const funded = change(source, 'deposit', start)
  const asked = change(funded, 'ask', start)
  const computing = change(change(asked, 'close'), 'compute')
  const early = change(computing, 'settle')
  const ready = change(change(computing, 'wait', 0n, 1), 'settle', 0n, 1)
  const paid = change(ready, 'collect')
  const repeat = change(paid, 'collect')
  return { earlyBlocked: early === computing, due: ready.owed,
    first: paid.wallet - ready.wallet, second: repeat.wallet - paid.wallet,
    remaining: repeat.owed, savings: repeat.balance }
}
