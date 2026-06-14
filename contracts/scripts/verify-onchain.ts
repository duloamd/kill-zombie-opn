import { ethers, network } from "hardhat";
import { readFileSync } from "fs";
import { join } from "path";

// Reads deployed state from chain to prove the contracts exist and are wired.
async function main() {
  const dep = JSON.parse(
    readFileSync(join(__dirname, "..", "deployments", `${network.name}.json`), "utf8")
  );
  const c = dep.contracts;
  console.log("Network:", network.name, "chainId:", dep.chainId);

  const provider = ethers.provider;
  for (const [name, addr] of Object.entries(c)) {
    const code = await provider.getCode(addr as string);
    const deployed = code && code !== "0x";
    console.log(`  ${name.padEnd(13)} ${addr}  code=${deployed ? `${(code.length - 2) / 2}B` : "NONE"}`);
  }

  const gbz = await ethers.getContractAt("GBZToken", c.GBZToken);
  const zombie = await ethers.getContractAt("ZombieNFT", c.ZombieNFT);
  const presale = await ethers.getContractAt("Presale", c.Presale);

  console.log("\nState checks:");
  console.log("  GBZ totalSupply:", ethers.formatEther(await gbz.totalSupply()));
  console.log("  GBZ in Farming :", ethers.formatEther(await gbz.balanceOf(c.Farming)));
  console.log("  GBZ in Swap    :", ethers.formatEther(await gbz.balanceOf(c.SwapTreasury)));
  console.log("  GBZ in Presale :", ethers.formatEther(await gbz.balanceOf(c.Presale)));
  console.log("  Swap OPN bal   :", ethers.formatEther(await provider.getBalance(c.SwapTreasury)));
  console.log("  Presale rate   :", ethers.formatEther(await presale.rate()), "GBZ / OPN (should be 10)");
  console.log("  Zombie minter  :", await zombie.minter(), "(should be GachaBox:", c.GachaBox + ")");
  console.log("  Zombies minted :", (await zombie.totalMinted()).toString());

  if (c.Marketplace) {
    const market = await ethers.getContractAt("Marketplace", c.Marketplace);
    console.log("  Market nft     :", await market.nft(), "(should be ZombieNFT:", c.ZombieNFT + ")");
    console.log("  Market gbz     :", await market.gbz(), "(should be GBZToken:", c.GBZToken + ")");
    console.log("  Market feeBps  :", (await market.feeBps()).toString(), "(2.5% = 250)");
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
