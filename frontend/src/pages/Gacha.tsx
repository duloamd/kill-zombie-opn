import { useState } from "react";
import { useReadContract, useWriteContract, usePublicClient, useAccount } from "wagmi";
import { formatEther } from "viem";
import { contracts, RARITY_META } from "../config/contracts";
import { gachaAbi } from "../config/abis";
import ZombieCard from "../components/ZombieCard";

type Phase = "idle" | "committing" | "waiting" | "revealing" | "done";

export default function Gacha() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<number | null>(null);
  const [error, setError] = useState<string>("");

  const { data: boxPrice } = useReadContract({
    address: contracts.GachaBox,
    abi: gachaAbi,
    functionName: "boxPrice",
  });

  const { data: pendingCommit, refetch: refetchCommit } = useReadContract({
    address: contracts.GachaBox,
    abi: gachaAbi,
    functionName: "commits",
    args: address ? [address] : undefined,
    query: { enabled: !!address },
  });

  const hasPending = pendingCommit ? (pendingCommit as readonly [bigint, boolean])[1] : false;

  async function openBox() {
    setError("");
    setResult(null);
    try {
      // Step 1: commit (pay OPN)
      setPhase("committing");
      const commitTx = await writeContractAsync({
        address: contracts.GachaBox,
        abi: gachaAbi,
        functionName: "commitOpen",
        value: boxPrice as bigint,
      });
      await publicClient!.waitForTransactionReceipt({ hash: commitTx });

      // Step 2: wait for next block, then reveal
      setPhase("waiting");
      await waitOneBlock();

      setPhase("revealing");
      await reveal();
    } catch (e: any) {
      setError(parseErr(e));
      setPhase("idle");
    }
  }

  async function reveal() {
    setError("");
    try {
      setPhase("revealing");
      const revealTx = await writeContractAsync({
        address: contracts.GachaBox,
        abi: gachaAbi,
        functionName: "revealOpen",
      });
      const receipt = await publicClient!.waitForTransactionReceipt({ hash: revealTx });

      // Parse Revealed event for rarity
      const rarity = parseRevealedRarity(receipt.logs);
      setResult(rarity);
      setPhase("done");
      refetchCommit();
    } catch (e: any) {
      setError(parseErr(e));
      setPhase("idle");
    }
  }

  async function waitOneBlock() {
    const start = await publicClient!.getBlockNumber();
    // Poll until 2 blocks have passed (reveal needs block > commitBlock+1)
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const now = await publicClient!.getBlockNumber();
      if (now > start + 1n) return;
    }
  }

  return (
    <div className="page gacha">
      <div className="page-head">
        <h2>Gacha Box</h2>
        <p>
          Open a box for {boxPrice ? formatEther(boxPrice as bigint) : "—"} OPN. Random zombie via
          on-chain commit-reveal — no peeking, no re-rolls.
        </p>
      </div>

      <div className="drop-table">
        {Object.entries(RARITY_META).map(([k, m]) => (
          <div key={k} className="drop-row">
            <span className="drop-name" style={{ color: m.color }}>{m.name}</span>
            <span className="drop-pct">{m.drop}</span>
          </div>
        ))}
      </div>

      <div className="gacha-stage">
        {phase === "done" && result !== null ? (
          <div className="gacha-result">
            <div className="pop">You got a {RARITY_META[result].name}!</div>
            <ZombieCard rarity={result} />
          </div>
        ) : (
          <div className="gacha-box-art">{phaseEmoji(phase)}</div>
        )}
      </div>

      {error && <div className="error">{error}</div>}

      <div className="gacha-actions">
        {hasPending && phase === "idle" ? (
          <>
            <p className="hint">You have a pending box. Reveal it now.</p>
            <button className="btn primary" onClick={reveal}>Reveal Box</button>
          </>
        ) : (
          <button className="btn primary big" disabled={phase !== "idle" && phase !== "done"} onClick={openBox}>
            {phaseLabel(phase)}
          </button>
        )}
      </div>
    </div>
  );
}

function phaseEmoji(p: Phase) {
  if (p === "committing" || p === "waiting" || p === "revealing") return "📦…";
  return "📦";
}
function phaseLabel(p: Phase) {
  switch (p) {
    case "committing": return "Paying & committing…";
    case "waiting": return "Waiting for block…";
    case "revealing": return "Revealing…";
    default: return "Open Box";
  }
}
function parseErr(e: any): string {
  const m = e?.shortMessage || e?.message || String(e);
  if (m.includes("User rejected") || m.includes("rejected the request")) return "Transaction rejected.";
  return m.slice(0, 160);
}
function parseRevealedRarity(logs: any[]): number {
  // Revealed(player indexed, tokenId indexed, rarity) — rarity is the only non-indexed arg in data
  for (const log of logs) {
    if (log.address?.toLowerCase() === contracts.GachaBox.toLowerCase() && log.data && log.data !== "0x") {
      try {
        return Number(BigInt(log.data));
      } catch {
        /* ignore */
      }
    }
  }
  return 0;
}
