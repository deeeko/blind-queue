# Blind Queue

**Plan private savings around your goals. Check what you can set aside before you withdraw.**

**Testnet only. Not audited. Do not send funds.** The current app supports read-only BSC Testnet wallet checks. tBNB covers network fees and USDCMock is a public test token. Neither balance proves a private deposit. Goals are temporary plans. The browser Reserve Check uses local arithmetic on your inputs. Hiding numbers only masks the screen.

| Where | What you can verify |
| --- | --- |
| Local app | Review wallet balances, plan goals and compare a proposed withdrawal with upcoming expenses. No deposit, investment or payout is enabled. |
| Local contracts | Exercise encrypted accounting with the development simulator. No public vault has been verified. |
| [Hosted preview](https://blind-queue.vercel.app) | May show an earlier sample. Its example balances and receipts have no cash value. |

## How separate goals work

In Savings, create your first goal, then choose **+ Add goal**. Use the selector to switch plans. The current browser plans are temporary and hold no funds. Multiple goals can have separate locks in the local contract. A withdrawal round still accepts one source per wallet.

The [goal vault](contracts-reference/contracts/GoalVault.sol) runs only on local chain 31337. Each wallet has unassigned savings and separate flexible goal balances. Moving funds between them changes the allocation once. It cannot increase the wallet’s total claim.

**Example** — Assign 60 of 100 units to rent. Only 40 remain available to the general Reserve Check. Moving the 60 invalidates a previous check against 100. The owner must authorize a fresh check. That result cannot move money.

A wallet may add requests from one source per round. Settlement restores the unallocated amount to that source, including when another round has already begun. A payout goes through the existing collection step. A goal lock releases to that same goal. A standalone term releases to unassigned savings. See the [accounting tests](contracts-reference/test/goal-vault.test.ts).

Goal IDs, addresses, actions and timing can be linked publicly. Never encode names or personal details in an ID. The simulator exercises encrypted operations and access rules. It cannot establish live confidentiality.

## Security review status

**Not audited.** Internal review started on the sample release. Current checks cover release contents, browser privacy controls, accounting, settlement and repeated actions. The calculator accepts hypothetical inputs without account data or transaction authority. These checks do not establish live confidentiality, custody safety or independent assurance.

Before any live use, review the exact deployed code and permissions, key configuration, recovery procedures and end-to-end balance changes. Track findings privately until resolved and retested. An independent reviewer must identify the precise revision and scope of any published assessment.

## Progress timeline

| Date | Milestone | Evidence and limits |
| --- | --- | --- |
| 23 Dec 2026 | Reference queue and simulation | [Solidity contract](contracts-reference/contracts/BlindQueue.sol) and [worked round](contracts-reference/results/worked-example.json) added in `0c81e1a`. Local simulation. |
| 24 Dec 2026 | Landing page and withdrawal illustration | [Landing page](landing/index.html) added in `0ee217c`. Illustrated request through payout in `04e2bba`. |
| 24 Dec 2026 | Sample savings journey | [Dashboard](web/src/Shell.tsx), separate profiles, manual planning and withdrawal walkthrough in `ac220d2`. Sample site published on Vercel. |
| 24 Dec 2026 | Local encryption check | The SDK checked the public key and proof parameters against public testnet records and encrypted one sample amount. No transaction or wallet connection. |
| 24 Dec 2026 | Local accounting comparison | [Contract checks](contracts-reference/test/parity.test.ts) and [browser checks](web/tests/parity.test.mjs) compare the example across layers. Corrected when fees become available and how the sample treats a zero total. |
| 24 Dec 2026 | Local custody rehearsal | [Seven tests](contracts-reference/test/custody.test.ts) cover pooled balances, restricted deposit controls, delayed role changes, reserves, unavailable cash and uncredited transfers. No live custody. |
| 25 Dec 2026 | Crypto savings vault | [Vault tests](contracts-reference/test/vault.test.ts) exercise the separate savings contract, restricted approvals, reserve limits and private reconciliation on a simulated chain. |
| 25 Dec 2026 | Verification workflow | [Local checks](scripts/verify.mjs) and [CI configuration](.github/workflows/verify.yml) use isolated contract measurements and check the website before browser tests. See [workflow runs](https://github.com/deeeko/blind-queue/actions/workflows/verify.yml) for hosted results. |
| 25 Dec 2026 | Optional savings planner and mobile review | [Save, Lock and Earn](web/src/SavingsBoard.tsx) plus [price scenarios and tests](web/tests/options.test.mjs). Sample preview only. No real tokens, investments or accrued earnings. |
| 25 Dec 2026 | Savings accounting recheck | [Sample ledger](web/src/pool.ts) now checks the wallet debit, end of term and pool credit in sequence. [Browser tests](web/tests/options.test.mjs) follow a term through withdrawal and collection and check that concealed history omits term details. |
| 25 Dec 2026 | Goal shortcut and mobile dashboard | [Goal and layout checks](web/tests/goals.test.mjs) cover progress, a manually confirmed contribution and separation of the mobile vault illustration from the description. |
| 25 Dec 2026 | Goal spacing and simulated maturity | [Layout checks](web/tests/goals.test.mjs) cover seven widths from 320 to 1280 pixels. [Lock checks](web/tests/options.test.mjs) cover the second before, at and after a 90-day term. |
| 25 Dec 2026 | [Share calculation rehearsal](contracts-reference/test/benchmark.test.ts) | All ten local simulations returned 109/256 for 700 requested and 300 available. The benchmark uses public sample inputs. The simulator cannot measure live decryption time. |
| 25 Dec 2026 | [Reference accounting checks](contracts-reference/test/random.test.ts) | Seeds 1–20 passed 420 model comparisons in total. An isolated copy that added one extra base unit to each of five deposits failed the first cash comparison. These runs cover the reference queue. |
| 25 Dec 2026 | [Sample term boundaries](web/tests/options.test.mjs) | Both Lock and Earn passed the second before expiry and the exact deadline for every duration from 1 to 365 days. Moving the principal requires a separate action and cannot be repeated. The clock is simulated. |
| 27 Dec 2026 | [Interactive withdrawal comparison](web/src/Demo.tsx) | [Local tests](web/tests/rush.test.mjs) cover all 24 arrival orders, a liquid vault, partial liquidity, zero liquidity and collection. The hosted sample may be an earlier revision. |
| 27 Dec 2026 | [Sample timing and overlapping withdrawals](web/tests/timing.test.mjs) | Countdown, one-round auto-collection, interrupted actions, repeated deposits, overlapping requests, delayed browser recovery and touch gestures. Local only. |
| 27 Dec 2026 | [Testnet infrastructure checks](web/readiness.mjs) | Chain 97 returned seven nonempty runtimes at finalized block [150957921](https://testnet.bscscan.com/block/150957921). No verified Blind Queue address. [Offline browser test](web/tests/sdk-browser.test.mjs) checks runtime startup and refusal when key verification settings are absent. |

## When does a queue help?

The following scenarios describe the historical liquidity simulation. Ordinary savings do not lend deposits. A shortage requires a separate constraint, such as an unsettled loan.

The four fictional savers ask for 700 in total against 1,000 saved.

| Sample pool | Cash now | What happens to Amara’s request for 100? |
| --- | ---: | --- |
| Savings vault | 1,000 | Both rules cover 100 before fees. Round timing still applies. |
| Loan example | 300 | With 700 on loan, changing arrival order moves her first-come payout from 0 to 100. Her proportional allocation stays 42.578125. |
| No cash | 0 | All funds await repayment. Both rules allocate zero. The full 100 returns to her savings balance. |

Open **Who can see Amara’s receipt?** and choose **Amara**. In the loan example, 42.411805 is ready to collect, 0.166320 is the fee and 57.421875 returns to savings. The 1/256 step leaves 1.953125 of the pool’s cash unallocated before fees. An equal percentage does not guarantee immediate access or prioritize emergencies. Encryption addresses a separate problem. A public spreadsheet could produce the same percentage while revealing every request.

Choose **Try the saver journey** with a fresh sample wallet. Review the terms and selected pool, deposit 100, request 100, advance the round and check the receipt. Collection is a separate action. The loan and no-cash exercises fix the first round’s payout budget even if you change your deposit. They simulate a liquidity constraint without originating loans or predicting repayments. The liquid vault counts each deposit as cash. The sample cannot resolve a default or establish solvency.

### Evidence and open questions

The strongest documented fit is a pooled fund that approves only part of a redemption batch. [Centrifuge’s order process](https://docs.centrifuge.io/user/manager/vaults-and-orders/) scales orders proportionally and carries pending orders forward. [ERC-7540](https://eips.ethereum.org/EIPS/eip-7540) specifies proportional partial fulfillment within a shared nonzero request ID. Blind Queue restores the unpaid amount to savings and requires a new request. No standards compliance or integration is claimed.

[Lido’s queue](https://docs.lido.fi/guides/oracle-spec/accounting-oracle/) illustrates a different settlement delay and uses arrival order. [CARE’s savings group manual](https://www.care.org/wp-content/uploads/2026/01/CARE-VSLA-Manual.pdf#page=68) describes stopping new loans before share-out so borrowers can repay. A group that waits for full repayment may have no need for partial withdrawals.

Operator and saver validation is pending. Ask operators to reconstruct a past shortfall without identifying anyone. Record the cutoff, cash actually available, outstanding assets, current allocation rule and treatment of unpaid claims. Ask savers to compare both orders and explain the fee, amount still saved, public information and next action unaided. If withdrawals are always fully funded or partial payouts are prohibited, exclude that use case. Confirm who can certify the cash available before considering an integration.

## Milestones ahead

Next, verify receipt reconciliation and recovery before connecting goal funding to the app. The wider roadmap below includes separate reference experiments.
| 29 Dec 2026 | Personal savings and Reserve Check | Local planning and a separate encrypted snapshot experiment. |
| 29 Dec 2026 | Flexible goal accounting | Local contract only. Source-specific settlement and isolated balances. |
| 29 Dec 2026 | Individual goal locks | Simulated chain time, independent maturities, protected principal and exact release. |
| 29 Dec 2026 | [Goal receipt comparison](web/src/goal-receipt.ts) | Offline checks only. No live transaction reader. |
| 29 Dec 2026 | [Recovery checks](web/src/goal-recovery.ts) | Offline RPC fixtures cover interrupted and conflicting receipts. No automatic resubmission. |
| 29 Dec 2026 | Goal discovery and Activity | Local vault position index, snapshot reader and session-only receipt handling. |

Local recovery verification covered 150 passing checks across two runs. The main runner passed 2 site guards, 8 readiness checks and 53 contract tests before timing out during browser verification. Running the complete web stage separately passed 83 simulation and accounting checks and 4 production checks. The read-only build was restored.

Goal locks passed local verification with 52 contract tests, 72 simulation and web checks, 4 read-only release tests, 8 readiness checks and 2 site guards. Three additional offline goal receipt tests and the web type check passed separately. No public deployment or independent audit.

The pre-lock baseline on 29 December 2026 passed 49 contract tests, 72 simulation and web checks, 4 read-only release tests, 8 offline readiness checks and 2 site guards. No public deployment or independent audit.

On 27 December the local suite passed **54 web tests, 32 simulated contract tests and 2 release checks**, plus the production build and site verification. Six new offline infrastructure tests also passed separately and are included in future verification runs. The additional 18 accounting sequences ran separately on 25 December.

| Milestone | Completion evidence |
| --- | --- |
| 1. Testnet readiness | Confirm eligibility and user needs, restore hosted verification, review test wallets and verify the SDK configuration. |
| 2. Encrypted share calculation on BSC Testnet | On chain 97, repeat the example ten times. Require 109/256 in each run. Record verified code, receipts, computation costs, depth and time to an authorized result. |
| 3. [Confidential savings lock](#what-happens-after-90-days) | Independently verify chain time, private balances, early rejection, a single transfer to savings and recovery after interruption. A short trial and a 90-day observation are different evidence. |
| 4. Vault and wallet | Verify the asset, code, permissions and initial state. Reconcile a confirmed deposit and encrypted request with owner-authorized balance reads. |
| 5. Withdrawal and comparison | Check full, partial, zero and cancelled rounds through collection. Verify actual wallet changes and compare with an ordinary pool using the same example. |
| 6. Accounting and recovery | Extend the 20-sequence accounting check to the vault and lock. Verify reserve controls, limited roles, freeze expiry and service recovery. |
| 6A. [Confidential investment protocol](#confidential-investment-protocol) | Optional research and testnet milestone. Verify the source of returns, confidential positions, loss accounting, informed authorization and redemption. Keep investment execution disabled pending independent review. |
| 7. Independent review | Resolve and retest findings on the reviewed version. Evaluate optional receipt proofs separately. A proof must never be required to withdraw. |
| 8. Live interface and operations | Repeat the testnet journey on a phone and laptop. Check user comprehension, accessibility, failure recovery, monitoring and rollback. |
| 9. Submission | Publish reproducible evidence, known limitations and a repeatable demo after owner review. Verify the submission receipt. |

The published sample at `a1c6f2b` passed **31 contract tests, 39 web tests and 2 release checks** locally. The savings walkthrough covers 320, 360 and 1280 pixel layouts. The mobile welcome layout was checked at eight widths from 320 to 640 pixels. That revision used sample data. The encrypted calculation on BSC Testnet remains open.

## Check infrastructure without a wallet

From the repository root with both locked dependency sets installed, run `node web/readiness.mjs` for the offline configuration report. Run `node --test scripts/readiness.test.mjs web/tests/sdk-browser.test.mjs` for isolated checks with Chrome. No key material is needed.

The optional `node web/readiness.mjs --chain97` contacts the configured public BSC Testnet RPC. The provider can see the request timing and IP address. It reads the chain ID, a finalized block, contract code and public computation limits. It checks the block hash and chain again before reporting. Exit zero means the inspection completed. Read the separate fields for deployment and key configuration before drawing conclusions. Code presence alone cannot establish contract identity, proxy implementation or security.

The 27 December snapshot reported 20,000,000 HCU and 5,000,000 depth per transaction. All ten **local simulations** used 5,273,640 HCU and 3,566,000 depth and returned 109/256. No testnet execution time or live decryption was measured. Refresh limits before an approved rehearsal. Encrypted submission remains disabled.

## Confidential investment protocol

**Planned only.** The dashboard’s Earn calculator works without a wallet. A typed rate is a scenario. It cannot authorize a transaction or create earnings. The sample term returns only its starting units. No investment provider has been approved.

Milestone 6A would test one optional strategy separately from ordinary savings. The savings vault must never lend or invest a member’s funds automatically. A new investment would require a fresh decision using verified, time-stamped terms. Distinguish an indicative rate, current estimated value, realized gains or losses, fees and a confirmed wallet credit.

**Privacy is a release condition.** Verify that amounts, position sizes, personal returns and redemption requests remain confidential across every contract and service. Document visible addresses, timing and any published aggregate. Reject integrations that expose individual values, including through public transfers or a single-person batch. A missing or stale quote must block new investment, while existing claims remain accessible through the reviewed recovery process.

Evidence must cover gains, zero return, losses, delayed or partial redemption, permission changes and duplicate settlement. Keep this feature off if it cannot meet those conditions. Ordinary savings and withdrawal verification can proceed independently.

## Who holds the savings?

### Try the optional planner

Open [Savings locally](http://127.0.0.1:5180/savings) and use fictional amounts. A target, contribution schedule or calculator estimate cannot credit a vault. An annual rate is a hypothetical change over a year. Savings and locks pay no interest.

### What happens after 90 days?

On local chain 31337, a goal can have one active lock for 1 to 365 days. Review its full flexible balance first. If the encrypted balance handle changes before confirmation, review it again. Later deposits and refunds remain flexible. Other goals can have different dates. No interest accrues.

The local savings contract rejects early release. After 7,776,000 seconds of chain time the owner can release the principal once to the original goal or, for a standalone term, to unassigned savings. Release does not transfer tokens to the wallet or publish a decrypted balance. A browser timer cannot unlock a term.

### Pool custody

In the reference design, the token tracks one pooled balance at the queue contract address. The queue records each saver's claim separately. A withdrawal request locks part of that claim. Computing the round reserves tokens. Settlement records what the saver may collect. Only collection transfers a payout to the saver.

**Do not send tokens to the queue address.** A direct transfer can arrive without crediting the saver. The intended deposit uses the token's transfer-and-call operation. A live app must verify the actual change in both balances.

The lending example can send available funds to a fixed test adapter. Both accounting checks can pass even with zero cash available. The separate [local custody rehearsal](contracts-reference/contracts/test/CustodyControls.sol) restricts the operator to pausing and resuming deposits. It requires separate accounts to propose and execute delayed role changes. Authorized changes could restore lending. These test controls have never been activated on a public network.

To run only the custody checks, enter `contracts-reference` after installing the dependencies and run `node node_modules/hardhat/dist/src/cli.js test test/custody.test.ts`. Two tests deliberately reproduce limitations in the reference design.

### Crypto savings pilot

The [savings vault](contracts-reference/contracts/SavingsVault.sol) is a separate local prototype. The fixed [council](contracts-reference/contracts/VaultCouncil.sol) has no lending, token transfer or arbitrary transaction function. No account retains the queue's default administrator role. The original reference pool remains available for liquidity experiments.

| Group | Allowed action | Limits |
| --- | --- | --- |
| Deposits | Pause or resume deposits | Two of three accounts. Collection remains open under the withdrawal rules. |
| Guardian | Submit an encrypted temporary freeze list | Two of three accounts. An active freeze preserves debt and can be renewed. |
| Administration | Replace a council member | Two of three accounts and a delay. Any current member of this group may request its own private accounting check. |

Each group has separate addresses. Reviewers must check that different people actually control them. The proposal and confirmation are separate on-chain transactions. An approval expires, a voter may cancel, and executing an action invalidates competing proposals for that group. Losing two administration signers can prevent recovery. This design is experimental.

The savings variant rejects reused encrypted request handles while accepting fresh requests for the same amount. Collection pays the caller only and uses Zama FHE operations to bound a payout by the amount owed, the reserve and tokens held. A partial collection leaves the unpaid debt intact. The custody check grants the requesting reviewer access to two encrypted answers about exact holdings and liquid coverage. It grants no access to individual balances. The original public health checks remain separate.

### What can be verified on-chain?

There is no reviewed public vault address yet. After an approved testnet release, compare independently reviewed contract code, actor addresses, timers and queue rules using the [read-only verifier](contracts-reference/ops/verify-vault.ts). It checks one finalized BSC Testnet block, checks its hash again and reports the deposit switch and request window. It stops if the review file is missing. Test the verifier against the in-memory chain with `node node_modules/hardhat/dist/src/cli.js test test/vault.test.ts` from `contracts-reference`.

Public events can establish the sequence of votes and actions. A code hash cannot establish the independence of signers or verify the implementation behind a proxy. A receipt does not prove a transfer amount. Only an authorized, isolated balance comparison can establish what arrived. There is no requirement to give a reviewer access to collect.

## Follow one withdrawal

In the [sample round](contracts-reference/results/worked-example.json), four savers request 700 test dollars. The pool has 300 available. Paying the largest request first would give that saver 60% and everyone else 0%. Blind Queue chooses the largest affordable fraction in steps of 1/256. Here that is **109/256**, or 42.578125%, for every request. The comparison is before fees. The ordinary pool is an arithmetic illustration.

Chen starts with 140 and asks for 40. The untouched 100 stays available.

| After settlement | Test dollars |
| --- | ---: |
| Ready to collect | 16.964722 |
| Fee kept by the pool | 0.066528 |
| Returned to savings | 22.968750 |
| **Request accounted for** | **40.000000** |

Chen now has **122.968750** in available savings. Collection is a separate step. A confirmed transaction alone cannot establish what moved. Check the wallet increase against the decrease in the amount owed, with no overlapping changes.

The [sample calculator](web/src/pool.ts) uses integer millionths. The gross allocation rounds down. The fee is 1/256 of gross, rounded down again. Splitting requests across wallets cannot increase the gross share. Per-wallet fee rounding can change the net total by a millionth in the [boundary example](contracts-reference/test/parity.test.ts).

The historical landing comparison rounded its illustrative gross amounts to the nearest cent. The app drops extra decimals. For example, 42.578125 appears as 42.58 on the landing page and 42.57 in the app comparison. Use the six-decimal records for reconciliation.

## What stays private

The reference contract protects specific amounts. A direct transaction can expose the wallet, time and action. A request is irreversible. If the pool cannot pay everything, the unallocated part returns to the savings balance at settlement. A freeze can prevent collection and leave the debt outstanding. Lending can cause losses.

The sample [receipt check](web/src/receipt.ts) checks arithmetic only. It cannot establish who produced a record or whether money arrived. An optional external proof is never required to withdraw.

## Run locally

Tested on Windows with Node.js 24.22.3, npm and Chrome. Install the locked dependencies once. On an existing setup, start with `node scripts/verify.mjs`. This runs the contract simulation, compares its financial results with the example, builds the app, checks the release files and runs the browser suite. Fresh measurements stay in `contracts-reference/cache/verify-*`. Direct Hardhat runs without the script can regenerate the tracked results.

```sh
npm --prefix contracts-reference ci
npm --prefix web ci
node scripts/verify.mjs
npm --prefix web run joined
```

Open [the local preview](http://127.0.0.1:5180/). Review the agreement before connecting. No signature is needed for the read-only checks.

Stop the preview with Ctrl+C.

The default suite runs seeds 1 and 2 and writes the ten local measurements to `share-rehearsal.json` in the reported cache directory. To repeat the additional 18 accounting sequences after that build, run this in a separate PowerShell session from the project root.

```powershell
Set-Location contracts-reference
$env:SEEDS = (3..20) -join ','
$env:BLIND_QUEUE_RUN = node -e "console.log(require('node:path').basename(require('node:fs').mkdtempSync('cache/verify-')))"
node node_modules/hardhat/dist/src/cli.js test --no-compile test/random.test.ts
```

## Where did my 50 go?

**Historical simulation only.** The remaining examples and manual tests apply to the simulation fixtures. The current wallet app cannot submit these transactions.

Start with 100 test dollars, deposit 50 and request 50. **Available savings** is the amount you may ask for. Cash available at close determines how much the pool can allocate. **Ready to collect** is money still owed to your wallet.

| Example | Wallet credit after collection | Returned to savings | Fee |
| --- | ---: | ---: | ---: |
| Savings vault | 49.804688 | 0 | 0.195312 |
| Loan example | 22.956849 | 26.953125 | 0.090026 |
| No cash | 0 | 50 | 0 |

In the loan example, wait until the first round finishes before requesting the 26.953125 again. With no other deposits, round two credits 1.468242 after collection and returns 25.479126. In the no-cash example, requesting the same 50 again still returns all 50 until cash becomes available. Open the round receipt to see the cash at close, then Activity to check actual sample credits.

### Timing and repeated actions

The first sample request starts a five-minute window. Later requests join it without extending it. Calculating a share opens the next round and starts seven minutes of checks on the previous one. The timers illustrate batching and a review interval. They do not set live contract parameters. The skip buttons are a manual demonstration shortcut. After skipping close, select **Calculate the share** to continue.

Leave the tab open and move between screens. The sample replays elapsed deadlines in order when it resumes. Reloading clears everything. By default, confirm collection yourself. **Auto-collect** covers all requests you add to that round in the current sample wallet. An earlier unpaid credit requires manual review of the combined payout. No request is resubmitted, no wallet is signed and no background service runs after closing the tab.

Wait for confirmation between actions. Rapid taps while a transfer is pending cannot create multiple credits. Separate confirmed requests add together up to available savings. Deposits never change an already calculated share. A live service would need independent transaction tracking, duplicate protection across devices, chain confirmations and explicit authority for any automated collection.

## Try to break the sample

These cases run against the isolated simulation build in the verification suite. Use fictional amounts only.

1. Choose **Deposit**, **Show my numbers**, **Use all**, then **Deposit**. Choose **Ask to withdraw** and repeat with **Use all**.
2. Select **Track my request**, **Skip to round close**, **Calculate the share**, **Skip sample wait**, then **Get my result**.
3. Select **Show my numbers** and **Details**. The 100 sample dollars must equal 42.411805 ready + 57.421875 returned + 0.166320 fee.
4. Select **Collect** and confirm. Check Activity. There should be one wallet credit. Reopening the screen must never add another.

Each link below opens a separate local simulation. Loading a new page clears the previous sample session.

| Try this | Expected behavior | If it fails |
| --- | --- | --- |
| Start a term with 80 of the 100 sample dollars. Skip to the end and move it to savings. Open Activity and reveal the amounts. | Wallet to term, Term ended and Term to pool each show the same 80. Only 80 enters savings. The remaining 20 stays in the wallet. | Check the term sequence and wallet debit before allowing a credit. Never add an estimated gain to the ledger. |
| Enter 366 days or a rate outside −100% to 100% | No confirmation | Check day and rate validation in the [planner](web/src/savings-options.ts). |
| Choose the entire wallet, acknowledge, edit and review again | Confirmations reset | Clear acknowledgements whenever the choice changes. |
| Repeat the move after a term ends | Exactly one pool deposit, no wallet payout | Check the maturity flag and consumption of the term in the [sample ledger](web/src/pool.ts). |
| Change the sample price to zero | The estimate loses the starting dollar value. Wallet and pool units stay unchanged. | Keep price estimates out of all balance updates. |
| Open the wallet menu during a pending sample deposit | The action stops without changing the balance | Check the pending timer and activity before retrying. A live transaction would need a separate network check. |
| Enter a blank amount, zero, a negative amount or seven decimal places | No deposit with an invalid value | Check the amount parser and submit-button validation. |
| Switch from sample wallet A to B after setting a goal | Numbers are hidden and A's goal stays private | Check the session reset and discard pending actions from the previous account. |
| Cancelled round | Settlement restores the request with no fee | Check the cancelled-round balance credit. |
| Declined collection | The amount stays ready | Check that cancellation leaves the amount owed unchanged. |
| Nothing moved | The app reports that the payout is still owed | Check wallet and debt changes together before marking collection complete. |
| Wrong network | The deposit screen warns about the network | Check the network guard before allowing an action. |

If a check fails, record the screen, sample amount, steps and actual result before resetting. Keep private wallet details out of bug reports.

The default contract tests use an in-memory network and simulated encryption. They require no live wallet. The separate public-parameter diagnostic is outside this test suite. The UI uses React and Vite. The reference implementation uses Zama FHEVM, OpenZeppelin confidential contracts, Hardhat and viem. See the [contract dependencies](contracts-reference/package.json), [web dependencies](web/package.json) and [font license](landing/fonts/OFL.txt).
