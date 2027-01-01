# The maths

Every amount is a whole number of millionths, because the token has six decimals. No amount is calculated with floating point.

## One fair share

A round has requests `r₁, r₂, …` with total `R`, and the vault has cash `C`. All are encrypted. Blintra looks for the largest whole number `j` from 0 to 256 with

```
j × R ≤ 256 × C
```

Each saver is then allotted `⌊rᵢ × j / 256⌋`. `⌊ ⌋` means rounded down to a whole unit. Everybody gets the same fraction, `j/256`.

**Why not divide?** `C / R` would be the obvious answer, but dividing by an encrypted number is not available. Multiplying and comparing are.

**Why nine steps?** Trying all 256 values would be too much work for one transaction. In our tests a plain scan of 30 values already hit the limit. Blintra builds `j` one bit at a time, from 256 down to 1. For `k` from 8 to 0 it adds `R × 2ᵏ`, compares, and keeps it if it still fits. That takes nine encrypted comparisons for any input, so the work done says nothing about the result. See [`_findShare`](../contracts/contracts/WithdrawalQueue.sol).

## A worked round

Four savers ask for 700. The pool can pay 300. `109 × 700 = 76,300 ≤ 76,800 = 256 × 300`, and 110 would be 77,000, which is too much. So `j = 109`, or 42.578125%.

| Saver | Asked | Share | Fee | Receives | Returned to savings |
| --- | ---: | ---: | ---: | ---: | ---: |
| Amara | 100 | 42.578125 | 0.166320 | 42.411805 | 57.421875 |
| Ben | 60 | 25.546875 | 0.099792 | 25.447083 | 34.453125 |
| Chen | 40 | 17.031250 | 0.066528 | 16.964722 | 22.968750 |
| Large saver | 500 | 212.890625 | 0.831604 | 212.059021 | 287.109375 |

1.953125 of the cash stays in the pool, because 109 is the last step that fits. The contract produces [exactly these numbers](../contracts/results/worked-example.json), except that Chen ends with 122.968750 there, because he had another 100 saved. The website's own calculation agrees in a [separate test](../contracts/test/parity.test.ts).

## What holds for every round

- **It never promises more than it has.** Shares rounded down one by one never add up to more than the total rounded down: `Σ⌊rᵢj/256⌋ ≤ ⌊jR/256⌋ ≤ C`, where `Σ` is the sum over all savers.
- **Little cash is left idle.** Because `j + 1` did not fit, less than `R/256`, plus at most one millionth per saver, stays behind when cash is short.
- **Order does not matter.** The formula contains no time and no position in a queue.
- **Splitting a request over several wallets never raises the total share.** For two parts `a` and `b`, `⌊a⌋ + ⌊b⌋ ≤ ⌊a + b⌋`. Rounding of the fee can still add about a millionth for each extra wallet.
- **Nothing overflows.** All savings together are never more than 10¹⁵ units. The largest number in the calculation is then 384 × 10¹⁵, still 48 times below the limit of 2⁶⁴. In the live vault, 1,000,000 deposits of at most 1,000 tokens reach exactly that ceiling.

The fee is `⌊share / 256⌋`, about 0.39%. It stays in the vault.

The [numerical checks](../simulation/check_theorems.py) try these rules on hundreds of thousands of random cases. Passing them is evidence, not a formal proof.

## Does an equal share help?

It helps most when a pool runs short and a large saver is quickest to ask. Our [simulation](../simulation/simulate.py) compares it with first come, first served. Take a pool with cash for 30% of its savings. In the first round, small savers who needed money got this part of their request:

| Who asks first | First come, first served | Equal share |
| --- | ---: | ---: |
| The largest saver | 7% | 31% |
| Anybody, at random | 33% on average, and nothing for the unluckiest | 31% for everybody |

So the equal share does not create more money. It takes speed and luck out of it. This is a model with our own assumptions, not a measurement of real savers.

Others solve related problems: [Centrifuge](https://docs.centrifuge.io/user/manager/vaults-and-orders/) fills orders proportionally and [Lido](https://docs.lido.fi/guides/oracle-spec/accounting-oracle/) pays withdrawals in order of arrival. We did not find one that calculates the share on encrypted requests, though we cannot rule it out.

## The public amount

Turning public money into private money shows one number to everyone. Call it `W`. What you save, `S`, should stay out of it. So `W` follows your public balance `B`, which everybody can read anyway, and as little as possible from `S`.

| Your public balance | What everyone sees |
| --- | --- |
| Less than 100 | All of it. Saving 3, 10 or 30 from a wallet with 30 looks the same |
| 100 or more | The smallest of 100, 500 or 1,000 that covers what you need, or else the next full hundred |
| No full hundred covers it, or your balance ends less than 50 above the one that does | All of it. With 1,000 or more a full hundred always fits |

What is left over stays private in your wallet, and the next deposit uses it first.

**How much this hides.** A [test](../web/tests/public-amount.test.mjs) goes through every whole balance from 1 to 1,200 and every whole amount that can be saved from it. With less than 100, every amount up to the balance stays possible. With more, at least 50 do. Nobody is singled out, and nobody is forced to show the exact amount. No rule can hide more than the balance itself, because you cannot save more than you have.

**Better: make it private when it arrives.** A public amount inside a deposit appears when the private money is used up, and that is a hint. With **Make it private** the public amount is the balance everybody could see already, and the deposits after it show no amount. How much does the order matter? Take somebody who receives 500 every four weeks and saves the same whole amount every week, for twelve weeks. 125 weekly amounts are possible. The table shows how many of them an outsider still cannot rule out. More is better, and 1 means the amount is known.

| What the saver does | Still possible on average | Worst case |
| --- | --- | --- |
| Makes money private only when a deposit needs it | 3.5 of 125 | 1 |
| Makes all of it private when it arrives, and converts nothing back | 125 of 125 | 125 |
| Makes all of it private, but only when a deposit no longer fits | 19.9 of 125 | 4 |
| Makes all of it private when it arrives, and converts the unsaved rest back before each payday | 1 of 125 | 1 |
| Makes only what they will save private | 1 of 125 | 1 |
| Makes what they will save private, rounded up to the next full hundred | 25 of 125 | 25 |

The [same test file](../web/tests/public-amount.test.mjs) calculates this table with the app's own rule. It is arithmetic about one pattern, not a study of real savers. Two rows are warnings. Converting back what you did not save shows your savings, and so does making private exactly what you will save. If you leave out what you will spend, make clearly more private than you plan to save.

In general, everybody knows two upper limits for what is in your savings: everything you made private minus everything you converted back, and 1,000 for each deposit. A conversion lowers the first one for good.

**What weakens it.** The smaller the balance, the easier the guess. Converting everything that is left back to public gives the deposit away, because the difference is public. And whoever saves the same amount every week, and makes money private only when a deposit needs it, can be worked out after some months, because each new public amount shows that the earlier one is used up. See [`public-amount.ts`](../web/src/logic/public-amount.ts).

## Savings Planner and Reserve Check

- **Time to target:** what is still missing, divided by the contribution, rounded up. Saving 50 a week toward 400 takes 8 weeks.
- **Reserve Check:** limit = wallet − reserve − bills − unexpected expense, and never below zero. Money in an emergency goal counts toward the reserve, after the withdrawal fee and only if it is not locked. Saving into the emergency goal is never refused for using up the reserve it builds.

Both run in your browser and move nothing. See [`savings.ts`](../web/src/logic/savings.ts) and [`reserve.ts`](../web/src/logic/reserve.ts).

## What it costs

The network limits how much encrypted calculation one transaction may contain. Finishing a round is the heaviest step: 5,631,640 of 20,000,000 units, and 3,581,000 of 5,000,000 for steps that must follow each other. We measured the work on a local chain. We read the limits from BSC Testnet on 31 December 2026.

**What it would cost somebody to keep new savers out.** We simulated both ways against the live contracts on 1 January 2027, without sending anything.

| Way | Steps | Gas for each | At 0.1 gwei | At 0.12 gwei |
| --- | --- | --- | --- | --- |
| Use up all deposits with empty ones | 1,000,000 | about 870,000 | 87 tBNB | 104 tBNB |
| Flood the free test token, so nobody can make new money private | 18,445,018 | about 4,700 | 9 tBNB | 10 tBNB |

Neither takes money or stops a withdrawal. Network prices move, so both are rough. The second way exists only because the test token is free.
