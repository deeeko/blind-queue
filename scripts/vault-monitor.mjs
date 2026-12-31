import {configuration, inspect, versions} from '../web/readiness.mjs'
import {setTimeout as wait} from 'node:timers/promises'
import reference from './observed-97.json' with {type:'json'}

// Public observations only. A stable RPC response is never evidence of solvency.
export function changes(previous, current) {
  const alerts = []
  if (current.tokenUnits.decimals !== 6 || current.tokenUnits.underlyingDecimals !== 6 ||
      current.tokenUnits.underlyingUnitsPerWrappedUnit !== '1') alerts.push('unexpected-token-units')
  if (previous) {
    if (BigInt(current.block) <= BigInt(previous.block)) alerts.push('finality-not-advancing')
    for (const field of ['targets','contractVersions','codeHashes','limits','implementations']) {
      const keys = new Set([...Object.keys(current[field]), ...Object.keys(previous[field])])
      if ([...keys].some(k => previous[field][k] !== current[field][k])) alerts.push(field+'-changed')
    }
  }
  return alerts
}

export async function monitor(sample = inspect, watch = false) {
  versions()
  const config = configuration()
  if (reference.chainId!==config.chainId || reference.approved!==false)
    throw Error('Invalid comparison snapshot')
  const baseline=reference.observed
  let last=baseline.block
  do {
    try {
      const current = await sample()
      const alerts = changes({...baseline,block:last},current)
      if (!config.queueConfigured) alerts.push('vault-unconfigured')
      if (!config.externalKeySource.recordsVerified) alerts.push('key-records-unverified')
      if (config.encryptedSubmission !== 'enabled') alerts.push('submission-disabled')
      alerts.push('private-reconciliation-unverified')
      console.error(JSON.stringify({at:new Date().toISOString(),chain:97,referenceBlock:baseline.block,block:current.block,alerts}))
      if (BigInt(current.block)>BigInt(last)) last=current.block
    } catch {
      console.error(JSON.stringify({at:new Date().toISOString(),chain:97,alerts:['inspection-incomplete']}))
    }
    if (watch) await wait(60000)
  } while (watch)
  return 2 // Public evidence alone cannot authorize activation.
}
if (import.meta.main) {
  const args=process.argv.slice(2)
  if (args.length!==1 || !['--once','--watch'].includes(args[0])) throw Error('Choose --once or --watch')
  process.exitCode=await monitor(inspect,args[0]==='--watch')
}
