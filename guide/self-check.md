# Our own security check

**Security-reviewed in-house. Not yet independently audited.**

On 1 January 2027 we attacked our own vault, app and texts. This page says what we tried, what held, what we found and what we could not check. We built Blintra, so this check can miss the same things we missed while building it. That is why there is also a [package for an outside auditor](for-auditors.md).

## The result

- **We found no way for a stranger, another saver or the wallet that deployed the vault to take, freeze or read somebody else's savings in it.** Zama's operators and the owner of the test token [have to be trusted](privacy.md#who-has-to-be-trusted).
- We found mistakes in the app and in our own explanations. They are fixed, except [two small points](#still-open-in-the-app) that put no money at risk.
- We found weaknesses that only a new vault can fix. None lets anybody take money while the vault holds all its tokens. They are [listed below](#what-only-a-new-vault-can-fix).

## What we attacked

The first three are tests in this project, so anybody can repeat them.

| Attack | What we did | Result |
| --- | --- | --- |
| [**On the money**](../contracts/test/attack-money.test.ts) | Four savers do random things in any order: save, lock, move, ask, cancel, collect, with amounts from zero to the largest possible. A second, separately written model predicts every step | In two runs of 140 steps, every step was accepted or refused as predicted and every ledger matched to the last unit. At the end everybody left with everything except the fee |
| [**On every door**](../contracts/test/attack-doors.test.ts) | 51 ways to call the vault, tried by a saver, a second saver, a stranger and the wallet that deployed it, in 12 states a round can be in | 2,448 combinations. 612 were allowed, each by a written rule, and after each one we checked everybody's money and who may open which number |
| [**On the secrets**](../contracts/test/attack-secrets.test.ts) | Three hostile wallets work together against one saver. The same attack runs against five different secret amounts | Once the money was private, every event, every computation cost and every number the attackers could open was the same each time. Two things are outside this test: the network fee of each step, and the public step before it, which does give a range away |
| **On getting money out** | Savers who wait, strangers who close, settle or cancel, and services that stop | One saver can finish alone, without anybody's help, unless a closed round is left for an hour and a stranger cancels it. A payout nobody collected was still there after ten simulated years |
| **On the app** | A network connection that lies, a wallet that switches account halfway, triple clicks, copied files | Money only ever goes to the fixed addresses. Several messages were wrong, see below |
| **On what we depend on** | Read the live vault, the test token and Zama's settings without sending anything | The live vault runs this code. The token's owner and Zama's operators can do more than we had written |

## What we found and fixed

| What was wrong | How it could hurt | What we did |
| --- | --- | --- |
| **The reading signature was called "free and moves nothing"** | True, but another site that gets one can read every amount you save, for up to a year | The app and the [privacy page](privacy.md#the-reading-signature) say what it opens, and to sign it only here |
| **A wallet that is a smart contract could deposit** | It could never read or withdraw its savings with our app | The app stops it before the first step |
| **Our text said that different amounts hide your total** | Someone who adds public money again and again can be followed to within a few hundred | [We say so](privacy.md#what-someone-could-still-guess). Private money is used first |
| **Our own example was no longer true** | We had written that nobody could learn more from one of our deposits. Later steps of the same wallet changed that | We corrected it and [tell the story](privacy.md#found-and-fixed-our-own-first-deposit) |
| **A plan saved in the browser had its key beside it** | Somebody who copied the browser's files could read your goal names and targets | It opens only with your wallet's signature. Copies saved before this change keep their key beside them until you save them again |
| **Notes about unfinished conversions were readable** | The same person could see your wallet address | They are encrypted, so they are no longer readable text, and removed once the conversion is finished. The key stays in the same browser, so a copy of all its files could still open them. They hold no amounts |
| **A lying connection could replay an old receipt** | The app could say "Deposited" for a deposit that never happened | A receipt must be newer than the moment you pressed the button. This stops a plain replay. The app still believes its one connection, so one that lies about everything could show a wrong state. It cannot move money |
| **A conversion finished by somebody else looked unfinished** | You would wait for money that had already arrived | The app checks, and says so |
| **We said a round can be cancelled when it "cannot" be calculated** | It can be cancelled whenever nobody does it within an hour | The app tells you to finish within the hour, and the guide says it plainly |
| **Closing the vault to new savers is cheaper than we wrote** | We had said 150 test BNB. Flooding the test token costs about 10. [The calculation](the-maths.md#what-it-costs) | We corrected it in every place |
| **We understated what Zama's operators and the token's owner could do** | Enough operators could also report false amounts and take the test tokens | It is in the [list of who has to be trusted](privacy.md#who-has-to-be-trusted) |

## The new step: Make it private

Later on 1 January we added a way to [make money private when it arrives](using-blintra.md#make-money-private-when-it-arrives). It is app code only, and the vault did not change. Before publishing it we attacked it from five sides: the money, the screens, the privacy claims, the wallet, and our own tests. Then we tried to disprove every finding. We found no order of events that loses money or leaves it stuck. These were real, and they are fixed:

| What was wrong | How it could hurt | What we did |
| --- | --- | --- |
| **Our advice gave the plan away** | We said "leave out what you will spend". Whoever makes exactly their savings private shows everybody their savings | The form says to choose clearly more. [The table](the-maths.md#the-public-amount) has the numbers |
| **A few coins from a stranger could reveal a balance** | If somebody sent a little public money to a wallet whose money was private, "Use all" used that up too. The public amount then told everyone almost exactly how much had been saved | Beside public money the button is called "Use private" and fills in only what is private already |
| **On a device with a slow clock, private money could not be read** | The money was safe, but this page could not open it until the clock was right | The app allows for a slow clock. If the clock is far off, it stops before the first step, also for a first deposit |
| **Some wallets report success when nothing moved** | The app could say "Done" for a step that did nothing | It looks for the token's own record of the move, and says "Done" only after comparing both balances |
| **A wallet could carry out a step that looked cancelled** | The app said "nothing changed", and a repeat would do it twice | Only an empty cancellation counts as one |
| **A deposit sent again with a higher fee was never recognised** | The app kept saying "not confirmed", so you might deposit twice. This flaw was older than the new step | The app follows the new transaction. If the network does not know it, the app says so instead of waiting for ever |
| **The same deposit could be sent twice** | While a step was still waiting on the network, pressing Deposit again saved the amount a second time, or showed another public amount. Withdrawal requests and conversions had the same flaw. All of it was older than the new step | The app refuses a new one while an earlier step waits. If it does not know how the last deposit ended, it stops the next one once and asks you to look at your numbers |
| **A late check could never finish** | Public nodes forget old balances after about a minute. Whoever chose "Check again" later than that was told "not confirmed yet" for ever, although the money had arrived. This was older too | The app says that the deposit got through and that your numbers show it |
| **A typed amount turned into the whole balance** | After a look at another tab, you could make more private than you wanted | Your amount stays |

Our tests had gaps too. Some checks could have been removed without any test noticing. Each now has a test, and a [planted fault](security.md#we-broke-it-on-purpose) that proves the test works.

## The new choice: Lock money already saved

Later the same day the app learned to [lock money that is already in a goal](using-blintra.md#locking-a-goal), also after a refresh. The vault always allowed this, and it did not change. Before publishing it we attacked the change from four sides: the money, the privacy, the person using it, and damage to what already worked. Then we tried to disprove every finding. We found no way for anybody else to lock, move or read your savings through it. These were real, and they are fixed:

| What was wrong | How it could hurt | What we did |
| --- | --- | --- |
| **A second lock could be sent while the first one still waited** | The first one wins, and nobody can undo it. You could agree to 3 days and be locked for 30 | The app refuses a new lock while an earlier step waits |
| **A withdrawal could be asked from an old screen** | If you had locked the goal in another window, the app still said that your money was set aside. Nothing was, and the network fee was spent. This was older than the new choice | The app first compares the goal with what the screen showed |
| **Locked money could look free for a moment** | Public nodes can be one block behind. Right after a lock, the page could say "not locked yet". This was older too | The app refuses an answer from before your own last step, and asks again |
| **"Locked" was said because the wallet said so** | Some wallets report success when nothing happened | The app reads the lock from the vault first |
| **A flexible goal turned into a planned lock** | After one short lock, the app offered only the same number of days again | The goal stays flexible, and every new lock is a free choice |
| **Advice that could not be followed** | "Restore your plan first" had no button once you had made another goal | The app says where to look in each case |

Each of these has a test, except the last one. The risky ones also have a [planted fault](security.md#we-broke-it-on-purpose).

## The calmer screens

The last change of the day took no function away. It [puts one next step first](design.md#calm-by-default) on every money screen. Neither the vault nor the encryption changed. All our tests passed, and then two reviews of the code still found real mistakes. None could lose money. Most were in messages that were meant to help:

| What was wrong | How it could hurt | What we did |
| --- | --- | --- |
| **The next step stood still** | A dashboard left open kept saying "Nothing to do until 5:56 PM" after that time had passed | It changes by itself when the round ends or a payout is ready |
| **A finished deposit turned back into an empty form** | This happened after pressing **Show my numbers**. You could wonder whether the deposit had worked, and send it twice | "Deposited" stays until you choose to move on |
| **The page was silent when it could not read the balance** | You would wait for a number that was not coming | It says so, and lets you try again |
| **Collecting one withdrawal ended the reminder of another** | You could forget a round that still held your money | The reminder ends only when a look at your wallet shows that nothing is open |
| **"Deposited" could show the total of another goal** | If you picked another goal while a deposit was on its way, you saw that goal's total under the good news | The page goes back to the goal that got the money |
| **A deposit that arrived while you were on another page changed the goal you had picked there** | Our first repair of the fault above did this. Your next deposit could have gone to the wrong goal | The goal you picked stays. Only the Deposit page goes back to the goal that got the money |
| **The last look before a withdrawal could promise a round that had already ended** | Your request would have been refused, or would have gone into the next round | It says that the round has ended, and the button is off |
| **Declining a lock sounded like a lost deposit** | Right under "Deposited" stood "Nothing was sent", so you might have paid twice | The message says that the deposit arrived and that it is only about the lock |
| **The dashboard called the reading signature free and harmless again** | The same half-truth we had [corrected before](#what-we-found-and-fixed) | It says what the signature opens, and to sign it only here |

All except the last one have a test now, and a [planted fault](security.md#we-broke-it-on-purpose) that proves the test notices. The lesson for us: a test checks what you thought of. Somebody has to ask what you did not.

## The new choice: Prove a lock

*On BSC Testnet since 2 January 2027. [The first real proof](https://testnet.bscscan.com/tx/0x88475289a2a9a16c226f8e36a383752b4efcc6a639d0decb60fc6cb1c4f228ab): we looked for the number and the amount in everything it made public, and neither can be read there. Our demo saver had already made the amount of that lock public for the [demo page](https://blintra.vercel.app/demo).*

A saver can show one person that a lock holds at least some number, [without showing the amount](../contracts/contracts/LockProof.sol). It is a small separate contract. It holds no money, nobody controls it, and the vault did not change. Three reviews attacked it from the side of the contract, the app and a first-time reader. Then others tried to disprove every finding. These survived, and they are fixed:

| What was wrong | How it could hurt | What we did |
| --- | --- | --- |
| **The contract accepted a number without an encryption proof** | A changed page could have passed on the saver's whole amount as "the number", and the reader could have opened it. Only with the saver's own confirmation, but they would not have known | The contract refuses it |
| **The saver was not told that the link shows their wallet address** | The reader could connect a real person to everything that wallet does in public | The form says so before the wallet opens |
| **"Ask the person to confirm the address" proved nothing** | The address is in the link, so anybody who got it could confirm it | The page says that anybody can pass the link on |
| **The link appeared only after the wait** | It exists nowhere else. Closing the page too early lost it, while the public step stayed | It appears as soon as the step is sent, marked as not confirmed |
| **A wallet that locked itself deleted the links** | The saver had to pay for a new proof | They wait, unseen, for the same wallet. No other wallet sees them |
| **Jumping to the content with the keyboard removed the key from the address** | The answer disappeared | The address stays as it is |
| **"Yes" could stay on screen after the lock had ended** | The money could already be gone | The time counts from the look at the network, not from the answer |
| **A link could come back after disconnecting** | A step that was still running put it back, for the next person at the same device | After a disconnect nothing brings a link back |
| **Every declined step emptied the form** | The saver had to choose and type again, and could pick the wrong lock | The form keeps both |

Trying it on the real network found one more. The public node does not answer questions about the newest final block by its name, only by its number. Every local test had passed.

**What it gives away.** Everybody can see that a proof was made, for which goal, and when. The app makes no proof that would say no, so they can guess that the answer is yes. They see neither the number nor the amount. A proof cannot be taken back.

## Still open in the app

**A rare way to lose sight of a conversion.** If a wallet with an add-on replaces the first step of a conversion with a step of its own, this browser can forget that conversion. The money is safe. Copy the transaction hash from your wallet, and [finish it from Activity](using-blintra.md#when-something-goes-wrong).

**Two packages.** Installing the web app shows high-severity warnings from npm. They come from two packages. One belongs to a WalletConnect option that is switched off, and the faults in the other concern programs outside the browser. We did not find either in the files we built for the website. We have not updated them yet.

## What only a new vault can fix

The live vault cannot be changed by anybody. That protects savers from us, and it also means these stay until there is a new one.

| Weakness | What it means for you | Until then |
| --- | --- | --- |
| **Anyone can cancel a round that nobody calculated for an hour** | Your savings come back whole and Blintra takes no fee. You have to ask again and pay the small network fee again. A stranger could keep doing it to somebody who never returns in time | Finish the round yourself within the hour. One press is enough |
| **If tokens ever go missing, the first to collect is paid first** | The equal share covers a shortage in the vault's own books, not tokens taken from outside. The first to collect is paid in full, also from what others saved later. That saver could work out how much is left and each later deposit | It takes a fault in the token, its owner or Zama's operators |
| **A withdrawal cannot start while Zama's service is down** | You wait. A request made before can still be finished and collected, but only by calling the vault directly. Our app needs the service to show it | Nothing is lost. We have not tested a real outage |
| **1,000,000 deposits close the vault to new ones** | New savers could be kept out on purpose | Withdrawals carry on |
| **Somebody can close an idle round** | Your request fails once, until the round is finished | Anyone can finish it |
| **The public health check is not guarded, and one old switch always says no** | Nothing today. If the token's owner changed its code so that it calls the receiver, somebody could make the check publish a false no. No money would move | We read the right switch |

Private tokens sent straight to the vault's address, without a deposit, cannot be returned. The vault never learns who sent them. Always save through the app.

**One switch is not ours.** Zama can turn on a list of admitted contracts. It was off on 1 January 2027, and our vault is not on it. Turning it on would stop withdrawals until the vault and the token are admitted. Asking for that is on our [roadmap](roadmap.md#next-on-the-testnet).

We do not plan to replace the vault for these during the hackathon. Savers would have to move their money, and none of these lets anybody take it while the vault holds all its tokens. They come first in the [next version](roadmap.md#in-the-next-version-of-the-vault).

## What we could not check

- **Make it private on the public testnet.** We tested it on a local network. Its two public steps are the same two that our deposit on the testnet already made.
- **The real encryption under attack.** Our attack tests run on Zama's local simulator, which does not really encrypt. On the public testnet we only read, and used the app with our own wallet.
- **A proof.** We have tests and reasoning that the books always balance. We have no mathematical proof.
- **Zama's own contracts, operators and services,** and who can upgrade the test token, how fast.
- **Real savers over months.** There is no such data yet.
- **Real phones, and wallets and browsers beyond Chrome.**
- **Our own blind spots.** Only somebody independent can find those.

## Repeat it

From the `contracts` folder, without a wallet or an account:

```sh
npm ci
npx hardhat test test/attack-money.test.ts test/attack-secrets.test.ts
npx hardhat test test/attack-doors.test.ts
```

Each line takes a few minutes. [We also break the code on purpose](security.md#we-broke-it-on-purpose) to see whether the tests notice.
