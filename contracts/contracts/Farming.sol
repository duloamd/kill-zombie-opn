// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ZombieNFT, Rarity} from "./ZombieNFT.sol";

/// @title Farming - stake-free "click to earn" of GBZ using owned zombies
/// @notice Commit-reveal randomness: a player commits a farm action for a zombie
///         they own, then reveals at a later block. 20% of the time they "lose to
///         the zombie" and earn 0 GBZ; otherwise they earn a rarity-based reward.
///         Each zombie has a cooldown between farms.
///
/// SECURITY NOTE: blockhash randomness is fine for a testnet MVP. Production should
/// use Chainlink VRF. Commit-reveal prevents the simulate-then-revert exploit where
/// a player would only finalize farms that win.
contract Farming is Ownable, ReentrancyGuard, Pausable {
    ZombieNFT public immutable zombie;
    IERC20 public immutable gbz;

    /// @notice Cooldown per zombie between successful commits (seconds).
    uint256 public cooldown;

    /// @notice Loss probability in basis points (2000 = 20%).
    uint16 public constant LOSE_BPS = 2000;

    /// @notice GBZ reward per rarity (18 decimals).
    mapping(Rarity => uint256) public rewardOf;

    struct Commit {
        uint64 block;
        bool pending;
    }

    // keyed by tokenId: only one pending farm per zombie at a time
    mapping(uint256 tokenId => Commit) public commits;
    mapping(uint256 tokenId => uint256 readyAt) public cooldownEndsAt;

    event CooldownUpdated(uint256 cooldown);
    event RewardUpdated(Rarity rarity, uint256 amount);
    event FarmCommitted(address indexed player, uint256 indexed tokenId, uint64 commitBlock);
    event FarmRevealed(address indexed player, uint256 indexed tokenId, bool won, uint256 reward);

    error NotZombieOwner();
    error OnCooldown();
    error AlreadyPending();
    error NoCommit();
    error RevealTooEarly();
    error RevealExpired();

    constructor(address initialOwner, address zombie_, address gbz_, uint256 cooldown_)
        Ownable(initialOwner)
    {
        zombie = ZombieNFT(zombie_);
        gbz = IERC20(gbz_);
        cooldown = cooldown_;

        rewardOf[Rarity.D] = 10 ether;
        rewardOf[Rarity.C] = 25 ether;
        rewardOf[Rarity.B] = 60 ether;
        rewardOf[Rarity.A] = 150 ether;
        rewardOf[Rarity.S] = 400 ether;
    }

    function setCooldown(uint256 cooldown_) external onlyOwner {
        cooldown = cooldown_;
        emit CooldownUpdated(cooldown_);
    }

    function setReward(Rarity rarity, uint256 amount) external onlyOwner {
        rewardOf[rarity] = amount;
        emit RewardUpdated(rarity, amount);
    }

    function setPaused(bool paused_) external onlyOwner {
        paused_ ? _pause() : _unpause();
    }

    /// @notice Step 1: commit a farm for a zombie you own and that is off cooldown.
    function commitFarm(uint256 tokenId) external nonReentrant whenNotPaused {
        if (zombie.ownerOf(tokenId) != msg.sender) revert NotZombieOwner();
        if (commits[tokenId].pending) revert AlreadyPending();
        if (block.timestamp < cooldownEndsAt[tokenId]) revert OnCooldown();

        commits[tokenId] = Commit({block: uint64(block.number), pending: true});
        // Set cooldown at commit so spamming commits can't bypass it.
        cooldownEndsAt[tokenId] = block.timestamp + cooldown;
        emit FarmCommitted(msg.sender, tokenId, uint64(block.number));
    }

    /// @notice Step 2: reveal at a later block to settle win/lose and pay GBZ.
    function revealFarm(uint256 tokenId) external nonReentrant whenNotPaused returns (bool won, uint256 reward) {
        if (zombie.ownerOf(tokenId) != msg.sender) revert NotZombieOwner();
        Commit memory c = commits[tokenId];
        if (!c.pending) revert NoCommit();
        uint256 targetBlock = uint256(c.block) + 1;
        if (block.number <= targetBlock) revert RevealTooEarly();

        bytes32 bh = blockhash(targetBlock);
        if (bh == bytes32(0)) revert RevealExpired();

        delete commits[tokenId];

        uint256 seed = uint256(keccak256(abi.encodePacked(bh, msg.sender, tokenId, targetBlock)));
        won = (seed % 10_000) >= LOSE_BPS;
        if (won) {
            Rarity r = zombie.rarityOf(tokenId);
            reward = rewardOf[r];
            if (reward > 0) {
                require(gbz.transfer(msg.sender, reward), "reward transfer failed");
            }
        }
        emit FarmRevealed(msg.sender, tokenId, won, reward);
    }

    /// @notice Recover from an expired commit (blockhash unavailable) and reset cooldown.
    function cancelExpired(uint256 tokenId) external nonReentrant {
        Commit memory c = commits[tokenId];
        if (!c.pending) revert NoCommit();
        uint256 targetBlock = uint256(c.block) + 1;
        if (block.number <= targetBlock) revert RevealTooEarly();
        if (blockhash(targetBlock) != bytes32(0)) revert RevealExpired();
        delete commits[tokenId];
        cooldownEndsAt[tokenId] = 0;
    }

    /// @notice Owner can recover unused reward GBZ.
    function withdrawGbz(address to, uint256 amount) external onlyOwner nonReentrant {
        require(gbz.transfer(to, amount), "withdraw failed");
    }
}
