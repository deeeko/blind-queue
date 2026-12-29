// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

contract LocalDollar is ERC20 {
    constructor() ERC20("Local sample dollar", "LOCAL") { require(block.chainid == 31337); }
    function decimals() public pure override returns (uint8) { return 6; }
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

contract LocalWrapper is ZamaMultiChainConfig, ERC7984ERC20Wrapper {
    constructor(LocalDollar asset)
        ERC7984("Local confidential sample", "cLOCAL", "")
        ERC7984ERC20Wrapper(asset)
    { require(block.chainid == 31337); }
}
