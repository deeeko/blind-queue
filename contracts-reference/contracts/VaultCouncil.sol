// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {externalEaddress} from "@fhevm/solidity/lib/FHE.sol";

interface IVaultControls {
    function setDepositsPaused(bool paused) external;
    function setFreezeList(externalEaddress[3] calldata slots, bytes calldata proof) external;
}

/// @notice Two on-chain approvals per action. No generic call, token allowance or fund transfer.
/// @dev Each group has three distinct members. Changes invalidate earlier approvals.
contract VaultCouncil {
    enum Group { Administration, Deposits, Guardian }
    struct Decision {
        Group group;
        address proposer;
        address approver;
        uint256 revision;
        uint256 expires;
        uint256 ready;
        bytes32 payloadHash;
    }

    IVaultControls public immutable vault;
    address private immutable _deployer;
    address private immutable _asset;
    address private constant PLAIN = address(bytes20(hex"f468c93b4f9c5fc72698d0674b7c5c61ced124dc"));
    uint256 public immutable rotationDelay;
    uint256 public immutable window;
    address[9] public members;
    uint256 public nextId;
    mapping(Group => uint256) public revision;
    mapping(uint256 => Decision) public decisions;

    error InvalidConfiguration();
    error Unauthorized();
    error Stale();
    error NotReady();
    error WrongPayload();
    event Proposed(uint256 indexed id, Group indexed group, address indexed proposer, bytes payload);
    event Approved(uint256 indexed id, address indexed approver, uint256 ready, uint256 expires);
    event Cancelled(uint256 indexed id);
    event Executed(uint256 indexed id);
    event MemberChanged(uint8 indexed slot, address indexed previous, address indexed replacement);

    constructor(address[9] memory signers, uint48 delaySeconds, uint48 windowSeconds,
        address deployer, address asset) {
        if (delaySeconds == 0 || windowSeconds == 0) revert InvalidConfiguration();
        vault = IVaultControls(msg.sender);
        _deployer = deployer;
        _asset = asset;
        rotationDelay = delaySeconds;
        window = windowSeconds;
        for (uint8 i; i < 9; ++i) _replace(i, signers[i]);
    }

    function _replace(uint8 slot, address replacement) private {
        if (slot >= 9 || replacement == address(0) || replacement == address(this) ||
            replacement == address(vault) || replacement == _deployer || replacement == _asset ||
            replacement == PLAIN) revert InvalidConfiguration();
        for (uint8 i; i < 9; ++i) if (members[i] == replacement) revert InvalidConfiguration();
        emit MemberChanged(slot, members[slot], replacement);
        members[slot] = replacement;
    }

    function isMember(Group group, address actor) public view returns (bool) {
        uint256 start = uint256(group) * 3;
        return actor == members[start] || actor == members[start + 1] || actor == members[start + 2];
    }

    function proposeRotation(uint8 slot, address replacement) external returns (uint256) {
        return _propose(Group.Administration, abi.encode(slot, replacement));
    }

    function proposePause(bool paused) external returns (uint256) {
        return _propose(Group.Deposits, abi.encode(paused));
    }

    function proposeFreeze(externalEaddress[3] calldata slots, bytes calldata proof) external returns (uint256) {
        if (proof.length == 0) revert WrongPayload();
        return _propose(Group.Guardian, abi.encode(slots, proof));
    }

    function _propose(Group group, bytes memory payload) private returns (uint256 id) {
        if (!isMember(group, msg.sender)) revert Unauthorized();
        id = ++nextId;
        decisions[id] = Decision(group, msg.sender, address(0), revision[group],
            block.timestamp + window, 0, keccak256(payload));
        emit Proposed(id, group, msg.sender, payload);
    }

    function _current(uint256 id) private view returns (Decision storage d) {
        d = decisions[id];
        if (d.proposer == address(0) || d.revision != revision[d.group] || block.timestamp >= d.expires)
            revert Stale();
    }

    function approve(uint256 id, bytes32 expectedHash) external {
        Decision storage d = _current(id);
        if (d.payloadHash != expectedHash) revert WrongPayload();
        if (!isMember(d.group, msg.sender) || d.proposer == msg.sender || d.approver != address(0))
            revert Unauthorized();
        d.approver = msg.sender;
        d.ready = block.timestamp + (d.group == Group.Administration ? rotationDelay : 0);
        d.expires = d.ready + window;
        emit Approved(id, msg.sender, d.ready, d.expires);
    }

    function cancel(uint256 id) external {
        Decision storage d = _current(id);
        if (msg.sender != d.proposer && msg.sender != d.approver) revert Unauthorized();
        delete decisions[id];
        emit Cancelled(id);
    }

    function execute(uint256 id, bytes calldata payload) external {
        Decision memory d = _current(id);
        if (d.approver == address(0) || block.timestamp < d.ready) revert NotReady();
        if (keccak256(payload) != d.payloadHash) revert WrongPayload();
        delete decisions[id];
        ++revision[d.group];
        if (d.group == Group.Administration) {
            (uint8 slot, address replacement) = abi.decode(payload, (uint8, address));
            _replace(slot, replacement);
            if (slot >= 3) ++revision[Group(slot / 3)];
        } else if (d.group == Group.Deposits) {
            vault.setDepositsPaused(abi.decode(payload, (bool)));
        } else {
            (externalEaddress[3] memory slots, bytes memory proof) = abi.decode(payload, (externalEaddress[3], bytes));
            vault.setFreezeList(slots, proof);
        }
        emit Executed(id);
    }
}
