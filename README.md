# Blintra

**Plan your savings. Keep goals private.**

Blintra is a savings app on BNB Smart Chain, for people who keep money in a wallet whose address others know. You save toward goals such as rent, a laptop or an emergency fund, and the amounts stay encrypted on the blockchain. You can read your numbers. Other people cannot.

**BSC Testnet · Test money · Not audited.** All tokens here are test tokens with no value. Never send real money.

[Open the app](https://blintra.vercel.app/app) · [See it in two minutes](#see-it-in-two-minutes) · [The live vault](https://testnet.bscscan.com/address/0xA00BCF53800594b49BaAa4617DFC53cf8F22e1Ad) · [For judges](guide/for-judges.md) · [Known limits](#known-limits-and-the-way-to-real-money)

![Left, what a saver sees, with sample numbers: an emergency fund with 250 of 400. Right, what everyone else sees of a real testnet deposit: a wallet, a time, a fee and an encrypted amount.](guide/images/two-views.png)

## The problem

On a public blockchain, anyone who knows your wallet address can look up what it holds and every payment it made. A landlord, a colleague or a thief can watch a rent fund grow. A bank does not show your balance to strangers.

Others have measured how much this matters:

- **The amount gives people away.** With the day, the token and the exact amount, researchers could trace about 86% of depositors to one wallet. Without the amount, less than 1%.
- **People pay to keep money quiet.** In a field experiment in Kenya, 30% of those who could afford it gave up 15% of what they had won, on average, so that others would not hear about it.
- **Visible money attracts violence.** Chainalysis counted 95 violent attempts against crypto holders in 2025, up from 48 the year before.

[Sources, and what they do not show](guide/the-need.md)

Blintra keeps the useful part, a vault that no company controls, and hides the amounts in it.

## See it in two minutes

No wallet, no sign-up:

1. Open [Savings](https://blintra.vercel.app/savings) and choose **Set a savings goal**. Name it Laptop, save 50 a week toward 400, and the app answers: 8 weeks from zero.
2. On the same page open **Reserve check** and choose **Try sample numbers**. It shows how much you can set aside and still pay your bills: 900 of 2,000.
3. Open the [sample round](https://blintra.vercel.app/demo) and choose **Try a sample withdrawal round**. Under **Compare liquidity scenarios** pick **Limited cash**, then step through it: a request for 100 pays 42.41, because everybody gets the same share of too little money.

With a test wallet, allow ten to fifteen minutes, because a withdrawal usually takes about six. The [user guide](guide/using-blintra.md) covers every step, from free test tokens to getting your money back.

## Who can see what

| | You | Everyone else |
| --- | --- | --- |
| Amount in each goal | Yes, after a free signature | Encrypted |
| Amount you ask to withdraw | Yes | Encrypted |
| Names and targets of your goals | Yes, in your browser only | Never sent |
| Amount you turn from public into private money, or back | Yes | **Public.** The app shows a round amount, or your whole balance if it is small, so the exact one stays hidden |
| Your wallet address, the time, the network fee | Yes | **Public** |
| How many goals you have and when a lock ends | Yes | **Public** |

The Blintra team sees what everyone else sees. Blintra hides amounts. It does not make you anonymous. [Everything that is public, and what can be guessed from it](guide/privacy.md).

## What is real, and what is not

| Part | Status |
| --- | --- |
| Vault with encrypted goals, locks and withdrawal rounds | **Real**, on BSC Testnet since 31 December 2026 |
| Deposit, withdrawal round, collection and conversion back to a public token | **Real.** Done once on the public testnet, by our own wallet. Nobody outside the team has tried it yet |
| Locks on a goal | **Real code, tested locally.** Nobody has started one on the public testnet yet |
| Encryption and decryption | **Real**, by the Zama Protocol testnet |
| USDCMock and tBNB | **Test tokens** with no value |
| Goal plans, Savings Planner, Reserve Check | **Real**, calculated in your browser. They move no money |
| Sample round and landing page examples | **Sample numbers** |
| Interest, investment, payments, business accounts | **Do not exist** |

## How it works

Fully homomorphic encryption (FHE) lets a contract add and compare encrypted numbers without opening them. Blintra uses the [Zama Protocol](https://docs.zama.org/protocol) for this. Take the encryption away and every saver's balance is readable by everyone, so the product would have no reason to exist.

```mermaid
flowchart LR
  A[Public USDCMock] -- "make private (public amount)" --> B[Private cUSDCMock in your wallet]
  B -- encrypted deposit --> C[Your goal in the vault]
  C -- encrypted request --> D[Round: 5 minutes]
  D --> E[Wait: 1 minute]
  E -- encrypted payout --> B
  B -- "convert (public amount)" --> A
```

**The hard part: one fair share of numbers nobody can see.** Withdrawal requests wait together in a round of five minutes and are then paid together. If a pool is short of cash, paying people in order of arrival rewards whoever is fastest. Blintra gives everyone in the round the same fraction instead. The contract has to find it without learning the total requested or the cash it holds.

Say four savers ask for 100, 60, 40 and 500, together 700, and only 300 is there. Blintra tests fractions in steps of 1/256 on the encrypted totals and finds the largest one it can afford: **109/256 for everybody**. Nine encrypted comparisons are enough, and nothing is decrypted. Paid first, the largest saver would take all 300 and everybody else would get nothing. We found no other project that works out such a share on encrypted requests, though we cannot rule it out.

The live vault never lends money out, so a round there pays in full, minus a fee of 1/256, about 0.39%. The fee stays in the vault and nobody can take it out. The equal share is the rule for a shortage, and we tested it with pools that were short on purpose.

More: [how it works](guide/how-it-works.md) · [the maths](guide/the-maths.md) · [design choices](guide/design.md)

## Proof you can check

| Claim | How to check | What you see |
| --- | --- | --- |
| The whole journey really happened | [Deposit](https://testnet.bscscan.com/tx/0x85db3e695244c838a2db40bf88a099a58c7a0faf3052f3e8cd21271a0723f811), [request](https://testnet.bscscan.com/tx/0x8dae444505c41422592f9af0290b2d4dad1c9c0eaa9566a53ad5c8d563eac06d), [finished round](https://testnet.bscscan.com/tx/0x70bc47cf29111e4c72515cde86e112c44f6062f58b4807b589d7d3569ed17e1e), [collection](https://testnet.bscscan.com/tx/0xab943274011b923e2d1b3ba8335da7e5dc1f06594693694691e56b7b0be88e11), [conversion back](https://testnet.bscscan.com/tx/0x5bd75b42e91d4254d7eac7bdc08933a07ee4a6d84ad7af40a1d5fe4fcf9b87f0) | The first four show no amount. The public steps around them do: 20 in, 19.921875 out. [We found that and fixed it](guide/privacy.md#found-and-fixed-our-own-first-deposit) |
| The amount stays hidden at the public step too | Look at [the public step](https://testnet.bscscan.com/tx/0x88cd408d6032047414dd0a92172901a7eccb16ce9cda82c0b5b5e5dcde4b423d) and [the deposit](https://testnet.bscscan.com/tx/0x5c2cabb599d55f2b9724fc53661cdecfcd35c34d3275aaa2ba912cdddecd9f87) after it, from 1 January | 100 made private, then a deposit without an amount. It was 100 at most, and nobody can tell how much |
| The live vault runs this code | After compiling, run [`match.mjs`](contracts/ops/deploy/match.mjs) | Every instruction matches |
| The vault gives nobody, including us, a way to take or read savings | [Vault tests](contracts/test/open-vault.test.ts) | Strangers and the wallet that deployed the vault are refused |
| The money always adds up | [Random rounds](contracts/test/random.test.ts) checked against plain arithmetic | No unit created or lost |
| The checks run on every change | [GitHub runs](https://github.com/deeeko/blintra/actions/workflows/verify.yml) | 240 checks passed on 1 January 2027 |
| The checks notice real faults | [We broke Blintra on purpose](guide/security.md#we-broke-it-on-purpose) | 30 of 30 planted faults are caught. The first run missed four, and that led to new tests |

These are our own checks, not an independent audit.

## Known limits and the way to real money

- **Not audited.** Real money has to wait for an independent audit.
- **Blintra depends on Zama's contracts.** If enough of the operators who hold the decryption keys worked together, they could read amounts. The private test token and Zama's contracts can be replaced by whoever controls them, which could block withdrawals or move the test tokens. Our vault cannot be changed.
- **Small numbers are easier to guess.** With few savers, someone who watches public conversions can narrow down an amount.
- **The vault accepts 1,000,000 deposits in total.** Somebody could use them all up for roughly 150 test BNB and close it to new deposits. Withdrawals would carry on. A mainnet version needs a different limit.
- **We kept one power:** pausing new deposits for one day, then not again for three. We cannot pause withdrawals.
- **A lost wallet means lost savings.** There is no recovery.

The [roadmap](guide/roadmap.md) says what comes next, what we left out on purpose, and why.

## Run it locally

Node.js 24.22.3, npm and Chrome. Tested on Windows and on Ubuntu.

```sh
npm --prefix contracts ci
npm --prefix web ci
node scripts/verify.mjs
```

This compiles the contracts, runs all contract and website checks and builds the site. It needs no wallet, key or account. To look around, run `npm --prefix web run joined` and open http://127.0.0.1:5180.

## What is where

| Folder | What is in it |
| --- | --- |
| [`contracts/`](contracts) | The vault, its tests, the recorded results and the tools that deployed it |
| [`web/`](web/src) | The app: `screens`, `logic`, `styles`, and its tests |
| [`landing/`](landing) | The home page, terms, risks and privacy pages |
| [`guide/`](guide) | The pages below |
| [`simulation/`](simulation) | A model of a rush to withdraw, and its results |
| [`scripts/`](scripts) | Checks for the whole project, including the one that breaks it on purpose |

## Read more

[For judges](guide/for-judges.md) · [Why people need this](guide/the-need.md) · [Using Blintra](guide/using-blintra.md) · [How it works](guide/how-it-works.md) · [The maths](guide/the-maths.md) · [Privacy](guide/privacy.md) · [Security](guide/security.md) · [Design](guide/design.md) · [Roadmap](guide/roadmap.md) · [Report a problem](SECURITY.md)

## Licence and credits

Designed and built by [deeeko](https://github.com/deeeko) for the BNB Chain Privacy Hackathon, Zama track, using AI coding tools.

Blintra's code is under the [MIT License](LICENSE). It builds on the Zama Protocol, OpenZeppelin Contracts, viem and React. Their licences are in the [notices](landing/notices.txt). Zama's licence covers testing and research. Commercial use needs a [patent licence from Zama](https://github.com/zama-ai/tfhe-rs#license). Blintra is not endorsed by Zama or BNB Chain.
