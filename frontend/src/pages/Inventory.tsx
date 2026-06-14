import { useAccount, useReadContract } from "wagmi";
import { formatEther } from "viem";
import { contracts } from "../config/contracts";
import { gbzAbi } from "../config/abis";
import { useOwnedZombies } from "../hooks/useOwnedZombies";
import ZombieCard from "../components/ZombieCard";

export default function Inventory() {
  const { address, isConnected } = useAccount();
  const { zombies, loading } = useOwnedZombies();

  const { data: gbzBal } = useReadContract({
    address: contracts.GBZToken,
    abi: gbzAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!address, refetchInterval: 5000 },
  });

  if (!isConnected) return <p className="hint">Connect your wallet to view your zombies.</p>;

  return (
    <div className="page">
      <div className="balance-bar">
        <span>GBZ Balance</span>
        <strong>{gbzBal ? Number(formatEther(gbzBal)).toLocaleString() : "0"} GBZ</strong>
      </div>

      <h2>Your Zombies ({zombies.length})</h2>
      {loading && <p className="hint">Loading...</p>}
      {!loading && zombies.length === 0 && (
        <p className="hint">No zombies yet. Open a Gacha box to get your first one.</p>
      )}
      <div className="grid">
        {zombies.map((z) => (
          <ZombieCard key={z.tokenId.toString()} tokenId={z.tokenId} rarity={z.rarity} />
        ))}
      </div>
    </div>
  );
}
