import { ethers, network } from "hardhat";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join } from "path";

// Incremental deploy: add the Marketplace contract and fix the presale rate to
// 10 GBZ per 1 OPN, WITHOUT touching the already-deployed game contracts so all
// existing zombies and GBZ balances are preserved.

const MARKET_FEE_BPS = 250; // 2.5% protocol fee on sales
const NEW_PRESALE_RATE = ethers.parseEther("10"); // 1 OPN -> 10 GBZ

function loadDeployment() {
  const p = join(__dirname, "..", "deployments", `${network.name}.json`);
  return { path: p, data: JSON.parse(readFileSync(p, "utf8")) };
}

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deployer:", deployer.address);
  console.log("Network:", network.name);

  const { path: deployPath, data: dep } = loadDeployment();
  const { GBZToken, ZombieNFT, Presale } = dep.contracts;
  console.log("Reusing GBZToken:", GBZToken);
  console.log("Reusing ZombieNFT:", ZombieNFT);
  console.log("Reusing Presale:", Presale);

  // 1. Deploy Marketplace (fees go to deployer wallet)
  const Market = await ethers.getContractFactory("Marketplace");
  const market = await Market.deploy(deployer.address, ZombieNFT, GBZToken, MARKET_FEE_BPS, deployer.address);
  await market.waitForDeployment();
  const marketAddr = await market.getAddress();
  console.log("Marketplace:", marketAddr);

  // 2. Fix presale rate -> 10 GBZ / OPN
  const presale = await ethers.getContractAt("Presale", Presale);
  const cur = await presale.rate();
  if (cur !== NEW_PRESALE_RATE) {
    await (await presale.setRate(NEW_PRESALE_RATE)).wait();
    console.log(`Presale rate: ${ethers.formatEther(cur)} -> ${ethers.formatEther(NEW_PRESALE_RATE)} GBZ/OPN`);
  } else {
    console.log("Presale rate already 10 GBZ/OPN");
  }

  // 3. Patch deployment json (root + frontend copy)
  dep.contracts.Marketplace = marketAddr;
  dep.config.marketFeeBps = MARKET_FEE_BPS;
  dep.config.presaleRate = NEW_PRESALE_RATE.toString();
  const json = JSON.stringify(dep, null, 2);
  writeFileSync(deployPath, json);
  console.log("Updated", deployPath);

  const feFile = join(__dirname, "..", "..", "frontend", "src", "config", "deployment.json");
  if (existsSync(feFile)) {
    writeFileSync(feFile, json);
    console.log("Updated", feFile);
  }

  console.log("\nDone.");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
