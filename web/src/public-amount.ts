// Turning public money into private money, or back, shows one number to everyone.
// A number many people use says less about the person than their exact one.
const unit = 1_000_000n
const common = [1n, 5n, 10n, 50n, 100n, 500n, 1000n].map(n => n * unit)
const hundred = 100n * unit

/** The round amount to make private so that `needed` is covered. Undefined when the wallet cannot cover one. */
export function roundUp(needed: bigint, available: bigint) {
  if (needed <= 0n) return undefined
  // Below 100 the round amount would sit too close to the real one, so the smallest offer is 100.
  const usual = common.find(n => n >= hundred && n >= needed)
  const next = (needed + hundred - 1n) / hundred * hundred
  return [usual, next].find(n => n !== undefined && n <= available)
}

/** The number a deposit shows to everyone: none when private money covers it, a round one by default,
 *  the exact one when the saver picks it or cannot cover a round one. The screen and the wallet step both use this. */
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
