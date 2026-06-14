// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title GBZ - Kill Zombie game token
/// @notice Fixed supply of 1,000,000,000 GBZ minted once to the deployer at construction.
///         The deployer distributes allocations (farming pool, treasury, presale, etc.)
///         via plain transfers after deploy. No further minting is ever possible.
contract GBZToken is ERC20, ERC20Burnable, Ownable {
    uint256 public constant MAX_SUPPLY = 1_000_000_000 ether;

    constructor(address initialOwner) ERC20("Kill Zombie Gold", "GBZ") Ownable(initialOwner) {
        _mint(initialOwner, MAX_SUPPLY);
    }
}
