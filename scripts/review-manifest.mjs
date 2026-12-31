import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

// Hash only review inputs. Never traverse user configuration or wallet directories.
const root = resolve('contracts-reference')
const files = ['package.json','package-lock.json','hardhat.config.ts','ops/prepare-vault.ts',
  'ops/plan-vault.ts','ops/verify-vault.ts','artifacts/contracts/TestnetGoalVault.sol/TestnetGoalVault.json']
for (const name of ['contracts','test']) {
  const dir = join(root,name)
  for (const entry of readdirSync(dir,{recursive:true,withFileTypes:true})) {
    if (entry.isSymbolicLink()) throw Error('Unexpected link in review inputs')
    if (entry.isFile() && /\.(sol|ts)$/.test(entry.name))
      files.push(relative(root,join(entry.parentPath,entry.name)).split(sep).join('/'))
  }
}
const hash = value=>createHash('sha256').update(value).digest('hex')
const entries = files.sort().map(path=>({path,sha256:hash(readFileSync(join(root,path)))}))
console.log(JSON.stringify({scope:'Local contract review inputs only',reviewed:false,
  manifestSha256:hash(JSON.stringify(entries)),entries},null,2))
