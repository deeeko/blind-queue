# Roadmap

## Done

| Date | Step |
| --- | --- |
| 23 December 2026 | First contract for the equal share, and a simulation of a rush to withdraw |
| 24 December | Landing page and a sample savings journey |
| 25 to 28 December | Savings vault, sample locks, a first design run by a council of nine wallets, and encryption in a real browser |
| 29 to 30 December | Separate encrypted goals and goal locks |
| 31 December | The council design was retired for a vault nobody has to approve. Live on BSC Testnet, first complete journey: deposit, withdrawal and conversion back |
| 1 January 2027 | Smooth encryption, public amounts that hide the real one for small and large wallets, an encrypted activity list, and a planner that uses real savings |
| 1 January | We [attacked our own vault and app](self-check.md), fixed what the app and our texts got wrong, locked saved plans with the saver's wallet, and prepared a [package for an outside auditor](for-auditors.md) |
| 1 January | **Make it private.** Money can be made private when it arrives, so later deposits that fit inside it show no amount and take one confirmation instead of three. [How much this helps](the-maths.md#the-public-amount). Before release we attacked it, and [closed a way to send the same step twice](self-check.md#the-new-step-make-it-private) |
| 1 January | The first screen now says what Blintra does and what it hides, in words we checked against the vault. A shared link shows a picture |
| 1 January | An honest answer to [why not just a private wallet](for-judges.md#use-case), with the studies that speak against locks next to the ones that speak for them. A page on which anybody can try to open a real lock without a wallet is built and tested locally |
| 1 January | **Lock money already saved.** A lock can be started on any goal that holds money and has no lock yet, also after a refresh. Before release we attacked it, and [closed a way to end up with the wrong number of days](self-check.md#the-new-choice-lock-money-already-saved) |
| 2 January | **Calmer screens.** One filled button for your next step on the money pages, a clock time instead of a wait without an end, a reminder of an open withdrawal, and one line for what you saved that opens to the details. Nothing was taken away. [What we changed and why](design.md#problems-we-found-by-using-it) |
| 2 January | **First locks on the public testnet.** A demo wallet of ours [made its money private](https://testnet.bscscan.com/tx/0xb2c73d02069d72d195b7756753706330b4778c557bffc6942c6acadd3d87740f) before its deposits, then locked one goal [for 365 days](https://testnet.bscscan.com/tx/0xb90dd913ff56dabe316b7287ac7405553e094dc24e4799fb59e3bc624799d0cf) and one [for a day](https://testnet.bscscan.com/tx/0xadd8607deddb2b3ac259c5ca444e2c45fdab5c9a8378d4b4e2f82d28decf1af6). Anybody can [try to open the long one](https://blintra.vercel.app/demo) without a wallet |
| 2 January | **A home page you can check.** It now shows what others see of an ordinary wallet and of a Blintra goal, and links to the real lock, the live vault, the code and our own mistakes. The product names are gone from it. The judges' page says what we could and could not do [if Zama's network were hacked](for-judges.md#trust-and-control) |
| 2 January | **The dashboard follows you.** It shows the goal you looked at last, and so do Deposit and the planner |
| 2 January | **Prove a lock without showing the amount.** A saver picks a number and gets a private link. Whoever opens it reads "at least this much is locked, until this date", or no, and never the amount. [The first real one](https://testnet.bscscan.com/tx/0x88475289a2a9a16c226f8e36a383752b4efcc6a639d0decb60fc6cb1c4f228ab) was made and opened on the testnet the same day. Before release we attacked it, and [closed a way to hand over the whole amount](self-check.md#the-new-choice-prove-a-lock) |

## Next, on the testnet

1. Release a lock on the public testnet after its end. Two locks are running there. Releasing one is only tested locally so far.
2. Three people who did not build it complete the journey without help, and we publish what confused them. So far every deposit is our own. We count wallets from public steps with [`usage.mjs`](../scripts/usage.mjs), compare them with the vault's own counter, and publish totals, never addresses.
3. Measure speed on phones, and try wallet apps on them. Saving and restoring goal names already survives a wallet app that covers the page. The other steps still have to be tried.
4. A round with several independent savers.
5. Ask Zama to put the vault on its list of admitted contracts. The list is switched off today. Switching it on would stop withdrawals until the vault and the token are on it.
6. Update the two packages behind npm's warnings. [They do not touch savers](self-check.md#still-open-in-the-app).

## In the next version of the vault

The live vault cannot be changed. None of these lets anybody take money while the vault holds all its tokens, so we will not ask savers to move for them now. A version for real money starts with this list.

| Change | Why |
| --- | --- |
| Calculate a late round instead of cancelling it | Today anyone can cancel a healthy round after an hour, and the saver has to ask again |
| Withdraw everything without an encrypted input | Then a withdrawal could start while Zama's encryption service is down |
| Share by the tokens really held | If tokens ever went missing, everybody would lose the same part, whoever collects first |
| Replace an idle round that somebody closed | Today the next saver has to finish it first |
| Guard the public health check, and remove an unused switch | Fewer surprises for whoever reads or calls it |

## Before real money

| Needed | Why |
| --- | --- |
| Independent audit of the exact code | Our own tests are not enough. The [package for the auditor](for-auditors.md) is ready |
| A new deposit limit | Today 1,000,000 deposits close the vault to new ones |
| A mainnet version of the contract | The current one refuses to run anywhere except BSC Testnet |
| Zama's patent licence | Required for commercial use |
| A real dollar token with a private version, and a legal review | Test tokens have no value and no rules |
| Monitoring and a plan for incidents | Somebody has to notice, even when nobody has control |

## Ideas we want to build

- **Save together.** A family or a savings group shares a goal. Each person sees their own part, and the group sees only whether the target is reached.
- **Hide the way in.** Collect many people's conversions into one, so a single public amount no longer points to one person.
- **A nudge when new money arrives.** Making it private works today, but the saver has to think of it. The app could say "500 arrived and is public", without doing anything by itself.
- **Fees without a link.** Let a service pay the network fee, so a saver does not need tBNB first. BNB Chain [describes one for ordinary wallets](https://docs.bnbchain.org/bnb-smart-chain/developers/paymaster/overview/). It must not become a new place that sees everything.
- **Gentle reminders outside the app.** The dashboard reminds you of an open withdrawal today, but only when you come back. A message could say "Your round is ready", without revealing that you save or how much.
- **Yield, only if it stays private.** We will add it only if amounts, positions and redemptions stay encrypted all the way, and a loss is shared fairly. The equal share already exists for the day such a pool runs short.

None of these exist yet.

## Left out on purpose

| Not in Blintra | Why |
| --- | --- |
| Interest | The vault earns nothing, so promising it would be false |
| Lending savings out today | It can create the shortage that savers fear. We would add it only under the conditions listed for yield |
| An administrator | Whoever can change the rules can take the money |
| A freeze list | The live vault cannot freeze anybody |
| Early exit from a lock | A lock that opens on request is not a lock |
| Analytics and accounts | The app and the website collect no list of savers. We count wallets only from public steps |
