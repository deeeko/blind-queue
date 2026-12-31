# Blintra: agent guide

This file is for the coding agent that works with one of the two builders. The PDF, `Blind-Queue-Blueprint.pdf`, explains the same project to a person. If the two disagree, stop and ask your human.

Written 23 December 2026. Deadline: **15 January 2027, 23:59 UTC**. Our own target: 14 January.

---

## 0. How to work with this file

1. Read sections 1 to 6 before you write code.
2. Find the first stage in the tracker (section 2) that is not `DONE`. Work on that stage only.
3. A stage is `DONE` only when its **Pass when** line is true and you have written the evidence: a command and its result, a file, or a transaction link.
4. After each stage: update the tracker row, tick the stage box in section 7, and tell your human in two sentences what works now and what comes next.
5. Do not start the next curriculum until the checkpoint of the current one is met.
6. If you are blocked for more than 30 minutes, set the row to `BLOCKED`, write the reason, and tell your human.

**Status words:** `TODO`, `DOING`, `BLOCKED`, `DONE`, `DROPPED` (only for SHOULD stages, with a reason).

### Never do this

- Never ask for, type, print or store a private key, recovery phrase or password. The human types keys into the Hardhat keystore.
- Never use mainnet or real money. Chain ID must be **97**, or **31337** for local work.
- Never create accounts, sign in, publish, post or submit for the human. Prepare the text and let them do it.
- Never write "audited", "unbreakable" or "first". None is true.
- Never invent a number. Label each claim: PROVEN, SIMULATED, MEASURED, SOURCED or ASSUMED.
- Never decrypt a value just to make a branch easier.
- Never add a second way for money to leave the queue.
- Never change `J`, `CAP`, the fee or the token version without rerunning all tests and the cost test.

### Ask your human first

- Which builder are you working for, **A** (contracts) or **B** (web app)?
- Do they have the whole `blind-queue` folder? If they have only this file, create the files from the appendix.

---

## 1. The project in short

**Problem.** Savings pools lend out most of their money. In a rush, the pool pays in order of arrival until the cash is gone. Fast and large holders leave, small savers wait.

**Product.** Blintra is a privacy-first savings platform. Its core is a confidential withdrawal queue that applies a common fraction to requests in the same round. Goals and nicknames stay off-chain. Distinguish available savings, requests, returned money, ready payouts, fees and collection. See the local savings design in docs/SAVINGS.md. The sample UI sends no transactions. The reference contract computes on encrypted values.

**Add-on (SHOULD).** A hidden freeze list for stolen accounts that expires and is disclosed afterwards.

**The number we show.** The gap between the best and worst treated request in one round. Ordinary pool: up to 100 points. Blintra: 0 before rounding.

**The honest limit.** Fairness comes from the equal-share rule, not from encryption. Encryption is designed to hide exit sizes and balances. Observers still see which wallets acted and when. In our model hiding helped when one large exit started the panic and hurt when a crowd did. Keep this in the README, the app and the video.

The reference contract has a recorded local test run. The web application, pool comparison and receipt checks use sample data. No deployment, production users or audit.

---

## 2. Progress tracker

Keep this table current. It is the one place both builders look.

**Current priority:** Application UI/UX on labelled sample data. The landing page is implemented separately. Review the sample dashboard, privacy views and receipt arithmetic.
**Last updated:** 24 December 2026

The owner has put the sample UI first. Until it builds and passes the full demo and saver flow checks on phone, laptop and keyboard, this work takes precedence over the stage order in section 0. The dates below are the original schedule, pending review. Resume outstanding stages after the UI checks. Sample screens do not satisfy live milestones. Not audited.

| Stage | Name | Who | When | Level | Status | Evidence |
|---|---|---|---|---|---|---|
| 1.1 | Read and say it back | Both | 23 Dec | MUST | TODO | |
| 1.2 | Ask three real people | Both | 24 Dec | MUST | TODO | |
| 1.3 | Settle eligibility and rules | B | 24 Dec | MUST | TODO | |
| 2.1 | Install the tools | Each builder | 25 Dec | MUST | TODO | |
| 2.2 | Run the reference tests | A | 25 Dec | MUST | DONE | 23 Dec local verification recorded 13 passes in 71 seconds, seeds 1 and 2 only |
| 2.3 | Make test wallets and get test BNB | Each builder, by hand | 25–26 Dec | MUST | TODO | |
| 2.4 | Run the share calculation on BSC testnet | A | 26–28 Dec | MUST | TODO | |
| 3.1 | Deploy the queue | A | 29 Dec | MUST | TODO | |
| 3.2 | Deposit and request | A | 30 Dec | MUST | TODO | |
| 3.3 | Close, compute, settle, withdraw | A | 31 Dec–1 Jan | MUST | TODO | |
| 3.4 | Build the ordinary pool beside it | B | 31 Dec–1 Jan | MUST | TODO | |
| 3.5 | Decide what stays | Both | 2 Jan | MUST | TODO | |
| 4.1 | Money adds up, always | A | 3 Jan | MUST | TODO | |
| 4.2 | Attack it | A | 4 Jan | MUST | TODO | |
| 4.3 | Hidden freeze | A | 5 Jan | SHOULD | TODO | |
| 4.4 | Hand over the keys | B | 6 Jan | SHOULD | TODO | |
| 5.1 | Saver screens | B | 3–6 Jan | MUST | TODO | |
| 5.2 | One-click judge mode | B | 7–8 Jan | MUST | TODO | |
| 5.3 | Put it online | B | 8 Jan | MUST | TODO | |
| 5.4 | Watch strangers use it | Both | 9–10 Jan | MUST | TODO | |
| 6.1 | Write the README and docs | A | 11 Jan | MUST | TODO | |
| 6.2 | Record the video | Both | 12 Jan | MUST | TODO | |
| 6.3 | Publish the thread | B | 13 Jan | MUST | TODO | |
| 6.4 | Submit | Both | 14 Jan | MUST | TODO | |

### Decision log

| Date | Decision | Reason |
|---|---|---|
| 23 Dec | 256 steps, found in nine tries | Cheaper than 20 steps tried one by one |
| 23 Dec | Token library pinned to 0.5.3 | Matches the public test token |
| 23 Dec | A freeze delays a payout, the money stays set aside | Leftover cash would reveal the freeze |

---

## 3. Install these tools (Stage 2.1)

Install every **Required** row. Run the check. Write the versions into the tracker as evidence.

| Tool | Version we used | Need | Windows | macOS | Check | Why |
|---|---|---|---|---|---|---|
| Git | 2.55 | Required | `winget install Git.Git` | `brew install git` | `git --version` | Keeps the history of the code and shares it between you. |
| Node.js | 24.22 (22.23.4 or newer works) | Required | `winget install OpenJS.NodeJS.LTS` | `brew install node@24` | `node --version` | Runs the contract tools and the web app. |
| npm | 11.19 | Required | comes with Node.js | comes with Node.js | `npm --version` | Installs every package below. |
| VS Code | 1.151 | Optional | `winget install Microsoft.VisualStudioCode` | `brew install --cask visual-studio-code` | `code --version` | An editor. |
| GitHub CLI | 2.86 | Optional | `winget install GitHub.cli` | `brew install gh` | `gh --version` | Publishes the code. The person signs in, not the agent. |
| Python | 3.12 or newer | Required for the maths | `winget install Python.Python.3.13` | `brew install python@3.13` | `python --version` | Runs the theorem checks and the simulation. |
| Tectonic | 0.17 | Optional | download from tectonic-typesetting.github.io | `brew install tectonic` | `tectonic --version` | Rebuilds the PDF from its LaTeX source. |

On Linux, use the system package manager for Git and Python, and nodejs.org for Node.

### 3.1 Contract packages

In `contracts-reference/`:

```bash
npm install
npx hardhat compile
npx hardhat test
```

`.npmrc` must contain `legacy-peer-deps=true`. OpenZeppelin's package names an older Zama version than ours. The pair compiles and passes every test.

| Package | Version | Purpose |
|---|---|---|
| `hardhat` | 3.25.0 | Compiles, tests and deploys contracts |
| `@fhevm/hardhat-plugin-v3` | 0.14.2 | Local stand-in for the Zama network, and cost metering |
| `@fhevm/sdk` | 0.14.10 | Encrypts and decrypts inside tests |
| `@fhevm/solidity` | 0.14.9 | Encrypted number types and operations for Solidity |
| `@openzeppelin/confidential-contracts` | 0.5.3 | Confidential token standard, matching the public test token |
| `@openzeppelin/contracts` | 5.6.1 | Roles and re-entry protection |
| `@nomicfoundation/hardhat-toolbox-viem` | 5.0.7 | Test runner, network helpers, keystore, verification |
| `viem` | 2.58.15 | Talks to the blockchain |
| `typescript` | 7.1.2 | Language used by the tests |

### 3.2 Web app packages (Stage 5.1)

Current versions on 23 December 2026. We have **not** built the app with them yet. If one fails, check the Zama docs before you change versions.

```bash
npm create vite@latest web -- --template react-ts
cd web
npm install @zama-fhe/react-sdk@3.10.0 @zama-fhe/sdk@3.10.0 @tanstack/react-query viem@2.58.15 wagmi@3.7.12
npm install -D tailwindcss @tailwindcss/vite @playwright/test
npx playwright install chromium
```

| Package | Version | Purpose |
|---|---|---|
| `vite` | 8.4.5 | Builds and serves the web app |
| `react, react-dom` | 19.3.1 | Screens |
| `@zama-fhe/react-sdk` | 3.10.0 | Encrypt and decrypt from React |
| `@zama-fhe/sdk` | 3.10.0 | Core Zama library. Includes a bscTestnet preset |
| `@tanstack/react-query` | 5.108.9 | Needed by the Zama React package |
| `wagmi` | 3.7.12 | Connects browser wallets |
| `viem` | 2.58.15 | Talks to the blockchain |
| `tailwindcss, @tailwindcss/vite` | 4.3.5 | Styling |
| `@playwright/test` | 1.66.1 | Tests the web app in a real browser |

### 3.3 Python, for the maths and the simulation

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate     macOS or Linux: source .venv/bin/activate
pip install numpy==2.5.5 sympy==1.14.0
cd simulation
python check_theorems.py
python simulate.py
```

| Package | Version | Purpose |
|---|---|---|
| `numpy` | 2.5.5 | Simulation |
| `sympy` | 1.14.0 | Symbolic check |
| `pymupdf` | latest | Turns PDF pages into images for checking (optional) |

### 3.4 Optional helpers for you, the agent

- Zama's own agent skills: https://github.com/zama-ai/skills. Read them before you install them. We have not tested them.
- Zama's contract template: https://github.com/zama-ai/fhevm-hardhat-template

### 3.5 Only the human may do these

- [ ] Create a new browser wallet for tests only, and keep its recovery phrase offline
- [ ] Type the keys: `npx hardhat keystore set BSC_TESTNET_PRIVATE_KEY`
- [ ] Claim test BNB: https://www.bnbchain.org/en/testnet-faucet (0.3 every 24 hours. It may ask for a small real balance, so try early)
- [ ] Sign in to GitHub, HackQuest, X, Discord and the hosting service

---

## 4. Facts and addresses

BSC testnet, chain ID **97**. Explorer: https://testnet.bscscan.com

| What | Address |
|---|---|
| cUSDCMock, confidential token, 6 decimals | `0xbD875FBC6048461f703691793049Da082CeF9e78` |
| USDCMock, plain token, anyone can call `mint(address,uint256)` | `0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc` |
| Confidential token registry | `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43` |
| Zama access list (ACL) | `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36` |
| Zama executor | `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08` |
| Zama input verifier | `0xDd378841F0125656b97818d9d371e1027Df4c424` |
| Zama KMS verifier | `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` |
| Zama cost limits | `0x7bDfa66E82659de3e47C6bc69E97B82f7142441E` |
| Relayer | `https://relayer.testnet.zama.org` |

**cUSDCMock on chain has** (MEASURED 23 Dec): `wrap(address,uint256)`, `unwrap(address,address,bytes32,bytes)`, `setOperator(address,uint48)`, `confidentialTransferAndCall(address,bytes32,bytes,bytes)`, `rate() = 1`. It does **not** have the 0.6.0 functions with a memo.

**Live limits per transaction** (MEASURED): 20,000,000 cost units (HCU), 5,000,000 depth. Block gas limit about 100 million. Gas price 0.1 gwei when read.

**Our measured cost, local network with the stand-in:**

| Action | Cost units | Depth | Gas |
|---|---|---|---|
| Deposit | 2,079,192 | 780,000 | 2,158,801 |
| Request | 705,064 | 381,000 | 893,597 |
| Close | 0 | 0 | 30,431 |
| **Compute** | **5,631,640** | **3,581,000** | **4,831,427** |
| Settle | 1,798,064 | 988,032 | 1,155,250 |
| Withdraw | 1,127,096 | 424,032 | 1,146,496 |
| Withdraw with an active freeze list | 1,526,064 | 589,000 | 1,350,094 |
| Set the freeze list | 0 | 0 | 686,553 |
| Health check | 784,032 | 473,000 | 571,576 |
| Deploy | | | 3,422,692 |

### Documentation to read

- Hackathon: https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon
- Zama Protocol: https://docs.zama.org/protocol
- Zama web library: https://docs.zama.org/protocol/sdk
- OpenZeppelin confidential contracts: https://docs.openzeppelin.com/confidential-contracts

---

## 5. Specification

### 5.1 The calculation

`r_i = min(x_i, b_i)`, `R = sum of r_i`, `C` = free cash, `J = 256`.
`j` = largest `t` in `0..J` with `t*R <= J*C`. Payout `p_i = floor(r_i*j/J)`. Fee = `floor(p_i/256)`.

Zama cannot divide by an encrypted number, so find `j` in binary:

```text
limit = min(C, R) << 8
acc = 0 ; j = 0
for k = 8 down to 0:
    candidate = acc + (R << k)
    fits = candidate <= limit
    acc = select(fits, candidate, acc)
    j   = j + select(fits, 2^k, 0)
j = min(j, 256)
set aside = acc >> 8
```

**Test vector.** `R = 700`, `C = 300` gives `j = 109`. With 6 decimals:

| Saver | Balance | Request | Payout before fee | Fee | Received | Left |
|---|---|---|---|---|---|---|
| Amara | 100000000 | 100000000 | 42578125 | 166320 | 42411805 | 57421875 |
| Ben | 60000000 | 60000000 | 25546875 | 99792 | 25447083 | 34453125 |
| Chen | 140000000 | 40000000 | 17031250 | 66528 | 16964722 | 122968750 |
| Large holder | 500000000 | 500000000 | 212890625 | 831604 | 212059021 | 287109375 |
| Dina | 200000000 | none | | | | 200000000 |

Free cash afterwards: 3117369.

### 5.2 Round states

`Open -> Closed -> Computed (cooling, then payable) -> settled per saver`. Side path: `Closed -> Void`.

| Step | Who | Guard |
|---|---|---|
| `request` | Saver | Open, before `closesAt` |
| `close` | Anyone | After `closesAt` |
| `compute` | Anyone | Closed. Opens the next round |
| `settle(round, saver)` | Anyone | After `payableAt`, or if void. Once |
| `withdraw` | Saver | Something is owed. Frozen savers get an encrypted zero |
| `voidRound` | Anyone | Closed for longer than `stuckAfter` |
| `discloseShare(round)` | Anyone | `payableAt + roundLength` |
| `setFreezeList` | Guardian | Three slots, unused ones hold address 0 |
| `discloseFreezeList` | Anyone | After expiry |
| `proposeLend`, `executeLend` | Operator | Public delay, nobody queueing |
| `setDepositsPaused` | Operator | Never affects exits |

### 5.3 What is hidden, and from whom

| Value | Who can read it |
|---|---|
| Balance, request, payout | That saver. A chosen person after `shareMyBalance` (cannot be taken back for that balance) |
| Total requests, free cash, set aside, lent | Nobody |
| Share `j` | Anyone who took part can work it out. Everyone after `discloseShare` |
| Freeze slots | Everyone after expiry and disclosure |
| Two health answers | Everyone after `checkHealth` |
| Who took part, how many, all times | **Public** |

### 5.4 Rules that must always hold

1. Tokens held = free cash + set aside (plus stray transfers).
2. Free cash + set aside + lent = everything owed to savers + fees and interest.
3. Set aside covers all debts and unsettled payouts.
4. Payout <= request <= balance.
5. Everyone in a round has the same `j`.
6. A freeze only delays a debt. It changes no other ledger.

### 5.5 Coding rules for encrypted values

- Use `FHE.select`. Never `if` or `require` on an encrypted value.
- After each new stored value: `FHE.allowThis(v)`, and `FHE.allow(v, owner)` if the owner may read it.
- Arithmetic wraps silently. Keep `256 * CAP < 2^64`.
- Subtract the amount the token says it **sent**, not the amount you asked for. A failed transfer sends zero.
- An empty handle (all zeros) means zero. Do not try to decrypt it.
- Encrypt for the exact contract and the exact sender. For a deposit that contract is the **token**. For a request it is the **queue**.
- Deposit with `confidentialTransferAndCall`. A plain transfer to the queue is lost in the reference code.

---

## 6. Known gaps

Do not hide these. Put them in the README.

- [ ] A stolen account can only be delayed. Nothing moves the money to the owner's new address.
- [ ] A real loss on loans cannot be shared out. `claimsBacked` counts loans at full value.
- [ ] Tokens sent by plain transfer cannot be returned.
- [ ] Interest stays in the pool as a buffer.
- [ ] Anyone can block lending by filing a zero request.
- [ ] Spies with many wallets can estimate one victim's amount in a small round.
- [ ] No test yet for a hostile token that calls back in.
- [ ] Not audited.

---

## 7. Curriculums and stages

### Curriculum 1: Understand it (23–24 Dec)

**Read:** Parts 1 and 2 of the PDF. **Learn:** What the product is, who it helps, what encryption really adds, and how it answers the brief.

#### Stage 1.1: Read and say it back

- [ ] **Done** | MUST | Both | 23 Dec
- **Goal:** Both builders hold the same picture of the product.
- **Input:** This document, Parts 1 and 2.
- **Steps:**
  1. Read the one-page summary and Part 1.
  2. Close the file and explain the idea aloud to your teammate.
  3. Write down each question you could not answer.
- **Output:** A short list of open questions.
- **Test:** Your teammate scores the explanation against the summary page.
- **Pass when:** The explanation covers the problem, the equal share, what is hidden, and what encryption does not do.

#### Stage 1.2: Ask three real people

- [ ] **Done** | MUST | Both | 24 Dec
- **Goal:** Find out whether the problem is real for anyone.
- **Input:** The story of Amara in Part 1.
- **Steps:**
  1. Pick three people who keep money in savings pools or have been stuck in a frozen platform.
  2. Ask what happened the last time everyone wanted out. Do not pitch first.
  3. Write their exact words, with permission.
- **Output:** Three short notes, kept private unless they agree.
- **Test:** Read the notes together.
- **Pass when:** At least one person describes the problem unprompted. If nobody does, say so in the entry and in the video.

#### Stage 1.3: Settle eligibility and rules

- [ ] **Done** | MUST | B | 24 Dec
- **Goal:** No surprise at submission.
- **Input:** The HackQuest page and the contact address developer@zama.org.
- **Steps:**
  1. Ask about team size, country, and whether earlier code is allowed. The page does not state them.
  2. Register both builders on HackQuest.
- **Output:** A written answer, or a note that none came.
- **Test:** Compare the answer with the checklist in Part 12.
- **Pass when:** Both builders are registered and no rule blocks the entry.

> **Checkpoint 1.** You can explain Blintra to a stranger in one minute, without the word encryption, and then say what encryption adds.

### Curriculum 2: Learn the engine and prove the hard part (25–28 Dec)

**Read:** Parts 3 and 4 of the PDF. **Learn:** How a round works step by step, the mathematics behind the equal share, and a working toolchain.

#### Stage 2.1: Install the tools

- [ ] **Done** | MUST | Each builder | 25 Dec
- **Goal:** Both machines can build and test.
- **Input:** The tool list in this curriculum.
- **Steps:**
  1. Install every tool marked Required.
  2. Run each check command and compare the version.
  3. Install the contract packages.
- **Output:** A list of tool versions for each machine.
- **Test:** npx hardhat compile
- **Pass when:** The compile ends with no error.

#### Stage 2.2: Run the reference tests

- [x] **Done** | MUST | A | 25 Dec
- **Goal:** Know that the starting point works on your machine.
- **Input:** The contracts-reference folder.
- **Steps:**
  1. Run each test file.
  2. Open the results folder and compare it with the measured tables in Part 10.
- **Output:** Your own results files.
- **Test:** npx hardhat test
- **Pass when:** 13 tests pass.

#### Stage 2.3: Make test wallets and get test BNB

- [ ] **Done** | MUST | Each builder, by hand | 25–26 Dec
- **Goal:** Money for transactions on the test network.
- **Input:** A new browser wallet used for nothing else.
- **Steps:**
  1. Create a new wallet. Never reuse one that holds real money.
  2. Claim test BNB from the official faucet, and ask in its Discord if the site refuses you.
  3. Store the deploy key in the Hardhat keystore by typing it yourself.
- **Output:** Two funded test wallets.
- **Test:** Look both addresses up on testnet.bscscan.com.
- **Pass when:** Each wallet shows at least 0.05 tBNB.

#### Stage 2.4: Run the share calculation on BSC testnet

- [ ] **Done** | MUST | A | 26–28 Dec
- **Goal:** Retire the biggest risk first.
- **Input:** ShareBench from the reference contracts, funded wallet A.
- **Steps:**
  1. Add the BSC testnet network to the Hardhat config.
  2. Deploy the test token and ShareBench.
  3. Load R = 700 and C = 300, run the calculation, decrypt the result.
  4. Record gas, cost units and the waiting time until decryption, ten times.
- **Output:** A table of ten live measurements.
- **Test:** The decrypted share, compared with 109.
- **Pass when:** The share is 109 each time and the transaction stays under the live limits of 20,000,000 cost units and 5,000,000 depth.

> **Checkpoint 2.** The share calculation has run on BSC testnet and its real cost is written down.

### Curriculum 3: Run one full round (29 Dec–2 Jan)

**Read:** Part 5 of the PDF. **Learn:** What usually breaks in confidential contracts, and one complete round on the public test network.

#### Stage 3.1: Deploy the queue

- [ ] **Done** | MUST | A | 29 Dec
- **Goal:** The real contract is live on the test network.
- **Input:** Stage 2.4 finished.
- **Steps:**
  1. Deploy BlindQueue against the public cUSDCMock token.
  2. Use short times for the demo pool: 5-minute rounds and 2-minute cooling.
  3. Verify the source on the explorer.
  4. Write every address in the project README.
- **Output:** Verified contract addresses.
- **Test:** Open the contract on the explorer.
- **Pass when:** The source is verified and the first round shows as Open.

#### Stage 3.2: Deposit and request

- [ ] **Done** | MUST | A | 30 Dec
- **Goal:** Encrypted money goes in, an encrypted request is filed.
- **Input:** Test USDC, wrapped into cUSDCMock.
- **Steps:**
  1. Mint test USDC, approve and wrap it.
  2. Send it with confidentialTransferAndCall.
  3. Encrypt a request in a script and send it.
  4. Decrypt your own balance.
- **Output:** Two confirmed transactions for each of three wallets.
- **Test:** Try to decrypt wallet 1 from wallet 2.
- **Pass when:** Your own balance is correct and the other wallet is refused.

#### Stage 3.3: Close, compute, settle, withdraw

- [ ] **Done** | MUST | A | 31 Dec–1 Jan
- **Goal:** One full round.
- **Input:** Three wallets with open requests.
- **Steps:**
  1. Close the round, then compute it.
  2. Wait out the cooling, settle each saver, withdraw.
  3. Compare each payout with the plain calculation.
- **Output:** A list of transaction links for the whole round.
- **Test:** The worked example in Part 3, repeated on testnet.
- **Pass when:** Every payout matches the plain calculation to the last unit.

#### Stage 3.4: Build the ordinary pool beside it

- [ ] **Done** | MUST | B | 31 Dec–1 Jan
- **Goal:** Judges can see the difference.
- **Input:** The same savers and the same cash.
- **Steps:**
  1. Write a small first come, first served pool.
  2. Run the same five requests through it, large holder first.
- **Output:** A second deployed contract.
- **Test:** Compare the two sets of payouts.
- **Pass when:** The ordinary pool pays 300, 0, 0, 0 and Blintra pays everyone the same share.

#### Stage 3.5: Decide what stays

- [ ] **Done** | MUST | Both | 2 Jan
- **Goal:** Protect the date.
- **Input:** The state of stages 3.1 to 3.4.
- **Steps:**
  1. If 3.3 is not finished, drop the freeze list and all of 4.3.
  2. Write the decision down.
- **Output:** One written decision.
- **Test:** Read it back a day later.
- **Pass when:** Both builders agree on the final scope.

> **Checkpoint 3.** A stranger with a block explorer can follow one full round from deposit to payout on BSC testnet.

### Curriculum 4: Make it safe (3–6 Jan)

**Read:** Parts 6, 7 and 8 of the PDF. **Learn:** The attackers, the controls, the library we build on, and what a real theft teaches.

#### Stage 4.1: Money adds up, always

- [ ] **Done** | MUST | A | 3 Jan
- **Goal:** No order of actions can break the accounts.
- **Input:** The random test and the invariant list in Part 6.
- **Steps:**
  1. Add every new feature to the random test.
  2. Run at least 20 seeds.
  3. Change one line on purpose and confirm that a test fails.
- **Output:** A log of 20 runs.
- **Test:** SEEDS=1,2,3 npx hardhat test test/random.test.ts
- **Pass when:** All seeds pass, and the deliberate fault is caught.

#### Stage 4.2: Attack it

- [ ] **Done** | MUST | A | 4 Jan
- **Goal:** Every row of the attack table has a test.
- **Input:** The attack table in Part 6.
- **Steps:**
  1. Write one test for each row without one.
  2. Swap roles and attack your teammate's work.
- **Output:** One test for each attack.
- **Test:** npx hardhat test test/attack.test.ts
- **Pass when:** Every attack fails, or its remaining risk is written down.

#### Stage 4.3: Hidden freeze

- [ ] **Done** | SHOULD | A | 5 Jan
- **Goal:** A stolen account can be held without a public signal.
- **Input:** Guardian wallet, setFreezeList.
- **Steps:**
  1. Send a list of dummies on a fixed schedule.
  2. Freeze a test thief and compare public events with an ordinary update.
  3. Let the list expire and disclose it.
- **Output:** Two list updates that look alike from outside.
- **Test:** Ask your teammate to say which update held the thief.
- **Pass when:** The thief gets zero, pool cash does not move, and your teammate can only guess.

#### Stage 4.4: Hand over the keys

- [ ] **Done** | SHOULD | B | 6 Jan
- **Goal:** No single person controls the pool.
- **Input:** Two signers, a multisig wallet that supports BSC testnet.
- **Steps:**
  1. Give the admin, guardian and operator roles to separate multisig wallets.
  2. Remove the deployer from every role.
- **Output:** A table of roles and addresses.
- **Test:** Try an admin action from the deployer wallet.
- **Pass when:** The deployer is refused.

> **Checkpoint 4.** Every attack in the attack table has a test, and every test passes.

### Curriculum 5: Make it usable (3–10 Jan)

**Read:** Parts 9 and 10 of the PDF. **Learn:** The predicted outcomes, the architecture, and the screens people will touch.

#### Stage 5.1: Saver screens

- [ ] **Done** | MUST | B | 3–6 Jan
- **Goal:** A saver can finish the whole flow.
- **Input:** Contract addresses and the interface from Part 10.
- **Steps:**
  1. Build Home, Deposit, Request, Result and Withdraw.
  2. Give each screen its loading, empty, error and success state.
  3. Show the round in plain words with a countdown.
- **Output:** A local web app.
- **Test:** Complete one round using only the screens.
- **Pass when:** No step needs a script, on a laptop and on a phone.

#### Stage 5.2: One-click judge mode

- [ ] **Done** | MUST | B | 7–8 Jan
- **Goal:** A judge sees the point in 30 seconds.
- **Input:** Prepared demo wallets on testnet only.
- **Steps:**
  1. One button runs the same crisis through both pools.
  2. Show both results side by side.
  3. Add attack buttons: ask for too much, claim twice, peek at another saver.
- **Output:** The judge page.
- **Test:** Time a person who has never seen it.
- **Pass when:** They can say what happened within 60 seconds.

#### Stage 5.3: Put it online

- [ ] **Done** | MUST | B | 8 Jan
- **Goal:** A public link that works.
- **Input:** The finished web app.
- **Steps:**
  1. Deploy the web app to a hosting service.
  2. Open it in a private window, with and without a wallet.
  3. Set up a daily check that the page and the contract answer.
- **Output:** A public address.
- **Test:** Open it on a phone using mobile data.
- **Pass when:** It loads, and a visitor without a wallet still sees the comparison.

#### Stage 5.4: Watch strangers use it

- [ ] **Done** | MUST | Both | 9–10 Jan
- **Goal:** Find what confuses people.
- **Input:** Three to five testers.
- **Steps:**
  1. Give them the link and one sentence. Then stay silent.
  2. Write down where they stop.
  3. Fix the three worst problems.
- **Output:** Notes and three fixes.
- **Test:** Repeat with one new tester.
- **Pass when:** Three testers finish without help.

> **Checkpoint 5.** Three people who have never seen the project finish the demo without help.

### Curriculum 6: Ship it (11–14 Jan)

**Read:** Parts 11 and 12 of the PDF. **Learn:** What stands between this and real money, and how to present the work honestly.

#### Stage 6.1: Write the README and docs

- [ ] **Done** | MUST | A | 11 Jan
- **Goal:** A judge can check every claim.
- **Input:** All results and links.
- **Steps:**
  1. State the problem, the demo link, what is real, what is simulated, what is missing.
  2. Link every claim to a file or a transaction.
- **Output:** The finished README.
- **Test:** Follow it on a clean machine.
- **Pass when:** A stranger gets from clone to passing tests using only the README.

#### Stage 6.2: Record the video

- [ ] **Done** | MUST | Both | 12 Jan
- **Goal:** Three minutes that show the product.
- **Input:** The demo script in Part 12.
- **Steps:**
  1. Rehearse twice with a timer.
  2. Record the live product, not slides.
  3. Watch it once with the sound off.
- **Output:** A video of 3:00 or less.
- **Test:** Show it to someone new and ask what the product does.
- **Pass when:** They answer correctly, and the length is 3:00 or less.

#### Stage 6.3: Publish the thread

- [ ] **Done** | MUST | B | 13 Jan
- **Goal:** Meet the X requirement.
- **Input:** The video and two charts.
- **Steps:**
  1. Write a thread or an article.
  2. State what is simulated and what is measured.
- **Output:** A public post.
- **Test:** Open the link while signed out.
- **Pass when:** The post is visible and links to the demo.

#### Stage 6.4: Submit

- [ ] **Done** | MUST | Both | 14 Jan
- **Goal:** Done a day early.
- **Input:** Every link.
- **Steps:**
  1. Fill in the HackQuest form.
  2. Check the four required links and the testnet addresses in a private window.
  3. Save a copy of the form.
- **Output:** A submitted entry.
- **Test:** Your teammate opens every link.
- **Pass when:** The entry shows as submitted before 15 January 2027, 23:59 UTC.

> **Checkpoint 6.** The entry is submitted on 14 January, one day early, and every link opens in a private window.


---

## 8. Commands

```bash
# all local tests
npx hardhat test
# one file
npx hardhat test test/attack.test.ts
# random test with your own seeds
SEEDS=5,6,7 npx hardhat test test/random.test.ts
# PowerShell: $env:SEEDS='5,6,7'; npx hardhat test test/random.test.ts
```

| Test file | Covers |
|---|---|
| `test/cost.test.ts` | Cost and correctness of the share search |
| `test/flow.test.ts` | Worked example, full payment, interest, deposit cap |
| `test/attack.test.ts` | Five groups of attacks |
| `test/random.test.ts` | Random actions against a plain-number model |
| `test/freeze-cost.test.ts` | Cost of the freeze list and deployment |

**BSC testnet config for Stage 2.4. Not tested yet.** Import `configVariable` from `hardhat/config` and add:

```ts
networks: {
  bscTestnet: {
    type: 'http',
    chainType: 'l1',
    chainId: 97,
    url: configVariable('BSC_TESTNET_RPC_URL'),
    accounts: [configVariable('BSC_TESTNET_PRIVATE_KEY')],
  },
},
```

The human sets both values with `npx hardhat keystore set`. A public address we read from: `https://data-seed-prebsc-1-s1.bnbchain.org:8545`.

**If compute fails on testnet:** set `M = 6` and `J = 64`, and rerun every test. The fee stays at 1/256. If it still fails, tell both builders. The fallback is to publish the total and the share after closing.

---

## 9. Web app notes (builder B)

The sample privacy views separate public activity, a saver's allocation and a proposed reviewer statement. Check receipt arithmetic locally in six-decimal integers. A balanced total alone does not validate the fee. A live Zama input proof concerns encrypted input. It does not certify settlement, inclusion or transfer. Keep FHE essential to calculating the share. An optional Succinct SP1 receipt requires authenticated round evidence, a private proving design and organizer clarification before integration. Never decrypt a total for it or gate payment on it. No proof has been generated in the preview. Not audited.

- React, Vite, `@zama-fhe/react-sdk`. The library exports `ZamaProvider`, `useEncrypt`, `useDecryptValues`, `useDecryptPublicValues`, `useHasPermit`, `useGrantPermit`, `useShield`, `useDelegateDecryption`, and a `bscTestnet` preset in `@zama-fhe/sdk/chains`. Read the docs for exact arguments.
- Ask for the reading permission after a click, never on page load.
- Screens: Home, Deposit, Request, Result, Withdraw, Judge mode, Guardian (only if the freeze stays).
- Each screen needs loading, empty, error and success states, on phone and laptop, with a keyboard, and with words as well as colour.
- **Messages to keep:**
  - Request: "You asked for 100. Being early gives no advantage."
  - Result: "42.41 for you. 57.42 stays yours. You can ask again in the next round."
  - Nothing paid: "There was not enough cash to pay anyone this round. Your full balance is still here."
  - Before a deposit: "Withdrawals may be partial and delayed when the pool is short of cash."
  - Network trouble: "Reading is delayed. Your money is not affected."
- **Judge mode:** no wallet needed. Show a prepared round with links, run a live one with demo wallets on testnet, and show both gaps side by side.
- **Demo wallets:** a key shipped to the browser is public. Use testnet keys only and assume that anyone can empty them.
- **Attack buttons:** ask for a million, claim twice, read another balance, copy a request, skip the cooling. Show the answer from the chain.

---

## 10. What the maths and the model say

| Result | Status |
|---|---|
| Payouts never exceed cash | PROVEN |
| Idle cash is below `R/J + n` units | PROVEN |
| Nobody is paid if `R > 256*C`. Cash builds up and frees it | PROVEN |
| Order inside a round does not matter | PROVEN |
| Extra wallets do not raise a payout | PROVEN |
| Books balance after every action | PROVEN, and matched in 4 random runs (MEASURED) |
| Asking for more raises your payout | PROVEN. A weakness |
| Early rounds can be better than late ones | PROVEN. A weakness |
| Publishing `j` reveals at most 8.01 bits per round | PROVEN |
| A cooling period `D` misses a thief with chance at most `e^(-aD)` | PROVEN, if detection times are exponential |
| Small savers' first payout, main case: 8% first come, 31% equal share | SIMULATED |
| Encryption's extra effect in that main case: none | SIMULATED |
| Large exit starts it, average limit 55%: 89% hidden, 49% public | SIMULATED |
| Crowd starts it, average limit 45%: 35% hidden, 65% public | SIMULATED |

---

## 11. Submission checklist

- [ ] BSC testnet deployment, addresses listed and source verified
- [ ] Live web demo, opened in a private window and on a phone
- [ ] Contract and web app code
- [ ] Documentation: what stays encrypted, who can decrypt it, known gaps
- [ ] Video of 3:00 or less
- [ ] X thread or article
- [ ] HackQuest form: code, website, X post, video
- [ ] Both builders registered

Judging points: use case, confidentiality design, functionality, user experience, mainnet readiness. The page gives no weights.

**README order:** problem, demo link, two-line idea, real / simulated / missing table, how to run, who can decrypt what, addresses, known gaps, licences.

---

## Appendix: reference files

Use these only if you do not have the `blind-queue` folder. The test files are in the folder, not here.

### `contracts-reference/package.json`

```json
{
  "name": "blind-queue-reference",
  "private": true,
  "type": "module",
  "license": "MIT",
  "devDependencies": {
    "@fhevm/hardhat-plugin-v3": "0.14.2",
    "@fhevm/sdk": "0.14.10",
    "@nomicfoundation/hardhat-ignition": "3.1.11",
    "@nomicfoundation/hardhat-ignition-viem": "3.1.6",
    "@nomicfoundation/hardhat-keystore": "3.1.3",
    "@nomicfoundation/hardhat-network-helpers": "3.0.12",
    "@nomicfoundation/hardhat-node-test-runner": "3.1.3",
    "@nomicfoundation/hardhat-toolbox-viem": "5.0.7",
    "@nomicfoundation/hardhat-verify": "3.1.6",
    "@nomicfoundation/hardhat-viem": "3.1.1",
    "@nomicfoundation/hardhat-viem-assertions": "3.1.6",
    "@types/node": "22.20.8",
    "hardhat": "3.25.0",
    "typescript": "7.1.2",
    "viem": "2.58.15"
  },
  "dependencies": {
    "@fhevm/solidity": "0.14.9",
    "@openzeppelin/confidential-contracts": "0.5.3",
    "@openzeppelin/contracts": "5.6.1"
  },
  "scripts": {
    "compile": "hardhat compile",
    "test": "hardhat test"
  }
}
```

### `contracts-reference/hardhat.config.ts`

```ts
import fhevmPlugin from '@fhevm/hardhat-plugin-v3';
import hardhatToolboxViemPlugin from '@nomicfoundation/hardhat-toolbox-viem';
import { defineConfig } from 'hardhat/config';

// Local simulated network only. No keys, no public network: add those yourself when you deploy.
export default defineConfig({
  plugins: [hardhatToolboxViemPlugin, fhevmPlugin],
  solidity: {
    version: '0.8.27',
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun' },
  },
});
```

### `contracts-reference/tsconfig.json`

```json
{ "compilerOptions": { "target": "es2022", "module": "node20", "strict": true, "skipLibCheck": true, "noEmit": true, "verbatimModuleSyntax": true, "types": ["node"] }, "include": ["test", "hardhat.config.ts"] }
```

### `contracts-reference/contracts/BlindQueue.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint16, euint64, eaddress, externalEuint64, externalEaddress} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";

/// @title  Blintra: a confidential, equal-share withdrawal queue (REFERENCE CODE, NOT AUDITED)
/// @notice Savers deposit a confidential token. To leave, they file an encrypted request. When the round
///         closes, the contract compares total requests R with cash C, both encrypted, and gives every
///         request the same fraction j/J. Nothing is decrypted to work out the result.
contract BlindQueue is ZamaMultiChainConfig, AccessControl, ReentrancyGuardTransient, IERC7984Receiver {
    // ------------------------------------------------------------------ constants
    bytes32 public constant GUARDIAN_ROLE = keccak256("GUARDIAN_ROLE"); // freeze list only
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE"); // lending and deposit pause only

    uint8 public constant M = 8; // J = 2^M steps
    uint16 public constant J = 256; // payout grid: j/256
    uint8 public constant FEE_SHIFT = 8; // exit fee = payout / 256 (about 0.39%), kept by the pool
    uint64 public constant CAP = 1e15; // 1 billion tokens at 6 decimals; J*CAP < 2^64, so nothing wraps
    uint256 public constant SLOTS = 3; // freeze slots, unused ones hold address(0)

    IERC7984 public immutable token;
    address public immutable adapter; // the only address the operator can lend to
    uint48 public immutable roundLength;
    uint48 public immutable cooling;
    uint48 public immutable stuckAfter;
    uint48 public immutable freezeTtl;
    uint48 public immutable lendDelay;

    // ------------------------------------------------------------------ rounds
    enum Phase {
        None,
        Open,
        Closed,
        Computed, // cooling until payableAt, payable afterwards, with no expiry
        Void
    }

    struct Round {
        Phase phase;
        uint48 closesAt;
        uint48 closedAt;
        uint48 payableAt;
        uint32 requestCount; // public: how many people asked, never how much
        euint64 total; // R
        euint16 share; // j
    }

    uint256 public currentRound;
    mapping(uint256 => Round) public rounds;
    mapping(uint256 => mapping(address => euint64)) private _requests; // r_i
    mapping(uint256 => mapping(address => bool)) public hasRequest;
    mapping(uint256 => mapping(address => bool)) public settled;

    // ------------------------------------------------------------------ encrypted ledgers
    mapping(address => euint64) internal _balances; // b_i, free balance
    mapping(address => euint64) internal _owed; // computed payouts not yet collected
    euint64 internal _cash; // C, money free to pay the next round
    euint64 internal _escrow; // money already promised to computed rounds
    euint64 internal _lent; // money out in the adapter
    euint64 internal _room; // CAP minus everything savers are owed

    // ------------------------------------------------------------------ freeze list and lending
    struct FreezeList {
        uint48 setAt;
        uint48 expiresAt;
        bool disclosed;
        eaddress[SLOTS] slots;
    }

    FreezeList[] private _freezeLists;

    uint64 public pendingLend;
    uint48 public pendingLendAt;
    bool public depositsPaused;

    event Deposited(address indexed user);
    event Repaid();
    event Requested(uint256 indexed round, address indexed user);
    event RoundOpened(uint256 indexed round, uint48 closesAt);
    event RoundClosed(uint256 indexed round, uint32 requestCount);
    event RoundComputed(uint256 indexed round, uint48 payableAt);
    event RoundVoided(uint256 indexed round);
    event Settled(uint256 indexed round, address indexed user);
    event Withdrawn(address indexed user);
    event FreezeListSet(uint256 indexed index, uint48 expiresAt);
    event FreezeListDisclosed(uint256 indexed index);
    event ShareDisclosed(uint256 indexed round);
    event LendProposed(uint64 amount, uint48 executableAt);
    event LendExecuted(uint64 amount);
    event HealthCheck(ebool tokensHeld, ebool claimsBacked);

    error WrongPhase();
    error TooEarly();
    error NotToken();
    error Paused();
    error NothingToDo();
    error QueueHasPriority();

    constructor(
        IERC7984 token_,
        address adapter_,
        address admin,
        address guardian,
        address operator,
        uint48[5] memory times // roundLength, cooling, stuckAfter, freezeTtl, lendDelay
    ) {
        token = token_;
        adapter = adapter_;
        (roundLength, cooling, stuckAfter, freezeTtl, lendDelay) = (times[0], times[1], times[2], times[3], times[4]);
        _grantRole(DEFAULT_ADMIN_ROLE, admin); // use a timelock in front of a multisig
        _grantRole(GUARDIAN_ROLE, guardian);
        _grantRole(OPERATOR_ROLE, operator);
        _cash = _keep(FHE.asEuint64(0));
        _escrow = _keep(FHE.asEuint64(0));
        _lent = _keep(FHE.asEuint64(0));
        _room = _keep(FHE.asEuint64(CAP));
        _open();
    }

    // ------------------------------------------------------------------ money in
    /// @dev Called by the token after a transfer. Returning an encrypted `false` makes the token send it back.
    function onConfidentialTransferReceived(
        address,
        address from,
        euint64 amount,
        bytes calldata
    ) external nonReentrant returns (ebool ok) {
        if (msg.sender != address(token)) revert NotToken();
        if (from == adapter) {
            // Loan coming back. Anything above what was lent is interest and stays as a buffer.
            _cash = _keep(FHE.add(_cash, amount));
            _lent = _keep(FHE.sub(_lent, FHE.min(_lent, amount)));
            ok = FHE.asEbool(true);
            emit Repaid();
        } else {
            if (depositsPaused) revert Paused();
            ok = FHE.le(amount, _room); // no overflow: _room never exceeds CAP
            euint64 accepted = FHE.select(ok, amount, FHE.asEuint64(0));
            _room = _keep(FHE.sub(_room, accepted));
            _cash = _keep(FHE.add(_cash, accepted));
            _credit(from, accepted);
            emit Deposited(from);
        }
        FHE.allowTransient(ok, msg.sender);
    }

    // ------------------------------------------------------------------ the queue
    /// @notice File a hidden withdrawal request. Asking for more than you hold is cut to what you hold.
    function request(externalEuint64 encryptedAmount, bytes calldata inputProof) external nonReentrant {
        uint256 id = currentRound;
        Round storage rd = rounds[id];
        if (rd.phase != Phase.Open || block.timestamp >= rd.closesAt) revert WrongPhase();

        euint64 asked = FHE.fromExternal(encryptedAmount, inputProof);
        euint64 r = FHE.min(asked, _balances[msg.sender]);
        _balances[msg.sender] = _share(FHE.sub(_balances[msg.sender], r), msg.sender);
        _requests[id][msg.sender] = _share(FHE.add(_requests[id][msg.sender], r), msg.sender);
        rd.total = _keep(FHE.add(rd.total, r));

        if (!hasRequest[id][msg.sender]) {
            hasRequest[id][msg.sender] = true;
            rd.requestCount++;
        }
        emit Requested(id, msg.sender);
    }

    /// @notice Anyone can close a round once its time is up.
    function close() external {
        Round storage rd = rounds[currentRound];
        if (rd.phase != Phase.Open) revert WrongPhase();
        if (block.timestamp < rd.closesAt) revert TooEarly();
        rd.phase = Phase.Closed;
        rd.closedAt = uint48(block.timestamp);
        emit RoundClosed(currentRound, rd.requestCount);
    }

    /// @notice Anyone can compute a closed round. Finds j, sets the money aside, opens the next round.
    function compute() external nonReentrant {
        uint256 id = currentRound;
        Round storage rd = rounds[id];
        if (rd.phase != Phase.Closed) revert WrongPhase();
        rd.phase = Phase.Computed;
        rd.payableAt = uint48(block.timestamp) + cooling;

        if (rd.requestCount > 0) {
            (euint16 j, euint64 jR) = _findShare(rd.total, _cash);
            rd.share = j;
            FHE.allowThis(j);
            euint64 promised = FHE.shr(jR, M); // floor(j*R/J), at least the sum of rounded-down payouts
            _cash = _keep(FHE.sub(_cash, promised));
            _escrow = _keep(FHE.add(_escrow, promised));
        }
        emit RoundComputed(id, rd.payableAt);
        _open();
    }

    /// @dev Largest j in 0..J with j*R <= J*C, by binary long division: 9 steps instead of 256.
    ///      Uses no division by an encrypted number. With R = 0 every payout is 0 and j reads as J.
    function _findShare(euint64 R, euint64 C) internal returns (euint16 j, euint64 acc) {
        euint64 limit = FHE.shl(FHE.min(C, R), M); // J * min(C, R), so j can never pass J when R > 0
        acc = FHE.asEuint64(0);
        j = FHE.asEuint16(0);
        for (uint8 k = M + 1; k > 0; ) {
            unchecked {
                --k;
            }
            euint64 candidate = FHE.add(acc, FHE.shl(R, k));
            ebool fits = FHE.le(candidate, limit);
            acc = FHE.select(fits, candidate, acc);
            j = FHE.add(j, FHE.select(fits, FHE.asEuint16(uint16(1) << k), FHE.asEuint16(0)));
        }
        j = FHE.min(j, J);
    }

    /// @notice Turn one request into a payout and return the unpaid part to the saver's balance.
    ///         Anyone may call it for anyone. It runs once per saver per round.
    function settle(uint256 id, address user) external nonReentrant {
        Round storage rd = rounds[id];
        if (!hasRequest[id][user] || settled[id][user]) revert NothingToDo();
        settled[id][user] = true;
        euint64 r = _requests[id][user];

        if (rd.phase == Phase.Void) {
            _credit(user, r); // the round never happened: everything goes back
        } else {
            if (rd.phase != Phase.Computed) revert WrongPhase();
            if (block.timestamp < rd.payableAt) revert TooEarly();
            euint64 p = FHE.shr(FHE.mul(r, FHE.asEuint64(rd.share)), M); // floor(r*j/J)
            euint64 fee = FHE.shr(p, FEE_SHIFT);
            _credit(user, FHE.sub(r, p));
            _owed[user] = _share(FHE.add(_owed[user], FHE.sub(p, fee)), user);
            _escrow = _keep(FHE.sub(_escrow, fee));
            _cash = _keep(FHE.add(_cash, fee));
            _room = _keep(FHE.add(_room, fee));
        }
        emit Settled(id, user);
    }

    /// @notice Collect everything owed. A frozen saver gets an encrypted zero and the debt stays recorded.
    function withdraw() external nonReentrant {
        euint64 owed = _owed[msg.sender];
        if (!FHE.isInitialized(owed)) revert NothingToDo();
        euint64 pay = FHE.select(_isFrozen(msg.sender), FHE.asEuint64(0), owed);
        FHE.allowTransient(pay, address(token));
        euint64 sent = token.confidentialTransfer(msg.sender, pay); // what really moved, maybe zero
        _owed[msg.sender] = _share(FHE.sub(owed, sent), msg.sender);
        _escrow = _keep(FHE.sub(_escrow, sent));
        _room = _keep(FHE.add(_room, sent));
        emit Withdrawn(msg.sender);
    }

    /// @notice If a closed round cannot be computed in time, anyone can void it so requests can be returned.
    function voidRound() external {
        Round storage rd = rounds[currentRound];
        if (rd.phase != Phase.Closed) revert WrongPhase();
        if (block.timestamp < rd.closedAt + stuckAfter) revert TooEarly();
        rd.phase = Phase.Void;
        emit RoundVoided(currentRound);
        _open();
    }

    // ------------------------------------------------------------------ guardian: hidden, expiring freeze
    /// @notice Replace the whole list. Send it on a fixed schedule with address(0) in unused slots,
    ///         so an update does not show that someone was frozen.
    function setFreezeList(
        externalEaddress[SLOTS] calldata encrypted,
        bytes calldata inputProof
    ) external onlyRole(GUARDIAN_ROLE) {
        FreezeList storage list = _freezeLists.push();
        list.setAt = uint48(block.timestamp);
        list.expiresAt = uint48(block.timestamp) + freezeTtl;
        for (uint256 i; i < SLOTS; ++i) {
            list.slots[i] = FHE.fromExternal(encrypted[i], inputProof);
            FHE.allowThis(list.slots[i]);
        }
        emit FreezeListSet(_freezeLists.length - 1, list.expiresAt);
    }

    /// @notice After a list expires, anyone can make it public. The guardian cannot stop this.
    function discloseFreezeList(uint256 index) external {
        FreezeList storage list = _freezeLists[index];
        if (block.timestamp < list.expiresAt) revert TooEarly();
        if (list.disclosed) revert NothingToDo();
        list.disclosed = true;
        for (uint256 i; i < SLOTS; ++i) FHE.makePubliclyDecryptable(list.slots[i]);
        emit FreezeListDisclosed(index);
    }

    function _isFrozen(address user) internal returns (ebool frozen) {
        uint256 n = _freezeLists.length;
        if (n == 0 || block.timestamp >= _freezeLists[n - 1].expiresAt) return FHE.asEbool(false);
        FreezeList storage list = _freezeLists[n - 1];
        frozen = FHE.eq(list.slots[0], user);
        for (uint256 i = 1; i < SLOTS; ++i) frozen = FHE.or(frozen, FHE.eq(list.slots[i], user));
    }

    // ------------------------------------------------------------------ operator: lending behind the queue
    function proposeLend(uint64 amount) external onlyRole(OPERATOR_ROLE) {
        pendingLend = amount;
        pendingLendAt = uint48(block.timestamp) + lendDelay;
        emit LendProposed(amount, pendingLendAt);
    }

    /// @notice Lending waits for the public delay, and is refused while anybody is queueing.
    function executeLend() external onlyRole(OPERATOR_ROLE) nonReentrant {
        uint64 amount = pendingLend;
        if (amount == 0) revert NothingToDo();
        if (block.timestamp < pendingLendAt) revert TooEarly();
        Round storage rd = rounds[currentRound];
        if (rd.phase != Phase.Open || rd.requestCount != 0) revert QueueHasPriority();
        pendingLend = 0;
        euint64 want = FHE.select(FHE.ge(_cash, amount), FHE.asEuint64(amount), FHE.asEuint64(0));
        FHE.allowTransient(want, address(token));
        euint64 sent = token.confidentialTransfer(adapter, want);
        _cash = _keep(FHE.sub(_cash, sent));
        _lent = _keep(FHE.add(_lent, sent));
        emit LendExecuted(amount);
    }

    /// @notice Stops new deposits. There is no switch that stops people leaving.
    function setDepositsPaused(bool paused) external onlyRole(OPERATOR_ROLE) {
        depositsPaused = paused;
    }

    // ------------------------------------------------------------------ honesty and sharing
    /// @notice Two yes/no answers, made public: does the contract hold the tokens it says it holds,
    ///         and do cash + promised + lent cover everything savers are owed? It cannot show that loans return.
    function checkHealth() external returns (ebool tokensHeld, ebool claimsBacked) {
        euint64 held = FHE.add(_cash, _escrow);
        tokensHeld = FHE.le(held, token.confidentialBalanceOf(address(this)));
        claimsBacked = FHE.le(FHE.sub(FHE.asEuint64(CAP), _room), FHE.add(held, _lent));
        FHE.makePubliclyDecryptable(tokensHeld);
        FHE.makePubliclyDecryptable(claimsBacked);
        emit HealthCheck(tokensHeld, claimsBacked);
    }

    /// @notice One round after a result becomes payable, anyone can publish the share, so that people
    ///         who did not ask to leave also learn that the pool was short.
    function discloseShare(uint256 id) external {
        Round storage rd = rounds[id];
        if (rd.phase != Phase.Computed || rd.requestCount == 0) revert WrongPhase();
        if (block.timestamp < rd.payableAt + roundLength) revert TooEarly();
        FHE.makePubliclyDecryptable(rd.share);
        emit ShareDisclosed(id);
    }

    /// @notice Let one person read your balance as it is now. This snapshot cannot be taken back,
    ///         but it does not cover later balances.
    function shareMyBalance(address viewer) external {
        FHE.allow(_balances[msg.sender], viewer);
    }

    // ------------------------------------------------------------------ reads (these return encrypted handles)
    function balanceOf(address user) external view returns (euint64) {
        return _balances[user];
    }

    function owedTo(address user) external view returns (euint64) {
        return _owed[user];
    }

    function requestOf(uint256 id, address user) external view returns (euint64) {
        return _requests[id][user];
    }

    function freezeList(uint256 index) external view returns (uint48, uint48, bool, eaddress[SLOTS] memory) {
        FreezeList storage list = _freezeLists[index];
        return (list.setAt, list.expiresAt, list.disclosed, list.slots);
    }

    // ------------------------------------------------------------------ helpers
    function _open() private {
        uint256 id = ++currentRound;
        rounds[id].phase = Phase.Open;
        rounds[id].closesAt = uint48(block.timestamp) + roundLength;
        emit RoundOpened(id, rounds[id].closesAt);
    }

    function _credit(address user, euint64 amount) private {
        _balances[user] = _share(FHE.add(_balances[user], amount), user);
    }

    function _keep(euint64 v) internal returns (euint64) {
        FHE.allowThis(v);
        return v;
    }

    function _share(euint64 v, address user) private returns (euint64) {
        FHE.allowThis(v);
        FHE.allow(v, user);
        return v;
    }
}
```

### `contracts-reference/contracts/test/TestToken.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @dev TEST ONLY: anyone can mint.
contract TestToken is ZamaMultiChainConfig, ERC7984 {
    constructor() ERC7984("Test Confidential Dollar", "tcUSD", "") {}

    function mint(address to, uint64 amount) external {
        _mint(to, FHE.asEuint64(amount));
    }
}
```

### `contracts-reference/contracts/test/MockAdapter.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// @dev TEST ONLY: stands in for a lending market. Holds what was lent and pays back on command.
contract MockAdapter is ZamaMultiChainConfig {
    function repay(IERC7984 token, address queue, uint64 amount) external {
        euint64 a = FHE.asEuint64(amount);
        FHE.allowTransient(a, address(token));
        token.confidentialTransferAndCall(queue, a, "");
    }
}
```

### `contracts-reference/contracts/test/QueueHarness.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint16, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {BlindQueue} from "../BlindQueue.sol";

/// @dev TEST ONLY: returns the internal ledger handles, so tests can check that money adds up.
contract QueueHarness is BlindQueue {
    constructor(IERC7984 t, address a, address admin, address g, address o, uint48[5] memory times)
        BlindQueue(t, a, admin, g, o, times)
    {}

    function ledgers() external view returns (euint64, euint64, euint64, euint64) {
        return (_cash, _escrow, _lent, _room);
    }
}

/// @dev TEST ONLY: isolates the cost of finding the share.
contract ShareBench is BlindQueue {
    euint64 private r;
    euint64 private c;
    euint16 public jBit;
    euint64 public jLin;

    constructor(IERC7984 t) BlindQueue(t, address(1), msg.sender, msg.sender, msg.sender, [uint48(1), 1, 1, 1, 1]) {}

    function load(uint64 R, uint64 C) external {
        r = _keep(FHE.asEuint64(R));
        c = _keep(FHE.asEuint64(C));
    }

    function bitwise() external {
        (jBit, ) = _findShare(r, c);
        FHE.allowThis(jBit);
        FHE.allow(jBit, msg.sender);
    }

    /// @dev The first design: test every step t = 1..steps and count how many fit.
    function linear(uint64 steps) external {
        euint64 lim = FHE.mul(c, steps);
        euint64 acc = FHE.asEuint64(0);
        euint64 n = FHE.asEuint64(0);
        for (uint64 t = 1; t <= steps; ++t) {
            acc = FHE.add(acc, r);
            n = FHE.add(n, FHE.select(FHE.le(acc, lim), FHE.asEuint64(1), FHE.asEuint64(0)));
        }
        jLin = _keep(n);
        FHE.allow(n, msg.sender);
    }
}
```

## Informed entry and withdrawal evidence

Follow docs/PROTOCOL.md locally. Explain waiting, partial and zero payments, the fee and later requests before connection. Review the sample flow first. Verify encrypted inputs and collection separately. Optional receipt research is independent of payment.

## Approved privacy priority

Savings is the primary product, confidentiality its defining advantage and fair withdrawals its core innovation. A local draft can combine multiple amounts into one request. Editing does not reserve funds. Covering or leaving the form clears it. Public direct calls still reveal the wallet and block time. Follow the wallet and timing privacy section of the local privacy guide before changing the protocol. No claim of anonymity.
