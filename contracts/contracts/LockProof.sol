// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

interface ILockedGoals {
    function goalTerms(address saver, bytes32 goal) external view returns (euint64 principal, uint48 unlockAt);
}

/// @title Prove that a lock holds at least some amount, without showing the amount
/// @notice The saver picks a lock, a number and a reader. The reader learns the number and one answer, yes or no.
///         Everybody can see who made a proof, for which address, when, and when the lock ends. Only the reader can
///         open the number and the answer. Test money only. Not audited.
/// @dev Separate from the vault. It holds no money, has no owner and cannot be changed. It reads a lock only for
///      the wallet that started it, and only after that wallet has allowed it in Zama's access list.
///      An answer cannot be taken back. A later proof for the same reader replaces the record, not what was read.
contract LockProof is ZamaMultiChainConfig {
    ILockedGoals public immutable vault;

    struct Proof {
        ebool enough; // the lock holds at least `atLeast`
        euint64 atLeast;
        bytes32 goal;
        uint48 lockedUntil;
        uint48 madeAt;
    }

    /// @notice saver => reader => newest proof
    mapping(address => mapping(address => Proof)) public proofs;

    event Proved(address indexed saver, address indexed reader, bytes32 goal, uint48 lockedUntil);
    error NoVault();
    error NoReader();
    error MissingProof();
    error NoLock();
    error PermissionFirst();

    constructor(ILockedGoals source) {
        if (address(source).code.length == 0) revert NoVault();
        vault = source;
    }

    /// @param reader The one address that may open the number and the answer.
    function prove(bytes32 goal, externalEuint64 number, bytes calldata inputProof, address reader) external {
        if (reader == address(0)) revert NoReader();
        // Without a proof, any encrypted value that the saver may use would pass as the number, also the amount itself,
        // and the reader would be allowed to open it.
        if (inputProof.length == 0) revert MissingProof();
        (euint64 principal, uint48 unlockAt) = vault.goalTerms(msg.sender, goal);
        // A lock that has ended can be released at any moment, so it proves nothing about tomorrow.
        if (unlockAt <= block.timestamp) revert NoLock();
        if (!FHE.isAllowed(principal, address(this))) revert PermissionFirst();
        euint64 atLeast = FHE.fromExternal(number, inputProof);
        ebool enough = FHE.ge(principal, atLeast);
        FHE.allowThis(atLeast);
        FHE.allowThis(enough);
        FHE.allow(atLeast, reader);
        FHE.allow(enough, reader);
        proofs[msg.sender][reader] = Proof(enough, atLeast, goal, unlockAt, uint48(block.timestamp));
        emit Proved(msg.sender, reader, goal, unlockAt);
    }
}
