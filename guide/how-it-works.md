# How Blintra works

## The parts

| Part | What it does | Where |
| --- | --- | --- |
| Website | Screens, plans, calculations, encryption and decryption. It has no server of its own and no accounts | [`web/`](../web/src), [`landing/`](../landing) |
| Vault | Holds the tokens and keeps every balance encrypted | [`contracts/contracts/`](../contracts/contracts) |
| Lock proof | Compares one lock with a number its saver chose. [A small separate contract](https://testnet.bscscan.com/address/0x804856200923E2E6E69acEE697201648aeFE1bb4) that holds no money | [`LockProof.sol`](../contracts/contracts/LockProof.sol) |
| Private token | cUSDCMock, a wrapper around the public test token USDCMock | Existing test contract on BSC Testnet |
| Zama Protocol | Calculates on encrypted numbers and decrypts only for people with permission | External service |
| Your wallet | Signs every step. Blintra never sees its keys | Yours |

The vault is one contract, built up from four small files:

| File | Job |
| --- | --- |
| [`WithdrawalQueue.sol`](../contracts/contracts/WithdrawalQueue.sol) | Deposits, rounds, the equal share, settlement and payout |
| [`SavingsVault.sol`](../contracts/contracts/SavingsVault.sol) | Keeps locked money apart, refuses the same encrypted request sent twice, removes every administrator |
| [`GoalVault.sol`](../contracts/contracts/GoalVault.sol) | Separate goals, locks per goal, and refunds to the goal the money came from |
| [`BlintraVault.sol`](../contracts/contracts/BlintraVault.sol) | The live version: public deposit limit, short pause, and steps anyone can call |

`VaultCouncil.sol` and `ReserveCheck.sol` are earlier experiments for local tests. The live vault does not use them, and the council vaults refuse to run on a public network.

## Encryption in plain words

An encrypted number on the blockchain is a reference to a locked box. The contract can tell Zama's network "add box A to box B" and receive box C. It never learns what is inside.

- **Writing.** Your browser encrypts the amount and adds a proof that it is a valid number, made by you for this contract. Somebody who copies it cannot use it.
- **Calculating.** The vault adds, subtracts, multiplies and compares with functions such as `FHE.add`, `FHE.sub`, `FHE.mul` and `FHE.le`. It cannot branch on a secret, so it calculates both outcomes and picks one with `FHE.select`.
- **Reading.** Every box has a list of who may open it. Your balance lists you and the vault. If you prove a lock, the proof contract joins the list for that lock. Reading takes a free signature from your wallet. In Blintra it is valid for one day and only for this vault and its token. [Why you should sign it nowhere else](privacy.md#the-reading-signature).

One consequence surprises people: **the vault cannot refuse a request because it is too large.** An error would reveal something about your balance. It cuts the request to what you hold, without saying so, and the app checks the amount before you send it.

## The life of a deposit

1. The app reads the vault's code and compares it with the [published record](../web/src/deployment.json). If it differs, no step that touches your money can start.
2. It encrypts your amount first. If encryption is not available, it stops before asking for any permission.
3. Your wallet permits exactly the amount to be made private. No larger permission stays open.
4. The public tokens become private. This amount is public.
5. The encrypted deposit goes to the vault with the number of your goal. That number is random. It contains no name.
6. The vault accepts it if it is at most 1,000, and returns it otherwise.
7. The app reads your wallet and your goal in the block before and the block of the deposit. Both must have changed by exactly your amount.

The vault also accepts deposits without a goal from people who call it by hand. The app does not show those. `request` brings that money back. If it was locked, call `releaseTerm` first, or `releaseEarlierTerm` if the lock was repeated.

**Making money private before a deposit** uses steps 3 and 4 alone. Before them, the app asks for your reading signature, so that nothing becomes private that you could not read. After them, it looks for the token's own record of the move and compares the block before with the block of the step: your private balance must have gone up, and your public balance down, by exactly that amount. A later deposit from that money skips steps 3 and 4, so nobody sees an amount.

## The life of a withdrawal

1. **Request.** An encrypted amount leaves your goal and joins the open round. Everybody can see that you asked, not how much.
2. **Close.** A round lasts five minutes. An empty round restarts when somebody asks, unless somebody has already closed it. Then anyone can finish it first. If others already asked in a round that has ended, anyone can finish it at once, and the next one opens.
3. **Calculate.** Anyone can finish the round. The vault finds the [equal share](the-maths.md) and sets the money aside.
4. **Wait.** One minute passes before payouts open. The app calls it checking time. It is a fixed delay.
5. **Collect.** Your payout moves to your wallet, still encrypted. Any part that could not be paid returns to the same goal.

If nobody has calculated a closed round after an hour, anyone can cancel it, even when nothing is wrong with it. Your savings come back whole and Blintra takes no fee, but you have to ask again and pay the small network fee again. Each request then goes back to its goal once the saver, or anybody else, settles it. The app shows the saver a button for the return. Cancelling itself has no button yet, so it means calling the contract directly.

## Why rounds, if the vault does not lend?

Today the vault always holds enough cash for every flexible goal, so each round pays in full, minus the fee of 1/256. The rounds are the safety rule for a pool that can run short, for example one that lends. We built and tested that rule first because it is the hardest to add later. The price is a wait of about six minutes.

## Who can do what

| Who | Can | Cannot |
| --- | --- | --- |
| Saver | Everything with their own goals | Touch anybody else's |
| Anyone | Finish a round, settle a request for somebody, cancel a stuck round, publish a past round's share | Read an amount or redirect a payout |
| The wallet that deployed the vault | Pause **new deposits** for one day, then wait three days. `depositsOpen` shows whether they are open. `depositsPaused` is left over from an older design and always says no | Take, move, freeze or read savings, pause withdrawals, or change the code |
| Zama's key operators | If enough of them acted together: decrypt, or report false amounts and take the test tokens | Change the vault |
| Whoever controls the cUSDCMock token and Zama's testnet contracts | Replace that code, have the token paused, block an address, or admit only contracts on a list. That could stop withdrawals, move the test tokens or expose amounts | Change the vault |

## What the website contacts

The site's own security rules allow only these, and nothing that tracks visitors: the site's own host, a public BSC Testnet connection, Zama's testnet service and key files, and a public Ethereum test network connection that confirms Zama's keys. Each of them can see your IP address.
