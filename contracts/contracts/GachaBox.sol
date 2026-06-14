// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ZombieNFT, Rarity} from "./ZombieNFT.sol";

/// @title GachaBox - buy a random zombie with OPN
/// @notice Two-step commit-reveal so a player cannot simulate the open, see an
///         unwanted rarity, and revert to retry hunting for S. The rarity is
///         fixed by a future blockhash chosen at commit time.
///
/// SECURITY NOTE: blockhash-based randomness is acceptable for a testnet MVP but
/// is influenceable by validators. Production should migrate to Chainlink VRF.
contract GachaBox is Ownable, ReentrancyGuard, Pausable {
    ZombieNFT public immutable zombie;

    /// @notice Price per box in OPN (wei). Paid OPN accumulates here as treasury sink.
    uint256 public boxPrice;

    struct Commit {
        uint64 block; // block at which the open was committed
        bool pending; // a reveal is awaiting
    }

    mapping(address player => Commit) public commits;

    // Drop table in basis points (out of 10_000). Cumulative thresholds.
    // D 50% | C 30% | B 14% | A 5% | S 1%
    uint16 private constant T_D = 5000; // < 5000  -> D
    uint16 private constant T_C = 8000; // < 8000  -> C
    uint16 private constant T_B = 9400; // < 9400  -> B
    uint16 private constant T_A = 9900; // < 9900  -> A
    // else -> S

    event BoxPriceUpdated(uint256 price);
    event Committed(address indexed player, uint64 commitBlock);
    event Revealed(address indexed player, uint256 indexed tokenId, Rarity rarity);

    error WrongPrice();
    error AlreadyPending();
    error NoCommit();
    error RevealTooEarly();
    error RevealExpired();

    constructor(address initialOwner, address zombie_, uint256 boxPrice_) Ownable(initialOwner) {
        zombie = ZombieNFT(zombie_);
        boxPrice = boxPrice_;
    }

    function setBoxPrice(uint256 price) external onlyOwner {
        boxPrice = price;
        emit BoxPriceUpdated(price);
    }

    function setPaused(bool paused_) external onlyOwner {
        paused_ ? _pause() : _unpause();
    }

    /// @notice Step 1: pay OPN and lock in the commit block. Result undetermined yet.
    function commitOpen() external payable nonReentrant whenNotPaused {
        if (msg.value != boxPrice) revert WrongPrice();
        if (commits[msg.sender].pending) revert AlreadyPending();
        commits[msg.sender] = Commit({block: uint64(block.number), pending: true});
        emit Committed(msg.sender, uint64(block.number));
    }

    /// @notice Step 2: reveal at a later block. Rarity derives from the blockhash of
    ///         commitBlock+1, which was unknown when the player paid.
    function revealOpen() external nonReentrant whenNotPaused returns (uint256 tokenId, Rarity rarity) {
        Commit memory c = commits[msg.sender];
        if (!c.pending) revert NoCommit();
        uint256 targetBlock = uint256(c.block) + 1;
        if (block.number <= targetBlock) revert RevealTooEarly();

        bytes32 bh = blockhash(targetBlock);
        // blockhash returns 0 for blocks older than 256. Expire so funds aren't lost
        // to a guaranteed-D outcome; player can re-commit.
        if (bh == bytes32(0)) revert RevealExpired();

        delete commits[msg.sender];

        uint256 roll = uint256(keccak256(abi.encodePacked(bh, msg.sender, targetBlock))) % 10_000;
        rarity = _rollToRarity(roll);
        tokenId = zombie.mint(msg.sender, rarity);
        emit Revealed(msg.sender, tokenId, rarity);
    }

    /// @notice Recover from an expired commit (blockhash unavailable) without minting.
    function cancelExpired() external nonReentrant {
        Commit memory c = commits[msg.sender];
        if (!c.pending) revert NoCommit();
        uint256 targetBlock = uint256(c.block) + 1;
        if (block.number <= targetBlock) revert RevealTooEarly();
        if (blockhash(targetBlock) != bytes32(0)) revert RevealExpired();
        delete commits[msg.sender];
    }

    function _rollToRarity(uint256 roll) private pure returns (Rarity) {
        if (roll < T_D) return Rarity.D;
        if (roll < T_C) return Rarity.C;
        if (roll < T_B) return Rarity.B;
        if (roll < T_A) return Rarity.A;
        return Rarity.S;
    }

    /// @notice Owner withdraws accumulated OPN (e.g. to fund the SwapTreasury).
    function withdraw(address payable to, uint256 amount) external onlyOwner nonReentrant {
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "withdraw failed");
    }

    receive() external payable {}
}
