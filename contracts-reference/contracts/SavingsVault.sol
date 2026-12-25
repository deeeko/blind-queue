// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {BlindQueue} from "./BlindQueue.sol";
import {VaultCouncil} from "./VaultCouncil.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

/// @notice Testnet prototype. Not audited. Uses the original queue's only collection path.
contract SavingsVault is BlindQueue {
    VaultCouncil public immutable council;
    error InvalidVault();
    error ReviewerOnly();
    error MissingProof();
    error DuplicateRequestInput();
    mapping(bytes32 => bool) private _usedInputs;
    event Reconciled(ebool exactHoldings, ebool liquidCoverage);

    constructor(IERC7984 asset, address[9] memory members, uint48[5] memory times,
        uint48 rotationDelay, uint48 approvalWindow)
        BlindQueue(asset, address(this), address(this), address(this), address(this), times)
    {
        if ((block.chainid != 97 && block.chainid != 31337) || address(asset).code.length == 0)
            revert InvalidVault();
        for (uint256 i; i < times.length; ++i) if (times[i] == 0) revert InvalidVault();
        council = new VaultCouncil(members, rotationDelay, approvalWindow);
        // The vault never calls itself as an adapter. No administrator survives construction.
        // Only the council can call the operator functions and it exposes no lending method.
        _revokeRole(DEFAULT_ADMIN_ROLE, address(this));
        _revokeRole(OPERATOR_ROLE, address(this));
        _revokeRole(GUARDIAN_ROLE, address(this));
        _grantRole(OPERATOR_ROLE, address(council));
        _grantRole(GUARDIAN_ROLE, address(council));
    }

    /// @dev Deduplicate public input handles, not secret amounts. SDK validation still runs in request().
    function _checkRequestInput(externalEuint64 handle, bytes calldata proof) internal override {
        if (proof.length == 0) revert MissingProof();
        bytes32 id = keccak256(abi.encode(msg.sender, externalEuint64.unwrap(handle)));
        if (_usedInputs[id]) revert DuplicateRequestInput();
        _usedInputs[id] = true;
    }

    function _fundedPayout(euint64 owed) internal override returns (euint64) {
        euint64 actual = token.confidentialBalanceOf(address(this));
        return FHE.min(owed, FHE.min(_escrow, actual));
    }

    /// @dev Give only the requesting reviewer two encrypted checks, never the ledger handles.
    function reconcileCustody() external nonReentrant {
        if (!council.isMember(VaultCouncil.Group.Administration, msg.sender)) revert ReviewerOnly();
        euint64 actual = token.confidentialBalanceOf(address(this));
        euint64 held = FHE.add(_cash, _escrow);
        euint64 claims = FHE.sub(FHE.asEuint64(CAP), _room);
        ebool exact = FHE.eq(held, actual);
        ebool covered = FHE.and(FHE.le(claims, FHE.min(held, actual)), FHE.eq(_lent, uint64(0)));
        FHE.allowThis(exact);
        FHE.allowThis(covered);
        FHE.allow(exact, msg.sender);
        FHE.allow(covered, msg.sender);
        emit Reconciled(exact, covered);
    }
}
