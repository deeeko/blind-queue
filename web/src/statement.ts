// Mirrors the sample guest's six integer inputs. No prover or network.
export function validSample(fields: bigint[]) {
  if (fields.length !== 6 || fields.some((n) => n < 0n)) return false
  const [request, share, gross, fee, net, returned] = fields
  return (
    request <= 10n ** 15n &&
    share <= 256n &&
    gross === (request * share) / 256n &&
    fee === gross / 256n &&
    net === gross - fee &&
    returned === request - gross
  )
}
