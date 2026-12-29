// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {SavingsVault} from "../SavingsVault.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";

/// @dev Local simulation only. Exercise a partial reserve without a token transfer.
contract ReserveHarness is SavingsVault {
    constructor(IERC7984 asset, address[9] memory members, uint48[5] memory times,
        uint48 delay, uint48 window) SavingsVault(asset, members, times, delay, window) {
        require(block.chainid == 31337);
    }

    function simulateReserve(uint64 sample) external {
        _escrow = _keep(FHE.asEuint64(sample));
    }

    function ledgers() external view returns (euint64, euint64, euint64, euint64) {
        require(block.chainid == 31337);
        return (_cash, _escrow, _lent, _room);
    }
}
