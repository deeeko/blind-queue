// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {GoalAccounting} from "./GoalVault.sol";
import {SavingsCore, CouncilControl} from "./SavingsVault.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

interface ITestnetAsset {
    function underlying() external view returns (address);
    function decimals() external view returns (uint8);
    function rate() external view returns (uint256);
}

/// @notice BSC Testnet only. Not audited. Council approval is required to open deposits.
contract TestnetGoalVault is GoalAccounting, CouncilControl {
    error TestnetOnly();
    error InvalidAsset();
    error InvalidControl();

    address private constant WRAPPER = 0xbD875FBC6048461f703691793049Da082CeF9e78;
    address private constant PLAIN = address(bytes20(hex"f468c93b4f9c5fc72698d0674b7c5c61ced124dc"));

    constructor(IERC7984 asset, address[9] memory members, uint48[5] memory times,
        uint48 delay, uint48 window) SavingsCore(asset, times)
        CouncilControl(asset, members, delay, window) {
        if (block.chainid != 97) revert TestnetOnly();
        depositsPaused = true;
        ITestnetAsset wrapper = ITestnetAsset(WRAPPER);
        if (address(asset) != WRAPPER || wrapper.underlying() != PLAIN ||
            wrapper.decimals() != 6 || ITestnetAsset(PLAIN).decimals() != 6 ||
            wrapper.rate() != 1) revert InvalidAsset();
        if (msg.sender == WRAPPER || msg.sender == PLAIN) revert InvalidControl();
        for (uint256 i; i < members.length; ++i) {
            if (members[i] == msg.sender || members[i] == WRAPPER || members[i] == PLAIN)
                revert InvalidControl();
        }
    }
}
