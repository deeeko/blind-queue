// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {WithdrawalQueue} from "./WithdrawalQueue.sol";
import {VaultCouncil} from "./VaultCouncil.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

abstract contract CustodyReader {
    function _custody() internal virtual returns (ebool exact, ebool covered);
}

/// @notice Shared savings accounting. Not audited. Uses the original queue's only collection path.
/// @dev Construction leaves no administrator, operator or guardian. A control module may add its own.
abstract contract SavingsCore is WithdrawalQueue, CustodyReader {
    error InvalidVault();
    error MissingProof();
    error DuplicateRequestInput();
    mapping(bytes32 => bool) private _usedInputs;
    struct Term {
        euint64 principal;
        uint48 unlockAt;
    }
    mapping(address => Term) public terms;
    mapping(address => euint64) private _committed;
    mapping(address => uint256) public lastAttempt;
    mapping(address => mapping(uint256 => Term)) public earlierTerms;
    euint64 internal _locked;
    error InvalidTerm();
    error TermUnavailable();

    constructor(IERC7984 asset, uint48[5] memory times)
        WithdrawalQueue(asset, address(this), address(this), address(this), address(this), times)
    {
        if ((block.chainid != 97 && block.chainid != 31337) || address(asset).code.length == 0)
            revert InvalidVault();
        for (uint256 i; i < times.length; ++i) if (times[i] == 0) revert InvalidVault();
        _locked = _keep(FHE.asEuint64(0));
        // The vault never calls itself as an adapter. No administrator survives construction.
        _revokeRole(DEFAULT_ADMIN_ROLE, address(this));
        _revokeRole(OPERATOR_ROLE, address(this));
        _revokeRole(GUARDIAN_ROLE, address(this));
    }

    // Empty callback data is ordinary savings. A term uses abi.encode(bytes4("LOCK"), uint16(days)).
    // A retry never changes a previous receipt. Only one receipt can hold nonzero principal.
    function _acceptDeposit(address from, euint64 amount, bytes calldata data)
        internal virtual override returns (ebool)
    {
        ebool fits = super._acceptDeposit(from, amount, data);
        if (data.length == 0) return fits;
        return FHE.and(fits, FHE.eq(_committed[from], uint64(0)));
    }

    function _recordDeposit(address operator, address from, euint64 accepted, bytes calldata data)
        internal virtual override
    {
        if (data.length == 0) return super._recordDeposit(operator, from, accepted, data);
        if (operator != from || (data.length != 64 && data.length != 96)) revert InvalidTerm();
        (bytes4 tag, uint16 duration) = abi.decode(data, (bytes4, uint16));
        if (duration == 0 || duration > 365) revert InvalidTerm();
        if (terms[from].unlockAt != 0) {
            if (tag != bytes4("RETR") || data.length != 96 ||
                abi.decode(data[64:], (uint256)) != lastAttempt[from]) revert InvalidTerm();
            earlierTerms[from][lastAttempt[from]] = terms[from];
        } else if (tag != bytes4("LOCK") || data.length != 64) revert InvalidTerm();
        ++lastAttempt[from];
        _committed[from] = _keep(FHE.add(_committed[from], accepted));
        _locked = _keep(FHE.add(_locked, accepted));
        terms[from] = Term(_share(accepted, from), uint48(block.timestamp + uint256(duration) * 1 days));
    }

    /// @notice Move a mature term to free savings. No transfer, new claim or change to cap room.
    function releaseTerm() external nonReentrant {
        Term memory term = terms[msg.sender];
        delete terms[msg.sender];
        _release(term);
    }

    function releaseEarlierTerm(uint256 attempt) external nonReentrant {
        Term memory term = earlierTerms[msg.sender][attempt];
        delete earlierTerms[msg.sender][attempt];
        _release(term);
    }

    function _release(Term memory term) private {
        if (term.unlockAt == 0 || block.timestamp < term.unlockAt) revert TermUnavailable();
        _committed[msg.sender] = _keep(FHE.sub(_committed[msg.sender], term.principal));
        _locked = _keep(FHE.sub(_locked, term.principal));
        _cash = _keep(FHE.add(_cash, term.principal));
        _credit(msg.sender, term.principal);
    }

    function _held() internal override returns (euint64) {
        return FHE.add(super._held(), _locked);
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
        euint64 available = FHE.sub(actual, FHE.min(actual, _locked));
        return FHE.min(owed, FHE.min(_escrow, available));
    }

    /// @dev Exact holdings, then whether every claim is covered by liquid tokens.
    function _custody() internal override returns (ebool exact, ebool covered) {
        euint64 actual = token.confidentialBalanceOf(address(this));
        euint64 held = _held();
        euint64 claims = FHE.sub(FHE.asEuint64(CAP), _room);
        exact = FHE.eq(held, actual);
        covered = FHE.and(FHE.le(claims, FHE.min(held, actual)), FHE.eq(_lent, uint64(0)));
    }
}

/// @notice Nine-seat control module for local tests. It cannot be created on any public network. Only the council can call the operator functions
///         and it exposes no lending method. Knows roles and two encrypted checks, never a ledger.
abstract contract CouncilControl is AccessControl, ReentrancyGuardTransient, CustodyReader {
    VaultCouncil public immutable council;
    error ReviewerOnly();
    error LocalOnly();
    event Reconciled(ebool exactHoldings, ebool liquidCoverage);

    constructor(IERC7984 asset, address[9] memory members, uint48 rotationDelay, uint48 approvalWindow) {
        if (block.chainid != 31337) revert LocalOnly();
        council = new VaultCouncil(members, rotationDelay, approvalWindow, msg.sender, address(asset));
        _grantRole(keccak256("OPERATOR_ROLE"), address(council));
        _grantRole(keccak256("GUARDIAN_ROLE"), address(council));
    }

    /// @dev Give only the requesting reviewer two encrypted checks, never the ledger handles.
    function reconcileCustody() external nonReentrant {
        if (!council.isMember(VaultCouncil.Group.Administration, msg.sender)) revert ReviewerOnly();
        (ebool exact, ebool covered) = _custody();
        FHE.allowThis(exact);
        FHE.allowThis(covered);
        FHE.allow(exact, msg.sender);
        FHE.allow(covered, msg.sender);
        emit Reconciled(exact, covered);
    }
}

/// @notice Local fixture only. Not audited.
contract SavingsVault is SavingsCore, CouncilControl {
    constructor(IERC7984 asset, address[9] memory members, uint48[5] memory times,
        uint48 rotationDelay, uint48 approvalWindow)
        SavingsCore(asset, times) CouncilControl(asset, members, rotationDelay, approvalWindow) {}
}
