// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

interface IAvailableSavings {
    function balanceOf(address saver) external view returns (euint64);
}

/// @notice Local, non-custodial prototype. Not audited. No transfer or approval authority.
contract ReserveCheck is ZamaMultiChainConfig {
    IAvailableSavings public immutable vault;
    error LocalOnly();
    error SnapshotRequired();
    struct Input { externalEuint64 value; bytes proof; }
    struct Result { euint64 maximum; ebool fits; }
    mapping(address => mapping(bytes32 => Result)) private snapshots;

    constructor(IAvailableSavings source) {
        if (block.chainid != 31337 || address(source).code.length == 0) revert LocalOnly();
        vault = source;
    }

    /// @dev Only the current free balance is eligible. Locked and pending funds are excluded by the vault.
    function check(Input calldata reserve, Input calldata bills, Input calldata shock, Input calldata proposal) external {
        euint64 free = vault.balanceOf(msg.sender);
        if (!FHE.isInitialized(free) || !FHE.isAllowed(free, address(this))) revert SnapshotRequired();
        // Deduct in stages so even maximum inputs cannot wrap a combined requirement.
        euint64 maximum = remaining(remaining(remaining(free, reserve), bills), shock);
        euint64 amount = FHE.fromExternal(proposal.value, proposal.proof);
        ebool fits = FHE.and(FHE.gt(amount, uint64(0)), FHE.le(amount, maximum));
        FHE.allowThis(maximum);
        FHE.allowThis(fits);
        FHE.allow(maximum, msg.sender);
        FHE.allow(fits, msg.sender);
        snapshots[msg.sender][euint64.unwrap(free)] = Result(maximum, fits);
    }

    function remaining(euint64 available, Input calldata cost) private returns (euint64) {
        euint64 amount = FHE.fromExternal(cost.value, cost.proof);
        return FHE.sub(available, FHE.min(available, amount));
    }

    function current() external view returns (Result memory) {
        return snapshots[msg.sender][euint64.unwrap(vault.balanceOf(msg.sender))];
    }
}
