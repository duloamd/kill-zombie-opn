import { expect } from "chai";
import { ethers } from "hardhat";
import { mine, loadFixture } from "@nomicfoundation/hardhat-network-helpers";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import {
  GBZToken,
  ZombieNFT,
  GachaBox,
  Farming,
  Presale,
  SwapTreasury,
} from "../typechain-types";

// Rarity enum order: D=0, C=1, B=2, A=3, S=4
const Rarity = { D: 0, C: 1, B: 2, A: 3, S: 4 };

const BOX_PRICE = ethers.parseEther("0.01");
const FARM_COOLDOWN = 60; // seconds (short for tests)
const SWAP_RATE = ethers.parseEther("1000"); // 1000 GBZ per OPN
const SWAP_FEE_BPS = 200n; // 2%

describe("Kill Zombie", () => {
  async function deployFixture() {
    const [owner, alice, bob] = await ethers.getSigners();

    const GBZ = await ethers.getContractFactory("GBZToken");
    const gbz = (await GBZ.deploy(owner.address)) as GBZToken;

    const ZNFT = await ethers.getContractFactory("ZombieNFT");
    const zombie = (await ZNFT.deploy(owner.address, "ipfs://base/")) as ZombieNFT;

    const Gacha = await ethers.getContractFactory("GachaBox");
    const gacha = (await Gacha.deploy(owner.address, await zombie.getAddress(), BOX_PRICE)) as GachaBox;

    const Farm = await ethers.getContractFactory("Farming");
    const farming = (await Farm.deploy(
      owner.address,
      await zombie.getAddress(),
      await gbz.getAddress(),
      FARM_COOLDOWN
    )) as Farming;

    const Pre = await ethers.getContractFactory("Presale");
    const presale = (await Pre.deploy(
      owner.address,
      await gbz.getAddress(),
      ethers.parseEther("100000"), // 100k GBZ / OPN
      ethers.parseEther("0.01"), // minBuy
      ethers.parseEther("10"), // maxBuyPerWallet
      ethers.parseEther("100") // hardCap
    )) as Presale;

    const Swap = await ethers.getContractFactory("SwapTreasury");
    const swap = (await Swap.deploy(
      owner.address,
      await gbz.getAddress(),
      SWAP_RATE,
      SWAP_FEE_BPS
    )) as SwapTreasury;

    // Wire minter
    await zombie.setMinter(await gacha.getAddress());

    // Fund pools
    await gbz.transfer(await farming.getAddress(), ethers.parseEther("400000000"));
    await gbz.transfer(await presale.getAddress(), ethers.parseEther("150000000"));
    await gbz.transfer(await swap.getAddress(), ethers.parseEther("200000000"));

    return { owner, alice, bob, gbz, zombie, gacha, farming, presale, swap };
  }

  describe("GBZToken", () => {
    it("mints fixed 1B supply to owner", async () => {
      const { gbz, owner } = await loadFixture(deployFixture);
      expect(await gbz.MAX_SUPPLY()).to.equal(ethers.parseEther("1000000000"));
      expect(await gbz.totalSupply()).to.equal(ethers.parseEther("1000000000"));
      // owner has remainder after pool transfers: 1B - 400M - 150M - 200M = 250M
      expect(await gbz.balanceOf(owner.address)).to.equal(ethers.parseEther("250000000"));
    });

    it("has no mint function (supply is fixed)", async () => {
      const { gbz } = await loadFixture(deployFixture);
      expect((gbz as any).mint).to.be.undefined;
    });
  });

  describe("ZombieNFT", () => {
    it("only minter can mint", async () => {
      const { zombie, alice } = await loadFixture(deployFixture);
      await expect(zombie.connect(alice).mint(alice.address, Rarity.D)).to.be.revertedWithCustomError(
        zombie,
        "NotMinter"
      );
    });

    it("tokenURI derives from rarity", async () => {
      const { zombie, gacha, alice } = await loadFixture(deployFixture);
      // open a box via gacha to mint
      await gacha.connect(alice).commitOpen({ value: BOX_PRICE });
      await mine(2);
      await gacha.connect(alice).revealOpen();
      const uri = await zombie.tokenURI(1);
      expect(uri).to.match(/^ipfs:\/\/base\/[0-4]\.json$/);
    });
  });

  describe("GachaBox commit-reveal", () => {
    it("requires exact box price", async () => {
      const { gacha, alice } = await loadFixture(deployFixture);
      await expect(
        gacha.connect(alice).commitOpen({ value: ethers.parseEther("0.005") })
      ).to.be.revertedWithCustomError(gacha, "WrongPrice");
    });

    it("cannot reveal too early", async () => {
      const { gacha, alice } = await loadFixture(deployFixture);
      await gacha.connect(alice).commitOpen({ value: BOX_PRICE });
      await expect(gacha.connect(alice).revealOpen()).to.be.revertedWithCustomError(
        gacha,
        "RevealTooEarly"
      );
    });

    it("mints a zombie on reveal and accumulates OPN", async () => {
      const { gacha, zombie, alice } = await loadFixture(deployFixture);
      await gacha.connect(alice).commitOpen({ value: BOX_PRICE });
      await mine(2);
      await gacha.connect(alice).revealOpen();
      expect(await zombie.balanceOf(alice.address)).to.equal(1);
      expect(await ethers.provider.getBalance(await gacha.getAddress())).to.equal(BOX_PRICE);
    });

    it("cannot commit twice while pending", async () => {
      const { gacha, alice } = await loadFixture(deployFixture);
      await gacha.connect(alice).commitOpen({ value: BOX_PRICE });
      await expect(
        gacha.connect(alice).commitOpen({ value: BOX_PRICE })
      ).to.be.revertedWithCustomError(gacha, "AlreadyPending");
    });

    it("distributes rarities roughly per drop table over many opens", async () => {
      const { gacha, zombie, alice } = await loadFixture(deployFixture);
      const counts = [0, 0, 0, 0, 0];
      const N = 200;
      for (let i = 0; i < N; i++) {
        await gacha.connect(alice).commitOpen({ value: BOX_PRICE });
        await mine(2);
        await gacha.connect(alice).revealOpen();
      }
      const total = await zombie.totalMinted();
      for (let id = 1n; id <= total; id++) {
        const r = Number(await zombie.rarityOf(id));
        counts[r]++;
      }
      // D should dominate (~50%), S should be rare (~1%). Loose bounds for randomness.
      expect(counts[Rarity.D]).to.be.greaterThan(counts[Rarity.S]);
      expect(counts[Rarity.D]).to.be.greaterThan(N * 0.3);
    });
  });

  describe("Farming 20% lose mechanic", () => {
    async function mintZombieFor(gacha: GachaBox, signer: HardhatEthersSigner) {
      await gacha.connect(signer).commitOpen({ value: BOX_PRICE });
      await mine(2);
      await gacha.connect(signer).revealOpen();
    }

    it("rejects farming a zombie you do not own", async () => {
      const { gacha, farming, alice, bob } = await loadFixture(deployFixture);
      await mintZombieFor(gacha, alice);
      await expect(farming.connect(bob).commitFarm(1)).to.be.revertedWithCustomError(
        farming,
        "NotZombieOwner"
      );
    });

    it("enforces cooldown", async () => {
      const { gacha, farming, alice } = await loadFixture(deployFixture);
      await mintZombieFor(gacha, alice);
      await farming.connect(alice).commitFarm(1);
      await mine(2);
      await farming.connect(alice).revealFarm(1);
      // immediate re-commit should be on cooldown
      await expect(farming.connect(alice).commitFarm(1)).to.be.revertedWithCustomError(
        farming,
        "OnCooldown"
      );
    });

    it("loses ~20% of the time across many farms", async () => {
      const { gacha, farming, zombie, alice } = await loadFixture(deployFixture);
      // mint several zombies so we can farm in parallel without cooldown waits
      const NUM_Z = 20;
      for (let i = 0; i < NUM_Z; i++) await mintZombieFor(gacha, alice);
      const total = Number(await zombie.totalMinted());

      let losses = 0;
      const ROUNDS = 10;
      for (let round = 0; round < ROUNDS; round++) {
        for (let id = 1; id <= total; id++) {
          await farming.connect(alice).commitFarm(id);
        }
        await mine(2);
        for (let id = 1; id <= total; id++) {
          const tx = await farming.connect(alice).revealFarm(id);
          const rc = await tx.wait();
          const ev = rc!.logs
            .map((l) => {
              try {
                return farming.interface.parseLog(l as any);
              } catch {
                return null;
              }
            })
            .find((e) => e && e.name === "FarmRevealed");
          if (ev && ev.args.won === false) losses++;
        }
        // advance past cooldown
        await ethers.provider.send("evm_increaseTime", [FARM_COOLDOWN + 1]);
        await mine(1);
      }
      const totalFarms = NUM_Z * ROUNDS;
      const lossRate = losses / totalFarms;
      // Expect ~20%; allow generous band for variance over the sample.
      expect(lossRate).to.be.greaterThan(0.05);
      expect(lossRate).to.be.lessThan(0.4);
    });
  });

  describe("Presale", () => {
    it("buys GBZ at fixed rate", async () => {
      const { presale, gbz, alice } = await loadFixture(deployFixture);
      await presale.connect(alice).buy({ value: ethers.parseEther("1") });
      // 1 OPN * 100k rate = 100k GBZ
      expect(await gbz.balanceOf(alice.address)).to.equal(ethers.parseEther("100000"));
    });

    it("enforces min buy", async () => {
      const { presale, alice } = await loadFixture(deployFixture);
      await expect(
        presale.connect(alice).buy({ value: ethers.parseEther("0.001") })
      ).to.be.revertedWithCustomError(presale, "BelowMin");
    });

    it("enforces per-wallet max", async () => {
      const { presale, alice } = await loadFixture(deployFixture);
      await presale.connect(alice).buy({ value: ethers.parseEther("10") });
      await expect(
        presale.connect(alice).buy({ value: ethers.parseEther("0.01") })
      ).to.be.revertedWithCustomError(presale, "AboveWalletMax");
    });
  });

  describe("SwapTreasury fixed-rate", () => {
    it("swaps OPN to GBZ with fee", async () => {
      const { swap, gbz, alice } = await loadFixture(deployFixture);
      const [gbzOut, fee] = await swap.quoteOpnToGbz(ethers.parseEther("1"));
      // gross = 1000 GBZ, fee 2% = 20, out = 980
      expect(gbzOut).to.equal(ethers.parseEther("980"));
      expect(fee).to.equal(ethers.parseEther("20"));
      await swap.connect(alice).swapOpnToGbz({ value: ethers.parseEther("1") });
      expect(await gbz.balanceOf(alice.address)).to.equal(gbzOut);
    });

    it("swaps GBZ to OPN with fee", async () => {
      const { swap, gbz, owner, alice } = await loadFixture(deployFixture);
      // fund OPN reserve
      await swap.fundOpn({ value: ethers.parseEther("10") });
      // give alice GBZ
      await gbz.transfer(alice.address, ethers.parseEther("2000"));
      await gbz.connect(alice).approve(await swap.getAddress(), ethers.parseEther("1000"));

      const [opnOut, fee] = await swap.quoteGbzToOpn(ethers.parseEther("1000"));
      // gross = 1 OPN, fee 2% = 0.02, out = 0.98
      expect(opnOut).to.equal(ethers.parseEther("0.98"));
      expect(fee).to.equal(ethers.parseEther("0.02"));

      const before = await ethers.provider.getBalance(alice.address);
      const tx = await swap.connect(alice).swapGbzToOpn(ethers.parseEther("1000"));
      const rc = await tx.wait();
      const gas = rc!.gasUsed * rc!.gasPrice;
      const after = await ethers.provider.getBalance(alice.address);
      expect(after - before + gas).to.equal(opnOut);
    });

    it("reverts when OPN reserve insufficient", async () => {
      const { swap, gbz, alice } = await loadFixture(deployFixture);
      await gbz.transfer(alice.address, ethers.parseEther("1000"));
      await gbz.connect(alice).approve(await swap.getAddress(), ethers.parseEther("1000"));
      // no OPN funded
      await expect(
        swap.connect(alice).swapGbzToOpn(ethers.parseEther("1000"))
      ).to.be.revertedWithCustomError(swap, "InsufficientOpnReserve");
    });
  });
});
