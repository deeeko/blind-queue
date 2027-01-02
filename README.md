# Blintra

**Save for a goal. Hide the amount.**

Blintra is a savings app on BNB Smart Chain. You save toward goals such as rent or a laptop, and the amount in each goal is encrypted, so looking you up does not show it.

It is for people who keep money in a wallet whose address others know: a friend who paid them, an employer, a landlord.

- **Live app:** [blintra.vercel.app](https://blintra.vercel.app/app)
- **Live vault:** [on BscScan](https://testnet.bscscan.com/address/0xA00BCF53800594b49BaAa4617DFC53cf8F22e1Ad), with its [source checked by Sourcify](https://repo.sourcify.dev/97/0xA00BCF53800594b49BaAa4617DFC53cf8F22e1Ad)
- **For judges:** [the two-minute path and 52 answers](guide/for-judges.md)
- **Guide:** [using it](guide/using-blintra.md), [how it works](guide/how-it-works.md), [privacy](guide/privacy.md), [security](guide/security.md), [our own security check](guide/self-check.md), [roadmap](guide/roadmap.md)

![The Blintra dashboard: 570 in the wallet, 430 saved, a Laptop goal at 250 of 800, and buttons to deposit and withdraw](guide/images/dashboard.png)

*The real app on a local test chain, with sample numbers.*

**BSC Testnet. Test money only. Security-reviewed in-house, not yet independently audited.** Never send real money.

## The problem

On a public blockchain, anyone who knows your wallet address can watch your savings grow. A bank does not show your balance to strangers. Others have measured how much this matters:

- With the day, the token and the exact amount, researchers could trace about **86% of depositors** to one wallet. Without the amount, **less than 1%**.
- In a field experiment in Kenya, 30% of those who could afford it **gave up 15% of what they had won**, on average, to keep it quiet.
- Chainalysis counted **95 violent attempts** against crypto holders in 2025, up from 48 the year before.

[Sources, and what they do not show](guide/the-need.md)

## What it does

- **Goals with hidden amounts.** Each goal has its own encrypted balance. Its name and target stay in your browser.
- **Deposits that do not give you away.** Make your money private when it arrives, and what you save from it later shows no amount. If you skip that, Blintra shows a round number, or your whole balance when that is small.
- **One fair share.** Withdrawals are paid together. If a pool is short when a round is worked out, everybody in it gets the same fraction, however fast they are.
- **Locks nobody can open early,** not you and not us. From 1 to 365 days, also on money you already saved. The amount stays encrypted, the end date is public.
- **Prove a lock without showing the amount.** Pick a number and send one person a private link. They read "at least 100 is locked, until this date", without a wallet, and do not learn whether you have more.
- **Savings Planner and Reserve Check.** See how long a goal takes, and how much you can set aside and still pay your bills.

## Why not just a private wallet?

A private token in your own wallet already hides the amount, with no Blintra fee and no wait. If you never want a lock, that may be all you need.

What it cannot do is stop you from spending it. In Blintra you can lock a goal: the amount stays encrypted, and the vault has no way to release the money early, for you or for us. [Do people want that?](guide/the-need.md#goals-and-locks-help-people-save)

## See it in two minutes

No wallet, no sign-up:

1. Open [Savings](https://blintra.vercel.app/savings) and choose **Set a savings goal**. Enter Laptop, 400 and 50 a week. The app answers: 8 weeks from zero.
2. Open **Reserve check** on the same page and choose **Try sample numbers**. You can set aside 900 of 2,000.
3. Open the [demo page](https://blintra.vercel.app/demo), choose **Find the lock** and then **Take the money out early**. This is a real lock in the live vault, and the vault refuses. Our demo saver made this one amount public, so you can read it. The amount in the second goal stays closed.
4. On the same page, choose **Try a sample withdrawal round**, pick **Limited cash** under **Compare liquidity scenarios** and step through it. A request for 100 pays 42.41, because everybody gets the same share of too little money.

With a test wallet, the whole journey takes ten to fifteen minutes. The [user guide](guide/using-blintra.md) has every step.

## Who can see what

| | You | Everyone else |
| --- | --- | --- |
| Amount in each goal, and what you ask to withdraw | Yes | Encrypted |
| Names and targets of your goals | Yes, in your browser | Never sent |
| Amount you turn from public into private money, or back | Yes | **Public** |
| Your wallet address, the time, the network fee | Yes | **Public** |
| How many goals you have, when a lock ends, and that you proved a lock | Yes | **Public** |

Even the builder sees only what everyone else sees. Blintra hides amounts. It does not make you anonymous. [What can still be guessed](guide/privacy.md#what-someone-could-still-guess)

## What is real, and what is not

| Part | Status |
| --- | --- |
| Vault, encryption, deposit, withdrawal round and conversion back | **Real**, on BSC Testnet. Our own wallet has done the whole journey. Nobody else has yet |
| Locks | **Real**, on BSC Testnet. Two are running in a demo wallet of ours. Releasing one after its end is tested locally only so far |
| Proof of a lock | **Real**, on BSC Testnet. Our demo wallet has made one, and we opened it in a browser without a wallet |
| Goal plans, Savings Planner, Reserve Check | **Real**, calculated in your browser |
| Sample round and landing page examples | **Sample numbers** |
| USDCMock and tBNB | **Test tokens** with no value |
| Interest, investment, payments | **Do not exist** |

## How it works

Fully homomorphic encryption (FHE) lets a contract add and compare encrypted numbers without opening them. Blintra uses the [Zama Protocol](https://docs.zama.org/protocol) for this. Without it, every saver's balance would be readable by everyone.

```mermaid
flowchart LR
  A[Public USDCMock] -- "make private (public amount)" --> B[Private cUSDCMock in your wallet]
  B -- encrypted deposit --> C[Your goal in the vault]
  C -- encrypted request --> D[Round: 5 minutes]
  D --> E[Wait: 1 minute]
  E -- encrypted payout --> B
  B -- "convert (public amount)" --> A
```

**The hard part is one fair share of numbers nobody can see.** Say four savers ask for 100, 60, 40 and 500, and only 300 is there. Paid in order of arrival, the largest could take it all. Blintra tests fractions in steps of 1/256 on the encrypted totals and finds the largest one it can afford: **109/256 for everybody**. Nine encrypted comparisons are enough, and nothing is decrypted.

The live vault never lends money out, so a round there pays in full, minus a fee of 1/256. The equal share is the rule for a shortage, and we tested it with pools that were short on purpose. [The maths](guide/the-maths.md)

## Proof you can check

| Claim | How to check | What you see |
| --- | --- | --- |
| The whole journey happened | [Deposit](https://testnet.bscscan.com/tx/0x85db3e695244c838a2db40bf88a099a58c7a0faf3052f3e8cd21271a0723f811), [request](https://testnet.bscscan.com/tx/0x8dae444505c41422592f9af0290b2d4dad1c9c0eaa9566a53ad5c8d563eac06d), [finished round](https://testnet.bscscan.com/tx/0x70bc47cf29111e4c72515cde86e112c44f6062f58b4807b589d7d3569ed17e1e), [collection](https://testnet.bscscan.com/tx/0xab943274011b923e2d1b3ba8335da7e5dc1f06594693694691e56b7b0be88e11), [conversion back](https://testnet.bscscan.com/tx/0x5bd75b42e91d4254d7eac7bdc08933a07ee4a6d84ad7af40a1d5fe4fcf9b87f0) | The first four show no amount. The public steps around them gave it away, so [we fixed that](guide/privacy.md#found-and-fixed-our-own-first-deposit) |
| A deposit can show a round amount instead of the exact one | [The public step](https://testnet.bscscan.com/tx/0x88cd408d6032047414dd0a92172901a7eccb16ce9cda82c0b5b5e5dcde4b423d), then [the deposit](https://testnet.bscscan.com/tx/0x5c2cabb599d55f2b9724fc53661cdecfcd35c34d3275aaa2ba912cdddecd9f87) | 100 made private, then a deposit without an amount. [What can weaken it](guide/privacy.md#what-someone-could-still-guess) |
| A lock runs in the live vault | [The lock starts](https://testnet.bscscan.com/tx/0xb90dd913ff56dabe316b7287ac7405553e094dc24e4799fb59e3bc624799d0cf). Then try to take the money out on the [demo page](https://blintra.vercel.app/demo), without a wallet | Locked until 2 January 2028. The vault refuses an early release |
| A lock can be proved without its amount | [The first real proof](https://testnet.bscscan.com/tx/0x88475289a2a9a16c226f8e36a383752b4efcc6a639d0decb60fc6cb1c4f228ab), made with [this small contract](https://testnet.bscscan.com/address/0x804856200923E2E6E69acEE697201648aeFE1bb4) ([code](contracts/contracts/LockProof.sol)) | Who made it, when, and for which goal. Neither the number nor the amount |
| The live vault runs this code | [Sourcify](https://repo.sourcify.dev/97/0xA00BCF53800594b49BaAa4617DFC53cf8F22e1Ad), or run [`match.mjs`](contracts/ops/deploy/match.mjs) | A match |
| The vault gives nobody, including us, a way to take or read savings | [Vault tests](contracts/test/open-vault.test.ts) | Strangers and the wallet that deployed the vault are refused |
| The checks pass | [GitHub runs](https://github.com/deeeko/blintra/actions/workflows/verify.yml) | 302 checks on 2 January 2027 |
| The checks notice real faults | [We broke it on purpose](guide/security.md#we-broke-it-on-purpose) | 92 of 92 planted faults caught. The first run missed four, and that led to new tests |

## Limits

- **Not independently audited.** We attacked our own vault, published [what we found](guide/self-check.md), and have a [package ready for an outside audit](guide/for-auditors.md). Real money has to wait for that audit.
- **Blintra depends on Zama.** Enough of its key operators together could read amounts, or report false ones and take the test tokens. Whoever controls the test token and Zama's contracts can change or restrict them, which could block withdrawals or move tokens. If tokens went missing that way, the first to collect would be paid first.
- **Few savers make guessing easier.** So do converting money back and adding public money only when a deposit needs it.
- **Your reading signature opens your amounts.** Another site that got one could read everything you save, so [sign only here](guide/privacy.md#the-reading-signature).
- **The vault accepts 1,000,000 deposits in total, ever.** About 20,000 people who save every week would use that up in a year, so real use needs a new vault with another limit. Somebody could also use them up on purpose for about 100 test BNB, or stop new private money for about 10 by flooding the free test token. Withdrawals would carry on. [How we got these numbers](guide/the-maths.md#what-it-costs)
- **We can pause new deposits** for one day, then not again for three. We cannot pause withdrawals.
- **A lost wallet means lost savings.** There is no recovery.

[The way to real money, and what we left out on purpose](guide/roadmap.md)

## Run it locally

Node.js 24.22.3, npm and Chrome, on Windows or Ubuntu. No wallet, key or account.

```sh
npm --prefix contracts ci
npm --prefix web ci
node scripts/verify.mjs          # all checks, then the site
npm --prefix web run joined      # open http://127.0.0.1:5180
```

The vault is in [`contracts/`](contracts), the app in [`web/`](web/src), the home page in [`landing/`](landing), and the model of a rush to withdraw in [`simulation/`](simulation).

## Built with

[Zama Protocol](https://docs.zama.org/protocol) · [OpenZeppelin Confidential Contracts](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts) · Solidity · Hardhat · React · viem · Vite

## Licence

[MIT](LICENSE). Other projects' parts keep [their own licences](landing/notices.txt), and commercial use needs [Zama's patent licence](https://github.com/zama-ai/tfhe-rs#license).

---

<p align="center">Built by <a href="https://github.com/deeeko">deeeko</a> for the BNB Chain Privacy Hackathon, Zama track</p>
