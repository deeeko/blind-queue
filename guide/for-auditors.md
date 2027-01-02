# For an outside auditor

Blintra has had a [check by its own builder](self-check.md) and no independent audit. This page is the package for whoever does the first one. It is written so that you can start without asking us anything.

## What to look at

| Item | Value |
| --- | --- |
| Code | Commit [`5361c4f`](https://github.com/deeeko/blintra/tree/5361c4f/contracts/contracts). The four files below have not changed since |
| Contract | `BlintraVault` at [`0xA00BCF53800594b49BaAa4617DFC53cf8F22e1Ad`](https://testnet.bscscan.com/address/0xA00BCF53800594b49BaAa4617DFC53cf8F22e1Ad), BSC Testnet (97), block 151762161 |
| Published source | [Sourcify](https://repo.sourcify.dev/97/0xA00BCF53800594b49BaAa4617DFC53cf8F22e1Ad), a match |
| Hash of the running code | `0xc37fe542082c77ffabdc171c64492695b241aa5a8ad36b37da3c6f2a6c3550c5` |
| Hash of the creation code | `0x8bca01e0a10d73f6da10c05cddc415e7c95a442eac063693188869cff5f9ce59` |
| Compiler | Solidity 0.8.27, optimizer on with 200 runs, EVM version `cancun` |
| Libraries | `@fhevm/solidity` 0.14.9, `@openzeppelin/confidential-contracts` 0.5.3, `@openzeppelin/contracts` 5.6.1 |
| Upgrades | None. A fix means a new vault |

The first of the four files below had another name when the vault was deployed. Sourcify lists it under today's name, as a match and not an exact match. Compiling this commit gives the same instructions but a different source record at the end, so the two hashes above will not come out equal. `match.mjs` compares the instructions and says so.

| In scope | Lines | Job |
| --- | --- | --- |
| [`WithdrawalQueue.sol`](../contracts/contracts/WithdrawalQueue.sol) | 440 | Deposits, rounds, the equal share, settlement, payout |
| [`SavingsVault.sol`](../contracts/contracts/SavingsVault.sol) | 156 | Locked money kept apart, repeated inputs refused, roles removed |
| [`GoalVault.sol`](../contracts/contracts/GoalVault.sol) | 134 | Goals, locks per goal, refunds to the right goal |
| [`BlintraVault.sol`](../contracts/contracts/BlintraVault.sol) | 126 | Public deposit limit, pause, steps anyone can call, the fixed addresses |

**Not in scope:** the older council parts inside those files (`CouncilControl`, and the contracts `SavingsVault` and `GoalVault`), which the live vault does not contain, `VaultCouncil.sol` and `ReserveCheck.sol`, which are not live, and everything in `contracts/contracts/test`. The website in [`web/`](../web/src) is worth a review of its own, because whoever can change it can ask a saver for any signature. Its money code is [`vault-client.ts`](../web/src/logic/vault-client.ts). `makePrivate` never calls the vault. [What we found in it](self-check.md#the-new-step-make-it-private). Locking money already saved does. [What we found there](self-check.md#the-new-choice-lock-money-already-saved). The newest part, `prove`, only reads the vault.

Separate from the vault, [live since 2 January 2027](https://testnet.bscscan.com/address/0x804856200923E2E6E69acEE697201648aeFE1bb4): [`LockProof.sol`](../contracts/contracts/LockProof.sol), 63 lines. It compares one lock with a number that its saver chose, and lets one address open the answer. It holds no money and has no owner. [What we found in it](self-check.md#the-new-choice-prove-a-lock).

## Who can call what

| Caller | Power |
| --- | --- |
| Saver | Deposit, move between goals, lock, release a finished lock, request, withdraw or collect, share the free balance with one person. Only their own money |
| Anyone | `close`, `compute`, `finishRound`, `settle`, `voidRound` after an hour, `checkHealth`, `discloseShare` |
| The token | `onConfidentialTransferReceived`, which records a deposit |
| The deploying wallet | `pauseDeposits` for one day, then a wait of three days, and `resumeDeposits` |
| Nobody | Every function that needs a role, such as `proposeLend` and `setFreezeList`. The constructor gives the roles to the vault itself and removes them in the same step. `discloseFreezeList` and `renounceRole` can be called but have nothing to act on |

Times are fixed: a round lasts 5 minutes, payouts open 1 minute after the calculation, and a closed round can be cancelled after 1 hour.

## What must always be true

1. The tokens the vault holds are at least cash, plus money set aside for payouts, plus locked money. They are equal unless somebody gives tokens away.
2. The room that is left equals the ceiling of 1,000,000,000 tokens minus everything owed to savers.
3. No encrypted addition or subtraction wraps around.
4. One request is settled once, and one payout is collected once.
5. While the vault holds all its tokens, nobody gets permission to read a number that depends on another saver's money, with four exceptions: a balance its owner shares with `shareMyBalance`, the share of a past round (`discloseShare`), the two yes/no answers of `checkHealth`, and the yes/no answer of a lock proof, which its saver gives to one address through the separate `LockProof`. In the live vault that share is always 256/256.
6. Locked money is never counted as cash for a round, and no lock opens early.
7. Everybody in a round gets the same fraction, rounded down, and a request is never paid more than it asked. From each payout the vault keeps 1/256, rounded down.
8. No call reveals through an error, an event or its computation cost whether a hidden amount was large enough.
9. Nobody can stop a withdrawal for good, apart from the outside services named below.

## What we already know

These are in the live vault. Details and the rest are in [our own check](self-check.md#what-only-a-new-vault-can-fix).

- Anyone can cancel a healthy round if nobody calculates it within an hour. The savings come back whole, and the saver has to ask again and pay the network fee again.
- If tokens go missing from the vault, the first to collect is paid first. The equal share works on the vault's own books, not on the tokens it holds. An older payout is then paid from newer deposits, and that saver could work out what is left and each later deposit.
- 1,000,000 deposits close the vault to new ones, and a deposit cannot be refused for being empty.
- A withdrawal request needs an encrypted input, so it cannot start while Zama's service is down.
- Private tokens sent with a plain transfer, outside a deposit, are never credited and cannot be returned.
- `checkHealth` has no guard against being called in the middle of a payout. It matters only if the token ever calls the receiver of a plain transfer.
- The fees stay in the vault for good. Nobody can take them out, including us.
- The live vault cannot lend, so every round pays 256/256. The shortage branch is tested with pools made short on purpose, using `QueueHarness`.
- Zama can turn on a list of admitted contracts. It was off on 1 January 2027, and the vault is not on it. Turning it on would stop withdrawals until the vault and the token are admitted.
- `depositsPaused` belongs to an older design and always says no. `depositsOpen` is the right reading.

## What the vault depends on

- **Zama's contracts and operators.** Key operators, the calculation service, the list of permissions. Their code is outside this repository, and we could not compare the live versions with published source.
- **The test token** `0xbD875FBC6048461f703691793049Da082CeF9e78`. It can be upgraded, paused, and can block an address. On 1 January 2027 it ran the code at `0xc2200ccdb8900a7678f0223528536332c2496795`, whose source is on Sourcify, and its owner was a DAO contract that also owns Zama's permission contract. It is not ours. A version for real money needs a review of its own token.

## Run everything

Run these on the newest `main`. The attack tests were added after `5361c4f`, and the four contracts are the same in both. You need Node.js 24.22.3, npm and Chrome, on Windows or Ubuntu. No wallet, key or account.

```sh
npm --prefix contracts ci
npm --prefix web ci
node scripts/verify.mjs              # everything
node contracts/ops/deploy/match.mjs  # the live vault against this code, read only
```

One file at a time, from `contracts/`:

```sh
npx hardhat test test/attack-money.test.ts      # random savers against a second model, with the live times. SEEDS=5,6 for others
npx hardhat test test/attack-doors.test.ts      # every door, state and caller. STATES=0,1 for a part
npx hardhat test test/attack-secrets.test.ts    # three hostile wallets against one saver
npx hardhat test test/open-vault.test.ts        # the rules of the live version, with longer times
```

These four files use `OpenHarness`: the same vault with a local token, times the test chooses, two extra readings, and one function that jumps the deposit counter. The browser journeys in `live-journey.test.ts` use it too, with the live times, and `deploy-page.test.ts` runs the vault's own creation code. Most of the other tests use older test contracts. All of them run on Zama's local simulator, which does not really encrypt.

## Questions we would pay to have answered

1. Can it be proven, not only tested, that the books always equal the tokens and that nothing wraps around?
2. Is the local simulator hiding a difference to the real network that matters here?
3. What happens with damaged proofs, floods of requests, an outage in the middle of a round, or a chain that reorganises?
4. Who can upgrade the token and Zama's contracts, how fast, and who would notice?
5. What can be worked out about real savers over months, with many wallets?
6. Did we share a blind spot between building and checking?

## Contact

Report anything sensitive [privately on GitHub](https://github.com/deeeko/blintra/security/advisories/new). Everything else can be an [issue](https://github.com/deeeko/blintra/issues).
