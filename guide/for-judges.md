# For judges

Blintra is designed and built by [deeeko](https://github.com/deeeko). The first tables take two minutes. The [questions](#questions-you-may-ask) below are for looking something up. The short version is in the [README](../README.md).

## Two minutes, no wallet

| Do this | You should see |
| --- | --- |
| Open [Savings](https://blintra.vercel.app/savings), choose **Set a savings goal**, enter Laptop, 400 and 50, then **Create goal** | Time to target: 8 weeks from zero |
| Open **Reserve check**, choose **Try sample numbers** | Fits your reserve. Contribution limit 900.00 |
| **Try to open a real lock.** Open the [demo page](https://blintra.vercel.app/demo), choose **Find the lock**, then **Take the money out early** | The live vault refuses until 2 January 2028. **Show the amount** reads 250.00, because our demo saver made this one amount public. **Show this amount too** stays closed |
| On the same page, choose **Try a sample withdrawal round** and press the button four times | A request moves from open to collected, with its fee |
| **Look for the amount.** Open [one of our deposits](https://testnet.bscscan.com/tx/0x5c2cabb599d55f2b9724fc53661cdecfcd35c34d3275aaa2ba912cdddecd9f87) | You see the wallet, the time and an encrypted reference instead of an amount. [The step before it](https://testnet.bscscan.com/tx/0x88cd408d6032047414dd0a92172901a7eccb16ce9cda82c0b5b5e5dcde4b423d) shows a round 100. What we did afterwards gave more away, and [that is a lesson we publish](privacy.md#found-and-fixed-our-own-first-deposit) |

## Ten to fifteen minutes, with a test wallet

Follow [Using Blintra](using-blintra.md). You need about 0.01 tBNB. The online faucet refuses wallets without any real BNB. With a new wallet, connect it and use **Ask for free tBNB** on Dashboard or Deposit, which goes through BNB Chain's own support, or have some sent to you. The app gives you 1,000 test USDCMock.

## How the dashboard works

Your money is in one of two places, and the dashboard shows both. This example starts with 1,000 test USDCMock, of which 300 is already saved.

| What you do | Wallet balance | Saved |
| --- | --- | --- |
| Start | 700 | 300 |
| Make 500 of the wallet money private | 700 | 300 |
| Deposit 100 into a goal | 600 | 400 |
| Ask to withdraw 100 | 600 | 300 |
| Collect it after the round | 699.609375 | 300 |

- **Wallet balance** is money you hold and have not saved. The line under it says how much is public and how much is private.
- **Make private** changes who can see the amount, not how much you have. Strangers see the 500 on its way in, and no longer see how much of it is left.
- **Saved** is the total of your goals, encrypted in the vault. Open it to see what is **locked** and what is **available to withdraw**.
- The missing 0.390625 is the withdrawal fee, 1/256.
- A wallet app such as MetaMask shows public tokens only after you add them, and cannot show the private amount. Blintra shows both after **Show my numbers**.

## The five things the track asks about

| Criterion | Where we are | Evidence |
| --- | --- | --- |
| **Use case** | Saving toward goals without showing everybody the balance. Others have measured the need: with the exact amount, 86% of depositors could be traced to one wallet, without it less than 1% | [Why people need this](the-need.md) |
| **Confidentiality design** | Amounts are encrypted from the browser to the vault and back. What stays public is listed, including what can be guessed | [Privacy](privacy.md) |
| **Functionality** | The whole journey done on BSC Testnet by our own wallet, from public token to private savings and back | [Transactions](../README.md#proof-you-can-check), [journeys](../contracts/test/live-journey.test.ts) |
| **User experience** | Plan without a wallet, one clear next step on every money screen, plain messages, phone and laptop sizes tested. Phone speed not measured | [Design](design.md) |
| **Mainnet readiness** | No administrator, a tested recovery for stuck rounds, and a list of what is missing. Security-reviewed in-house, not independently audited | [Our own check](self-check.md), [package for an auditor](for-auditors.md), [what is missing](roadmap.md#before-real-money) |

## Questions you may ask

[Use case](#use-case) · [Privacy](#privacy) · [Using it](#using-it) · [Withdrawals](#withdrawals) · [Technology](#technology) · [Trust and control](#trust-and-control) · [Mainnet](#mainnet)

### Use case

**Who is it for?** People who keep money in a crypto wallet whose address somebody knows: a friend who paid them, an employer, a landlord, a shop. Today that person can look up the balance at any time.

**Do people want this?** The need is well measured. In an experiment in Kenyan villages, 30% of those who could afford it gave up 15% of what they had won, on average, to keep it quiet. In a 2026 survey, 74% of US adults said financial privacy is important to them. In Nigeria, 64% of crypto users asked name saving in dollars as a main reason to use stablecoins. [Sources, and what they do not show](the-need.md). Those studies did not test Blintra. Three people trying it without our help is the [next step](roadmap.md#next-on-the-testnet).

**Why not just use a second wallet?** Its balance is public too, and the payment that fills it links the two.

**Why not keep the private token in your own wallet?** That already hides the amount, with no Blintra fee and no wait. If you never want a lock, it may be all you need. What it cannot do is stop you from sending it. In Blintra you can lock a goal for 1 to 365 days: the amount stays encrypted, the end date is public, and the vault has no way to release the money early, for you or for us.

**Who would lock money for no interest?** We do not know yet, because nobody has asked savers about our lock. The nearest evidence: a Philippine bank offered 710 clients an account that stays locked until their goal. It paid 4% a year, the same as a normal one. 202 of them, 28%, opened it, and a year later half of those accounts held only the first deposit. [Sources, and what speaks against locks](the-need.md#goals-and-locks-help-people-save).

**Does a public lock prove that somebody has savings?** No. An empty goal can be locked too, and it looks the same. It proves only that what was in the goal when the lock started cannot leave the vault before the date. Money added later is not locked.

**Then how can I show that I have enough, without showing how much?** With a lock, choose **Prove a lock without showing the amount** in Savings and pick a number, for example 100. A [small separate contract](https://testnet.bscscan.com/address/0x804856200923E2E6E69acEE697201648aeFE1bb4) compares it with the encrypted amount. You get a private link, and whoever opens it reads "at least 100 is locked, until this date". They do not learn whether you have more, and they need no wallet. They do see your wallet address. It does not say who owns the wallet, or that the money is meant for them. [Our first real proof](https://testnet.bscscan.com/tx/0x88475289a2a9a16c226f8e36a383752b4efcc6a639d0decb60fc6cb1c4f228ab).

**Could a simpler contract do this?** For one locked amount, yes. OpenZeppelin publishes [a wallet that releases encrypted tokens over time](https://docs.openzeppelin.com/confidential-contracts/api/finance). Blintra adds a finished app and several goals under one wallet.

**Why save here if there is no interest?** For privacy and discipline: goals, locks and a planner. The vault does not lend or invest, so there is nothing to pay interest from, and we will not pretend otherwise. [Yield is on the roadmap](roadmap.md#ideas-we-want-to-build) only if it can stay private.

**How would it earn money?** Not decided, and today it earns nothing. The 1/256 fee stays in the vault and nobody can take it out, including us. There is no Blintra token, we collect no data that could be sold, and the vault does not lend.

One way would be a small withdrawal fee, fixed in a new vault so that nobody can raise it later. As an example, 1,000 savers who each withdraw 100 a month would pay about 390 a month at today's 1/256. Costs come off that first: an audit, a licence and hosting. Zama's [published plan](https://docs.zama.org/protocol/zama-protocol-litepaper) also has a protocol fee of $0.50 for checking one encrypted input, down to $0.005 for heavy users. At the highest price that is more than our fee on a withdrawal of 100, so small withdrawals would only work at the lower prices.

### Privacy

**Would it still work if everything were public?** The sums would. The product would not. A savings app that shows your rent fund to everybody is the problem we started from.

**What can a stranger see?** Your wallet address, when you act, the fee you pay the network, how many goals you have, when a lock ends, that you proved a lock, and every amount you turn from public into private money or back. They cannot see what a goal holds or what you ask to withdraw. [The full list](privacy.md).

**So is it anonymous?** No. It hides amounts, not people.

**Why is the first step public?** You start with an ordinary public token, and the blockchain shows how much of it moves. You can do that step when the money arrives, with your whole balance, which everybody could see already. Deposits from it then show no amount. If you skip it, the deposit shows a round amount, or your whole balance when it is small, so others learn a limit and not the exact figure. We learned this from [our own first deposit](privacy.md#found-and-fixed-our-own-first-deposit) and fixed it.

**What about somebody with very little money?** They are protected by the same rule. From a wallet with 30, saving 3, 10 or 30 all look the same. With only a few dollars a guess is still easy, and the app says so. [The rule](the-maths.md#the-public-amount).

**And somebody who saves a lot?** One deposit holds up to 1,000, and 1,000 then means "more than 500". Whoever saves 3,000 makes three deposits. If each of them needs a public amount, watchers can add those up and know the total to within a few hundred. If the money was made private when it arrived, they only know that the savings are at most that much, and at most 1,000 for each deposit.

**And somebody who saves every week?** That is where the order matters most. In our example of twelve weekly deposits, making money private only when it is needed leaves 3.5 of 125 possible amounts on average, and sometimes only one. Making all of it private when it arrives leaves all 125, as long as nothing is converted back. [The table](the-maths.md#the-public-amount).

**What are you doing about the things people can still guess?** Most guesses start at the step that turns public money into private money. So the app offers to make everything private when it arrives, and otherwise suggests a round amount. Next we want to collect many people's conversions into one step, and remind you when new public money arrives. Both are [ideas on the roadmap](roadmap.md#ideas-we-want-to-build), not built. Your address, the time of each step, how many goals you have and when a lock ends will stay visible.

**What if only a few people use it?** Then guessing is easier. Encryption still hides each amount, but there are fewer people to hide among. Only more savers fix that.

**Why this kind of encryption, and not zero-knowledge proofs?** A zero-knowledge proof lets you prove something about a number you know. Here the contract has to add up numbers from many people that nobody may know in full. Fully homomorphic encryption can do that.

**Could it help criminals?** Every wallet and every step stays public, so money can still be followed from address to address. What is hidden is the amount inside the vault. Our vault cannot freeze anybody. The owner of the test token can block an address.

### Using it

**Is it real or a demo?** The vault, the encryption and the transactions are real, on a test network with test money. Sample pages say that they are samples. [What is real](../README.md#what-is-real-and-what-is-not).

**How many people have used it?** Nobody but us yet. On 2 January 2027 the vault itself had counted 7 deposits, all from two wallets of our own: the one that did the whole journey, and a demo wallet with two locks. [`usage.mjs`](../scripts/usage.mjs) reads the public steps and prints the totals for anybody, without addresses. It also names any part of the chain it could not read.

**Could somebody without crypto experience use this?** Not easily today. You need a wallet, a little tBNB and 10 to 15 minutes, and getting tBNB with a new wallet means asking for it in a chat. What already helps: planning works without a wallet, a new wallet is told its next step, and once your money is private, a deposit takes one confirmation instead of three. Next, we want to watch three people try it without help. Later, a service could pay the network fee. BNB Chain [describes one for ordinary wallets](https://docs.bnbchain.org/bnb-smart-chain/developers/paymaster/overview/). We have not built that, and it would see each step that it pays for.

**What does it cost to use?** On the testnet, the whole journey of eight transactions cost about 0.0007 tBNB. Blintra adds 1/256 of each payout, about 0.39%.

**Is it slow?** Encryption takes about 8 to 20 seconds on one busy laptop. The page stays usable meanwhile. We have not measured phones. [Measurements](design.md#problems-we-found-by-using-it).

**Does it work on a phone?** The screens fit from 320 pixels wide, and we test that. We have not tested wallet apps on real phones.

**What if I close the page halfway?** Your money is either still in your wallet or already in the vault. The app finds unfinished steps again and says where the money is. [The cases](using-blintra.md#when-something-goes-wrong).

**What if I lose my wallet?** The savings are lost. Nobody can recover them, and that is the price of nobody else having a key.

### Withdrawals

**Why does it take about six minutes?** Requests wait together for five minutes, so everybody in the round gets the same share however fast they are. Payouts open one minute later. Both times are fixed in the live vault.

**But the live vault never runs short. Why wait?** True. Today everybody is paid in full, and the wait is not needed yet. It is the safety rule for a pool that could run short, and the hardest part to add later. A new version could use shorter rounds.

**What if nobody finishes the round?** You can do it yourself, and so can anybody else. If nobody has finished it an hour after it was closed, anybody can cancel it, and the requests go back to their goals without a fee. So come back within the hour.

**Can one big saver take everything?** No. A request is cut to what the saver holds, and in a shortage everybody gets the same fraction. Splitting the money over many wallets does not help either. [Why](the-maths.md#what-holds-for-every-round).

**What if I ask for too much?** You get what the goal holds. The vault cannot refuse, because a refusal would reveal something about your balance. The app warns you before you send.

**Can I cancel a request, or open a lock early?** No, neither.

### Technology

**What is new here?** Finding one fair share from two encrypted totals with nine comparisons and no division. We found nobody else doing this, though we cannot rule it out. It is tested locally with pools that were short on purpose. [The maths](the-maths.md).

**Did you invent your own cryptography?** No. The encryption is Zama's. The private token standard comes from OpenZeppelin. Ours are the vault, the share calculation, the app and the tests. [Licences](../landing/notices.txt).

**Does it scale?** Finishing a round costs the same for two savers or two thousand, because it works on totals and never loops over people. Each saver then collects separately. The live vault stops at 1,000,000 deposits. [Costs](the-maths.md#what-it-costs).

**Who built it, and did AI help?** [deeeko](https://github.com/deeeko) directed the product, decided what ships, deployed the vault and made every public transaction. AI coding tools helped to write code, tests and these pages. That is one reason for so many checks that anybody can repeat.

**How do you know it is right?** The contract is compared with plain arithmetic over random rounds, the website is driven through full journeys, and we [plant faults on purpose](security.md#we-broke-it-on-purpose) to see whether the tests notice. Then we [attacked the finished vault](self-check.md).

**Why BNB Smart Chain?** Zama's protocol runs on its testnet, and the steps are cheap. The vault checks the network when it is created and refuses any other.

### Trust and control

**What can the builder do to my money?** In the vault: pause new deposits for a day, and nothing else. We also publish the website, so always read what your wallet asks. [Who can do what](how-it-works.md#who-can-do-what).

**Who else has to be trusted?** Zama's key operators, who could read amounts, or report false ones and take the test tokens, if enough of them worked together. And the owner of the test token and of Zama's contracts, who can replace that code. [Who has to be trusted](privacy.md#who-has-to-be-trusted).

**What if Zama's service stops?** Nothing can be deposited, newly requested or shown until it is back. A request already in a round can still be finished and collected by calling the vault directly. We have not tested a real outage.

**What would you do if Zama's network were hacked?** Warn everybody, take deposits off our website, and pause new ones in the vault for a day, after which we have to wait three. We could not do more. The vault has no rescue button, so we could not move savings to safety or hide an amount again that somebody has already read. Attackers with enough of the keys could also take the test tokens, and we could neither stop that nor pay it back. Savers could try to take out what is not locked, as long as Zama's service answers and the tokens are still there. Locked money would have to wait for its date, even then. A written plan for incidents does not exist yet. It is on the list of [what is missing before real money](roadmap.md#before-real-money).

**What if your website disappears?** The vault carries on without us. The code is public, so anybody can build and host the same app.

**Can you change the vault, or fix a fault in it?** No. A fix means a new vault, and savers would have to move their money themselves. That is the other side of "nobody can change the rules".

**What did you get wrong?** Several things. [They are written down](security.md#faults-we-found-and-fixed).

### Mainnet

**Has it been audited?** Not by anybody independent. We attacked our own vault, published [what we found](self-check.md), and have a [package ready for an outside audit](for-auditors.md).

**What is missing before real money?** An independent audit, a different deposit limit, a mainnet version of the contract, a patent licence from Zama, a real token with a private version, and a legal review. [The list](roadmap.md#before-real-money).

**Can somebody block the vault today?** Only for new money. Using up all 1,000,000 deposits costs about 100 test BNB. Flooding the free test token until nobody can make it private costs about 10, and only the token's owner could repair that. Withdrawals would carry on. A token without a free mint would not have the second problem.

**What comes next?** The [roadmap](roadmap.md) has the steps in order, and what we left out on purpose.

## Repeat our checks

```sh
npm --prefix contracts ci
npm --prefix web ci
node scripts/verify.mjs
node contracts/ops/deploy/match.mjs
node scripts/break-it.mjs
```

The third command runs all contract and website checks. The fourth reads the live vault and compares it with this code, without a wallet. The fifth plants faults in throwaway copies and reports which ones the tests notice. That last one takes more than an hour on a laptop.
