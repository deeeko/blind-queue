# Design choices

Blintra is for someone who saves, not for someone who knows encryption. These are the choices that came from that.

## Words

- **Say where the money is.** When a step stops halfway, the message does not say "error". It says, for example: "You cancelled in your wallet. Your money did not move."
- **Never claim more than we know.** "Deposited" appears only after both balances changed by the right amount. If the network does not answer, the app says it cannot tell yet and where to look. After a deposit it also offers to check again.
- **Few technical words.** The main steps say private and public. Some details and wallet popups still show technical names.
- **Privacy is explained where you decide.** Deposit shows what others will see beside the amount, not on a separate page.

## Calm by default

- Numbers stay covered until you ask for them.
- **At most one filled button for your money** on Dashboard, Deposit and Withdrawals. On Dashboard and Withdrawals it is the next step. Small forms and the sample round have their own.
- **Every money screen answers three questions first:** did it work, where is the money, and what comes next and when.
- A wait names a clock time, not only a countdown, so you can close the page.
- You can plan before you connect a wallet.
- The dashboard shows the goal you looked at last and leads to the rest.
- The public amount that hides yours is already selected. Choosing the exact amount is a deliberate step.
- **Wallet balance** is the big number on Dashboard. It is everything in your wallet, public and private. Making money private or a finished conversion does not change that number. While a conversion waits for its last step, its amount is missing from it.
- **Saved** is one line below it. The amount is always there. Open the line to see how much is locked and how much you can withdraw.
- A lock asks twice, because nobody can undo it.

## Problems we found by using it

| What happened | What we changed |
| --- | --- |
| Encryption froze the page for up to 39 seconds | It moved beside the page and uses several processor cores. In the same kind of test, the longest pause became 0.08 seconds |
| Numbers hid again after 30 seconds, in the middle of a six-minute round | They stay for 15 minutes |
| After a withdrawal, the money seemed to be missing from the dashboard | **Wallet balance** counts private money too, and says how much is public and how much is private |
| The planner started from zero although the goal had savings | It starts from the real amount while your numbers are showing, and says what the fee takes |
| **Create goal** turned grey when the weekly amount was missing, and the reason was off the screen | It stays active, goes to the missing field and says what to enter |
| After **Create goal** the page stayed at its end, with the new goal out of sight | It moves to the new goal and its numbers |
| Somebody with less than 100 had to show the exact amount saved | Everyone sees the whole small balance instead, which was public anyway |
| One press wiped the activity list, and a long list filled the page | It asks first, and older steps fold away |
| The reserve check warned against saving into an emergency fund | It treats that money as part of the reserve |
| After a deposit, the message stood below a form that looked ready to send again | “Deposited” and the new total replace the form until you choose what to do next |
| The dashboard had two or three bright buttons, whatever the next step was | One filled button, chosen by the same rule as the sentence above it |
| While a withdrawal waited, an empty form above it looked as if the first request was lost | The open round stands first. A second request waits under **Withdraw more** |
| “Nothing to do until then” made people watch a countdown | It says “until 5:56 PM. You can leave this page”, and reminds you on your next visit |

On one busy four-core Windows laptop, the first encryption took about 20 seconds and later ones 8 to 20. One run passed 60 seconds and we stopped it. We have not measured phones yet.

## Every screen size, and the keyboard

The [browser tests](../web/tests) open the screens at widths from 320 to 1,920 pixels and fail if a page scrolls sideways. They press buttons from the keyboard, and the main controls are at least 44 pixels high. Animations stop for people who ask their device for less motion. Messages are announced to screen readers. We have not tested with screen reader users.

## How we check a change

Thirteen [full journeys](../contracts/test/live-journey.test.ts) drive the real screens in a real browser against the same vault code on a local chain, with simulated encryption. They cancel in the wallet, lose the network's answer, switch networks, reload halfway, have a stranger close and cancel a round, and offer the app a vault with other code. Then we look at the pictures they take, on a phone size and a laptop size.
