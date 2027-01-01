// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint16, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {WithdrawalQueue} from "../WithdrawalQueue.sol";

/// @dev TEST ONLY: returns the internal ledger handles, so tests can check that money adds up.
contract QueueHarness is WithdrawalQueue {
    constructor(IERC7984 t, address a, address admin, address g, address o, uint48[5] memory times)
        WithdrawalQueue(t, a, admin, g, o, times)
    {}

    function ledgers() external view returns (euint64, euint64, euint64, euint64) {
        return (_cash, _escrow, _lent, _room);
    }
}

/// @dev TEST ONLY: isolates the cost of finding the share.
contract ShareBench is WithdrawalQueue {
    euint64 private r;
    euint64 private c;
    euint16 public jBit;
    euint64 public jLin;

    constructor(IERC7984 t) WithdrawalQueue(t, address(1), msg.sender, msg.sender, msg.sender, [uint48(1), 1, 1, 1, 1]) {}

    function load(uint64 R, uint64 C) external {
        r = _keep(FHE.asEuint64(R));
        c = _keep(FHE.asEuint64(C));
    }

    function bitwise() external {
        (jBit, ) = _findShare(r, c);
        FHE.allowThis(jBit);
        FHE.allow(jBit, msg.sender);
    }

    /// @dev The first design: test every step t = 1..steps and count how many fit.
    function linear(uint64 steps) external {
        euint64 lim = FHE.mul(c, steps);
        euint64 acc = FHE.asEuint64(0);
        euint64 n = FHE.asEuint64(0);
        for (uint64 t = 1; t <= steps; ++t) {
            acc = FHE.add(acc, r);
            n = FHE.add(n, FHE.select(FHE.le(acc, lim), FHE.asEuint64(1), FHE.asEuint64(0)));
        }
        jLin = _keep(n);
        FHE.allow(n, msg.sender);
    }
}
