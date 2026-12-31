// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {SavingsVault} from "./SavingsVault.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

/// @notice Shared goal accounting. Not audited. No separate collection path.
/// @dev Zero denotes unassigned funds. Nonzero IDs are public opaque identifiers, never names.
abstract contract GoalAccounting is SavingsVault {
    error InvalidGoal();
    error MixedSources();
    mapping(address => mapping(bytes32 => euint64)) private goals;
    mapping(uint256 => mapping(address => bytes32)) public requestSource;

    mapping(address => mapping(bytes32 => Term)) public goalTerms;

    /// @notice Lock only the reviewed flexible balance. Later credits remain flexible.
    /// @dev expected is a public ciphertext handle. Never compare decrypted amounts.
    function lockGoal(bytes32 goal, bytes32 expected, uint16 daysLocked) external nonReentrant {
        if (goal == bytes32(0)) revert InvalidGoal();
        if (daysLocked == 0 || daysLocked > 365 || goalTerms[msg.sender][goal].unlockAt != 0)
            revert InvalidTerm();
        euint64 principal = goals[msg.sender][goal];
        if (expected == bytes32(0) || euint64.unwrap(principal) != expected) revert InvalidGoal();
        goals[msg.sender][goal] = _share(FHE.asEuint64(0), msg.sender);
        _cash = _keep(FHE.sub(_cash, principal));
        _locked = _keep(FHE.add(_locked, principal));
        goalTerms[msg.sender][goal] = Term(principal, uint48(block.timestamp + uint256(daysLocked) * 1 days));
    }

    /// @notice Restore principal once to its original goal. Collection still requires the queue.
    function releaseGoal(bytes32 goal) external nonReentrant {
        Term memory term = goalTerms[msg.sender][goal];
        if (term.unlockAt == 0 || block.timestamp < term.unlockAt) revert TermUnavailable();
        delete goalTerms[msg.sender][goal];
        _locked = _keep(FHE.sub(_locked, term.principal));
        _cash = _keep(FHE.add(_cash, term.principal));
        _addGoal(msg.sender, goal, term.principal);
    }

    constructor(IERC7984 asset, address[9] memory members, uint48[5] memory times,
        uint48 delay, uint48 window) SavingsVault(asset, members, times, delay, window) {}

    function goalBalance(bytes32 goal) external view returns (euint64) {
        return goals[msg.sender][goal];
    }

    function _acceptDeposit(address from, euint64 amount, bytes calldata data)
        internal override returns (ebool)
    {
        if (data.length == 36) {
            if (bytes4(data[:4]) != bytes4("GOAL")) revert InvalidGoal();
            return super._acceptDeposit(from, amount, data[:0]);
        }
        return super._acceptDeposit(from, amount, data);
    }

    function _recordDeposit(address operator, address from, euint64 accepted, bytes calldata data)
        internal override
    {
        if (data.length != 36) return super._recordDeposit(operator, from, accepted, data);
        bytes32 goal = abi.decode(data[4:], (bytes32));
        if (goal == bytes32(0) || operator != from) revert InvalidGoal();
        _cash = _keep(FHE.add(_cash, accepted));
        _addGoal(from, goal, accepted);
        emit Deposited(from);
    }

    // An index entry means a goal was touched, never that a deposit succeeded.
    // A refunded or zero allocation must follow the same path as a funded one.
    mapping(address => bytes32[]) private goalIds;
    mapping(address => mapping(bytes32 => bool)) private indexedGoal;

    function goalCount() external view returns (uint256) {
        return goalIds[msg.sender].length;
    }

    function goalAt(uint256 index) external view returns
        (bytes32 id, euint64 flexible, euint64 locked, uint48 unlockAt)
    {
        if (index >= goalIds[msg.sender].length) revert InvalidGoal();
        id = goalIds[msg.sender][index];
        Term storage term = goalTerms[msg.sender][id];
        return (id, goals[msg.sender][id], term.principal, term.unlockAt);
    }

    function _addGoal(address user, bytes32 goal, euint64 amount) private {
        if (!indexedGoal[user][goal]) {
            indexedGoal[user][goal] = true;
            goalIds[user].push(goal);
        }
        goals[user][goal] = _share(FHE.add(goals[user][goal], amount), user);
    }

    /// @notice Reassign available money inside one account. Never touches locked or pending amounts.
    function move(bytes32 source, bytes32 destination, externalEuint64 handle, bytes calldata proof)
        external nonReentrant
    {
        if (source == destination) revert InvalidGoal();
        _checkRequestInput(handle, proof);
        euint64 moved = _take(source, FHE.fromExternal(handle, proof));
        if (destination == bytes32(0)) _credit(msg.sender, moved);
        else _addGoal(msg.sender, destination, moved);
    }

    function _take(bytes32 source, euint64 amount) private returns (euint64 taken) {
        if (source == bytes32(0)) return super._reserve(currentRound, source, amount);
        euint64 balance = goals[msg.sender][source];
        taken = FHE.min(amount, balance);
        goals[msg.sender][source] = _share(FHE.sub(balance, taken), msg.sender);
    }

    function requestGoal(bytes32 goal, externalEuint64 handle, bytes calldata proof) external nonReentrant {
        if (goal == bytes32(0)) revert InvalidGoal();
        _request(goal, handle, proof);
    }

    function _reserve(uint256 id, bytes32 source, euint64 asked) internal override returns (euint64) {
        if (hasRequest[id][msg.sender] && requestSource[id][msg.sender] != source) revert MixedSources();
        requestSource[id][msg.sender] = source;
        return _take(source, asked);
    }

    function _restore(uint256 id, address user, euint64 amount) internal override {
        bytes32 source = requestSource[id][user];
        if (source == bytes32(0)) _credit(user, amount);
        else _addGoal(user, source, amount);
    }
}

/// @notice Local fixtures only. Not audited.
contract GoalVault is GoalAccounting {
    error LocalOnly();

    constructor(IERC7984 asset, address[9] memory members, uint48[5] memory times,
        uint48 delay, uint48 window) GoalAccounting(asset, members, times, delay, window) {
        if (block.chainid != 31337) revert LocalOnly();
    }
}
