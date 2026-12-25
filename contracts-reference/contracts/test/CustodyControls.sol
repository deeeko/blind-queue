// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";

interface IDepositSwitch {
    function setDepositsPaused(bool paused) external;
}

/// @dev Local rehearsal only. Give this contract the operator role instead of a human.
/// It can only change the deposit switch on the one queue named at construction.
contract SampleDepositSwitch {
    IDepositSwitch public immutable queue;
    address public immutable controller;

    error InvalidConfiguration();
    error Unauthorized();

    constructor(IDepositSwitch target, address pauseController) {
        if (address(target).code.length == 0 || pauseController == address(0)) revert InvalidConfiguration();
        queue = target;
        controller = pauseController;
    }

    function setPaused(bool paused) external {
        if (msg.sender != controller) revert Unauthorized();
        queue.setDepositsPaused(paused);
    }
}

/// @dev Local rehearsal only. No external bootstrap administrator or open execution.
contract SampleRoleDelay is TimelockController {
    error InvalidSeparation();

    constructor(uint256 delay, address proposer, address executor)
        TimelockController(delay, _single(proposer), _single(executor), address(0))
    {
        if (delay == 0 || proposer == executor) revert InvalidSeparation();
    }

    function _single(address actor) private pure returns (address[] memory actors) {
        if (actor == address(0)) revert InvalidSeparation();
        actors = new address[](1);
        actors[0] = actor;
    }
}
