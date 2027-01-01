// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint16, euint64, eaddress, externalEuint64, externalEaddress} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";

/// @title  Blintra withdrawal queue: confidential and equal-share (REFERENCE CODE, NOT AUDITED)
/// @notice Savers deposit a confidential token. To leave, they file an encrypted request. When the round
///         closes, the contract compares total requests R with cash C, both encrypted, and gives every
///         request the same fraction j/J. Nothing is decrypted to work out the result.
contract WithdrawalQueue is ZamaMultiChainConfig, AccessControl, ReentrancyGuardTransient, IERC7984Receiver {
    // ------------------------------------------------------------------ constants
    bytes32 public constant GUARDIAN_ROLE = keccak256("GUARDIAN_ROLE"); // freeze list only
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE"); // lending and deposit pause only

    uint8 public constant M = 8; // J = 2^M steps
    uint16 public constant J = 256; // payout grid: j/256
    uint8 public constant FEE_SHIFT = 8; // exit fee = payout / 256 (about 0.39%), kept by the pool
    uint64 public constant CAP = 1e15; // 1 billion tokens at 6 decimals; J*CAP < 2^64, so nothing wraps
    uint256 public constant SLOTS = 3; // freeze slots, unused ones hold address(0)

    IERC7984 public immutable token;
    address public immutable adapter; // the only address the operator can lend to
    uint48 public immutable roundLength;
    uint48 public immutable cooling;
    uint48 public immutable stuckAfter;
    uint48 public immutable freezeTtl;
    uint48 public immutable lendDelay;

    // ------------------------------------------------------------------ rounds
    enum Phase {
        None,
        Open,
        Closed,
        Computed, // cooling until payableAt, payable afterwards, with no expiry
        Void
    }

    struct Round {
        Phase phase;
        uint48 closesAt;
        uint48 closedAt;
        uint48 payableAt;
        uint32 requestCount; // public: how many people asked, never how much
        euint64 total; // R
        euint16 share; // j
    }

    uint256 public currentRound;
    mapping(uint256 => Round) public rounds;
    mapping(uint256 => mapping(address => euint64)) private _requests; // r_i
    mapping(uint256 => mapping(address => bool)) public hasRequest;
    mapping(uint256 => mapping(address => bool)) public settled;

    // ------------------------------------------------------------------ encrypted ledgers
    mapping(address => euint64) internal _balances; // b_i, free balance
    mapping(address => euint64) internal _owed; // computed payouts not yet collected
    euint64 internal _cash; // C, money free to pay the next round
    euint64 internal _escrow; // money already promised to computed rounds
    euint64 internal _lent; // money out in the adapter
    euint64 internal _room; // CAP minus everything savers are owed

    // ------------------------------------------------------------------ freeze list and lending
    struct FreezeList {
        uint48 setAt;
        uint48 expiresAt;
        bool disclosed;
        eaddress[SLOTS] slots;
    }

    FreezeList[] private _freezeLists;

    uint64 public pendingLend;
    uint48 public pendingLendAt;
    bool public depositsPaused;

    event Deposited(address indexed user);
    event Repaid();
    event Requested(uint256 indexed round, address indexed user);
    event RoundOpened(uint256 indexed round, uint48 closesAt);
    event RoundClosed(uint256 indexed round, uint32 requestCount);
    event RoundComputed(uint256 indexed round, uint48 payableAt);
    event RoundVoided(uint256 indexed round);
    event Settled(uint256 indexed round, address indexed user);
    event Withdrawn(address indexed user);
    event FreezeListSet(uint256 indexed index, uint48 expiresAt);
    event FreezeListDisclosed(uint256 indexed index);
    event ShareDisclosed(uint256 indexed round);
    event LendProposed(uint64 amount, uint48 executableAt);
    event LendExecuted(uint64 amount);
    event HealthCheck(ebool tokensHeld, ebool claimsBacked);

    error WrongPhase();
    error TooEarly();
    error NotToken();
    error Paused();
    error NothingToDo();
    error QueueHasPriority();

    constructor(
        IERC7984 token_,
        address adapter_,
        address admin,
        address guardian,
        address operator,
        uint48[5] memory times // roundLength, cooling, stuckAfter, freezeTtl, lendDelay
    ) {
        token = token_;
        adapter = adapter_;
        (roundLength, cooling, stuckAfter, freezeTtl, lendDelay) = (times[0], times[1], times[2], times[3], times[4]);
        _grantRole(DEFAULT_ADMIN_ROLE, admin); // use a timelock in front of a multisig
        _grantRole(GUARDIAN_ROLE, guardian);
        _grantRole(OPERATOR_ROLE, operator);
        _cash = _keep(FHE.asEuint64(0));
        _escrow = _keep(FHE.asEuint64(0));
        _lent = _keep(FHE.asEuint64(0));
        _room = _keep(FHE.asEuint64(CAP));
        _open();
    }

    // ------------------------------------------------------------------ money in
    /// @dev Called by the token after a transfer. Returning an encrypted `false` makes the token send it back.
    function onConfidentialTransferReceived(
        address operator,
        address from,
        euint64 amount,
        bytes calldata data
    ) external nonReentrant returns (ebool ok) {
        if (msg.sender != address(token)) revert NotToken();
        if (from == adapter) {
            // Loan coming back. Anything above what was lent is interest and stays as a buffer.
            _cash = _keep(FHE.add(_cash, amount));
            _lent = _keep(FHE.sub(_lent, FHE.min(_lent, amount)));
            ok = FHE.asEbool(true);
            emit Repaid();
        } else {
            if (_depositsClosed()) revert Paused();
            ok = _acceptDeposit(from, amount, data);
            euint64 accepted = FHE.select(ok, amount, FHE.asEuint64(0));
            _room = _keep(FHE.sub(_room, accepted));
            _recordDeposit(operator, from, accepted, data);
        }
        FHE.allowTransient(ok, msg.sender);
    }

    function _depositsClosed() internal view virtual returns (bool) {
        return depositsPaused;
    }

    function _acceptDeposit(address, euint64 amount, bytes calldata) internal virtual returns (ebool) {
        return _fits(amount);
    }

    function _fits(euint64 amount) internal virtual returns (ebool) {
        return FHE.le(amount, _room);
    }

    function _recordDeposit(address, address from, euint64 accepted, bytes calldata) internal virtual {
        _cash = _keep(FHE.add(_cash, accepted));
        _credit(from, accepted);
        emit Deposited(from);
    }

    // ------------------------------------------------------------------ the queue
    /// @notice File a hidden withdrawal request. Asking for more than you hold is cut to what you hold.
    function request(externalEuint64 encryptedAmount, bytes calldata inputProof) external nonReentrant {
        _request(bytes32(0), encryptedAmount, inputProof);
    }

    function _request(bytes32 source, externalEuint64 encryptedAmount, bytes calldata inputProof) internal {
        uint256 id = currentRound;
        Round storage rd = rounds[id];
        _beforeRequest(rd, id);
        if (rd.phase != Phase.Open || block.timestamp >= rd.closesAt) revert WrongPhase();

        _checkRequestInput(encryptedAmount, inputProof);
        euint64 asked = FHE.fromExternal(encryptedAmount, inputProof);
        euint64 r = _reserve(id, source, asked);
        _requests[id][msg.sender] = _share(FHE.add(_requests[id][msg.sender], r), msg.sender);
        rd.total = _keep(FHE.add(rd.total, r));

        if (!hasRequest[id][msg.sender]) {
            hasRequest[id][msg.sender] = true;
            rd.requestCount++;
        }
        emit Requested(id, msg.sender);
    }

    function _beforeRequest(Round storage, uint256) internal virtual {}

    function _reserve(uint256, bytes32, euint64 asked) internal virtual returns (euint64 r) {
        r = FHE.min(asked, _balances[msg.sender]);
        _balances[msg.sender] = _share(FHE.sub(_balances[msg.sender], r), msg.sender);
    }

    function _restore(uint256, address user, euint64 amount) internal virtual {
        _credit(user, amount);
    }

    /// @notice Anyone can close a round once its time is up.
    function close() public {
        Round storage rd = rounds[currentRound];
        if (rd.phase != Phase.Open) revert WrongPhase();
        if (block.timestamp < rd.closesAt) revert TooEarly();
        rd.phase = Phase.Closed;
        rd.closedAt = uint48(block.timestamp);
        emit RoundClosed(currentRound, rd.requestCount);
    }

    /// @notice Anyone can compute a closed round. Finds j, sets the money aside, opens the next round.
    function compute() public nonReentrant {
        uint256 id = currentRound;
        Round storage rd = rounds[id];
        if (rd.phase != Phase.Closed) revert WrongPhase();
        rd.phase = Phase.Computed;
        rd.payableAt = uint48(block.timestamp) + cooling;

        if (rd.requestCount > 0) {
            (euint16 j, euint64 jR) = _findShare(rd.total, _cash);
            rd.share = j;
            FHE.allowThis(j);
            euint64 promised = FHE.shr(jR, M); // floor(j*R/J), at least the sum of rounded-down payouts
            _cash = _keep(FHE.sub(_cash, promised));
            _escrow = _keep(FHE.add(_escrow, promised));
        }
        emit RoundComputed(id, rd.payableAt);
        _open();
    }

    /// @dev Largest j in 0..J with j*R <= J*C, by binary long division: 9 steps instead of 256.
    ///      Uses no division by an encrypted number. With R = 0 every payout is 0 and j reads as J.
    function _findShare(euint64 R, euint64 C) internal returns (euint16 j, euint64 acc) {
        euint64 limit = FHE.shl(FHE.min(C, R), M); // J * min(C, R), so j can never pass J when R > 0
        acc = FHE.asEuint64(0);
        j = FHE.asEuint16(0);
        for (uint8 k = M + 1; k > 0; ) {
            unchecked {
                --k;
            }
            euint64 candidate = FHE.add(acc, FHE.shl(R, k));
            ebool fits = FHE.le(candidate, limit);
            acc = FHE.select(fits, candidate, acc);
            j = FHE.add(j, FHE.select(fits, FHE.asEuint16(uint16(1) << k), FHE.asEuint16(0)));
        }
        j = FHE.min(j, J);
    }

    /// @notice Turn one request into a payout and return the unpaid part to the saver's balance.
    ///         Anyone may call it for anyone. It runs once per saver per round.
    function settle(uint256 id, address user) public nonReentrant {
        Round storage rd = rounds[id];
        if (!hasRequest[id][user] || settled[id][user]) revert NothingToDo();
        settled[id][user] = true;
        euint64 r = _requests[id][user];

        if (rd.phase == Phase.Void) {
            _restore(id, user, r); // the round never happened: everything goes back
        } else {
            if (rd.phase != Phase.Computed) revert WrongPhase();
            if (block.timestamp < rd.payableAt) revert TooEarly();
            euint64 p = FHE.shr(FHE.mul(r, FHE.asEuint64(rd.share)), M); // floor(r*j/J)
            euint64 fee = FHE.shr(p, FEE_SHIFT);
            _restore(id, user, FHE.sub(r, p));
            _owed[user] = _share(FHE.add(_owed[user], FHE.sub(p, fee)), user);
            _escrow = _keep(FHE.sub(_escrow, fee));
            _cash = _keep(FHE.add(_cash, fee));
            _room = _keep(FHE.add(_room, fee));
        }
        emit Settled(id, user);
    }

    function _checkRequestInput(externalEuint64, bytes calldata) internal virtual {}

    function _fundedPayout(euint64 owed) internal virtual returns (euint64) {
        return owed;
    }

    /// @notice Collect everything owed. A frozen saver gets an encrypted zero and the debt stays recorded.
    function withdraw() public nonReentrant {
        euint64 owed = _owed[msg.sender];
        if (!FHE.isInitialized(owed)) revert NothingToDo();
        euint64 pay = FHE.select(_isFrozen(msg.sender), FHE.asEuint64(0), _fundedPayout(owed));
        FHE.allowTransient(pay, address(token));
        euint64 sent = token.confidentialTransfer(msg.sender, pay); // what really moved, maybe zero
        _owed[msg.sender] = _share(FHE.sub(owed, sent), msg.sender);
        _escrow = _keep(FHE.sub(_escrow, sent));
        _room = _keep(FHE.add(_room, sent));
        emit Withdrawn(msg.sender);
    }

    /// @notice If a closed round cannot be computed in time, anyone can void it so requests can be returned.
    function voidRound() external {
        Round storage rd = rounds[currentRound];
        if (rd.phase != Phase.Closed) revert WrongPhase();
        if (block.timestamp < rd.closedAt + stuckAfter) revert TooEarly();
        rd.phase = Phase.Void;
        emit RoundVoided(currentRound);
        _open();
    }

    // ------------------------------------------------------------------ guardian: hidden, expiring freeze
    /// @notice Replace the whole list. Send it on a fixed schedule with address(0) in unused slots,
    ///         so an update does not show that someone was frozen.
    function setFreezeList(
        externalEaddress[SLOTS] calldata encrypted,
        bytes calldata inputProof
    ) external onlyRole(GUARDIAN_ROLE) {
        FreezeList storage list = _freezeLists.push();
        list.setAt = uint48(block.timestamp);
        list.expiresAt = uint48(block.timestamp) + freezeTtl;
        for (uint256 i; i < SLOTS; ++i) {
            list.slots[i] = FHE.fromExternal(encrypted[i], inputProof);
            FHE.allowThis(list.slots[i]);
        }
        emit FreezeListSet(_freezeLists.length - 1, list.expiresAt);
    }

    /// @notice After a list expires, anyone can make it public. The guardian cannot stop this.
    function discloseFreezeList(uint256 index) external {
        FreezeList storage list = _freezeLists[index];
        if (block.timestamp < list.expiresAt) revert TooEarly();
        if (list.disclosed) revert NothingToDo();
        list.disclosed = true;
        for (uint256 i; i < SLOTS; ++i) FHE.makePubliclyDecryptable(list.slots[i]);
        emit FreezeListDisclosed(index);
    }

    function _isFrozen(address user) internal returns (ebool frozen) {
        uint256 n = _freezeLists.length;
        if (n == 0 || block.timestamp >= _freezeLists[n - 1].expiresAt) return FHE.asEbool(false);
        FreezeList storage list = _freezeLists[n - 1];
        frozen = FHE.eq(list.slots[0], user);
        for (uint256 i = 1; i < SLOTS; ++i) frozen = FHE.or(frozen, FHE.eq(list.slots[i], user));
    }

    // ------------------------------------------------------------------ operator: lending behind the queue
    function proposeLend(uint64 amount) external onlyRole(OPERATOR_ROLE) {
        pendingLend = amount;
        pendingLendAt = uint48(block.timestamp) + lendDelay;
        emit LendProposed(amount, pendingLendAt);
    }

    /// @notice Lending waits for the public delay, and is refused while anybody is queueing.
    function executeLend() external onlyRole(OPERATOR_ROLE) nonReentrant {
        uint64 amount = pendingLend;
        if (amount == 0) revert NothingToDo();
        if (block.timestamp < pendingLendAt) revert TooEarly();
        Round storage rd = rounds[currentRound];
        if (rd.phase != Phase.Open || rd.requestCount != 0) revert QueueHasPriority();
        pendingLend = 0;
        euint64 want = FHE.select(FHE.ge(_cash, amount), FHE.asEuint64(amount), FHE.asEuint64(0));
        FHE.allowTransient(want, address(token));
        euint64 sent = token.confidentialTransfer(adapter, want);
        _cash = _keep(FHE.sub(_cash, sent));
        _lent = _keep(FHE.add(_lent, sent));
        emit LendExecuted(amount);
    }

    /// @notice Stops new deposits. There is no switch that stops people leaving.
    function setDepositsPaused(bool paused) external onlyRole(OPERATOR_ROLE) {
        depositsPaused = paused;
    }

    // ------------------------------------------------------------------ honesty and sharing
    /// @notice Two yes/no answers, made public: does the contract hold the tokens it says it holds,
    ///         and do cash + promised + lent cover everything savers are owed? It cannot show that loans return.
    function _held() internal virtual returns (euint64) {
        return FHE.add(_cash, _escrow);
    }

    function checkHealth() external returns (ebool tokensHeld, ebool claimsBacked) {
        euint64 held = _held();
        tokensHeld = FHE.le(held, token.confidentialBalanceOf(address(this)));
        claimsBacked = FHE.le(FHE.sub(FHE.asEuint64(CAP), _room), FHE.add(held, _lent));
        FHE.makePubliclyDecryptable(tokensHeld);
        FHE.makePubliclyDecryptable(claimsBacked);
        emit HealthCheck(tokensHeld, claimsBacked);
    }

    /// @notice One round after a result becomes payable, anyone can publish the share, so that people
    ///         who did not ask to leave also learn that the pool was short.
    function discloseShare(uint256 id) external {
        Round storage rd = rounds[id];
        if (rd.phase != Phase.Computed || rd.requestCount == 0) revert WrongPhase();
        if (block.timestamp < rd.payableAt + roundLength) revert TooEarly();
        FHE.makePubliclyDecryptable(rd.share);
        emit ShareDisclosed(id);
    }

    /// @notice Let one person read your balance as it is now. This snapshot cannot be taken back,
    ///         but it does not cover later balances.
    function shareMyBalance(address viewer) external {
        FHE.allow(_balances[msg.sender], viewer);
    }

    // ------------------------------------------------------------------ reads (these return encrypted handles)
    function balanceOf(address user) external view returns (euint64) {
        return _balances[user];
    }

    function owedTo(address user) external view returns (euint64) {
        return _owed[user];
    }

    function requestOf(uint256 id, address user) external view returns (euint64) {
        return _requests[id][user];
    }

    function freezeList(uint256 index) external view returns (uint48, uint48, bool, eaddress[SLOTS] memory) {
        FreezeList storage list = _freezeLists[index];
        return (list.setAt, list.expiresAt, list.disclosed, list.slots);
    }

    // ------------------------------------------------------------------ helpers
    function _open() private {
        uint256 id = ++currentRound;
        rounds[id].phase = Phase.Open;
        rounds[id].closesAt = uint48(block.timestamp) + roundLength;
        emit RoundOpened(id, rounds[id].closesAt);
    }

    function _credit(address user, euint64 amount) internal {
        _balances[user] = _share(FHE.add(_balances[user], amount), user);
    }

    function _keep(euint64 v) internal returns (euint64) {
        FHE.allowThis(v);
        return v;
    }

    function _share(euint64 v, address user) internal returns (euint64) {
        FHE.allowThis(v);
        FHE.allow(v, user);
        return v;
    }
}
