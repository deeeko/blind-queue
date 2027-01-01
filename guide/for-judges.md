# For judges

Blintra is designed and built by [deeeko](https://github.com/deeeko). The first tables take two minutes. The [questions](#questions-you-may-ask) below are for looking something up. The short version is in the [README](../README.md).

## Two minutes, no wallet

| Do this | You should see |
| --- | --- |
| Open [Savings](https://blintra.vercel.app/savings), choose **Set a savings goal**, enter Laptop, 400 and 50, then **Create goal** | Time to target: 8 weeks from zero |
| Open **Reserve check**, choose **Try sample numbers** | Fits your reserve. Contribution limit 900.00 |
| Open the [sample round](https://blintra.vercel.app/demo), then **Try a sample withdrawal round** and press the button four times | A request moves from open to collected, with its fee |
| **Guess our amount.** Open [our newest deposit](https://testnet.bscscan.com/tx/0x5c2cabb599d55f2b9724fc53661cdecfcd35c34d3275aaa2ba912cdddecd9f87) and look for how much was saved | You see the wallet, the time and an encrypted reference instead of the amount. [The step before it](https://testnet.bscscan.com/tx/0x88cd408d6032047414dd0a92172901a7eccb16ce9cda82c0b5b5e5dcde4b423d) shows 100, so "100 at most" is all anybody can learn |

## Ten to fifteen minutes, with a test wallet

Follow [Using Blintra](using-blintra.md). You need about 0.01 tBNB. The faucet refuses wallets without any real BNB, so use one that already has tBNB, or have some sent to a new one. The app gives you 1,000 test USDCMock.

## The five things the track asks about

| Criterion | Where we are | Evidence |
| --- | --- | --- |
| **Use case** | Saving toward goals without showing everybody the balance. Others have measured the need: with the exact amount, 86% of depositors could be traced to one wallet, without it less than 1% | [Why people need this](the-need.md) |
| **Confidentiality design** | Amounts are encrypted from the browser to the vault and back. What stays public is listed, including what can be guessed | [Privacy](privacy.md) |
| **Functionality** | The whole journey done once on BSC Testnet by our own wallet, from public token to private savings and back | [Transactions](../README.md#proof-you-can-check), [journeys](../contracts/test/live-journey.test.ts) |
| **User experience** | Plan without a wallet, plain messages, phone and laptop sizes tested. Phone speed not measured | [Design](design.md) |
| **Mainnet readiness** | No administrator, a tested recovery for stuck rounds, and a list of what is missing. Not audited | [Vault tests](../contracts/test/open-vault.test.ts), [what is missing](roadmap.md#before-real-money) |

## Questions you may ask

[Use case](#use-case) · [Privacy](#privacy) · [Using it](#using-it) · [Withdrawals](#withdrawals) · [Technology](#technology) · [Trust and control](#trust-and-control) · [Mainnet](#mainnet)

### Use case

**Who is it for?** People who keep money in a crypto wallet whose address somebody knows: a friend who paid them, an employer, a landlord, a shop. Today that person can look up the balance at any time.

**Do people want this?** The need is well measured. In an experiment in Kenyan villages, 30% of those who could afford it gave up 15% of what they had won, on average, to keep it quiet. In a 2026 survey, 74% of US adults said financial privacy is important to them. In Nigeria, 64% of crypto users asked name saving in dollars as a main reason to use stablecoins. [Sources, and what they do not show](the-need.md). Those studies did not test Blintra. Three people trying it without our help is the [next step](roadmap.md#next-on-the-testnet).

**Why not just use a second wallet?** Its balance is public too, and the payment that fills it links the two.

**Why not keep the private token in your own wallet?** That hides the balance, with no fee and no wait. The vault adds separate goals, locks that nobody can open early, and a fair rule for a pool that could run short.

**Why save here if there is no interest?** For privacy and discipline: goals, locks and a planner. The vault does not lend or invest, so there is nothing to pay interest from, and we will not pretend otherwise. [Yield is on the roadmap](roadmap.md#ideas-we-want-to-build) only if it can stay private.

**How would it earn money?** Not decided. The 1/256 fee stays in the vault and nobody can take it out, including us. There is no Blintra token.

### Privacy

**Would it still work if everything were public?** The sums would. The product would not. A savings app that shows your rent fund to everybody is the problem we started from.

**What can a stranger see?** Your wallet address, when you act, the fee you pay the network, how many goals you have, when a lock ends, and every amount you turn from public into private money or back. They cannot see what a goal holds or what you ask to withdraw. [The full list](privacy.md).

**So is it anonymous?** No. It hides amounts, not people.

**Why is the first step public?** You start with an ordinary public token, and the blockchain shows how much of it moves. Blintra shows a round amount, or your whole balance when it is small, so others learn a limit and not the exact figure. We learned this from [our own first deposit](privacy.md#found-and-fixed-our-own-first-deposit) and fixed it.

**What about somebody with very little money?** They are protected by the same rule. From a wallet with 30, saving 3, 10 or 30 all look the same. With only a few dollars a guess is still easy, and the app says so. [The rule](the-maths.md#the-public-amount).

**And somebody who saves a lot?** One deposit holds up to 1,000, and 1,000 then means "more than 500". Whoever saves 3,000 makes three deposits, and watchers can add up the public amounts. Different amounts and some private money left over make that harder.

**What if only a few people use it?** Then guessing is easier. Encryption still hides each amount, but there are fewer people to hide among. Only more savers fix that.

**Why this kind of encryption, and not zero-knowledge proofs?** A zero-knowledge proof lets you prove something about a number you know. Here the contract has to add up numbers from many people that nobody may know in full. Fully homomorphic encryption can do that.

**Could it help criminals?** Every wallet and every step stays public, so money can still be followed from address to address. What is hidden is the amount inside the vault. Our vault cannot freeze anybody. The owner of the test token can block an address.

### Using it

**Is it real or a demo?** The vault, the encryption and the transactions are real, on a test network with test money. Sample pages say that they are samples. [What is real](../README.md#what-is-real-and-what-is-not).

**How many people have used it?** One wallet, ours, once from start to finish.

**What does it cost to use?** On the testnet, the whole journey of eight transactions cost about 0.0007 tBNB. Blintra adds 1/256 of each payout, about 0.39%.

**Is it slow?** Encryption takes about 8 to 20 seconds on one busy laptop. The page stays usable meanwhile. We have not measured phones. [Measurements](design.md#problems-we-found-by-using-it).

**Does it work on a phone?** The screens fit from 320 pixels wide, and we test that. We have not tested wallet apps on real phones.

**What if I close the page halfway?** Your money is either still in your wallet or already in the vault. The app finds unfinished steps again and says where the money is. [The cases](using-blintra.md#when-something-goes-wrong).

**What if I lose my wallet?** The savings are lost. Nobody can recover them, and that is the price of nobody else having a key.

### Withdrawals

**Why does it take about six minutes?** Requests wait together for five minutes, so everybody in the round gets the same share however fast they are. Payouts open one minute later. Both times are fixed in the live vault.

**But the live vault never runs short. Why wait?** True. Today everybody is paid in full, and the wait is not needed yet. It is the safety rule for a pool that could run short, and the hardest part to add later. A new version could use shorter rounds.

**What if nobody finishes the round?** You can do it yourself, and so can anybody else. If it cannot be calculated within an hour, anybody can cancel it and the requests go back to their goals.

**Can one big saver take everything?** No. A request is cut to what the saver holds, and in a shortage everybody gets the same fraction. Splitting the money over many wallets does not help either. [Why](the-maths.md#what-holds-for-every-round).

**What if I ask for too much?** You get what the goal holds. The vault cannot refuse, because a refusal would reveal something about your balance. The app warns you before you send.

**Can I cancel a request, or open a lock early?** No, neither.

### Technology

**What is new here?** Finding one fair share from two encrypted totals with nine comparisons and no division. We found nobody else doing this, though we cannot rule it out. It is tested locally with pools that were short on purpose. [The maths](the-maths.md).

**Did you invent your own cryptography?** No. The encryption is Zama's. The private token standard comes from OpenZeppelin. Ours are the vault, the share calculation, the app and the tests. [Licences](../landing/notices.txt).

**Does it scale?** Finishing a round costs the same for two savers or two thousand, because it works on totals and never loops over people. Each saver then collects separately. The live vault stops at 1,000,000 deposits. [Costs](the-maths.md#what-it-costs).

**Who built it, and did AI help?** [deeeko](https://github.com/deeeko) directed the product, decided what ships, deployed the vault and made every public transaction. AI coding tools helped to write code, tests and these pages. That is one reason for so many checks that anybody can repeat.

**How do you know it is right?** The contract is compared with plain arithmetic over random rounds, the website is driven through full journeys, and we [plant faults on purpose](security.md#we-broke-it-on-purpose) to see whether the tests notice.

**Why BNB Smart Chain?** Zama's protocol runs on its testnet, and the steps are cheap. The vault checks the network when it is created and refuses any other.

### Trust and control

**What can the team do to my money?** In the vault: pause new deposits for a day, and nothing else. We also publish the website, so always read what your wallet asks. [Who can do what](how-it-works.md#who-can-do-what).

**Who else has to be trusted?** Zama's key operators, who could read amounts if enough of them worked together. And the owner of the test token and of Zama's contracts, who can replace that code. [Who has to be trusted](privacy.md#who-has-to-be-trusted).

**What if Zama's service stops?** Nothing can be deposited, withdrawn or shown until it is back. We have no way around it.

**What if your website disappears?** The vault carries on without us. The code is public, so anybody can build and host the same app.

**Can you change the vault, or fix a fault in it?** No. A fix means a new vault, and savers would have to move their money themselves. That is the other side of "nobody can change the rules".

**What did you get wrong?** Several things. [They are written down](security.md#faults-we-found-and-fixed).

### Mainnet

**Has it been audited?** No. Everything here is our own checking.

**What is missing before real money?** An independent audit, a different deposit limit, a mainnet version of the contract, a patent licence from Zama, a real token with a private version, and a legal review. [The list](roadmap.md#before-real-money).

**Can somebody block the vault today?** They could use up all 1,000,000 deposits for roughly 150 test BNB. New deposits would stop. Withdrawals would carry on.

**What comes next?** The [roadmap](roadmap.md) has the steps in order, and what we left out on purpose.

## Repeat our checks

```sh
npm --prefix contracts ci
npm --prefix web ci
node scripts/verify.mjs
node contracts/ops/deploy/match.mjs
node scripts/break-it.mjs
```

The third command runs all contract and website checks. The fourth reads the live vault and compares it with this code, without a wallet. The fifth plants faults in throwaway copies and reports which ones the tests notice. It takes about 50 minutes on a busy laptop.
