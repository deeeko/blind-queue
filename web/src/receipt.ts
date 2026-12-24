import type { Round } from './pool'

// Independent sample check. Test both integer bounds instead of repeating the allocation division.
// Never request a live pool's cash or total, even to fill a missing check.
export function checkReceipt(round: Round, others: readonly bigint[]) {
  const { asked, settled, reserved, phase, sampleShare } = round
  if (
    !settled ||
    !asked ||
    phase !== 'Ready' ||
    reserved === undefined ||
    sampleShare === undefined
  )
    return null
  const { net, gross, fee, returned, request } = settled
  const total = others.reduce((sum, value) => sum + value, asked)
  const cap = 256n * reserved
  const product = asked * sampleShare
  return {
    share:
      reserved >= 0n &&
      sampleShare >= 0n &&
      sampleShare <= 256n &&
      sampleShare * total <= cap &&
      (sampleShare === 256n || (sampleShare + 1n) * total > cap),
    allocation:
      request === asked &&
      gross >= 0n &&
      gross * 256n <= product &&
      product < (gross + 1n) * 256n,
    fee: fee >= 0n && fee * 256n <= gross && gross < (fee + 1n) * 256n,
    balance:
      net >= 0n &&
      returned >= 0n &&
      net + fee === gross &&
      returned + gross === asked,
  }
}
