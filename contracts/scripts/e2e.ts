import { ethers, network } from "hardhat";
import { readFileSync } from "fs";
import { join } from "path";

// End-to-end run of every game feature against the live OPN testnet, signing
// real transactions with the deployer wallet from .env. Proves the full loop:
// gacha (commit-reveal) -> inventory -> farm (commit-reveal, 20% lose) ->
// presale -> swap (both directions).

const RARITY = ["D", "C", "B", "A", "S"];

function load() {
  const p = join(__dirname, "..", "deployments", `${network.name}.json`);
  return JSON.parse(readFileSync(p, "utf8"));
}

async function mineUntil(commitBlock: bigint) {
  // Reveal needs block.number > commitBlock+1 (targetBlock = commitBlock+1).
  // Poll until the chain is safely past that.
  const need = commitBlock + 2n;
  for (let i = 0; i < 80; i++) {
    const n = BigInt(await ethers.provider.getBlockNumber());
    if (n >= need) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("timed out waiting for blocks");
}

// Public RPC can lag: after a tx that clears a commit, the node may still report
// the old state for a few seconds. Poll a read fn until it returns false.
async function waitUntilFalse(read: () => Promise<boolean>) {
  for (let i = 0; i < 40; i++) {
    if (!(await read())) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
}

// Retry a send a few times to ride out transient "execution reverted" from RPC
// state lag (estimateGas seeing stale state right after the previous block).
async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  let lastErr: any;
  for (let i = 0; i < 5; i++) {
    try {
      return await fn();
    } catch (e: any) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
  throw new Error(`${label} failed after retries: ${lastErr?.shortMessage || lastErr?.message}`);
}

async function main() {
  const dep = load();
  const c = dep.contracts;
  const [signer] = await ethers.getSigners();
  console.log("Player:", signer.address);
  console.log("Start OPN:", ethers.formatEther(await ethers.provider.getBalance(signer.address)));

  const gbz = await ethers.getContractAt("GBZToken", c.GBZToken, signer);
  const zombie = await ethers.getContractAt("ZombieNFT", c.ZombieNFT, signer);
  const gacha = await ethers.getContractAt("GachaBox", c.GachaBox, signer);
  const farming = await ethers.getContractAt("Farming", c.Farming, signer);
  const presale = await ethers.getContractAt("Presale", c.Presale, signer);
  const swap = await ethers.getContractAt("SwapTreasury", c.SwapTreasury, signer);

  // ---------- 1. GACHA (commit-reveal) ----------
  console.log("\n[1] GACHA — open 3 boxes");
  const price = await gacha.boxPrice();

  // Clear any pending commit left over from a previous run.
  const pre = await gacha.commits(signer.address);
  if (pre.pending) {
    console.log("  found a pending commit, clearing it first…");
    await mineUntil(BigInt(pre.block) + 1n);
    try {
      const rt = await gacha.revealOpen();
      await rt.wait();
      console.log("  cleared by revealing leftover box");
    } catch {
      const ct = await gacha.cancelExpired();
      await ct.wait();
      console.log("  cleared by cancelling expired commit");
    }
  }

  for (let i = 0; i < 3; i++) {
    // Make sure no stale pending commit blocks this open.
    await waitUntilFalse(async () => (await gacha.commits(signer.address)).pending);
    const ct = await withRetry(() => gacha.commitOpen({ value: price }), "commitOpen");
    const cr = await ct.wait();
    await mineUntil(BigInt(cr!.blockNumber));
    const rt = await withRetry(() => gacha.revealOpen(), "revealOpen");
    const rr = await rt.wait();
    // find Revealed event
    let rarity = "?";
    let tokenId = "?";
    for (const log of rr!.logs) {
      try {
        const parsed = gacha.interface.parseLog(log);
        if (parsed?.name === "Revealed") {
          rarity = RARITY[Number(parsed.args.rarity)];
          tokenId = parsed.args.tokenId.toString();
        }
      } catch {}
    }
    console.log(`  box ${i + 1}: minted zombie #${tokenId} rarity ${rarity}`);
  }

  // ---------- 2. INVENTORY ----------
  console.log("\n[2] INVENTORY");
  const total = Number(await zombie.totalMinted());
  const owned: { id: number; rarity: number }[] = [];
  for (let id = 1; id <= total; id++) {
    if ((await zombie.ownerOf(id)).toLowerCase() === signer.address.toLowerCase()) {
      owned.push({ id, rarity: Number(await zombie.rarityOf(id)) });
    }
  }
  console.log("  owned zombies:", owned.map((o) => `#${o.id}(${RARITY[o.rarity]})`).join(", "));

  // ---------- 3. FARM (commit-reveal, 20% lose) ----------
  console.log("\n[3] FARM — farm each owned zombie once");
  const gbzBefore = await gbz.balanceOf(signer.address);
  for (const z of owned) {
    try {
      const ct = await withRetry(() => farming.commitFarm(z.id), "commitFarm");
      const cr = await ct.wait();
      await mineUntil(BigInt(cr!.blockNumber));
      const rt = await withRetry(() => farming.revealFarm(z.id), "revealFarm");
      const rr = await rt.wait();
      let won = false;
      let reward = 0n;
      for (const log of rr!.logs) {
        try {
          const parsed = farming.interface.parseLog(log);
          if (parsed?.name === "FarmRevealed") {
            won = parsed.args.won;
            reward = parsed.args.reward;
          }
        } catch {}
      }
      console.log(`  zombie #${z.id}(${RARITY[z.rarity]}): ${won ? "WON +" + ethers.formatEther(reward) + " GBZ" : "LOST to zombies (0 GBZ)"}`);
    } catch (e: any) {
      console.log(`  zombie #${z.id}: skipped (${e.shortMessage || e.message})`);
    }
  }
  const gbzAfterFarm = await gbz.balanceOf(signer.address);
  console.log("  GBZ gained from farming:", ethers.formatEther(gbzAfterFarm - gbzBefore));

  // ---------- 4. PRESALE ----------
  console.log("\n[4] PRESALE — buy GBZ with 0.05 OPN");
  const buyOpn = ethers.parseEther("0.05");
  const quote = await presale.quote(buyOpn);
  const pt = await presale.buy({ value: buyOpn });
  await pt.wait();
  console.log("  bought ~", ethers.formatEther(quote), "GBZ");
  console.log("  totalRaised now:", ethers.formatEther(await presale.totalRaised()), "OPN");

  // ---------- 5. SWAP both directions ----------
  console.log("\n[5] SWAP");
  // OPN -> GBZ
  const opnIn = ethers.parseEther("0.02");
  const [gbzOut] = await swap.quoteOpnToGbz(opnIn);
  const st1 = await swap.swapOpnToGbz({ value: opnIn });
  await st1.wait();
  console.log("  OPN->GBZ: sent 0.02 OPN, got ~", ethers.formatEther(gbzOut), "GBZ");

  // GBZ -> OPN (approve first)
  const gbzIn = ethers.parseEther("500");
  const [opnOut] = await swap.quoteGbzToOpn(gbzIn);
  const at = await gbz.approve(c.SwapTreasury, gbzIn);
  await at.wait();
  const st2 = await swap.swapGbzToOpn(gbzIn);
  await st2.wait();
  console.log("  GBZ->OPN: sent 500 GBZ, got ~", ethers.formatEther(opnOut), "OPN");

  // ---------- SUMMARY ----------
  console.log("\n=== FINAL ===");
  console.log("  GBZ balance:", ethers.formatEther(await gbz.balanceOf(signer.address)));
  console.log("  OPN balance:", ethers.formatEther(await ethers.provider.getBalance(signer.address)));
  console.log("  zombies owned:", owned.length);
  console.log("\nAll features exercised on live OPN testnet.");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
