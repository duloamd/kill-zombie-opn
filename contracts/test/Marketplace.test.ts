import { expect } from "chai";
import { ethers } from "hardhat";
import { mine, loadFixture } from "@nomicfoundation/hardhat-network-helpers";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { GBZToken, ZombieNFT, GachaBox, Marketplace } from "../typechain-types";

const BOX_PRICE = ethers.parseEther("0.01");
const FEE_BPS = 250n; // 2.5%
const PRICE = ethers.parseEther("100"); // 100 GBZ

describe("Marketplace", () => {
  async function deployFixture() {
    const [owner, alice, bob, feeTo] = await ethers.getSigners();

    const GBZ = await ethers.getContractFactory("GBZToken");
    const gbz = (await GBZ.deploy(owner.address)) as GBZToken;

    const ZNFT = await ethers.getContractFactory("ZombieNFT");
    const zombie = (await ZNFT.deploy(owner.address, "ipfs://base/")) as ZombieNFT;

    const Gacha = await ethers.getContractFactory("GachaBox");
    const gacha = (await Gacha.deploy(owner.address, await zombie.getAddress(), BOX_PRICE)) as GachaBox;

    const Market = await ethers.getContractFactory("Marketplace");
    const market = (await Market.deploy(
      owner.address,
      await zombie.getAddress(),
      await gbz.getAddress(),
      FEE_BPS,
      feeTo.address
    )) as Marketplace;

    await zombie.setMinter(await gacha.getAddress());

    // Give buyers GBZ to spend.
    await gbz.transfer(bob.address, ethers.parseEther("10000"));

    return { owner, alice, bob, feeTo, gbz, zombie, gacha, market };
  }

  // Mint a zombie to `signer` via gacha; returns its tokenId.
  async function mintZombie(gacha: GachaBox, zombie: ZombieNFT, signer: HardhatEthersSigner): Promise<bigint> {
    await gacha.connect(signer).commitOpen({ value: BOX_PRICE });
    await mine(2);
    await gacha.connect(signer).revealOpen();
    return zombie.totalMinted();
  }

  describe("listing", () => {
    it("lists a zombie after approval", async () => {
      const { market, zombie, gacha, alice } = await loadFixture(deployFixture);
      const id = await mintZombie(gacha, zombie, alice);
      await zombie.connect(alice).setApprovalForAll(await market.getAddress(), true);

      await expect(market.connect(alice).list(id, PRICE))
        .to.emit(market, "Listed")
        .withArgs(id, alice.address, PRICE);

      const l = await market.listings(id);
      expect(l.seller).to.equal(alice.address);
      expect(l.price).to.equal(PRICE);
      expect(await market.isListed(id)).to.equal(true);
    });

    it("reverts listing without approval", async () => {
      const { market, zombie, gacha, alice } = await loadFixture(deployFixture);
      const id = await mintZombie(gacha, zombie, alice);
      await expect(market.connect(alice).list(id, PRICE)).to.be.revertedWithCustomError(
        market,
        "NotApproved"
      );
    });

    it("reverts listing a zombie you do not own", async () => {
      const { market, zombie, gacha, alice, bob } = await loadFixture(deployFixture);
      const id = await mintZombie(gacha, zombie, alice);
      await zombie.connect(alice).setApprovalForAll(await market.getAddress(), true);
      await expect(market.connect(bob).list(id, PRICE)).to.be.revertedWithCustomError(
        market,
        "NotOwner"
      );
    });

    it("reverts on zero price", async () => {
      const { market, zombie, gacha, alice } = await loadFixture(deployFixture);
      const id = await mintZombie(gacha, zombie, alice);
      await zombie.connect(alice).setApprovalForAll(await market.getAddress(), true);
      await expect(market.connect(alice).list(id, 0)).to.be.revertedWithCustomError(market, "ZeroPrice");
    });
  });

  describe("updatePrice / cancel", () => {
    it("updates the price of an active listing", async () => {
      const { market, zombie, gacha, alice } = await loadFixture(deployFixture);
      const id = await mintZombie(gacha, zombie, alice);
      await zombie.connect(alice).setApprovalForAll(await market.getAddress(), true);
      await market.connect(alice).list(id, PRICE);

      const newPrice = ethers.parseEther("250");
      await expect(market.connect(alice).updatePrice(id, newPrice))
        .to.emit(market, "PriceUpdated")
        .withArgs(id, newPrice);
      expect((await market.listings(id)).price).to.equal(newPrice);
    });

    it("only seller can update or cancel", async () => {
      const { market, zombie, gacha, alice, bob } = await loadFixture(deployFixture);
      const id = await mintZombie(gacha, zombie, alice);
      await zombie.connect(alice).setApprovalForAll(await market.getAddress(), true);
      await market.connect(alice).list(id, PRICE);

      await expect(market.connect(bob).updatePrice(id, PRICE)).to.be.revertedWithCustomError(
        market,
        "NotSeller"
      );
      await expect(market.connect(bob).cancel(id)).to.be.revertedWithCustomError(market, "NotSeller");
    });

    it("cancels a listing", async () => {
      const { market, zombie, gacha, alice } = await loadFixture(deployFixture);
      const id = await mintZombie(gacha, zombie, alice);
      await zombie.connect(alice).setApprovalForAll(await market.getAddress(), true);
      await market.connect(alice).list(id, PRICE);

      await expect(market.connect(alice).cancel(id))
        .to.emit(market, "Cancelled")
        .withArgs(id, alice.address);
      expect(await market.isListed(id)).to.equal(false);
    });
  });

  describe("buying", () => {
    async function listedFixture() {
      const base = await loadFixture(deployFixture);
      const { market, zombie, gacha, alice } = base;
      const id = await mintZombie(gacha, zombie, alice);
      await zombie.connect(alice).setApprovalForAll(await market.getAddress(), true);
      await market.connect(alice).list(id, PRICE);
      return { ...base, id };
    }

    it("transfers NFT to buyer and GBZ to seller minus fee", async () => {
      const { market, zombie, gbz, alice, bob, feeTo, id } = await listedFixture();
      await gbz.connect(bob).approve(await market.getAddress(), PRICE);

      const fee = (PRICE * FEE_BPS) / 10000n;
      const toSeller = PRICE - fee;
      const sellerBefore = await gbz.balanceOf(alice.address);
      const feeBefore = await gbz.balanceOf(feeTo.address);

      await expect(market.connect(bob).buy(id))
        .to.emit(market, "Sold")
        .withArgs(id, alice.address, bob.address, PRICE, fee);

      expect(await zombie.ownerOf(id)).to.equal(bob.address);
      expect(await gbz.balanceOf(alice.address)).to.equal(sellerBefore + toSeller);
      expect(await gbz.balanceOf(feeTo.address)).to.equal(feeBefore + fee);
      expect(await market.isListed(id)).to.equal(false);
    });

    it("reverts buying an unlisted token", async () => {
      const { market, bob } = await loadFixture(deployFixture);
      await expect(market.connect(bob).buy(999)).to.be.revertedWithCustomError(market, "NotListed");
    });

    it("reverts when the listing is stale (seller moved the NFT)", async () => {
      const { market, zombie, gbz, alice, bob, id } = await listedFixture();
      // Alice transfers the NFT away after listing -> listing is stale.
      await zombie.connect(alice).transferFrom(alice.address, bob.address, id);
      await gbz.connect(bob).approve(await market.getAddress(), PRICE);
      await expect(market.connect(bob).buy(id)).to.be.revertedWithCustomError(market, "StaleListing");
    });

    it("reverts when buyer has not approved enough GBZ", async () => {
      const { market, bob, id } = await listedFixture();
      // no approval
      await expect(market.connect(bob).buy(id)).to.be.reverted;
    });
  });

  describe("fees", () => {
    it("rejects fee above the 10% ceiling at construction", async () => {
      const { owner, zombie, gbz, feeTo } = await loadFixture(deployFixture);
      const Market = await ethers.getContractFactory("Marketplace");
      await expect(
        Market.deploy(owner.address, await zombie.getAddress(), await gbz.getAddress(), 1001, feeTo.address)
      ).to.be.revertedWithCustomError(Market, "FeeTooHigh");
    });

    it("owner can update fee, non-owner cannot", async () => {
      const { market, owner, alice, feeTo } = await loadFixture(deployFixture);
      await expect(market.connect(owner).setFee(500, feeTo.address))
        .to.emit(market, "FeeUpdated")
        .withArgs(500, feeTo.address);
      expect(await market.feeBps()).to.equal(500n);

      await expect(market.connect(alice).setFee(100, alice.address)).to.be.revertedWithCustomError(
        market,
        "OwnableUnauthorizedAccount"
      );
    });

    it("zero fee sends full price to seller", async () => {
      const { market, zombie, gbz, gacha, owner, alice, bob, feeTo } = await loadFixture(deployFixture);
      await market.connect(owner).setFee(0, feeTo.address);
      const id = await mintZombie(gacha, zombie, alice);
      await zombie.connect(alice).setApprovalForAll(await market.getAddress(), true);
      await market.connect(alice).list(id, PRICE);
      await gbz.connect(bob).approve(await market.getAddress(), PRICE);

      const sellerBefore = await gbz.balanceOf(alice.address);
      await market.connect(bob).buy(id);
      expect(await gbz.balanceOf(alice.address)).to.equal(sellerBefore + PRICE);
    });
  });
});
