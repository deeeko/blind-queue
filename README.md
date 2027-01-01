# Blintra

**Plan your savings. Keep goals private.**

**BSC Testnet · Test money · Not audited.** Create a goal, check how much you can set aside and see what a withdrawal would cost. The app shows whether deposits are open. It pays no interest.

### Try Blintra in three steps

1. Open **Savings**, choose a target and set a weekly or monthly contribution. You can start without a wallet.
2. Use **Reserve Check** to see what would remain after bills and an emergency expense. A plan never moves funds.
3. Open the emergency fund example on the landing page. A sample request for 40 leaves 60 in that goal and 400 in a separate goal. The 0.156250 fee leaves 39.843750 ready to collect. Collection and conversion to public tokens are separate actions.

[Open Blintra](https://blintra.vercel.app) · [Dashboard](https://blintra.vercel.app/app) · [Run locally](#run-locally) · [Security limits](#security-review-status) · [Timeline](#progress-timeline)

### What has been verified

**Deposit status.** Deposits of test money are open. The [vault](#the-self-service-vault) is on BSC Testnet at [`0xA00BCF53800594b49BaAa4617DFC53cf8F22e1Ad`](https://testnet.bscscan.com/address/0xA00BCF53800594b49BaAa4617DFC53cf8F22e1Ad), and the app checks its code against the published [record](web/src/deployment.json). The first public [deposit](https://testnet.bscscan.com/tx/0x85db3e695244c838a2db40bf88a099a58c7a0faf3052f3e8cd21271a0723f811) went through the app on 31 December 2026. The first public withdrawal was collected the same evening. No conversion back to public USDCMock has been done on the public network yet. The [deposit controller](web/src/goal-deposit.ts) accepts BSC Testnet and the local chain 31337. It routes already wrapped test funds to a specific goal. The [wrapper rehearsal](contracts-reference/test/wrapper.test.ts) exercises that controller against local contracts. The controller checks the account, network, token, goal, vault and pause state before handing off an encrypted request. Repeated confirmations within the same operation share one transfer. When a hash is available, another check reads the result without sending again.

A receipt alone cannot confirm a deposit. The confidential wallet must decrease and the chosen goal must increase by the same amount, with no change to the locked position. The local test reads the simulator ledger. A browser reload or unknown broadcast still requires separate recovery. The app reads both balances in the blocks before and after the transfer. It says “Deposited” only when they match. Do not transfer tokens directly to a contract address.

Open [On-chain checks](https://blintra.vercel.app/network) and expand **What did the vault rehearsal prove?** No wallet is required. The [local rehearsal](contracts-reference/test/wrapper.test.ts) follows one saver through a closed vault, two approvals, confidential funding, a deposit pause, withdrawal and interrupted conversion. Of 10.000000 sample tokens, 9.960938 reached the saver and 0.039062 remained as the fee. The test rejected a changed payout and a duplicate finalization, then checked both encrypted custody results. This used a local wrapper and simulated decryption.

The [browser check](web/browser-proof.mjs) retrieved public Zama parameters and generated three encrypted sample inputs offline. It checked the network, token, account and input size. No proof was submitted. That check came before the vault. The vault has since accepted encrypted inputs on BSC Testnet and one saver has read their own balance there. No independent reconciliation of payouts has been done.

| Blintra product | What you can verify |
| --- | --- |
| Blintra Savings | Plan multiple goals. With a connected wallet, choose **Savings → Keep plans on this device → Save copy**. After a refresh, reconnect the same wallet and choose **Restore copy** before creating new drafts. |
| Blintra Vault | Encrypted goal balances, term locks and single collection. The app shows whether deposits are open. |
| Blintra Reserve | Check a proposed contribution against bills, a safety buffer and unexpected expenses locally. The encrypted contract is tested separately. |
| Blintra Pay | Planned. No payments service is available. |
| Blintra Business | Planned. No business accounts are available. |

### What a judge can reproduce

Run `node_modules\.bin\hardhat.cmd test nodejs test/wrapper.test.ts` from `contracts-reference` on Windows. The [conversion tests](contracts-reference/test/wrapper.test.ts) run on chain 31337. They use an encrypted input for the unwrap request and a signed public result for finalization. The simulator does not establish live network privacy.

For the [OpenZeppelin wrapper](https://docs.openzeppelin.com/confidential-contracts/api/token) at a one-to-one rate, let H be public tokens held, C the total confidential balances in this fixture, P pending burned amounts awaiting settlement and S direct uncredited surplus. Check **H = C + P + S** in integer base units.

| Operation | Change in H | Change in C | Change in P | Change in S |
| --- | ---: | ---: | ---: | ---: |
| Wrap x | +x | +x | 0 | 0 |
| Request an accepted unwrap x | 0 | −x | +x | 0 |
| Finalize x | −x | 0 | −x | 0 |
| Direct donation x | +x | 0 | 0 | +x |

Every row preserves the equation. Rejected or replayed settlements must leave all four values unchanged. This argument covers these transitions under the stated assumptions. It is not a formal verification of the Solidity implementation. The vault separately checks actual holdings against its ledger and tests whether both cover outstanding claims with zero lending.

**Privacy boundary.** Public wrapping and final payouts disclose amounts. Wallet addresses, transaction timing and fees remain visible. Staying in confidential tokens between conversions limits repeated public disclosures. A public receipt cannot establish a private credit. Never send real funds.

**Encryption beside the page.** All encryption and decryption runs in [background workers](web/src/cipher-worker.ts) on up to four processor cores. On one 4-core Windows laptop with Chrome, a first encryption took about 20 seconds and later ones between 8 and 20, and the page never paused for more than 0.08 seconds. One run on a fully loaded processor was stopped after 60 seconds without finishing. The earlier version took 47.7 and 36.1 seconds and froze the page for 39. These times stop where Zama’s service takes over and leave out the 4.6 MB key download, which came from a local copy. Browsers without cross-origin isolation use one core in the background and take longer. Phones have not been measured.

**Activity.** Every transaction a wallet approves in the app is [listed by name](web/src/activity-history.ts) for that wallet. The list is [stored in the browser](web/src/activity-store.ts) with AES-256-GCM and a non-exportable key, padded so its size does not show the number of steps. It holds no amounts or goal names. It does not move between devices. An earlier step can be added again from its transaction hash. The same limits as below apply.

**Device storage.** Each manual snapshot uses AES-256-GCM with a fresh browser-generated non-exportable key and random IV. The wallet and chain identify the snapshot. The browser holds both the ciphertext and the key. Wallet selection is not cryptographic proof of ownership. Malicious same-origin scripts or access to the browser profile can compromise drafts. A saved copy survives disconnect. Save again after edits or erase the copy separately. Clearing site data loses it. No funds or authorization are restored.

**Read-only operations.** From the repository root, `node scripts/vault-monitor.mjs --once` checks BSC Testnet. Use `--watch` for a foreground check every minute until stopped. Alerts go to standard error. A single check exits 2 while private reconciliation remains unverified. The first observation is a comparison baseline, not an approved runtime. This monitor cannot detect every proxy upgrade or independently decrypt private liabilities. No hosted monitor or external notifications are enabled.

**Testnet only. Not audited. Never send real funds.** Connecting a wallet is read-only. Every deposit or withdrawal step needs its own confirmation. tBNB covers network fees and USDCMock is a public test token. Neither balance proves a private deposit. Goals are drafts with optional encrypted browser backups. The browser Reserve Check uses local arithmetic on your inputs. Hiding numbers only masks the screen.

| Where | What you can verify |
| --- | --- |
| Local app | Review wallet balances, plan goals and compare a proposed contribution with upcoming expenses. No investment is offered. |
| Local contracts | Exercise encrypted accounting with the development simulator. A browser test takes a saver through deposit, withdrawal and conversion. |
| [Hosted app](https://blintra.vercel.app) | Savings goals, encrypted deposits, withdrawal rounds and conversion on BSC Testnet. Not audited. Nothing here has cash value. |

## Savings and returns

Blintra pays no interest on savings or locks. Savings Planner estimates the weekly or monthly contribution needed for a target, or the time needed at a chosen contribution. Entered progress is hypothetical. It cannot invest funds. Withdrawal allocations describe how much of a request can be paid, and collection is a separate step.

## Test tokens for the BSC rehearsal

Use a dedicated test wallet on BNB Smart Chain Testnet (97). [Zama’s event page](https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain) lists the two test contracts. Never send real funds or transfer tokens directly to the vault.

| Token | Source | Role |
| --- | --- | --- |
| tBNB | [BNB Chain faucet](https://www.bnbchain.org/en/testnet-faucet) | Network fees |
| USDCMock | [Public test token](https://testnet.bscscan.com/address/0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc#writeContract) | Wallet funds for testing |
| cUSDCMock | [Confidential wrapper](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78) | Wrap USDCMock at 1:1. Both tokens have six decimals. |

The app can show the public wallet balance. A wrap makes the conversion amount public and reduces that balance. Wrapped funds are not a vault deposit. The Deposit screen uses private tokens first. When they run short it offers to wrap a [round amount](web/src/public-amount.ts), and the saver can choose the exact missing part instead.

### The self-service vault

[`BlintraVault`](contracts-reference/contracts/BlintraVault.sol) is the vault for the hosted app. It has no administrator, council, freeze list, lending or upgrade. Nobody approves a deposit or a withdrawal.

| Rule | Value |
|---|---|
| Who can finish a round or settle a request | Anyone |
| Power of the deploying wallet | Pause new deposits for one day, then wait three days. Withdrawals carry on. |
| Round and check | Five minutes, then one minute |
| Largest single deposit | 1,000 USDCMock |
| Exit fee | 1/256 of the payout. It stays in the vault. |

The deposit limit is public and does not depend on other savers. An earlier version compared each deposit with a hidden total. A stranger could have used refused deposits to work out private amounts, or filled the vault with one huge deposit. [Tests](contracts-reference/test/open-vault.test.ts) now guard against both.

**Known limit.** The vault accepts 1,000,000 deposits in its lifetime, so that its totals can never overflow. Empty deposits count too, because the contract cannot read an amount. Someone could close it to new deposits by paying for all of them, which is about 150 tBNB in fees at the cost of the first public deposit (1,279,026 gas at 0.12 gwei). Repeat deposits may cost less. Withdrawals would carry on. A version for real money needs a different limit.

To deploy it, run `node contracts-reference/ops/deploy/server.mjs` and open the address it prints. Approve one transaction in your own wallet. The tool checks the finalized code against the local build before it writes the deployment record. It never sees a private key.

A [browser test](contracts-reference/test/live-journey.test.ts) drives the published screens against these contracts on a local chain. That test uses the development simulator for encryption. The first public deposit used Zama’s testnet service. So did the first public withdrawal, from request to collection. Converting a payout back to public USDCMock is tested locally and not yet on the public network.

## How separate goals work

In Savings, create your first goal, then choose **+ Add goal**. Use the selector to switch plans. A plan holds no funds until a deposit is confirmed. Multiple goals can have separate locks in the local contract. A withdrawal round still accepts one source per wallet.

The [goal vault](contracts-reference/contracts/GoalVault.sol) runs only on local chain 31337. Each wallet has unassigned savings and separate flexible goal balances. Moving funds between them changes the allocation once. It cannot increase the wallet’s total claim.

**Example** — Assign 60 of 100 units to rent. Only 40 remain available to the general Reserve Check. Moving the 60 invalidates a previous check against 100. The owner must authorize a fresh check. That result cannot move money.

A wallet may add requests from one source per round. Settlement restores the unallocated amount to that source, including when another round has already begun. A payout goes through the existing collection step. A goal lock releases to that same goal. A standalone term releases to unassigned savings. See the [accounting tests](contracts-reference/test/goal-vault.test.ts).

Goal IDs, addresses, actions and timing can be linked publicly. Never encode names or personal details in an ID. The simulator exercises encrypted operations and access rules. It cannot establish live confidentiality.

## Security review status

**Not audited.** Internal review started on the sample release. Current checks cover release contents, browser privacy controls, accounting, settlement and repeated actions. The planner can use a visible goal and has no transaction authority. These checks do not establish live confidentiality, custody safety or independent assurance.

Before any live use, review the exact deployed code and permissions, key configuration, recovery procedures and end-to-end balance changes. Track findings privately until resolved and retested. An independent reviewer must identify the precise revision and scope of any published assessment.

## Progress timeline

| Date | Milestone | Evidence and limits |
| --- | --- | --- |
| 23 Dec 2026 | Reference queue and simulation | [Solidity contract](contracts-reference/contracts/WithdrawalQueue.sol) and [worked round](contracts-reference/results/worked-example.json) added in `0c81e1a`. Local simulation. |
| 24 Dec 2026 | Landing page and withdrawal illustration | [Landing page](landing/index.html) added in `0ee217c`. Illustrated request through payout in `04e2bba`. |
| 24 Dec 2026 | Sample savings journey | [Dashboard](web/src/Shell.tsx), separate profiles, manual planning and withdrawal walkthrough in `ac220d2`. Sample site published on Vercel. |
| 24 Dec 2026 | Local encryption check | The SDK checked the public key and proof parameters against public testnet records and encrypted one sample amount. No transaction or wallet connection. |
| 24 Dec 2026 | Local accounting comparison | [Contract checks](contracts-reference/test/parity.test.ts) and [browser checks](web/tests/parity.test.mjs) compare the example across layers. Corrected when fees become available and how the sample treats a zero total. |
| 24 Dec 2026 | Local custody rehearsal | [Seven tests](contracts-reference/test/custody.test.ts) cover pooled balances, restricted deposit controls, delayed role changes, reserves, unavailable cash and uncredited transfers. No live custody. |
| 25 Dec 2026 | Crypto savings vault | [Vault tests](contracts-reference/test/vault.test.ts) exercise the separate savings contract, restricted approvals, reserve limits and private reconciliation on a simulated chain. |
| 25 Dec 2026 | Verification workflow | [Local checks](scripts/verify.mjs) and [CI configuration](.github/workflows/verify.yml) use isolated contract measurements and check the website before browser tests. See [workflow runs](https://github.com/deeeko/blintra/actions/workflows/verify.yml) for hosted results. |
| 25 Dec 2026 | Optional savings planner and mobile review | [Save, Lock and Earn](web/src/SavingsBoard.tsx) plus [price scenarios and tests](web/tests/options.test.mjs). Sample preview only. No real tokens, investments or accrued earnings. |
| 25 Dec 2026 | Savings accounting recheck | [Sample ledger](web/src/pool.ts) now checks the wallet debit, end of term and pool credit in sequence. [Browser tests](web/tests/options.test.mjs) follow a term through withdrawal and collection and check that concealed history omits term details. |
| 25 Dec 2026 | Goal shortcut and mobile dashboard | [Goal and layout checks](web/tests/goals.test.mjs) cover progress, a manually confirmed contribution and separation of the mobile vault illustration from the description. |
| 25 Dec 2026 | Goal spacing and simulated maturity | [Layout checks](web/tests/goals.test.mjs) cover seven widths from 320 to 1280 pixels. [Lock checks](web/tests/options.test.mjs) cover the second before, at and after a 90-day term. |
| 25 Dec 2026 | [Share calculation rehearsal](contracts-reference/test/benchmark.test.ts) | All ten local simulations returned 109/256 for 700 requested and 300 available. The benchmark uses public sample inputs. The simulator cannot measure live decryption time. |
| 25 Dec 2026 | [Reference accounting checks](contracts-reference/test/random.test.ts) | Seeds 1–20 passed 420 model comparisons in total. An isolated copy that added one extra base unit to each of five deposits failed the first cash comparison. These runs cover the reference queue. |
| 25 Dec 2026 | [Sample term boundaries](web/tests/options.test.mjs) | Both Lock and Earn passed the second before expiry and the exact deadline for every duration from 1 to 365 days. Moving the principal requires a separate action and cannot be repeated. The clock is simulated. |
| 27 Dec 2026 | [Interactive withdrawal comparison](web/src/Demo.tsx) | [Local tests](web/tests/rush.test.mjs) cover all 24 arrival orders, a liquid vault, partial liquidity, zero liquidity and collection. The hosted sample may be an earlier revision. |
| 27 Dec 2026 | [Sample timing and overlapping withdrawals](web/tests/timing.test.mjs) | Countdown, one-round auto-collection, interrupted actions, repeated deposits, overlapping requests, delayed browser recovery and touch gestures. Local only. |
| 27 Dec 2026 | [Testnet infrastructure checks](web/readiness.mjs) | Chain 97 returned seven nonempty runtimes at finalized block [150957921](https://testnet.bscscan.com/block/150957921). No verified Blintra address. [Offline browser test](web/tests/sdk-browser.test.mjs) checks runtime startup and refusal when key verification settings are absent. |
| 30 Dec 2026 | Browser encryption | Three sample inputs, including zero and the largest unsigned 64-bit value, produced 18,794 bytes each using public Zama records. No proof upload or wallet signature. |
| 31 Dec 2026 | Regression review | Local contract tests and offline monitoring cover interrupted reads, duplicate collection and separate goal balances. Live vault verification remains open. |
| 31 Dec 2026 | Vault rehearsal and continuity | [Council tests](contracts-reference/test/vault.test.ts) exercise all nine single-seat replacements. Local only. Retired later that day. |
| 31 Dec 2026 | Self-service vault | [Vault tests](contracts-reference/test/open-vault.test.ts), [deployment checks](contracts-reference/test/deploy-page.test.ts) and a [browser journey](contracts-reference/test/live-journey.test.ts) pass locally. |
| 31 Dec 2026 | Vault on BSC Testnet | [Created](https://testnet.bscscan.com/tx/0x6f05ffb665bc52a1a8b7d926c31fd3a4b7ce23154f398c113edac4e5c949c0cb) in block 151762161. The code on the network matches the local build. Not audited. |
| 31 Dec 2026 | First public deposit | An encrypted [deposit](https://testnet.bscscan.com/tx/0x85db3e695244c838a2db40bf88a099a58c7a0faf3052f3e8cd21271a0723f811) from the app reached the vault in block 151765150, 11 seconds after the first wallet step was recorded. The fee was about 0.00015 tBNB. The amount is encrypted in the vault. One wallet. |
| 31 Dec 2026 | First public withdrawal | The same wallet [asked](https://testnet.bscscan.com/tx/0x8dae444505c41422592f9af0290b2d4dad1c9c0eaa9566a53ad5c8d563eac06d), the round was [finished](https://testnet.bscscan.com/tx/0x70bc47cf29111e4c72515cde86e112c44f6062f58b4807b589d7d3569ed17e1e) after five minutes, and the payout was [collected](https://testnet.bscscan.com/tx/0xab943274011b923e2d1b3ba8335da7e5dc1f06594693694691e56b7b0be88e11) 71 seconds later. The payout is still encrypted. One wallet, so this shows no shared round. |

<details>
<summary>Historical liquidity research and simulated loans</summary>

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

The strongest documented fit is a pooled fund that approves only part of a redemption batch. [Centrifuge’s order process](https://docs.centrifuge.io/user/manager/vaults-and-orders/) scales orders proportionally and carries pending orders forward. [ERC-7540](https://eips.ethereum.org/EIPS/eip-7540) specifies proportional partial fulfillment within a shared nonzero request ID. Blintra restores the unpaid amount to savings and requires a new request. No standards compliance or integration is claimed.

[Lido’s queue](https://docs.lido.fi/guides/oracle-spec/accounting-oracle/) illustrates a different settlement delay and uses arrival order. [CARE’s savings group manual](https://www.care.org/wp-content/uploads/2026/01/CARE-VSLA-Manual.pdf#page=68) describes stopping new loans before share-out so borrowers can repay. A group that waits for full repayment may have no need for partial withdrawals.

Operator and saver validation is pending. Ask operators to reconstruct a past shortfall without identifying anyone. Record the cutoff, cash actually available, outstanding assets, current allocation rule and treatment of unpaid claims. Ask savers to compare both orders and explain the fee, amount still saved, public information and next action unaided. If withdrawals are always fully funded or partial payouts are prohibited, exclude that use case. Confirm who can certify the cash available before considering an integration.

</details>

## Milestones ahead

Next, verify receipt reconciliation and recovery before connecting goal funding to the app. The wider roadmap below includes separate reference experiments.
| 29 Dec 2026 | Personal savings and Reserve Check | Local planning and a separate encrypted snapshot experiment. |
| 29 Dec 2026 | Flexible goal accounting | Local contract only. Source-specific settlement and isolated balances. |
| 29 Dec 2026 | Individual goal locks | Simulated chain time, independent maturities, protected principal and exact release. |
| 29 Dec 2026 | Goal discovery and Activity | Local vault position index, snapshot reader and session-only receipt handling. |
| 30 Dec 2026 | Testnet currency and vault rehearsal | Verified the USDCMock and cUSDCMock pair at [block 151429253](https://testnet.bscscan.com/block/151429253). The goal vault rehearsal is local only. No live vault address or transfers. |

<details>
<summary>Earlier verification runs</summary>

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

</details>

## Check infrastructure without a wallet

From the repository root with both locked dependency sets installed, run `node web/readiness.mjs` for the offline configuration report. Run `node --test scripts/readiness.test.mjs web/tests/sdk-browser.test.mjs` for isolated checks with Chrome. No key material is needed.

The optional `node web/readiness.mjs --chain97` contacts the configured public BSC Testnet RPC. The provider can see the request timing and IP address. It reads the chain ID, a finalized block, contract code and public computation limits. It checks the block hash and chain again before reporting. Exit zero means the inspection completed. Read the separate fields for deployment and key configuration before drawing conclusions. Code presence alone cannot establish contract identity, proxy implementation or security.

The 27 December snapshot reported 20,000,000 HCU and 5,000,000 depth per transaction. All ten **local simulations** used 5,273,640 HCU and 3,566,000 depth and returned 109/256. No testnet execution time or live decryption was measured. Refresh limits before an approved rehearsal. Encrypted submission remains disabled.

## Confidential investment protocol

**Planned only.** Savings Planner works without a wallet. No investment provider has been approved.

Milestone 6A would test one optional strategy separately from ordinary savings. The savings vault must never lend or invest a member’s funds automatically. A new investment would require a fresh decision using verified, time-stamped terms. Distinguish an indicative rate, current estimated value, realized gains or losses, fees and a confirmed wallet credit.

**Privacy is a release condition.** Verify that amounts, position sizes, personal returns and redemption requests remain confidential across every contract and service. Document visible addresses, timing and any published aggregate. Reject integrations that expose individual values, including through public transfers or a single-person batch. A missing or stale quote must block new investment, while existing claims remain accessible through the reviewed recovery process.

Evidence must cover gains, zero return, losses, delayed or partial redemption, permission changes and duplicate settlement. Keep this feature off if it cannot meet those conditions. Ordinary savings and withdrawal verification can proceed independently.

## Who holds the savings?

### Try the optional planner

Open [Savings locally](http://127.0.0.1:5180/savings) and use fictional amounts. A target, contribution schedule or planner estimate cannot credit a vault. Savings and locks pay no interest.

### What happens after 90 days?

On local chain 31337, a goal can have one active lock for 1 to 365 days. Review its full flexible balance first. If the encrypted balance handle changes before confirmation, review it again. Later deposits and refunds remain flexible. Other goals can have different dates. No interest accrues.

The local savings contract rejects early release. After 7,776,000 seconds of chain time the owner can release the principal once to the original goal or, for a standalone term, to unassigned savings. Release does not transfer tokens to the wallet or publish a decrypted balance. A browser timer cannot unlock a term.

### Pool custody

In the reference design, the token tracks one pooled balance at the queue contract address. The queue records each saver's claim separately. A withdrawal request locks part of that claim. Computing the round reserves tokens. Settlement records what the saver may collect. Only collection transfers a payout to the saver.

**Do not send tokens to the queue address.** A direct transfer can arrive without crediting the saver. The intended deposit uses the token's transfer-and-call operation. A live app must verify the actual change in both balances.

The lending example can send available funds to a fixed test adapter. Both accounting checks can pass even with zero cash available. The separate [local custody rehearsal](contracts-reference/contracts/test/CustodyControls.sol) restricts the operator to pausing and resuming deposits. It requires separate accounts to propose and execute delayed role changes. Authorized changes could restore lending. These test controls have never been activated on a public network.

To run only the custody checks, enter `contracts-reference` after installing the dependencies and run `node node_modules/hardhat/dist/src/cli.js test test/custody.test.ts`. Two tests deliberately reproduce limitations in the reference design.

### Retired council design

The [savings vault](contracts-reference/contracts/SavingsVault.sol) is an earlier local prototype. It was replaced by the [self-service vault](#the-self-service-vault), and its contracts now refuse every public network. They remain only because their tests also cover the shared accounting. The fixed [council](contracts-reference/contracts/VaultCouncil.sol) has no lending, token transfer or arbitrary transaction function. No account retains the queue's default administrator role. The original reference pool remains available for liquidity experiments.

| Group | Allowed action | Limits |
| --- | --- | --- |
| Deposits | Pause or resume deposits | Two of three accounts. Collection remains open under the withdrawal rules. |
| Guardian | Submit an encrypted temporary freeze list | Two of three accounts. An active freeze preserves debt and can be renewed. |
| Administration | Replace a council member | Two of three accounts and a delay. Any current member of this group may request its own private accounting check. |

Each group has separate addresses. Reviewers must check that different people actually control them. The proposal and confirmation are separate on-chain transactions. An approval expires, a voter may cancel, and executing an action invalidates competing proposals for that group. Losing two administration signers can prevent recovery. This design is experimental.

The savings variant rejects reused encrypted request handles while accepting fresh requests for the same amount. Collection pays the caller only and uses Zama FHE operations to bound a payout by the amount owed, the reserve and tokens held. A partial collection leaves the unpaid debt intact. The custody check grants the requesting reviewer access to two encrypted answers about exact holdings and liquid coverage. It grants no access to individual balances. The original public health checks remain separate.

### What can be verified on-chain?

The vault is at [`0xA00BCF53800594b49BaAa4617DFC53cf8F22e1Ad`](https://testnet.bscscan.com/address/0xA00BCF53800594b49BaAa4617DFC53cf8F22e1Ad). Its code hash is `0xc37fe542082c77ffabdc171c64492695b241aa5a8ad36b37da3c6f2a6c3550c5`. The [deploy tool](contracts-reference/ops/deploy/verify.mjs) compares the finalized code with the local build before it writes the [record](web/src/deployment.json). Names and comments in the source changed after the deployment, which alters only the compiler's 32-byte record of the source text. After compiling, `node contracts-reference/ops/deploy/match.mjs` checks that every instruction on the network is still the one in this repository. The app checks the same code hash before it trusts any number or button.

A code hash cannot verify the implementation behind a proxy, such as the token contracts. A receipt does not prove a transfer amount. Only an authorized, isolated balance comparison can establish what arrived. There is no requirement to give a reviewer access to collect.

## Follow one withdrawal

In the [sample round](contracts-reference/results/worked-example.json), four savers request 700 test dollars. The pool has 300 available. Paying the largest request first would give that saver 60% and everyone else 0%. Blintra chooses the largest affordable fraction in steps of 1/256. Here that is **109/256**, or 42.578125%, for every request. The comparison is before fees. The ordinary pool is an arithmetic illustration.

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
$env:BLINTRA_RUN = node -e "console.log(require('node:path').basename(require('node:fs').mkdtempSync('cache/verify-')))"
node node_modules/hardhat/dist/src/cli.js test --no-compile test/random.test.ts
```

<details>
<summary>Historical simulation and troubleshooting</summary>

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

</details>

### Emergency savings walkthrough

Reserve Check estimates a buffer. It does not create a funded goal. The local contract test named "emergency goal" wraps 500 sample units, sets aside 100 in a separate flexible goal and requests 40 from it. The other goal keeps 400. Settlement alone does not credit the wallet. Collection credits 39.843750 confidential units after a 0.156250 fee. Optional finalization converts them to public units. The emergency goal retains 60. Locked principal requires maturity and release. No emergency override exists.

### Private plan transfer and onboarding

Open Savings, create a goal and choose the emergency preset for flexible access. A withdrawal still requires settlement. The public walkthrough uses a sample emergency fund of 100, a request of 40 and a separate goal of 400. The savings vault cannot lend. Liquidity shortfalls are technical stress tests only.

The dashboard checklist counts a verified connected wallet, a successful public balance read and a draft goal independently. Funding and private balance verification count only after the app reads them from a verified vault. No sample receipt counts.

For optional portable protection, connect a wallet and open Savings ? Keep plans on this device ? Move plans to another device. Export with a new passkey. Use the file on the same site with the same wallet and compatible synced passkey, before creating any new plans. No server receives the file. A passkey created on localhost cannot restore on a different domain. The passkey protects the exported copy only. Avoid saving a separate device-only copy on a shared browser.

The portable file uses WebAuthn PRF and AES-GCM with an account and chain context. A connected address is not proof of wallet ownership. A compromised site can still access plaintext when opened. Losing the passkey or file may prevent recovery. The optional export never moves funds.
