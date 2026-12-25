# Blind Queue

Blind Queue is a savings prototype for the moment a pool has less cash than people want to withdraw. Everyone in the same round gets the same fraction of their request before rounding. The reference contract computes that fraction on encrypted amounts.

**[Try the sample site](https://blind-queue.vercel.app) · [Compare withdrawals](https://blind-queue.vercel.app/demo) · [Plan savings](https://blind-queue.vercel.app/savings)**

**Sample data only. Not audited.** No real funds. The website uses temporary sample wallets. Hiding a number on screen does not encrypt it. The separate encryption check ran locally.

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
| Next | Encrypted share calculation on BSC Testnet | Repeat the 700 requested, 300 available example. Check the result against 109/256 and record time and resource use for each run. |
| Pending | Verified queue and wallet journey | Check the deployed code, token, rules and permissions. Then test deposit, request, settlement and actual wallet changes with test tokens, including zero and partial transfers. |
| Pending | Independent review | Test the optional receipt proof separately. Review privacy, contract safety and recovery with an independent reviewer. |

The 25 December local checks passed **31 contract tests, 39 web tests and 2 release checks**. The savings walkthrough covers 320, 360 and 1280 pixel layouts. The mobile welcome layout was checked at eight widths from 320 to 640 pixels. The reference simulation and website use sample data. The encrypted calculation on BSC Testnet remains open.

## Who holds the savings?

### Try the optional planner

Open [Savings locally](http://127.0.0.1:5180/savings) after starting the preview below. Choose **Show my numbers**. Use only made-up values. No wallet is required to compare. Starting a sample wallet discards drafts and requires the existing agreement.

**Try a savings goal.** Choose **Set a savings goal** near the top of Savings. Start a sample wallet, reveal the form and give the goal a sample name. Set a target of 80 test dollars and a monthly amount of 20. Choose **Create goal**, then **Back to savings**. Reveal your numbers and select **Use planned deposit**. This fills the form. Review and confirm the deposit to reach 25%. Three more monthly contributions of 20 would reach the target if nothing else changes.

Each sample wallet has one optional goal. Progress follows available pool savings. Money in a term, amounts requested for withdrawal, payouts waiting for collection and hypothetical earnings do not count. Editing or removing the plan does not transfer money.

| Choice | What happens to sample funds |
| --- | --- |
| Save | A manual deposit moves test dollars to available pool savings. A goal is optional. |
| Lock | A separate term reduces the sample wallet balance. No interest. No early access. |
| Earn | The same sample lock with a hypothetical investment estimate. No lending or earnings. A real investment could lose principal. |

**Try a price drop.** Enter 100 test dollars, 365 days and an assumed annual rate of 5%. The estimate is 105 units. Open **What if the price changes?** At an illustrative $0.95 per unit, the total is $99.75 before fees, or $0.25 below the starting $100. No quote or promised return. The calculator uses simple interest and six decimal places. Test dollars have no market value. The planned test assets are USDCMock and cUSDCMock. No real stablecoin is supported. Read the [risk disclosure](landing/risks.html).

**Try a term.** Start a sample wallet, show numbers again, choose Lock or Earn, enter an amount and review the remaining wallet balance. Earn requires acknowledgement. Locking the entire wallet needs a separate confirmation. Advance the sample term with **Skip to end of term**, then choose **Move to savings**. Only the starting amount enters the pool. Request, settlement and collection still apply. Each wallet can have one separate term. Refreshing clears both wallets.

### What happens after 90 days?

The sample records the original term and checks that 7,776,000 simulated seconds have elapsed. The skip button advances that clock. Moving the amount to savings is a separate choice, followed by the normal withdrawal process. Refreshing clears the simulation.

The reference vault does not enforce a real 90-day savings term. A live lock would need a separate confidential position and a contract rule that checks chain time before releasing it once to its owner’s pool balance. Reaching the deadline should leave the amount confidential. No automatic payout or public decryption is required.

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

The landing comparison rounds its illustrative gross amounts to the nearest cent. The app drops extra decimals. For example, 42.578125 appears as 42.58 on the landing page and 42.57 in the app comparison. Use the six-decimal records for reconciliation.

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

Open [the local preview](http://localhost:5180/). Choose **Plan my savings** or **Open dashboard**. Refresh to clear the sample session. Stop the preview with Ctrl+C.

## Try to break the sample

Open [the dashboard](http://127.0.0.1:5180/app). Select **Connect wallet**, check the agreement, choose **Agree and continue** and then **Use sample wallet**. Use sample data only.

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
| [Cancelled round](http://127.0.0.1:5180/round/1?state=cancelled) | Settlement restores the request with no fee | Check the cancelled-round balance credit. |
| [Declined collection](http://127.0.0.1:5180/withdraw?state=collect-declined) | The amount stays ready | Check that cancellation leaves the amount owed unchanged. |
| [Nothing moved](http://127.0.0.1:5180/withdraw?state=nothing-moved) | The app reports that the payout is still owed | Check wallet and debt changes together before marking collection complete. |
| [Wrong network](http://127.0.0.1:5180/deposit?state=wrong-network) | The deposit screen warns about the network | Check the network guard before allowing an action. |

For a clean restart, open [the dashboard without a scenario](http://127.0.0.1:5180/app). If a check fails, record the screen, sample amount, steps and actual result before resetting. Keep private wallet details out of bug reports.

The default contract tests use an in-memory network and simulated encryption. They require no live wallet. The separate public-parameter diagnostic is outside this test suite. The UI uses React and Vite. The reference implementation uses Zama FHEVM, OpenZeppelin confidential contracts, Hardhat and viem. See the [contract dependencies](contracts-reference/package.json), [web dependencies](web/package.json) and [font license](landing/fonts/OFL.txt).
