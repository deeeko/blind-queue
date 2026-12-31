// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {SavingsCore} from "./SavingsVault.sol";
import {GoalAccounting} from "./GoalVault.sol";
import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

interface ITestnetAsset {
    function underlying() external view returns (address);
    function decimals() external view returns (uint8);
    function rate() external view returns (uint256);
}

/// @notice Savings that run themselves. Not audited.
/// @dev No administrator, operator, guardian, upgrade, lending or freeze. Every step of a
///      withdrawal can be called by anyone, so no saver waits for an approval.
///      The steward has one power: pause new deposits for one day, then wait three days.
abstract contract OpenVault is GoalAccounting {
    uint48 public constant PAUSE = 1 days;
    uint48 public constant PAUSE_GAP = 3 days;
    uint64 public constant DEPOSIT_LIMIT = 1_000e6; // 1,000 test dollars in one deposit
    uint32 public constant MAX_DEPOSITS = 1_000_000; // DEPOSIT_LIMIT * MAX_DEPOSITS = CAP
    address public immutable steward;
    uint32 public depositCount;
    uint48 public pausedUntil;
    mapping(address => uint256[]) private _roundsOf;

    error StewardOnly();
    error PauseTooSoon();
    error VaultFull();
    event DepositsPaused(uint48 until);

    constructor() {
        steward = msg.sender;
    }

    /// @notice Stop new deposits for one day. Requests, payouts and lock releases carry on.
    function pauseDeposits() external {
        if (msg.sender != steward) revert StewardOnly();
        if (pausedUntil != 0 && block.timestamp < uint256(pausedUntil) + PAUSE_GAP) revert PauseTooSoon();
        pausedUntil = uint48(block.timestamp) + PAUSE;
        emit DepositsPaused(pausedUntil);
    }

    /// @notice End a pause early. The three-day wait then starts from now.
    function resumeDeposits() external {
        if (msg.sender != steward) revert StewardOnly();
        if (block.timestamp >= pausedUntil) revert NothingToDo();
        pausedUntil = uint48(block.timestamp);
        emit DepositsPaused(pausedUntil);
    }

    function depositsOpen() external view returns (bool) {
        return !_depositsClosed();
    }

    function _depositsClosed() internal view override returns (bool) {
        return block.timestamp < pausedUntil;
    }

    /// @dev Public limits only. Comparing with the hidden total would let a stranger learn what others
    ///      hold by watching which deposits come back, and one huge deposit could shut everyone out.
    ///      Every deposit counts, even an empty one, because an amount cannot be read here. Someone who pays
    ///      for 1,000,000 deposits can therefore close the vault to new ones. Withdrawals never depend on it.
    function _fits(euint64 amount) internal override returns (ebool) {
        if (depositCount == MAX_DEPOSITS) revert VaultFull();
        ++depositCount;
        return FHE.le(amount, DEPOSIT_LIMIT);
    }

    /// @dev An expired round that nobody joined starts again. No request is delayed or lost.
    ///      A refused request undoes the note about the round as well.
    function _beforeRequest(Round storage rd, uint256 id) internal override {
        if (rd.phase == Phase.Open && rd.requestCount == 0 && block.timestamp >= rd.closesAt) {
            rd.closesAt = uint48(block.timestamp) + roundLength;
            emit RoundOpened(id, rd.closesAt);
        }
        if (!hasRequest[id][msg.sender]) _roundsOf[msg.sender].push(id);
    }

    /// @notice The rounds this wallet asked in, oldest first. The same list is already public in the events.
    ///         It lets an app find a waiting payout without searching every round.
    function roundsOf(address user) external view returns (uint256[] memory) {
        return _roundsOf[user];
    }

    /// @notice Close and calculate a finished round in one step. Anyone can call it,
    ///         also when somebody else has already closed the round.
    function finishRound() external {
        if (rounds[currentRound].phase == Phase.Open) close();
        compute();
    }

    /// @notice Settle your own request and collect everything ready in one step.
    ///         After a cancelled round the request returns to savings and there may be nothing to collect.
    function collect(uint256 id) external {
        if (!settled[id][msg.sender]) {
            settle(id, msg.sender);
            if (!FHE.isInitialized(_owed[msg.sender])) return;
        }
        withdraw();
    }
}

/// @notice The Blintra vault on BNB Smart Chain Testnet. Test money only. Not audited.
/// @dev No constructor choices, so a deployment cannot be misconfigured.
contract BlintraVault is OpenVault {
    error TestnetOnly();
    error InvalidAsset();

    address private constant WRAPPER = 0xbD875FBC6048461f703691793049Da082CeF9e78;
    address private constant PLAIN = address(bytes20(hex"f468c93b4f9c5fc72698d0674b7c5c61ced124dc"));

    constructor() SavingsCore(IERC7984(WRAPPER), _times()) {
        if (block.chainid != 97) revert TestnetOnly();
        ITestnetAsset wrapper = ITestnetAsset(WRAPPER);
        if (wrapper.underlying() != PLAIN || wrapper.decimals() != 6 ||
            ITestnetAsset(PLAIN).decimals() != 6 || wrapper.rate() != 1) revert InvalidAsset();
    }

    /// @dev Round, checking time and recovery. The last two are unused: nobody can freeze or lend.
    function _times() private pure returns (uint48[5] memory) {
        return [uint48(5 minutes), 1 minutes, 1 hours, 1 days, 1 days];
    }
}
