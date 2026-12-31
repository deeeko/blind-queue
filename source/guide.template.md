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

**Current priority:** Owner review of the sample dashboard, privacy views and receipt arithmetic. Live work remains paused.
**Last updated:** 24 December 2026

{{TRACKER}}

### Decision log

| Date | Decision | Reason |
|---|---|---|
| 23 Dec | 256 steps, found in nine tries | Cheaper than 20 steps tried one by one |
| 23 Dec | Token library pinned to 0.5.3 | Matches the public test token |
| 23 Dec | A freeze delays a payout, the money stays set aside | Leftover cash would reveal the freeze |

---

## 3. Install these tools (Stage 2.1)

Install every **Required** row. Run the check. Write the versions into the tracker as evidence.

{{TOOLS}}

On Linux, use the system package manager for Git and Python, and nodejs.org for Node.

### 3.1 Contract packages

In `contracts-reference/`:

```bash
npm install
npx hardhat compile
npx hardhat test
```

`.npmrc` must contain `legacy-peer-deps=true`. OpenZeppelin's package names an older Zama version than ours. The pair compiles and passes every test.

{{PK1}}

### 3.2 Web app packages (Stage 5.1)

Current versions on 23 December 2026. We have **not** built the app with them yet. If one fails, check the Zama docs before you change versions.

```bash
npm create vite@latest web -- --template react-ts
cd web
npm install @zama-fhe/react-sdk@3.10.0 @zama-fhe/sdk@3.10.0 @tanstack/react-query viem@2.58.15 wagmi@3.7.12
npm install -D tailwindcss @tailwindcss/vite @playwright/test
npx playwright install chromium
```

{{PK2}}

### 3.3 Python, for the maths and the simulation

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate     macOS or Linux: source .venv/bin/activate
pip install numpy==2.5.5 sympy==1.14.0
cd simulation
python check_theorems.py
python simulate.py
```

{{PK3}}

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

{{CURRICULUMS}}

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
{{PKG}}
```

### `contracts-reference/hardhat.config.ts`

```ts
{{CONFIG}}
```

### `contracts-reference/tsconfig.json`

```json
{{TSC}}
```

### `contracts-reference/contracts/BlindQueue.sol`

```solidity
{{QUEUE}}
```

### `contracts-reference/contracts/test/TestToken.sol`

```solidity
{{TOKEN}}
```

### `contracts-reference/contracts/test/MockAdapter.sol`

```solidity
{{ADAPTER}}
```

### `contracts-reference/contracts/test/QueueHarness.sol`

```solidity
{{HARNESS}}
```

## Informed entry and withdrawal evidence

Follow docs/PROTOCOL.md locally. Explain waiting, partial and zero payments, the fee and later requests before connection. Review the sample flow first. Verify encrypted inputs and collection separately. Optional receipt research is independent of payment.

## Approved privacy priority

Savings is the primary product, confidentiality its defining advantage and fair withdrawals its core innovation. A local draft can combine multiple amounts into one request. Editing does not reserve funds. Covering or leaving the form clears it. Public direct calls still reveal the wallet and block time. Follow the wallet and timing privacy section of the local privacy guide before changing the protocol. No claim of anonymity.
