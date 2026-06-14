// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title Presale - sell GBZ for native OPN at a fixed rate
/// @notice Buyers send OPN and receive GBZ at `rate` (GBZ per 1 OPN, 18 decimals).
///         Has min/max per-wallet limits and a global hardcap on OPN raised.
contract Presale is Ownable, ReentrancyGuard, Pausable {
    IERC20 public immutable gbz;

    /// @notice GBZ received per 1 OPN (18 decimals). e.g. 100_000 ether = 100k GBZ / OPN.
    uint256 public rate;
    /// @notice Min OPN per purchase (wei).
    uint256 public minBuy;
    /// @notice Max total OPN per wallet (wei).
    uint256 public maxBuyPerWallet;
    /// @notice Global cap on OPN raised (wei).
    uint256 public hardCap;
    /// @notice Total OPN raised so far (wei).
    uint256 public totalRaised;

    mapping(address => uint256) public contributed;

    event Bought(address indexed buyer, uint256 opnIn, uint256 gbzOut);
    event RateUpdated(uint256 rate);

    error BelowMin();
    error AboveWalletMax();
    error HardCapReached();
    error SoldOut();

    constructor(
        address initialOwner,
        address gbz_,
        uint256 rate_,
        uint256 minBuy_,
        uint256 maxBuyPerWallet_,
        uint256 hardCap_
    ) Ownable(initialOwner) {
        gbz = IERC20(gbz_);
        rate = rate_;
        minBuy = minBuy_;
        maxBuyPerWallet = maxBuyPerWallet_;
        hardCap = hardCap_;
    }

    function setRate(uint256 rate_) external onlyOwner {
        rate = rate_;
        emit RateUpdated(rate_);
    }

    function setLimits(uint256 minBuy_, uint256 maxBuyPerWallet_, uint256 hardCap_) external onlyOwner {
        minBuy = minBuy_;
        maxBuyPerWallet = maxBuyPerWallet_;
        hardCap = hardCap_;
    }

    function setPaused(bool paused_) external onlyOwner {
        paused_ ? _pause() : _unpause();
    }

    /// @notice Quote GBZ out for a given OPN in.
    function quote(uint256 opnIn) public view returns (uint256) {
        return (opnIn * rate) / 1 ether;
    }

    function buy() external payable nonReentrant whenNotPaused {
        if (msg.value < minBuy) revert BelowMin();
        if (totalRaised + msg.value > hardCap) revert HardCapReached();
        if (contributed[msg.sender] + msg.value > maxBuyPerWallet) revert AboveWalletMax();

        uint256 gbzOut = quote(msg.value);
        if (gbz.balanceOf(address(this)) < gbzOut) revert SoldOut();

        contributed[msg.sender] += msg.value;
        totalRaised += msg.value;

        require(gbz.transfer(msg.sender, gbzOut), "gbz transfer failed");
        emit Bought(msg.sender, msg.value, gbzOut);
    }

    /// @notice Owner withdraws raised OPN.
    function withdrawOpn(address payable to, uint256 amount) external onlyOwner nonReentrant {
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "opn withdraw failed");
    }

    /// @notice Owner recovers unsold GBZ.
    function withdrawGbz(address to, uint256 amount) external onlyOwner nonReentrant {
        require(gbz.transfer(to, amount), "gbz withdraw failed");
    }
}
