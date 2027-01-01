// Turning public money into private money, or back, shows one number to everyone.
// A number many people use says less about the person than their exact one.
const unit = 1_000_000n
const common = [1n, 5n, 10n, 50n, 100n, 500n, 1000n].map(n => n * unit)
const hundred = 100n * unit

/** The amount to make private so that `needed` is covered. It follows from the public balance as far as possible,
 *  because that is known already. Undefined only when there is nothing to cover or too little money. */
export function roundUp(needed: bigint, available: bigint) {
  if (needed <= 0n || needed > available) return undefined
  // Below 100 the round amount would sit too close to the real one, so the smallest is 100.
  const usual = common.find(n => n >= hundred && n >= needed)
  const next = (needed + hundred - 1n) / hundred * hundred
  const round = [usual, next].find(n => n !== undefined && n <= available)
  // No full hundred fits, or the balance ends just above one. Then everybody shows the whole balance: a saver of
  // the last few units would stand out otherwise, and a small one would have to show the exact amount.
  return round === undefined || available < 1000n * unit && available - round < hundred / 2n ? available : round
}

/** What others learn from `shown`: the covered amount is more than this. */
export const above = (shown: bigint, available: bigint) =>
  Array.from({ length: 10 }, (_, i) => BigInt(i) * hundred).find(n => roundUp(n + 1n, available) === shown) ?? 0n

/** The number a deposit shows to everyone: none when private money covers it, a round one by default,
 *  the exact one when the saver picks it. The screen and the wallet step both use this. */
export function shownAmount(amount: bigint, held: { plain: bigint; wallet: bigint }, exact: boolean) {
  const needed = amount - held.wallet
  return needed <= 0n ? 0n : (!exact && roundUp(needed, held.plain)) || needed
}

/** Converting nearly everything says almost as much as converting all of it. */
export const nearlyAll = (amount: bigint, held: bigint) => (held - amount) * 10n < held

/** Up to three round amounts that leave something private, largest first. */
export function roundParts(held: bigint) {
  return common.filter(n => n < held).slice(-3).reverse()
}
