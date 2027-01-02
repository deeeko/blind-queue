# Privacy: what is hidden and what is not

Blintra hides **amounts**. It does not hide **that you use it**.

![Left, what a saver sees, with sample numbers: an emergency fund with 250 of 400. Right, what everyone else sees of a real testnet deposit: a wallet, a time, a fee and an encrypted amount.](images/two-views.png)

## Always public

- Your wallet address and every step it takes, with the time and the network fee.
- How many goals you have, the random number of each goal, and which one a step uses.
- When a lock starts and ends.
- That you proved a lock, for which goal, and when. Neither the number you proved nor the amount.
- How many wallets asked in a round.
- Every amount you turn from public into private tokens, or back.

One round after a payout opens, anyone can publish the share of that round, such as 109/256. It shows whether the pool was short. Anyone can also make the vault answer two questions with yes or no: does it hold the tokens it should, and do they cover what it owes? None of this shows an amount.

## Always encrypted in the vault

- The amount in each goal, and the amount under each lock.
- Every request and every payout.
- The total requested in a round, and the cash the vault holds.

Your goal amounts can be opened only by you and the vault. If you prove a lock, a small contract may also compare the amount under that lock. It has no function that shows the amount to anybody. The private token contract also has permission for the amounts that move in and out, and for your private wallet balance. No person has permission for a total that includes somebody else's money. The vault and the token contract do.

## Never sent anywhere

The names and targets of your goals, your plans, and what you type into Savings Planner or Reserve Check.

## What someone could still guess

| Situation | What they can work out | What Blintra does |
| --- | --- | --- |
| You save 250.50 from a wallet with 1,000 | That you save more than 100 and at most 500 | Shows 500. The rest stays private in your wallet |
| You save 10 from a wallet with 30 | That you save at most 30, which they knew from your balance | Shows all 30. Saving 3 or 30 would look the same |
| You convert a payout to public tokens | The amount of that conversion | Offers round parts, and warns when a part is nearly everything |
| You convert everything that was left over | The deposit, by subtraction | Warns before the conversion, and already at a deposit that needs a public amount |
| You make money private when it arrives, and save from it later | That your savings are at most what you made private. Not how much, and not when it is used up | Offers it on Dashboard and Deposit, starting with the whole balance. [How much this helps](the-maths.md#the-public-amount) |
| You save the same amount every week, and make money private only when a deposit needs it | The amount, after some months | Says so in the risks. Making it private when it arrives prevents this |
| You keep adding public money during deposits | Your total savings, to within about 100 to 500 at each step. Different amounts do not change that | Uses private money first, so some deposits show nothing |
| You convert some of it back to spend it | That you saved at most the rest. All conversions count together | Says before you make money private that converting shows an amount again, and before you convert that everyone can add up all of them |
| You send exactly your savings plan to this wallet | The plan, because your balance is the plan | Nothing. It works best for money that also covers other things |
| You withdraw everything and convert all of it | The amount, because the fee is always 1/256 of it | Warns before the conversion. Keep some private |
| You ask BNB Chain for test BNB | They see your Telegram or Discord name beside your wallet address, never your amounts | Says so before you press the button. Use a wallet made for testing |
| Test tokens go missing from the vault, which takes a fault in the token, its owner or Zama's operators | A saver who then collects could learn how much is left, and the amount of each deposit after that | Nothing. Anyone can make the vault say whether its tokens are all there |
| You have only a few dollars | A good guess, because few amounts are possible | Says that guessing is easy |
| You are almost alone in the vault | More than in a busy one | States it in the risks. Only more savers can fix it |
| A public payment arrives in your wallet before a deposit | A likely link between the two | Nothing. That part of the blockchain is public |

## On your own device

| Kept | How | Who can open it |
| --- | --- | --- |
| Goal plans | Only in the open tab, unless you choose **Keep plans on this device** | You, with the same wallet. The copy is encrypted (AES-256-GCM), and the key is made from a free signature each time and never stored |
| Activity | One encrypted list per wallet, padded so its size says nothing. It holds no amounts and no goal names. From it the dashboard can remind you of an open withdrawal, with the date you asked | Anyone who can use this browser |
| Unfinished conversions | The public number of the conversion and your wallet address, encrypted and padded, until it is finished. If somebody else finishes it, until you next show your numbers and the network confirms it | Anyone who can use this browser |
| The key that reads your amounts | Only in the open page. Forgotten after 30 minutes without use and when you close it | This page |
| Numbers on screen | Covered after 15 minutes, when you leave the tab, and on request. Figures worked out from them go too | |

The activity list and the conversions have their key in the same browser. Somebody who copies all of its files, can use your browser, or runs harmful software on your computer could open them, and would find no amounts. A saved plan also needs your wallet, and an exported file needs your passkey. Copies saved before this changed, on 1 January 2027, still have their key beside them. Save the copy again to lock it with your wallet.

No encryption helps against somebody who has your recovery phrase, or who controls your computer while your wallet is open.

## The reading signature

**Show my numbers** asks your wallet for a signature. It is free and it cannot move money. It tells Zama's service that the page holding it may read your amounts. Blintra asks for one day.

Another website could ask for the same thing, for up to a year. Whoever holds such a signature can read your goals, requests and payouts, old ones and new ones, and nothing on the blockchain would show it. So sign it only on **blintra.vercel.app**. If a message, a link or a person asks you to sign it somewhere else, do not.

**Zama's network keeps a public record too.** Zama writes that requests to decrypt are [publicly visible](https://docs.zama.org/protocol/zama-protocol-litepaper/zama-confidential-blockchain-protocol-litepaper). So others may see that your wallet asked to read its numbers, and when. They do not see the numbers.

## Who has to be trusted

- **Zama's operators.** They calculate on encrypted numbers and hold the decryption key in parts. Enough of them working together could read amounts, or report false ones and take the test tokens.
- **The owner of the test token and Zama's contracts.** It is not us. The owner can replace that code, have the token paused, block an address, admit only contracts on a list, or let somebody read every private amount that moved, including past ones. A bad change could expose amounts, block withdrawals or move the test tokens. Nobody can change the vault itself.
- **The website.** We publish it, and a hosting company serves it. A changed page could ask for something false, so read every request in your wallet.
- **Connection providers.** The testnet connection and Zama's service can see your IP address together with your wallet address. The website's host, the store for Zama's public key files and the service that confirms those keys see your IP address. All of them see when you connect. The app believes what the testnet connection reports, so a dishonest one could show a wrong state. It cannot move money.
- **Your wallet app and browser.** They see what you see.

The builder of Blintra cannot read your numbers and runs no server that collects them. We do count public steps on the blockchain, such as how many wallets have saved. We publish totals, never addresses. To count each wallet once, the script keeps their public addresses in a file on the computer that runs it. We do not publish that file. In the vault we can only pause new deposits, for one day at a time.

## Found and fixed: our own first deposit

The first [public deposit](https://testnet.bscscan.com/tx/0x85db3e695244c838a2db40bf88a099a58c7a0faf3052f3e8cd21271a0723f811) hides its amount. But five seconds earlier, the same wallet [publicly made exactly 20 private](https://testnet.bscscan.com/tx/0xfdeea779931258c4bc1eb11dadf6d7fe52d2d6378d7ce672b8fd98ceb992b03c), and later it [converted 19.921875 back](https://testnet.bscscan.com/tx/0x5bd75b42e91d4254d7eac7bdc08933a07ee4a6d84ad7af40a1d5fe4fcf9b87f0), which is 20 less the fee. The encryption worked, and the amount leaked beside it.

We changed the app the same night. This is what the same steps show now:

| Step | Before | Now |
| --- | --- | --- |
| Save 20 from a wallet with 1,000 | Everyone sees 20 | Everyone sees 100. The other 80 stays private in your wallet |
| Save 10 from a wallet with 30 | Everyone sees 10 | Everyone sees 30, the whole balance, which was public anyway |
| Save again | Another exact amount | Private money is used first. If it covers the deposit, no amount is shown at all |
| Take a payout back to public | The whole payout, to the last decimal | Round parts are offered, with a warning when a part is nearly everything |

**See it on the public testnet.** The same wallet saved again after the change. Everyone can see that it [made 100 private](https://testnet.bscscan.com/tx/0x88cd408d6032047414dd0a92172901a7eccb16ce9cda82c0b5b5e5dcde4b423d) and then [made a deposit](https://testnet.bscscan.com/tx/0x5c2cabb599d55f2b9724fc53661cdecfcd35c34d3275aaa2ba912cdddecd9f87). At that moment the chain said "100 at most" and nothing more. [How the amount is chosen](the-maths.md#the-public-amount).

**It did not stay that way.** Later public steps of the same wallet gave more away. Every public step can add to what others know.

A blockchain never forgets, so our first deposit stays readable. New ones do not have to be.
