// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// @dev TEST ONLY: stands in for a lending market. Holds what was lent and pays back on command.
contract MockAdapter is ZamaMultiChainConfig {
    function repay(IERC7984 token, address queue, uint64 amount) external {
        euint64 a = FHE.asEuint64(amount);
        FHE.allowTransient(a, address(token));
        token.confidentialTransferAndCall(queue, a, "");
    }
}
