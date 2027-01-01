// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {SavingsCore} from "../SavingsVault.sol";
import {OpenVault} from "../BlintraVault.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";

/// @dev Local simulation only. The same open vault with a chosen token and shorter names for ledgers.
contract OpenHarness is OpenVault {
    constructor(IERC7984 asset, uint48[5] memory times) SavingsCore(asset, times) {
        require(block.chainid == 31337);
    }

    function ledgers() external view returns (euint64, euint64, euint64, euint64) {
        return (_cash, _escrow, _lent, _room);
    }

    function lockedTotal() external view returns (euint64) {
        return _locked;
    }

    /// @dev Jumps to a late deposit, because a test cannot make a million of them.
    function skipDeposits(uint32 count) external {
        depositCount = count;
    }
}
