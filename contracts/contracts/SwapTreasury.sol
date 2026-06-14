// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title SwapTreasury - fixed-rate swap between GBZ and native OPN
/// @notice Treasury holds both GBZ and OPN. Swaps use a fixed `rate`
///         (GBZ per 1 OPN, 18 decimals) with a fee in basis points.
///         This is NOT an AMM: price is fixed by the owner, backed by treasury reserves.
contract SwapTreasury is Ownable, ReentrancyGuard, Pausable {
    IERC20 public immutable gbz;

    /// @notice GBZ per 1 OPN (18 decimals). e.g. 1000 ether = 1000 GBZ per OPN.
    uint256 public rate;
    /// @notice Fee in basis points (1% = 100). Applied to the output side.
    uint256 public feeBps;

    uint256 public constant BPS = 10_000;

    event SwappedGbzToOpn(address indexed user, uint256 gbzIn, uint256 opnOut, uint256 fee);
    event SwappedOpnToGbz(address indexed user, uint256 opnIn, uint256 gbzOut, uint256 fee);
    event RateUpdated(uint256 rate);
    event FeeUpdated(uint256 feeBps);

    error ZeroAmount();
    error InsufficientOpnReserve();
    error InsufficientGbzReserve();
    error FeeTooHigh();

    constructor(
        address initialOwner,
        address gbz_,
        uint256 rate_,
        uint256 feeBps_
    ) Ownable(initialOwner) {
        require(feeBps_ <= 1000, "fee > 10%");
        gbz = IERC20(gbz_);
        rate = rate_;
        feeBps = feeBps_;
    }

    function setRate(uint256 rate_) external onlyOwner {
        rate = rate_;
        emit RateUpdated(rate_);
    }

    function setFeeBps(uint256 feeBps_) external onlyOwner {
        if (feeBps_ > 1000) revert FeeTooHigh();
        feeBps = feeBps_;
        emit FeeUpdated(feeBps_);
    }

    function setPaused(bool paused_) external onlyOwner {
        paused_ ? _pause() : _unpause();
    }

    /// @notice OPN out for a given GBZ in, after fee.
    function quoteGbzToOpn(uint256 gbzIn) public view returns (uint256 opnOut, uint256 fee) {
        uint256 gross = (gbzIn * 1 ether) / rate;
        fee = (gross * feeBps) / BPS;
        opnOut = gross - fee;
    }

    /// @notice GBZ out for a given OPN in, after fee.
    function quoteOpnToGbz(uint256 opnIn) public view returns (uint256 gbzOut, uint256 fee) {
        uint256 gross = (opnIn * rate) / 1 ether;
        fee = (gross * feeBps) / BPS;
        gbzOut = gross - fee;
    }

    /// @notice Swap GBZ for OPN. Caller must approve GBZ first.
    function swapGbzToOpn(uint256 gbzIn) external nonReentrant whenNotPaused {
        if (gbzIn == 0) revert ZeroAmount();
        (uint256 opnOut, uint256 fee) = quoteGbzToOpn(gbzIn);
        if (address(this).balance < opnOut) revert InsufficientOpnReserve();

        require(gbz.transferFrom(msg.sender, address(this), gbzIn), "gbz in failed");
        (bool ok, ) = msg.sender.call{value: opnOut}("");
        require(ok, "opn out failed");
        emit SwappedGbzToOpn(msg.sender, gbzIn, opnOut, fee);
    }

    /// @notice Swap OPN for GBZ.
    function swapOpnToGbz() external payable nonReentrant whenNotPaused {
        if (msg.value == 0) revert ZeroAmount();
        (uint256 gbzOut, uint256 fee) = quoteOpnToGbz(msg.value);
        if (gbz.balanceOf(address(this)) < gbzOut) revert InsufficientGbzReserve();

        require(gbz.transfer(msg.sender, gbzOut), "gbz out failed");
        emit SwappedOpnToGbz(msg.sender, msg.value, gbzOut, fee);
    }

    // --- Treasury management ---

    /// @notice Owner funds OPN reserve.
    function fundOpn() external payable onlyOwner {}

    /// @notice Owner withdraws OPN reserve.
    function withdrawOpn(address payable to, uint256 amount) external onlyOwner nonReentrant {
        if (address(this).balance < amount) revert InsufficientOpnReserve();
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "opn withdraw failed");
    }

    /// @notice Owner withdraws GBZ reserve.
    function withdrawGbz(address to, uint256 amount) external onlyOwner nonReentrant {
        require(gbz.transfer(to, amount), "gbz withdraw failed");
    }

    receive() external payable {}
}
