# Using Blintra

From nothing to a goal, a deposit, a withdrawal and public tokens again. Everything is test money. Allow ten to fifteen minutes.

## Before you start

- **A browser wallet** such as MetaMask. Make a new one for testing. Never use a wallet that holds real money.
- **BNB Smart Chain Testnet** (chain 97) selected in that wallet.
- **A little tBNB** for network fees. It is free test money. BNB Chain's online faucet refuses a new, empty wallet, because it wants to see 0.002 real BNB, so a new wallet has to ask through [BNB Chain's Telegram bot or Discord](https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/#request-tbnb-via-discord-or-telegram). Connect your wallet first (step 2). If it has almost no tBNB, **Deposit** shows the button **Ask for free tBNB**, and so does Dashboard for a new, empty wallet. It copies the request for you and opens BNB Chain's page. They will see your account name beside your wallet address. Or ask somebody who has tBNB to send you 0.01. The three steps of the first public deposit cost about 0.0002 tBNB together. The whole journey needs well under 0.01.

Blintra never asks for a password, a private key or a recovery phrase. If a page does, it is not Blintra.

## 1. Plan a goal

Open [Savings](https://blintra.vercel.app/savings), choose **Set a savings goal**, then enter a name, a target and how much you want to save each week or month. You can do this without a wallet. The name and the target stay in your browser.

Choose **Flexible** to withdraw whenever you like, or **Locked** to plan a lock of 1 to 365 days.

## 2. Connect and deposit

1. Choose **Connect wallet**, read the agreement and pick your wallet. Connecting signs nothing and sends nothing.
2. Open **Deposit** and choose **Show my numbers**.
3. Choose **Get 1,000 test USDCMock** if you have none, and approve it in your wallet. This is a free test token.
4. Better for your privacy, and optional: **make the money private before you save.** [How](#make-money-private-when-it-arrives).
5. Enter an amount, up to 1,000 at a time. If it fits inside your private money, it shows no amount. Otherwise **What others will see** shows a round amount instead of your exact one, or your whole balance if it is small. Keep it, unless you have a reason not to.
6. Choose **Deposit** and approve it in your wallet. From private money this is one confirmation. Otherwise there are three: a permission for exactly the public amount, making it private, then the encrypted deposit.

If the public amount was larger than your deposit, the rest stays private in your wallet. Your next deposit uses it first. If it covers the whole deposit, no amount is shown.

Blintra says "Deposited" only after it has compared your wallet and your goal before and after, and both moved by the same amount. The form is then replaced by the new total. Choose **Back to dashboard**, or **Deposit more** for another one.

### Make money private when it arrives

Do this when money has arrived, not when you need it. Later deposits that fit inside it then show no amount and take one confirmation instead of three.

1. Choose **Show my numbers** on Dashboard or Deposit, then **Make … private**, shown with your public balance. You do not need a goal yet.
2. The form starts with the whole balance. That gives the least away, because everybody can see that balance already. If you leave out what you will spend soon, make clearly more private than you plan to save. Otherwise the amount shows your plan. Turning money back shows an amount again.
3. Choose **Make this amount private** and confirm twice. If your wallet asks for a signature first, it is free and lets this page read your amounts for one day. It comes first so that no money becomes private that this page could not read.

**What private means.** The money stays yours and stays in your wallet. Only its amount is encrypted. Your wallet app may not show it. Others still see your address, when you move it, and each amount you turn private or back. They do not see how much is left or how much of it you save, but [they can guess](privacy.md#what-someone-could-still-guess). It is not locked and earns nothing. To spend it, [convert it back](#5-turn-it-back-into-public-tokens) first.

It is not saved in a goal until you deposit it. **Wallet balance** on Dashboard counts both kinds and says how much is public and how much is private. **Saved**, below it, is what your goals hold.

If you save more than you made private, the app needs a public amount again and says so before you confirm.

## 3. See your savings

Choose **Show my numbers** on Dashboard, Savings, Deposit or Withdrawals. Your wallet may ask for a signature. It is free and moves nothing: it tells the decryption service that this page may read your amounts for one day. **Sign it only on blintra.vercel.app.** [Why](privacy.md#the-reading-signature). The numbers hide again when you open another page, when you leave the tab, after 15 minutes, or when you choose **Hide my numbers**.

## 4. Withdraw

1. Open **Withdrawals**, choose **Show my numbers**, enter an amount and choose **Ask to withdraw**. Check the fee and what you will get, then choose **Confirm request**. A request cannot be cancelled.
2. The round closes five minutes after it opened. Anyone may then choose **Finish round**, shown with its number. It does not have to be you. Best do it within an hour: a round left unfinished longer can be cancelled by anyone, and then your money returns to its goal without a fee.
3. After one more minute, choose **Collect**. The money is now in your wallet, still private.

You can close the page while you wait. Blintra shows the time to come back. On your next visit with the same browser and wallet, Dashboard says that you asked to withdraw and when, without an amount. **Show my numbers** tells you whether it is still open. To ask for a second amount meanwhile, open **Withdraw more** below the first request.

The fee is 1/256 of the payout, about 0.39%. Withdrawing 100 pays 99.609375.

## 5. Turn it back into public tokens

This is optional. In **Withdrawals** choose **Convert to USDCMock**, enter an amount and choose **Convert this amount**. Everyone can see that amount, so a round part gives less away than everything at once. It takes two wallet steps.

Our own wallet has [done this on the public testnet](https://testnet.bscscan.com/tx/0x5bd75b42e91d4254d7eac7bdc08933a07ee4a6d84ad7af40a1d5fe4fcf9b87f0).

## Locking a goal

A lock keeps the money in a goal until a date you choose, 1 to 365 days away. **Nobody can open it early, including you and us.** Keep money you may need in an emergency in a flexible goal.

**With a goal you created as Locked.** Choosing Locked only plans the lock. Your money is not locked until you start it. Right after the deposit, choose **Start the 30-day lock** (with your number of days), check the amount and the end date, then choose **Confirm lock**. You find the same button in **Savings** later, after **Show my numbers**.

**With money you already saved.** This works for a goal you created as Flexible, and also when the plan is gone after a refresh. In **Savings** choose **Show my numbers**, open **Lock money already saved**, choose the goal and enter the days.

After a refresh the page shows a short number instead of the goal's name. If that money could be your emergency fund, find out first: save a copy with **Keep plans on this device** after each new goal's first deposit, and choose **Restore copy** when you come back.

A lock covers the money that is in the goal when it starts. Later deposits stay flexible. Others can see when it starts and ends. The amount stays encrypted. When it ends, choose **Release to this goal** in Withdrawals. Then withdraw as usual, or lock the money again.

### Prove a lock without showing the amount

Somebody wants to know whether you have enough put aside, and you do not want to say how much you have.

1. In **Savings** choose **Show my numbers**, then open **Prove a lock without showing the amount**. You only see it while a lock is running.
2. With several locks, choose one. Enter the number they asked for, not your full amount.
3. Choose **Make the proof**. The first time for each lock your wallet asks twice: once to let the proof contract compare this lock, once for the proof. It cannot move your money.
4. Choose **Copy link** before you refresh or disconnect, because the page then forgets it.

Whoever opens the link reads that at least this much is locked, until when, and your wallet address. They need no wallet. Anybody who has the link can open it, so send it to one person. For another lock or another person, make another proof. You cannot take a proof back.

## When something goes wrong

| What you see | What it means |
| --- | --- |
| You cancelled in your wallet | The message says where your money is. For a deposit, enter the same amount to carry on. For a conversion, choose **Finish conversion** in Withdrawals. |
| We can't tell yet whether this went through | The network or your wallet did not answer. Look in your wallet's activity, then choose **Show my numbers** to see the result. Do not repeat the step before that. |
| Your deposit was sent, but it is not confirmed yet | Choose **Check again**. Do not send another. |
| Your earlier deposit was not checked to the end | You entered a deposit while the page did not know how the last one ended. Nothing new was sent. Look at your numbers. If the earlier one arrived, you may not need this one. |
| The network does not know this transaction | Your wallet may have sent the deposit again under another number, or never passed it on. Look in your wallet's activity and choose **Show my numbers**. Deposit again only if the money has not arrived. |
| Your deposit is on the network, but… | It got through. The page could not compare your balances, because it checked too late or because something else changed in the same block. Choose **Show my numbers** to see the result before you send another. |
| The date or time of this device looks wrong | Nothing was sent. Private money is read with a permission that lasts one day. Correct the clock, then try again. |
| Your wallet did not allow exactly this amount | Your money did not move. Your wallet let you change the amount. Try again and keep the one it suggests. |
| Your wallet still has an earlier step waiting on the network | Nothing was sent. Let the earlier step finish, or speed it up in your wallet, then try again. |
| Your money is private now. This page could not check your private balance yet | The step worked. Only the check afterwards did not. Choose **Show my numbers** to see your private balance, and do not repeat the step before that. |
| The network has not confirmed this step for good yet | It is probably done, but the network can still take it back. Wait a minute and choose **Show my numbers**. Repeat it only if the money is still public. |
| Your balance changed. Enter the amount again | Nothing was sent. Your goal or your wallet is not what this page last showed, for example because you locked the goal or moved money in another window. Look at the new numbers first. |
| Your wallet finished this step, but the lock did not start | Your wallet reported success, but the vault has no lock for this goal. Your money is still free. Choose **Show my numbers** before you try again. |
| Encryption is not available right now | Zama's service did not respond. Nothing was sent. Try later. |
| Your savings have no name after a refresh | Names live in your browser tab. The money is safe. Before you close or refresh, open **Keep plans on this device** in Savings and choose **Save copy**. Your wallet asks for two free signatures: one to lock the copy, one to check that it will open again. Afterwards, connect the same wallet and choose **Restore copy**. |
| You sent private tokens straight to the vault's address | They cannot be returned. The vault only records money that arrives through a deposit, so always save with **Deposit** in the app. |
| A conversion seems lost | Copy its transaction hash from your wallet. Open **Activity**, paste it under **Transaction hash** and choose **Check receipt**. Then open Withdrawals, choose **Show my numbers** and **Finish conversion**. |
