import { useState } from "react";
import { useReadContract, useWriteContract, usePublicClient, useAccount } from "wagmi";
import { formatEther } from "viem";
import { contracts, RARITY_META } from "../config/contracts";
import { farmingAbi, gbzAbi } from "../config/abis";
import { useOwnedZombies } from "../hooks/useOwnedZombies";
import ZombieCard from "../components/ZombieCard";

type Phase = "idle" | "committing" | "waiting" | "revealing" | "done";
type Outcome = { won: boolean; reward: bigint } | null;

export default function Farm() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const { zombies, loading, refetch } = useOwnedZombies();

  const [selected, setSelected] = useState<bigint | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [error, setError] = useState("");

  const { data: gbzBal, refetch: refetchBal } = useReadContract({
    address: contracts.GBZToken,
    abi: gbzAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!address, refetchInterval: 5000 },
  });

  async function farm(tokenId: bigint) {
    setError("");
    setOutcome(null);
    setSelected(tokenId);
    try {
      setPhase("committing");
      const commitTx = await writeContractAsync({
        address: contracts.Farming,
        abi: farmingAbi,
        functionName: "commitFarm",
        args: [tokenId],
      });
      await publicClient!.waitForTransactionReceipt({ hash: commitTx });

      setPhase("waiting");
      await waitTwoBlocks();

      setPhase("revealing");
      const revealTx = await writeContractAsync({
        address: contracts.Farming,
        abi: farmingAbi,
        functionName: "revealFarm",
        args: [tokenId],
      });
      const receipt = await publicClient!.waitForTransactionReceipt({ hash: revealTx });

      const res = parseFarmRevealed(receipt.logs);
      setOutcome(res);
      setPhase("done");
      refetchBal();
      refetch();
    } catch (e: any) {
      setError(parseErr(e));
      setPhase("idle");
    }
  }

  async function waitTwoBlocks() {
    const start = await publicClient!.getBlockNumber();
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const now = await publicClient!.getBlockNumber();
      if (now > start + 1n) return;
    }
  }

  const busy = phase !== "idle" && phase !== "done";

  return (
    <div className="page farm">
      <div className="page-head">
        <h2>Farm GBZ</h2>
        <p>
          Send a zombie to kill the horde. 80% chance to earn GBZ by rarity, 20% chance you lose to
          the zombies and get nothing. Each zombie has a cooldown.
        </p>
        <div className="balance-pill">Your GBZ: {gbzBal ? formatEther(gbzBal as bigint) : "0"}</div>
      </div>

      {outcome && phase === "done" && (
        <div className={`farm-outcome ${outcome.won ? "win" : "lose"}`}>
          {outcome.won
            ? `You killed the horde! +${formatEther(outcome.reward)} GBZ`
            : "The zombies won this round. 0 GBZ — try again after cooldown."}
        </div>
      )}

      {error && <div className="error">{error}</div>}

      {!address ? (
        <p className="hint">Connect your wallet to farm.</p>
      ) : loading ? (
        <p className="hint">Loading your zombies…</p>
      ) : zombies.length === 0 ? (
        <p className="hint">No zombies yet. Open a Gacha box first.</p>
      ) : (
        <div className="zombie-grid">
          {zombies.map((z) => (
            <FarmCard
              key={z.tokenId.toString()}
              tokenId={z.tokenId}
              rarity={z.rarity}
              busy={busy}
              active={selected === z.tokenId}
              phase={phase}
              onFarm={() => farm(z.tokenId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FarmCard({
  tokenId,
  rarity,
  busy,
  active,
  phase,
  onFarm,
}: {
  tokenId: bigint;
  rarity: number;
  busy: boolean;
  active: boolean;
  phase: Phase;
  onFarm: () => void;
}) {
  const { data: cooldownEnds } = useReadContract({
    address: contracts.Farming,
    abi: farmingAbi,
    functionName: "cooldownEndsAt",
    args: [tokenId],
    query: { refetchInterval: 5000 },
  });

  const now = Math.floor(Date.now() / 1000);
  const ends = cooldownEnds ? Number(cooldownEnds) : 0;
  const onCooldown = ends > now;
  const secsLeft = onCooldown ? ends - now : 0;

  return (
    <div className="farm-card">
      <ZombieCard rarity={rarity} tokenId={tokenId} />
      <div className="farm-card-info">
        <span>Reward: {RARITY_META[rarity].reward} GBZ</span>
      </div>
      <button
        className="btn primary"
        disabled={busy || onCooldown}
        onClick={onFarm}
      >
        {active && busy
          ? phaseLabel(phase)
          : onCooldown
          ? `Cooldown ${fmtTime(secsLeft)}`
          : "Farm"}
      </button>
    </div>
  );
}

function phaseLabel(p: Phase) {
  switch (p) {
    case "committing": return "Committing…";
    case "waiting": return "Waiting block…";
    case "revealing": return "Revealing…";
    default: return "Farm";
  }
}
function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
}
function parseErr(e: any): string {
  const m = e?.shortMessage || e?.message || String(e);
  if (m.includes("User rejected") || m.includes("rejected the request")) return "Transaction rejected.";
  if (m.includes("OnCooldown")) return "This zombie is still on cooldown.";
  return m.slice(0, 160);
}
function parseFarmRevealed(logs: any[]): { won: boolean; reward: bigint } {
  // FarmRevealed(player indexed, tokenId indexed, won, reward) — data has [won(bool), reward(uint256)]
  for (const log of logs) {
    if (log.address?.toLowerCase() === contracts.Farming.toLowerCase() && log.data && log.data.length >= 130) {
      try {
        const data = log.data.slice(2);
        const wonWord = data.slice(0, 64);
        const rewardWord = data.slice(64, 128);
        return { won: BigInt("0x" + wonWord) === 1n, reward: BigInt("0x" + rewardWord) };
      } catch {
        /* ignore */
      }
    }
  }
  return { won: false, reward: 0n };
}
