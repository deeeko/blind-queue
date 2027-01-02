# Security

**Security-reviewed in-house. Not yet independently audited.** Everything on this page is our own work: our tests, our faults, our fixes. It shows how we looked for problems. It does not replace somebody independent looking too.

Two pages go further: [our own security check](self-check.md), with what we attacked and what we found, and the [package for an outside auditor](for-auditors.md).

Found something? [Report it here](../SECURITY.md).

## What must never happen, and what stops it

| Must never happen | What stops it | Test |
| --- | --- | --- |
| Someone takes money that is not theirs | Every balance belongs to one wallet, and no function can send it to somebody else | [Strangers and the deployer hold no power](../contracts/test/open-vault.test.ts) |
| Someone is paid twice | One request settles once, and a payout is subtracted before the next one | [No double settle, no double withdraw](../contracts/test/attack.test.ts) |
| Someone asks for more than they have | The request is cut to what the goal holds, without saying so | [Cut to what the goal holds](../contracts/test/goal-vault.test.ts) |
| Fast or large savers get a bigger part | Everybody in a round gets the same fraction | [Worked example](../contracts/test/flow.test.ts) |
| A copied encrypted request is sent by somebody else | The proof inside it names the sender and the contract | [Somebody else's request is refused](../contracts/test/attack.test.ts) |
| Locked money pays for somebody's withdrawal | Locked money is kept apart and never counts as cash for a round | [Money from other people's locks](../contracts/test/open-vault.test.ts) |
| A private number becomes readable | Each encrypted number has a list of who may open it, and the test checks every permission the vault gives | [Every permission](../contracts/test/open-vault.test.ts) |
| A round gets stuck and holds money | Anyone can finish it, and after an hour anyone can cancel it | [Closing and cancelling](../contracts/test/open-vault.test.ts) |
| The builder changes the rules | The code cannot be changed, and nobody holds a role in it. We can only pause new deposits, for one day at a time | [No power for the deployer](../contracts/test/open-vault.test.ts) |
| The website talks to a different contract | It compares the code on the blockchain with the [published record](../web/src/deployment.json) before it shows or moves money | [A vault with other code](../contracts/test/live-journey.test.ts) |

## We broke it on purpose

A test that passes proves little if it would also pass on broken code. So we broke Blintra ourselves. [`break-it.mjs`](../scripts/break-it.mjs) copies the project, plants **one** fault in the copy, runs the tests and writes down whether they noticed. Then it does the same with the next fault. It never touches the live vault.

**The first run caught 15 of the 19 faults planted in the contracts.** Four went unnoticed: every request readable by everyone, the hidden total of a round published, a payout that may use locked money when tokens are missing, and deposits that are never counted. The live vault has none of these faults, but our tests would not have warned us. So we wrote three new tests, added faults in the app, and planted everything again. When the app learned to [make money private when it arrives](self-check.md#the-new-step-make-it-private), it got 25 more. The demo page for a real lock added three, and the choice to [lock money already saved](self-check.md#the-new-choice-lock-money-already-saved) added seven. The [calmer screens](self-check.md#the-calmer-screens) added eleven, and [proving a lock](self-check.md#the-new-choice-prove-a-lock) fourteen.

**Now all 92 are caught.** We also threw out one of our own catches. A test had failed because the clock of the local network was a moment behind, not because it noticed the fault. The script now repeats such a run instead of counting it.

| Where | Planted | Caught | For example |
| --- | --- | --- | --- |
| Money | 8 | 8 | Collecting twice, a rounded-up share, a payout that uses locked money |
| Privacy | 4 | 4 | A request or a hidden total that everyone can read |
| Control | 7 | 7 | A lock that opens early, a stranger who pauses deposits, a request sent twice |
| App | 56 | 56 | Showing the exact amount by default, saying "Deposited" without checking, the same deposit sent twice, a lock on the wrong goal |
| Demo | 3 | 3 | Calling a failed answer a refusal, showing a lock that is not ours |
| Proof of a lock | 14 | 14 | Opening the whole amount to the reader, saying yes after the lock has ended |

The [full list](../contracts/results/planted-faults.json) names the exact test that caught each fault. To repeat it, run `node scripts/break-it.mjs`, or add a name to plant only that one, such as `node scripts/break-it.mjs double-pay`.

**What this does not show.** We chose these faults, so they are the ones we could think of. A fault nobody imagined would not be in the list. That is what an independent audit is for.

## Faults we found and fixed

These were real. We found them in our own code, by reviewing it, by testing it and by using the app.

| What was wrong | How it could hurt | What we did |
| --- | --- | --- |
| **The vault compared a new deposit with everybody's hidden total** | Somebody could send test deposits, see which ones bounced and work out the total | A deposit is now checked only against a public limit of 1,000 |
| **Without that check, one huge deposit could fill the vault** | Nobody else could save | The same limit, and at most 1,000,000 deposits. Filling it now costs about 100 test BNB. [Still a limit](../README.md#limits) |
| **The app made the exact amount private just before a deposit** | That step is public, so the hidden deposit could be read from it | It shows a round amount, or the whole balance when that is small, so nobody is [forced to show the exact one](the-maths.md#the-public-amount). The rest stays private in your wallet |
| **Closing the tab during a conversion could lose track of it** | The money stayed safe in the token contract, but the saver could not see how to finish | The app notes the transaction before it waits, and the saver can finish it later in Withdrawals |
| **Nine council wallets had power over the first design** | People would have had to trust a group | We retired it. The live vault has no council |
| **Private numbers stayed on screen after hiding** | A sum worked out from a balance could be read over a shoulder | Hiding now clears every figure that came from a private one |
| **A build could lose the encryption part without an error** | The site would open, and no deposit would work | The build now stops when that part is missing |

Everyday faults, such as a page that froze, are in [Design choices](design.md#problems-we-found-by-using-it).

Later we attacked the finished vault and app. [What that found](self-check.md#what-we-found-and-fixed) has its own list.

The fixes to the vault came before the live version. Its code cannot be changed, so a fault found in it now would need a new vault.

## What we have not tested

- **An attack on the real Zama network.** Our tests run on a local simulator of it. On the live vault, only our own wallet has done the whole journey.
- **Releasing a lock on the public testnet.** Two locks are running there, both ours. Releasing one after its end is tested locally only.
- **Many savers at once on the public testnet.** So far there have been two wallets, both ours.
- **Phones in people's hands.** We tested phone screen sizes, not real devices.
- **Wallets and browsers beyond Chrome.** The full journeys use Chrome and a test wallet.

The known limits of the design itself are in the [README](../README.md#limits).
