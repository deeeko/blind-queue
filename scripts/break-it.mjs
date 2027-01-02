// Breaks Blintra on purpose, one fault at a time, and records whether the tests notice.
// Everything happens in throwaway copies outside the project. No network, no wallet, no live vault.
//
//   node scripts/break-it.mjs                          every fault, several hours on a laptop
//   node scripts/break-it.mjs leak-request double-pay   only these, and their rows in the results
//
// A fault counts as caught only when the untouched copy passed the same tests first, the broken one compiled,
// and a named test failed. The results keep that test's own message, so anyone can see that it failed for the right reason.
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, relative, resolve, sep } from 'node:path'
import assert from 'node:assert/strict'

const root = resolve(import.meta.dirname, '..')
const Q = 'contracts/contracts/WithdrawalQueue.sol', G = 'contracts/contracts/GoalVault.sol'
const S = 'contracts/contracts/SavingsVault.sol', V = 'contracts/contracts/BlintraVault.sol'
const C = 'web/src/logic/vault-client.ts', P = 'web/src/logic/public-amount.ts', D = 'web/src/logic/goal-deposit.ts', K = 'web/src/logic/reading-key.ts', L = 'web/src/screens/Live.tsx', T = 'web/src/screens/TestnetDashboard.tsx', N = 'web/src/logic/next-step.ts', Y = 'web/src/logic/demo-lock.ts'
const O = 'contracts/contracts/LockProof.sol', E = 'web/src/logic/lock-proof.ts', H = 'web/src/screens/LockProof.tsx'

// Behaviour tests only, closest to the live vault first. Comparing code hashes would catch every fault for a boring reason.
const behaviour = ['open-vault', 'goal-vault', 'attack', 'flow', 'private-account', 'vault', 'wrapper', 'random']
const journey = { first: 'get test money, deposit', second: 'cancelling, a lost', third: 'a lock, a fresh', fourth: 'a vault with other code', fifth: 'only 30 saves 10', sixth: 'two paydays', seventh: 'can stop says where', eighth: 'already saved can be locked', ninth: 'never more than one', tenth: 'goal looked at last', eleventh: 'two locks give', twelfth: 'proves a lock with' }

export const faults = [
  // Money
  { id: 'double-pay', area: 'Money', file: Q, what: 'Collecting does not reduce what the vault owes, so a saver can collect twice',
    find: '_owed[msg.sender] = _share(FHE.sub(owed, sent), msg.sender);', put: '_owed[msg.sender] = _share(owed, msg.sender);' },
  { id: 'double-settle', area: 'Money', file: Q, what: 'One request can be turned into a payout again and again',
    find: '        settled[id][user] = true;\n', put: '' },
  { id: 'lost-refund', area: 'Money', file: Q, what: 'The part of a request that could not be paid is never returned',
    find: '            _restore(id, user, FHE.sub(r, p));\n', put: '' },
  { id: 'share-up', area: 'Money', file: Q, what: 'The equal share is rounded up, so a round can promise more than the cash it has',
    find: 'j = FHE.min(j, J);', put: 'j = FHE.min(FHE.add(j, uint16(1)), J);' },
  { id: 'double-fee', area: 'Money', file: Q, what: 'The exit fee is twice what the screens say',
    find: 'euint64 fee = FHE.shr(p, FEE_SHIFT);', put: 'euint64 fee = FHE.shr(p, FEE_SHIFT - 1);' },
  { id: 'overdraw', area: 'Money', file: G, what: 'A request is no longer cut to what the goal holds',
    find: 'taken = FHE.min(amount, balance);', put: 'taken = amount;' },
  { id: 'wrong-goal', area: 'Money', file: G, what: 'Returned money lands outside the goal it came from',
    find: 'if (source == bytes32(0)) _credit(user, amount);', put: 'if (source != bytes32(uint256(1))) _credit(user, amount);' },
  { id: 'locked-spent', area: 'Money', file: S, what: 'A payout may use tokens that belong to other people’s locks',
    find: 'euint64 available = FHE.sub(actual, FHE.min(actual, _locked));', put: 'euint64 available = actual;' },
  // Privacy
  { id: 'leak-request', area: 'Privacy', file: Q, what: 'Every withdrawal request is made readable by everyone',
    find: '_requests[id][msg.sender] = _share(FHE.add(_requests[id][msg.sender], r), msg.sender);',
    put: '_requests[id][msg.sender] = _share(FHE.add(_requests[id][msg.sender], r), msg.sender);\n        FHE.makePubliclyDecryptable(_requests[id][msg.sender]);' },
  { id: 'leak-goal', area: 'Privacy', file: G, what: 'Whoever settles somebody’s request may read that person’s goal balance',
    find: 'goals[user][goal] = _share(FHE.add(goals[user][goal], amount), user);',
    put: 'goals[user][goal] = _share(FHE.add(goals[user][goal], amount), user);\n        FHE.allow(goals[user][goal], msg.sender);' },
  { id: 'leak-total', area: 'Privacy', file: Q, what: 'The hidden total of a round is published when it is calculated',
    find: '            FHE.allowThis(j);\n', put: '            FHE.allowThis(j);\n            FHE.makePubliclyDecryptable(rd.total);\n' },
  { id: 'hidden-limit', area: 'Privacy', file: V, what: 'The old design returns: a deposit is refused by comparing it with everyone’s hidden total',
    find: 'return FHE.le(amount, DEPOSIT_LIMIT);', put: 'return super._fits(amount);' },
  // Control and time
  { id: 'anyone-pauses', area: 'Control', file: V, what: 'A stranger can pause deposits',
    find: '    function pauseDeposits() external {\n        if (msg.sender != steward) revert StewardOnly();\n', put: '    function pauseDeposits() external {\n' },
  { id: 'endless-pause', area: 'Control', file: V, what: 'One pause can follow another without the three-day wait',
    find: '        if (pausedUntil != 0 && block.timestamp < uint256(pausedUntil) + PAUSE_GAP) revert PauseTooSoon();\n', put: '' },
  { id: 'early-lock', area: 'Control', file: G, what: 'A lock opens one second early',
    find: 'if (term.unlockAt == 0 || block.timestamp < term.unlockAt) revert TermUnavailable();', put: 'if (term.unlockAt == 0 || block.timestamp + 1 < term.unlockAt) revert TermUnavailable();' },
  { id: 'stretched-round', area: 'Control', file: V, what: 'A round people already joined can be extended by the next request',
    find: 'if (rd.phase == Phase.Open && rd.requestCount == 0 && block.timestamp >= rd.closesAt) {', put: 'if (rd.phase == Phase.Open && block.timestamp >= rd.closesAt) {' },
  { id: 'no-check-time', area: 'Control', file: Q, what: 'Payouts open before the one-minute check is over',
    find: '            if (block.timestamp < rd.payableAt) revert TooEarly();\n', put: '' },
  { id: 'no-deposit-count', area: 'Control', file: V, what: 'The lifetime deposit count is not enforced, so totals could overflow one day',
    find: '        if (depositCount == MAX_DEPOSITS) revert VaultFull();\n', put: '' },
  { id: 'replayed-input', area: 'Control', file: S, what: 'The same encrypted request can be sent twice',
    find: '        if (_usedInputs[id]) revert DuplicateRequestInput();\n', put: '' },
  // App
  { id: 'exact-by-default', area: 'App', file: P, what: 'A deposit publishes its exact amount unless the saver objects', run: 'first',
    find: '(!exact && roundUp(needed, held.plain))', put: '(exact && roundUp(needed, held.plain))' },
  { id: 'small-saver-exposed', area: 'App', file: P, what: 'A wallet too small for a round amount has to show the exact one', run: 'fifth',
    find: 'round === undefined || available < 1000n * unit && available - round < hundred / 2n ? available : round', put: 'round' },
  { id: 'figure-left-behind', area: 'App', file: C, what: 'The result of a deposit keeps a private figure on screen after Hide my numbers', run: 'first',
    find: "' The rest stays private in your wallet for next time.'", put: "' The other ' + digits(rest) + ' stays private in your wallet for next time.'" },
  { id: 'forgotten-conversion', area: 'App', file: C, what: 'A conversion is not noted before the network answers, so a reload loses it', run: 'first',
    find: '      await keep(sentOff, owner, hash)\n', put: '' },
  { id: 'leftover-permission', area: 'App', file: C, what: 'A larger token permission from a stopped try stays open', run: 'second',
    find: 'if (await allowance() !== amount) {', put: 'if (await allowance() < amount) {' },
  { id: 'switched-halfway', area: 'App', file: L, what: 'The public amount can be switched on screen while another one is being sent', run: 'second',
    find: '<fieldset className="seen" disabled={busy}>', put: '<fieldset className="seen">' },
  { id: 'wrong-network', area: 'App', file: C, what: 'The app stops checking the wallet’s network before it sends', run: 'second',
    find: "await provider.request({ method: 'eth_chainId' }) !== '0x61'", put: "await provider.request({ method: 'eth_chainId' }) === 'never'" },
  { id: 'surprise-amount', area: 'App', file: C, what: 'When the balance changed, the app shows an amount the saver never agreed to', run: 'third',
    find: '      const wrapped = missing && shown\n', put: '      const wrapped = missing && (shown || missing)\n' },
  { id: 'empty-success', area: 'App', file: C, what: 'A conversion that moved nothing is reported as finished', run: 'third',
    find: '      if (!result.value) {\n', put: '      if (result.value < 0n) {\n' },
  { id: 'amounts-stay', area: 'App', file: K, what: 'Amounts that were opened stay readable without a new signature, however long the page is left alone', run: 'fifth',
    find: '      if (clock() - used >= idle) forget()\n      used = clock()\n', put: '      used = clock()\n' },
  { id: 'lagging-node', area: 'App', file: C, what: 'A connection that lags behind makes an open conversion look finished, and the app forgets it', run: 'second',
    find: 'blockNumber: head > since ? head : since }).catch(() => owner)', put: "blockTag: 'latest' }).catch(() => owner)" },
  { id: 'unchecked-vault', area: 'App', file: C, what: 'The app works with a vault whose code is not the reviewed one', run: 'fourth',
    find: '!found || keccak256(found) !== target.runtimeHash', put: '!found' },
  { id: 'other-goal-locked', area: 'App', file: L, what: 'A lock goes to another goal than the one that was chosen', run: 'eighth',
    find: '<LockControl key={position.id + days} live={live} position={position}', put: '<LockControl key={position.id + days} live={live} position={free[0]}' },
  { id: 'picked-for-you', area: 'App', file: L, what: 'With several goals, the app picks the one to lock by itself', run: 'eighth',
    find: 'free.find(p => p.id === chosen)', put: '(free.find(p => p.id === chosen) ?? free[0])' },
  { id: 'lock-unseen-money', area: 'App', file: C, what: 'A lock also takes money that arrived after the amount was shown', run: 'eighth',
    find: 'args: [position.id, position.handle, days]', put: "args: [position.id, await client.readContract({ address: vault, abi: vaultAbi, functionName: 'goalBalance', args: [position.id], account: owner }), days]" },
  { id: 'second-lock', area: 'App', file: C, what: 'A second lock can be sent while the first one waits, and the first one wins with other days', run: 'eighth',
    find: 'nobody can undo it.\n      if (await queued()) throw new Stop(inLine)\n', put: 'nobody can undo it.\n' },
  { id: 'hollow-lock', area: 'App', file: C, what: 'The app says "Locked" for a wallet that reports success without locking anything', run: 'eighth',
    find: 'if (!terms[1]) throw', put: 'if (!terms) throw' },
  { id: 'behind-node', area: 'App', file: C, what: 'A node that does not know the lock yet makes the app call locked money free', run: 'eighth',
    find: 'if (blockNumber < newest) throw', put: 'if (blockNumber < 0n) throw' },
  { id: 'older-screen', area: 'App', file: C, what: 'A withdrawal from an old screen is called "set aside" although another window has locked the money', run: 'eighth',
    find: '=== source.handle) return true', put: "!== '0x') return true" },
  { id: 'more-than-agreed', area: 'App', file: C, what: 'Making a part private takes the whole public balance', run: 'seventh',
    find: "hide(amount, 'this amount', 2, tell)", put: "hide(start.plain, 'this amount', 2, tell)" },
  { id: 'signature-too-late', area: 'App', file: C, what: 'Money is made private before the saver has given permission to read it', run: 'sixth',
    find: 'try { await (await cipher()).reveal([], start.time) } catch (error) {', put: 'try { await cipher() } catch (error) {' },
  { id: 'unchecked-rise', area: 'App', file: C, what: 'The app says the money is private without checking that both balances changed by the amount', run: 'seventh',
    find: 'is - was === amount && before.coins - after.coins === amount', put: 'is >= was' },
  { id: 'hasty-repeat', area: 'App', file: C, what: 'Money can be made private again while the first try is still waiting on the network', run: 'seventh',
    find: 'if (known <= sent) return false', put: 'if (known >= sent) return false' },
  { id: 'part-by-default', area: 'App', file: L, what: 'The form starts with a part, so the next public amount shows when that part is used up', run: 'sixth',
    find: 'typed ?? units(held)', put: 'typed ?? units(held / 2n)' },
  { id: 'telling-claim', area: 'App', file: T, what: 'More test money is offered only when the private money is used up, so taking it tells everyone', run: 'seventh',
    find: 'account.plain<1_000_000n && spendable>0n', put: 'spendable<1_000_000n && spendable>0n' },
  { id: 'half-a-check', area: 'App', file: C, what: 'Only the private balance is compared before the app says the money is private', run: 'seventh',
    find: 'is - was === amount && before.coins - after.coins === amount', put: 'is - was === amount' },
  { id: 'not-for-good', area: 'App', file: C, what: 'The app says the money is private although the network took the step back', run: 'seventh',
    find: "if (!final) throw new Stop('The network has not confirmed this step", put: "if (!final && !exact) throw new Stop('The network has not confirmed this step" },
  { id: 'hollow-step', area: 'App', file: C, what: 'A wallet that reports success without moving anything is believed', run: 'seventh',
    find: 'if (!moved) throw', put: 'if (!moved && !receipt) throw' },
  { id: 'false-cancel', area: 'App', file: C, what: 'A step the wallet carried out in another way is called cancelled', run: 'seventh',
    find: " && /^(0x)?$/.test(transaction.input ?? '')", put: '' },
  { id: 'fee-for-half', area: 'App', file: C, what: 'The app starts without enough fee money for both steps', run: 'seventh',
    find: 'held < bothSteps * price', put: 'held < 0n * price' },
  { id: 'forgotten-part', area: 'App', file: T, what: 'A typed part turns into the whole balance after a look at another tab', run: 'seventh',
    find: 'typed.current=text', put: 'typed.current=undefined' },
  { id: 'late-answer', area: 'App', file: T, what: 'A step of an earlier connection closes the form of the new one', run: 'seventh',
    find: 'if(turn.current!==mine)return', put: 'if(!mine)return' },
  { id: 'speck-counts', area: 'App', file: T, what: 'A little money sent by a stranger makes one tap show how much is saved', run: 'sixth',
    find: 'unseen={account?.wallet}', put: 'unseen={undefined}' },
  { id: 'sped-up-deposit', area: 'App', file: C, what: 'A deposit sent again with a higher fee is never recognised, so the saver may send it twice', run: 'sixth',
    find: "settled(latest ?? hash, next => { latest = next; tell(last + ' Waiting for the network…', next) })", put: 'settled(latest ?? hash)' },
  { id: 'same-deposit-twice', area: 'App', file: C, what: 'A deposit can be sent again while the first one still waits on the network', run: 'sixth',
    find: 'if (await queued()) {', put: 'if (await queued() && !amount) {' },
  { id: 'endless-check', area: 'App', file: C, what: 'After a wallet replaced a deposit, the app keeps asking about the old transaction for ever', run: 'sixth',
    find: 'unknown(latest ?? hash, turns).catch(() => false)', put: 'unknown(latest ?? hash, turns).then(() => false, () => false)' },
  { id: 'double-request', area: 'App', file: C, what: 'A withdrawal can be asked for twice while the first request still waits on the network', run: 'first',
    find: '      if (await queued()) throw new Stop(inLine)\n      tell(locking)', put: '      tell(locking)' },
  { id: 'double-conversion', area: 'App', file: C, what: 'A conversion can be sent twice while an earlier step still waits, so two amounts become public', run: 'sixth',
    find: '      if (await queued()) throw new Stop(inLine)\n      const { wallet }', put: '      const { wallet }' },
  { id: 'arrived-unseen', area: 'App', file: C, what: 'A deposit can be sent again after the first one arrived without the app noticing', run: 'sixth',
    find: 'if (early) throw new Stop', put: 'if (early && !amount) throw new Stop' },
  { id: 'late-check', area: 'App', file: C, what: 'A deposit checked after the network forgot the old balances is asked about for ever', run: 'sixth',
    find: "this page could not compare your balances. Show your numbers to see it before you send another.', false, true)", put: "this page could not compare your balances. Show your numbers to see it before you send another.', true, true)" },
  { id: 'old-block', area: 'App', file: C, what: 'After the network took a block back, the app keeps comparing with it and never confirms the deposit', run: 'sixth',
    find: 'if (!finalized) evidence = undefined', put: '' },
  { id: 'wrong-clock', area: 'App', file: C, what: 'Money is made private on a device whose clock is so wrong that the page cannot read it', run: 'seventh',
    find: '- time) > 43_200)', put: '- time) > 43_200_000)' },
  { id: 'raised-limit', area: 'App', file: C, what: 'A wallet that allowed more than the agreed amount goes unnoticed', run: 'seventh',
    find: 'if (await patient(() => allowance(blockNumber)).catch(() => amount) !== amount)', put: 'if (await patient(() => allowance(blockNumber)).catch(() => amount) < amount)' },
  { id: 'frozen-step', area: 'App', file: T, what: 'An open dashboard keeps saying “nothing to do” after the round has ended', run: 'ninth',
    find: 'turn(old=>step(old?.of===account?old.by:0)===step(by)?old:{of:account,by})', put: 'if(by<0)turn(old=>step(old?.of===account?old.by:0)===step(by)?old:{of:account,by})' },
  { id: 'lost-result', area: 'App', file: T, what: 'Showing the numbers again swaps a finished deposit for an empty form', run: 'ninth',
    find: "USDCMock</strong></div>}\n          <button className=\"unlock\" onClick={()=>visible || numbers==='loading' ? reader.hide() : reveal()}>", put: "USDCMock</strong></div>}\n          <button className=\"unlock\" onClick={()=>{if(visible || numbers==='loading')return reader.hide();live!.clear();reveal()}}>" },
  { id: 'silent-failure', area: 'App', file: T, what: 'After a deposit, the page says nothing when the balance cannot be read', run: 'ninth',
    find: "          {numbers==='error' && <p role=\"alert\">Balance unavailable. Try again.</p>}\n          {locker}\n          {(lowGas(ready.gas)", put: '          {locker}\n          {(lowGas(ready.gas)' },
  { id: 'forgotten-round', area: 'App', file: T, what: 'The reminder of an open withdrawal ends although a round still holds money', run: 'ninth',
    find: 'if(!account.asks.length && !account.owed)for(', put: 'if(!account.owed)for(' },
  { id: 'two-bright-buttons', area: 'App', file: L, what: 'Two filled buttons compete, so the next step is no longer clear', run: 'ninth',
    find: 'primary = due === roundKey(r.id)', put: 'primary = true' },
  { id: 'another-goals-total', area: 'App', file: T, what: '“Deposited” shows the total of another goal than the one that got the money', run: 'tenth',
    find: '    if(at>=0)pick(at)\n', put: '' },
  { id: 'goal-switched-away', area: 'App', file: T, what: 'A deposit that arrives while the saver is on another page changes the goal picked there', run: 'tenth',
    find: "if(!paid || view!=='Deposit' || !sentTo.current)return", put: 'if(!paid || !sentTo.current)return' },
  { id: 'ended-round-promised', area: 'App', file: L, what: 'A withdrawal review keeps promising a round that has already ended', run: 'ninth',
    find: '{stuck ? <p role="status">', put: '{stuck && !review ? <p role="status">' },
  { id: 'lock-sounds-lost', area: 'App', file: L, what: 'Declining a lock right after a deposit reads as if the deposit was never sent', run: 'third',
    find: "after && next.state === 'stopped'", put: "after && next.state === 'working'" },
  { id: 'come-back-early', area: 'App', file: N, what: 'The app names a time to come back that is too early', run: 'unit next-step',
    find: 'Math.ceil(seconds / 60)', put: 'Math.floor(seconds / 60)' },
  { id: 'newest-round-first', area: 'App', file: N, what: 'The newest withdrawal stands above the one that can be collected', run: 'unit next-step',
    find: 'a.round.id < b.round.id ? -1 : a.round.id > b.round.id ? 1 : 0', put: 'a.round.id < b.round.id ? 1 : a.round.id > b.round.id ? -1 : 0' },
  { id: 'slow-clock', area: 'App', file: K, what: 'On a device with a slow clock, money becomes private that the page cannot read', run: 'unit reading-key',
    find: 'Math.min(chain, Math.floor(device / 1000)) - 60', put: 'Math.min(chain, device) - 60' },
  { id: 'any-refusal', area: 'Demo', file: Y, what: 'The demo page calls every failure a refusal by the vault', run: 'unit demo-lock',
    find: "if ((error as { refusal?: unknown }).refusal === TOO_EARLY) return { seen, refused: true }", put: "if (error) return { seen, refused: true }" },
  { id: 'not-closed', area: 'Demo', file: Y, what: 'The demo page calls an amount closed that everybody can read', run: 'unit demo-lock',
    find: 'if (visitor || everybody || ', put: 'if (visitor || ' },
  { id: 'another-lock', area: 'Demo', file: Y, what: 'The demo page shows a lock that is not the one on record', run: 'unit demo-lock',
    find: "      if (amount !== s.amount || until !== s.until) throw new Mismatch('Another lock')\n", put: '' },
  { id: 'blind-trust', area: 'App', file: D, what: 'The app says “Deposited” without checking that both balances changed by the amount', run: 'unit goal-deposit',
    find: 'before.wallet - after.wallet !== amount || after.flexible - before.flexible !== amount ||', put: '' },
  // Proof of a lock
  { id: 'proof-unsealed', area: 'Proof', file: O, what: 'The saver’s whole amount can be passed on as the number, and the reader may open it', run: 'contract lock-proof',
    find: '        if (inputProof.length == 0) revert MissingProof();\n', put: '' },
  { id: 'proof-opens-amount', area: 'Proof', file: O, what: 'The reader of a proof may also open the full amount', run: 'contract lock-proof',
    find: '        FHE.allow(atLeast, reader);\n', put: '        FHE.allow(atLeast, reader);\n        FHE.allow(principal, reader);\n' },
  { id: 'proof-for-all', area: 'Proof', file: O, what: 'Everybody can open the answer of a proof, not only its reader', run: 'contract lock-proof',
    find: '        FHE.allow(enough, reader);\n', put: '        FHE.allow(enough, reader);\n        FHE.makePubliclyDecryptable(enough);\n' },
  { id: 'proof-off-by-one', area: 'Proof', file: O, what: 'A lock that holds exactly the number is said to hold less', run: 'contract lock-proof',
    find: 'FHE.ge(principal, atLeast)', put: 'FHE.gt(principal, atLeast)' },
  { id: 'proof-of-ended-lock', area: 'Proof', file: O, what: 'A lock that has ended can still be proved', run: 'contract lock-proof',
    find: '        if (unlockAt <= block.timestamp) revert NoLock();\n', put: '        if (unlockAt == 0) revert NoLock();\n' },
  { id: 'proof-strange-code', area: 'Proof', file: E, what: 'The page shows an answer that comes from another contract', run: 'unit lock-proof',
    find: " || keccak256(await read('eth_getCode', [target.address, 'latest'])) !== target.runtimeHash", put: " || !await read('eth_getCode', [target.address, 'latest'])" },
  { id: 'proof-too-early', area: 'Proof', file: E, what: 'The page shows an answer that the network could still take back', run: 'unit lock-proof',
    find: "['finalized', false]", put: "['latest', false]" },
  { id: 'proof-old-block', area: 'Proof', file: E, what: 'When the network is slow to confirm, a lock that has ended still looks alive', run: 'unit lock-proof',
    find: 'Math.max(Number(block.timestamp), Number(newest.timestamp))', put: 'Number(block.timestamp)' },
  { id: 'proof-link-late', area: 'Proof', file: C, what: 'The only copy of a link appears after the wait, so closing the page costs it', run: 'eleventh',
    find: "        keep(link, 'waiting')\n        const waiting", put: '        const waiting' },
  { id: 'proof-link-shared', area: 'Proof', file: T, what: 'Another wallet in the same tab sees the links of the one before', run: 'eleventh',
    find: 'proved.filter(row=>row.owner===session.account)', put: 'proved' },
  { id: 'proof-comes-back', area: 'Proof', file: T, what: 'A link comes back after the saver disconnected, for the next person at this device', run: 'eleventh',
    find: '      if(since!==goodbyes.current)return\n', put: '' },
  { id: 'proof-picked', area: 'Proof', file: H, what: 'With two locks, one is picked for the saver', run: 'eleventh',
    find: 'locks.find(p => p.id === chosen)', put: 'locks.find(p => p.id === chosen) ?? locks[0]' },
  { id: 'proof-after-end', area: 'Proof', file: H, what: 'A lock that ended while the answer was on its way is still shown as locked', run: 'eleventh',
    find: ' - Math.max(found.now * 1000, looked)', put: '' },
  { id: 'proof-key-lost', area: 'Proof', file: H, what: 'Jumping to the content with the keyboard takes the proof away', run: 'twelfth',
    find: 'if (readCard(location.hash)) move(location.hash)', put: 'move(location.hash)' },
]

const lf = text => text.replaceAll('\r\n', '\n')
function plant(text, fault) {
  const body = lf(text)
  assert.equal(body.split(fault.find).length, 2, fault.id + ': the line to break was not found exactly once')
  return body.replace(fault.find, () => fault.put)
}

if (import.meta.main) {
  const wanted = process.argv.slice(2)
  for (const id of wanted) assert.ok(faults.some(f => f.id === id), 'Unknown fault: ' + id)
  const chosen = faults.filter(f => !wanted.length || wanted.includes(f.id))
  for (const f of chosen) plant(readFileSync(join(root, f.file), 'utf8'), f)

  const home = mkdtempSync(join(tmpdir(), 'blintra-break-'))
  const links = []
  const skip = /^(node_modules|cache|artifacts|dist|\.git|\.env.*)$/
  function copy(name) {
    const lane = join(home, name)
    mkdirSync(lane)
    for (const part of ['contracts', 'web', 'landing', 'scripts']) {
      cpSync(join(root, part), join(lane, part), { recursive: true, filter: from => !skip.test(basename(from)) })
      const modules = join(root, part, 'node_modules')
      if (!existsSync(modules)) continue
      links.push(join(lane, part, 'node_modules'))
      symlinkSync(modules, links.at(-1), 'junction')
    }
    mkdirSync(join(lane, 'contracts/cache/verify-break'), { recursive: true })
    return lane
  }
  function run(cwd, args, env = {}, limit = 300000) {
    return new Promise(done => {
      const child = spawn(process.execPath, args, { cwd, env: { ...process.env, SEEDS: '1', BLINTRA_RUN: 'verify-break', ...env } })
      let log = '', late = false
      const timer = setTimeout(() => { late = true; child.kill() }, limit)
      child.stdout.on('data', d => { log += d })
      child.stderr.on('data', d => { log += d })
      child.on('close', code => { clearTimeout(timer); done({ code, late, log }) })
    })
  }
  const hardhat = 'node_modules/hardhat/dist/src/cli.js'
  // Names of failing tests, from either runner.
  const failing = log => [...new Set([...lf(log).matchAll(/^\s*(?:\d+\)|✖) (.+?)(?: \(\d[\d.]*m?s\))?:?$/gm)].map(m => m[1]).filter(n => !/^failing tests/.test(n)))]
  // What the first failing test said, without machine paths.
  function message(log, name) {
    const lines = lf(log).split('\n'), at = lines.findLastIndex(l => l.includes(name) && /^\s*(\d+\)|✖)/.test(l))
    return lines.slice(at + 1).map(l => l.trim()).filter(l => l && !/^(at |Call log)/.test(l)).slice(0, 2).join(' ').replace(/\S*[\\/]blintra-break-\S*/g, '').slice(0, 220)
  }
  // The computer's own trouble, such as a browser that did not start, is never a catch. 0xab433ef8 is the local
  // network refusing to read a number because its clock is a moment behind.
  const broken = /0xab433ef8|browserType\.launch|Command failed|ERR_MODULE_NOT_FOUND|SyntaxError|ECONNREFUSED|ENOSPC|heap out of memory/
  async function check(lane, fault) {
    const contracts = join(lane, 'contracts')
    if (fault.run) {
      const types = await run(join(lane, 'web'), ['node_modules/typescript/bin/tsc', '--noEmit'])
      assert.equal(types.code, 0, 'Did not compile: ' + (fault.id ?? 'clean copy') + '\n' + types.log.slice(-2000))
    }
    const unit = fault.run?.startsWith('unit ') && fault.run.slice(5)
    if (unit) return [[unit, await run(join(lane, 'web'), ['--test', 'tests/' + unit + '.test.mjs'])]]
    const built = await run(contracts, [hardhat, 'compile'])
    assert.equal(built.code, 0, 'Did not compile: ' + (fault.id ?? 'clean copy') + '\n' + built.log.slice(-2000))
    // A contract that only one test file is about.
    const own = fault.run?.startsWith('contract ') && fault.run.slice(9)
    if (own) return [[own, await run(contracts, [hardhat, 'test', 'nodejs', '--no-compile', 'test/' + own + '.test.ts'])]]
    if (fault.run) return [[fault.run + ' journey', await run(contracts, [hardhat, 'test', 'nodejs', '--no-compile', '--grep', journey[fault.run], 'test/live-journey.test.ts'])]]
    const results = []
    for (const name of behaviour) {
      const result = await run(contracts, [hardhat, 'test', 'nodejs', '--no-compile', 'test/' + name + '.test.ts'])
      results.push([name, result])
      if (result.code !== 0 && !fault.all) break
    }
    return results
  }
  const rows = []
  async function work(name, list, controls) {
    const lane = copy(name)
    for (const control of controls) for (const [test, r] of await check(lane, control))
      assert.ok(r.code === 0 && !r.late, 'The untouched copy must pass first: ' + test + '\n' + r.log.slice(-2000))
    console.log(name + ': the untouched copy passes')
    for (let fault; (fault = list.shift());) {
      const file = join(lane, fault.file), before = readFileSync(file, 'utf8')
      writeFileSync(file, plant(before, fault))
      let results = await check(lane, fault)
      for (let more = 2; more && broken.test(results.at(-1)[1].log); more--) results = await check(lane, fault)
      // A wait that ran out may only mean a busy computer, so the same test has to fail twice.
      if (fault.run && /Timeout \d+ms/.test(results.at(-1)[1].log)) {
        const again = await check(lane, fault)
        assert.deepEqual(failing(again.at(-1)[1].log), failing(results.at(-1)[1].log), fault.id + ' did not fail the same way twice')
      }
      writeFileSync(file, before)
      const [test, last] = results.at(-1)
      const names = failing(last.log)
      assert.ok(!broken.test(last.log), fault.id + ' stopped for another reason\n' + last.log.slice(-2000))
      // A stop without a named failing test is a broken run, never a catch.
      const caught = last.code !== 0 && !last.late && names.length > 0
      assert.ok(caught || last.code === 0, fault.id + ' ended without a verdict\n' + last.log.slice(-2000))
      rows.push({ id: fault.id, area: fault.area, what: fault.what, file: relative(root, join(root, fault.file)).split(sep).join('/'), caught, by: caught ? names[0] : null, where: caught ? test : null, said: caught ? message(last.log, names[0]) : null })
      console.log((caught ? 'CAUGHT  ' : 'MISSED  ') + fault.id + (caught ? '  by ' + names[0] : ''))
    }
  }
  try {
    const contracts = chosen.filter(f => !f.run), screens = chosen.filter(f => f.run)
    const lanes = []
    if (contracts.length) for (const n of [1, 2].slice(0, contracts.length)) lanes.push(work('contracts-' + n, contracts, [{ all: true }]))
    if (screens.length) lanes.push(work('screens', screens, [...new Set(screens.map(f => f.run))].map(r => ({ run: r }))))
    // Every lane ends before anything is cleared, also when one of them fails.
    for (const lane of lanes) lane.catch(error => console.error('STOPPED  ' + String(error.message).slice(0, 300)))
    for (const result of await Promise.allSettled(lanes)) if (result.status === 'rejected') throw result.reason
    const order = list => list.sort((a, b) => faults.findIndex(f => f.id === a.id) - faults.findIndex(f => f.id === b.id))
    order(rows)
    const missed = rows.filter(r => !r.caught)
    console.log(rows.length - missed.length + ' of ' + rows.length + ' planted faults caught')
    // A run of a few faults renews only their rows.
    const results = join(root, 'contracts/results/planted-faults.json')
    const earlier = wanted.length && existsSync(results) ? JSON.parse(readFileSync(results, 'utf8')).filter(r => !rows.some(n => n.id === r.id)) : []
    writeFileSync(results, JSON.stringify(order([...earlier, ...rows]), null, 2) + '\n')
    process.exitCode = missed.length ? 1 : 0
  } finally {
    // Links to the installed packages go first, so clearing the copies can never reach the real ones.
    for (const link of links) unlinkSync(link)
    assert.ok(links.every(link => !existsSync(link)))
    rmSync(home, { recursive: true, force: true })
  }
}
