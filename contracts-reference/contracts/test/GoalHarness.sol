// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {GoalVault} from "../GoalVault.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";

/// @dev Local simulation only. Inspect ledgers without adding getters to the vault.
contract GoalHarness is GoalVault {
    constructor(IERC7984 asset, address[9] memory members, uint48[5] memory times,
        uint48 delay, uint48 window) GoalVault(asset, members, times, delay, window) {
        require(block.chainid == 31337);
    }

    function ledgers() external view returns (euint64, euint64, euint64, euint64) {
        require(block.chainid == 31337);
        return (_cash, _escrow, _lent, _room);
    }
}

/// @dev Rehearse the closed testnet admission state using only the local wrapper.
contract ClosedGoalHarness is GoalVault {
    constructor(IERC7984 asset, address[9] memory members, uint48[5] memory times,
        uint48 delay, uint48 window) GoalVault(asset, members, times, delay, window) {
        depositsPaused = true;
    }
}
