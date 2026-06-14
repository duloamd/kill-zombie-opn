// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @notice Shared rarity tiers for zombies. Order matters: D < C < B < A < S.
enum Rarity {
    D,
    C,
    B,
    A,
    S
}

/// @title ZombieNFT - the farmable game characters
/// @notice ERC721 where each token stores its rarity on-chain. Only the configured
///         minter (the GachaBox) can mint. tokenURI is derived from rarity so all
///         zombies of a tier share one image/metadata file.
contract ZombieNFT is ERC721, Ownable {
    using Strings for uint256;

    /// @notice Address allowed to mint (the GachaBox contract).
    address public minter;

    /// @notice baseURI + rarity index → metadata json (e.g. ".../0.json" for D).
    string private _baseTokenURI;

    uint256 private _nextId = 1;

    mapping(uint256 tokenId => Rarity) public rarityOf;

    event MinterUpdated(address indexed minter);
    event BaseURIUpdated(string baseURI);
    event ZombieMinted(address indexed to, uint256 indexed tokenId, Rarity rarity);

    error NotMinter();

    constructor(address initialOwner, string memory baseURI_)
        ERC721("Kill Zombie", "ZMB")
        Ownable(initialOwner)
    {
        _baseTokenURI = baseURI_;
    }

    modifier onlyMinter() {
        if (msg.sender != minter) revert NotMinter();
        _;
    }

    function setMinter(address minter_) external onlyOwner {
        minter = minter_;
        emit MinterUpdated(minter_);
    }

    function setBaseURI(string calldata baseURI_) external onlyOwner {
        _baseTokenURI = baseURI_;
        emit BaseURIUpdated(baseURI_);
    }

    /// @notice Mint a zombie of the given rarity to `to`. Minter-only.
    function mint(address to, Rarity rarity) external onlyMinter returns (uint256 tokenId) {
        tokenId = _nextId++;
        rarityOf[tokenId] = rarity;
        _safeMint(to, tokenId);
        emit ZombieMinted(to, tokenId, rarity);
    }

    function totalMinted() external view returns (uint256) {
        return _nextId - 1;
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        return string.concat(_baseTokenURI, uint256(rarityOf[tokenId]).toString(), ".json");
    }

    function _baseURI() internal view override returns (string memory) {
        return _baseTokenURI;
    }
}
