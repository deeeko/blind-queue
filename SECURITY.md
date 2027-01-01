# Security

Blintra runs on BSC Testnet with test money. It was security-reviewed in-house and has not been independently audited. Never send real funds.

## Report a problem

[Report it privately on GitHub](https://github.com/deeeko/blintra/security/advisories/new). Only you and we can read it. Say what you did, what happened and what you expected.

Anything that is not sensitive can be an ordinary [issue](https://github.com/deeeko/blintra/issues).

Never include private keys or recovery phrases.

You are welcome to test the contracts on the test network, including trying to break them. Please do not attack services that other people run.

## What is covered

The contracts in `contracts/contracts` that make up `BlintraVault`, and the website at https://blintra.vercel.app.

Known limits are listed in the [README](README.md#limits), and our own findings in the [security guide](guide/security.md) and in [our own check](guide/self-check.md). Auditors can start with [this package](guide/for-auditors.md).
