// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

/// @title Marketplace - peer-to-peer trading of ZombieNFTs priced in GBZ
/// @notice Approval-based (no escrow): a seller keeps custody of the NFT and lists
///         it at a GBZ price after approving this contract as operator. A buyer pays
///         GBZ (approved to this contract); GBZ moves seller-ward minus an optional
///         protocol fee, and the NFT transfers seller -> buyer atomically.
contract Marketplace is Ownable, ReentrancyGuard {
    IERC721 public immutable nft;
    IERC20 public immutable gbz;

    /// @notice Protocol fee in basis points (e.g. 250 = 2.5%). Taken from sale price.
    uint256 public feeBps;
    /// @notice Where protocol fees are sent.
    address public feeRecipient;

    uint256 public constant MAX_FEE_BPS = 1000; // 10% ceiling

    struct Listing {
        address seller;
        uint256 price; // GBZ (18 decimals)
    }

    /// @notice tokenId => active listing. price == 0 means not listed.
    mapping(uint256 => Listing) public listings;

    event Listed(uint256 indexed tokenId, address indexed seller, uint256 price);
    event PriceUpdated(uint256 indexed tokenId, uint256 price);
    event Cancelled(uint256 indexed tokenId, address indexed seller);
    event Sold(uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 price, uint256 fee);
    event FeeUpdated(uint256 feeBps, address feeRecipient);

    error NotOwner();
    error NotApproved();
    error ZeroPrice();
    error NotListed();
    error NotSeller();
    error StaleListing();
    error FeeTooHigh();

    constructor(address initialOwner, address nft_, address gbz_, uint256 feeBps_, address feeRecipient_)
        Ownable(initialOwner)
    {
        if (feeBps_ > MAX_FEE_BPS) revert FeeTooHigh();
        nft = IERC721(nft_);
        gbz = IERC20(gbz_);
        feeBps = feeBps_;
        feeRecipient = feeRecipient_;
    }

    function setFee(uint256 feeBps_, address feeRecipient_) external onlyOwner {
        if (feeBps_ > MAX_FEE_BPS) revert FeeTooHigh();
        feeBps = feeBps_;
        feeRecipient = feeRecipient_;
        emit FeeUpdated(feeBps_, feeRecipient_);
    }

    /// @notice List a zombie for sale at `price` GBZ. Caller must own it and have
    ///         approved this contract (setApprovalForAll or approve(tokenId)).
    function list(uint256 tokenId, uint256 price) external {
        if (price == 0) revert ZeroPrice();
        if (nft.ownerOf(tokenId) != msg.sender) revert NotOwner();
        if (!_isApproved(msg.sender, tokenId)) revert NotApproved();

        listings[tokenId] = Listing({seller: msg.sender, price: price});
        emit Listed(tokenId, msg.sender, price);
    }

    /// @notice Change the price of an existing listing.
    function updatePrice(uint256 tokenId, uint256 price) external {
        if (price == 0) revert ZeroPrice();
        Listing storage l = listings[tokenId];
        if (l.price == 0) revert NotListed();
        if (l.seller != msg.sender) revert NotSeller();
        l.price = price;
        emit PriceUpdated(tokenId, price);
    }

    /// @notice Cancel a listing. Seller-only.
    function cancel(uint256 tokenId) external {
        Listing memory l = listings[tokenId];
        if (l.price == 0) revert NotListed();
        if (l.seller != msg.sender) revert NotSeller();
        delete listings[tokenId];
        emit Cancelled(tokenId, msg.sender);
    }

    /// @notice Buy a listed zombie. Caller must have approved `price` GBZ to this contract.
    function buy(uint256 tokenId) external nonReentrant {
        Listing memory l = listings[tokenId];
        if (l.price == 0) revert NotListed();

        // Listing can go stale if the seller transferred the NFT or revoked approval
        // after listing. Validate against live state before moving funds.
        if (nft.ownerOf(tokenId) != l.seller) revert StaleListing();
        if (!_isApproved(l.seller, tokenId)) revert StaleListing();

        delete listings[tokenId];

        uint256 fee = (l.price * feeBps) / 10000;
        uint256 toSeller = l.price - fee;

        require(gbz.transferFrom(msg.sender, l.seller, toSeller), "gbz to seller failed");
        if (fee > 0) {
            require(gbz.transferFrom(msg.sender, feeRecipient, fee), "gbz fee failed");
        }

        nft.safeTransferFrom(l.seller, msg.sender, tokenId);
        emit Sold(tokenId, l.seller, msg.sender, l.price, fee);
    }

    /// @notice Whether `tokenId` is currently listed (and by reading price, at what).
    function isListed(uint256 tokenId) external view returns (bool) {
        return listings[tokenId].price != 0;
    }

    function _isApproved(address owner, uint256 tokenId) internal view returns (bool) {
        return nft.getApproved(tokenId) == address(this) || nft.isApprovedForAll(owner, address(this));
    }
}
