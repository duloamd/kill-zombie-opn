import { ethers, network } from "hardhat";
import { writeFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";

// --- Config (18-decimal "ether" units) ---
const TOTAL_SUPPLY = ethers.parseEther("1000000000"); // 1B GBZ

const ALLOC = {
  farming: ethers.parseEther("400000000"), // 40%
  swap: ethers.parseEther("200000000"), // 20%
  presale: ethers.parseEther("150000000"), // 15%
  // team 10% + marketing 10% + reserve 5% stay in deployer wallet
};

// Gacha box price in OPN (native)
const BOX_PRICE = ethers.parseEther("0.01");

// Farming cooldown (seconds). Short for demo.
const FARM_COOLDOWN = 300; // 5 min

// Swap: GBZ per 1 OPN, plus fee
const SWAP_RATE = ethers.parseEther("1000"); // 1000 GBZ = 1 OPN
const SWAP_FEE_BPS = 300; // 3%

// Presale: GBZ per 1 OPN, limits, hardcap
const PRESALE_RATE = ethers.parseEther("100000"); // 100k GBZ / OPN
const PRESALE_MIN = ethers.parseEther("0.01");
const PRESALE_MAX_PER_WALLET = ethers.parseEther("5");
const PRESALE_HARDCAP = ethers.parseEther("1000");

// NFT metadata base (rarity index appended: 0.json..4.json)
const BASE_URI = process.env.BASE_URI || "https://killzombie.local/meta/";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deployer:", deployer.address);
  console.log("Balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "OPN");
  console.log("Network:", network.name);

  // 1. GBZ token
  const GBZ = await ethers.getContractFactory("GBZToken");
  const gbz = await GBZ.deploy(deployer.address);
  await gbz.waitForDeployment();
  const gbzAddr = await gbz.getAddress();
  console.log("GBZToken:", gbzAddr);

  // 2. ZombieNFT
  const Zombie = await ethers.getContractFactory("ZombieNFT");
  const zombie = await Zombie.deploy(deployer.address, BASE_URI);
  await zombie.waitForDeployment();
  const zombieAddr = await zombie.getAddress();
  console.log("ZombieNFT:", zombieAddr);

  // 3. GachaBox
  const Gacha = await ethers.getContractFactory("GachaBox");
  const gacha = await Gacha.deploy(deployer.address, zombieAddr, BOX_PRICE);
  await gacha.waitForDeployment();
  const gachaAddr = await gacha.getAddress();
  console.log("GachaBox:", gachaAddr);

  // 4. Farming
  const Farming = await ethers.getContractFactory("Farming");
  const farming = await Farming.deploy(deployer.address, zombieAddr, gbzAddr, FARM_COOLDOWN);
  await farming.waitForDeployment();
  const farmingAddr = await farming.getAddress();
  console.log("Farming:", farmingAddr);

  // 5. Presale
  const Presale = await ethers.getContractFactory("Presale");
  const presale = await Presale.deploy(
    deployer.address,
    gbzAddr,
    PRESALE_RATE,
    PRESALE_MIN,
    PRESALE_MAX_PER_WALLET,
    PRESALE_HARDCAP
  );
  await presale.waitForDeployment();
  const presaleAddr = await presale.getAddress();
  console.log("Presale:", presaleAddr);

  // 6. SwapTreasury
  const Swap = await ethers.getContractFactory("SwapTreasury");
  const swap = await Swap.deploy(deployer.address, gbzAddr, SWAP_RATE, SWAP_FEE_BPS);
  await swap.waitForDeployment();
  const swapAddr = await swap.getAddress();
  console.log("SwapTreasury:", swapAddr);

  // --- Wiring ---
  console.log("\nWiring...");

  // GachaBox is the only minter of zombies
  await (await zombie.setMinter(gachaAddr)).wait();
  console.log("  zombie.minter -> GachaBox");

  // Fund farming pool + swap reserve + presale inventory
  await (await gbz.transfer(farmingAddr, ALLOC.farming)).wait();
  console.log("  GBZ -> Farming:", ethers.formatEther(ALLOC.farming));
  await (await gbz.transfer(swapAddr, ALLOC.swap)).wait();
  console.log("  GBZ -> SwapTreasury:", ethers.formatEther(ALLOC.swap));
  await (await gbz.transfer(presaleAddr, ALLOC.presale)).wait();
  console.log("  GBZ -> Presale:", ethers.formatEther(ALLOC.presale));

  // Seed swap with some OPN so GBZ->OPN works in demo (best-effort)
  const seedOpn = ethers.parseEther("1");
  const bal = await ethers.provider.getBalance(deployer.address);
  if (bal > seedOpn * 2n) {
    await (await swap.fundOpn({ value: seedOpn })).wait();
    console.log("  OPN -> SwapTreasury:", ethers.formatEther(seedOpn));
  } else {
    console.log("  (skipped seeding swap OPN — low deployer balance)");
  }

  // --- Save addresses for frontend ---
  const out = {
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    contracts: {
      GBZToken: gbzAddr,
      ZombieNFT: zombieAddr,
      GachaBox: gachaAddr,
      Farming: farmingAddr,
      Presale: presaleAddr,
      SwapTreasury: swapAddr,
    },
    config: {
      boxPrice: BOX_PRICE.toString(),
      farmCooldown: FARM_COOLDOWN,
      swapRate: SWAP_RATE.toString(),
      swapFeeBps: SWAP_FEE_BPS,
      presaleRate: PRESALE_RATE.toString(),
    },
  };

  const dir = join(__dirname, "..", "deployments");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const file = join(dir, `${network.name}.json`);
  writeFileSync(file, JSON.stringify(out, null, 2));
  console.log("\nSaved deployment to", file);

  // Also copy to frontend if it exists
  const feDir = join(__dirname, "..", "..", "frontend", "src", "config");
  if (existsSync(feDir)) {
    writeFileSync(join(feDir, "deployment.json"), JSON.stringify(out, null, 2));
    console.log("Copied deployment to frontend/src/config/deployment.json");
  }

  console.log("\nDone.");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
