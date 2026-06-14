import { useState } from "react";
import { useAccount, useReadContract, useWriteContract, usePublicClient } from "wagmi";
import { formatEther, parseEther, maxUint256 } from "viem";
import { contracts, RARITY_META } from "../config/contracts";
import { marketAbi, zombieAbi, gbzAbi } from "../config/abis";
import { useMarketListings, type MarketListing } from "../hooks/useMarketListings";
import { useOwnedZombies } from "../hooks/useOwnedZombies";

type Mode = "buy" | "sell";

export default function Market() {
  const { address } = useAccount();
  const [mode, setMode] = useState<Mode>("buy");
  const { data: feeBps } = useReadContract({ address: contracts.Marketplace, abi: marketAbi, functionName: "feeBps" });

  return (
    <div className="page market">
      <div className="page-head">
        <h2>Zombie Market</h2>
        <p>Trade zombies peer-to-peer, priced in GBZ. Protocol fee {feeBps ? Number(feeBps) / 100 : "—"}%.</p>
      </div>

      <div className="seg">
        <button className={`seg-btn ${mode === "buy" ? "active" : ""}`} onClick={() => setMode("buy")}>Browse</button>
        <button className={`seg-btn ${mode === "sell" ? "active" : ""}`} onClick={() => setMode("sell")}>Sell / My listings</button>
      </div>

      {!address ? (
        <p className="hint">Connect your wallet to trade.</p>
      ) : mode === "buy" ? (
        <BuyPanel />
      ) : (
        <SellPanel />
      )}
    </div>
  );
}

function BuyPanel() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const { listings, loading, refetch } = useMarketListings();
  const [busyId, setBusyId] = useState<bigint | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const { data: allowance, refetch: refetchAllow } = useReadContract({
    address: contracts.GBZToken, abi: gbzAbi, functionName: "allowance",
    args: address ? [address, contracts.Marketplace] : undefined, query: { enabled: !!address },
  });
  const { data: gbzBal } = useReadContract({
    address: contracts.GBZToken, abi: gbzAbi, functionName: "balanceOf",
    args: address ? [address] : undefined, query: { enabled: !!address, refetchInterval: 5000 },
  });

  async function buy(l: MarketListing) {
    setError(""); setDone(""); setBusyId(l.tokenId);
    try {
      const allow = (allowance as bigint) ?? 0n;
      if (allow < l.price) {
        const ax = await writeContractAsync({
          address: contracts.GBZToken, abi: gbzAbi, functionName: "approve",
          args: [contracts.Marketplace, maxUint256],
        });
        await publicClient!.waitForTransactionReceipt({ hash: ax });
        await refetchAllow();
      }
      const tx = await writeContractAsync({
        address: contracts.Marketplace, abi: marketAbi, functionName: "buy", args: [l.tokenId],
      });
      await publicClient!.waitForTransactionReceipt({ hash: tx });
      setDone(`Bought zombie #${l.tokenId} for ${formatEther(l.price)} GBZ!`);
      refetch();
    } catch (e: any) {
      setError(parseErr(e));
    } finally { setBusyId(null); }
  }

  const mine = (s: string) => address && s.toLowerCase() === address.toLowerCase();

  if (loading) return <p className="hint">Loading listings…</p>;
  if (listings.length === 0) return <p className="hint">No zombies listed right now. Check back soon.</p>;

  return (
    <>
      <div className="balance-pill">Your GBZ: {gbzBal ? Number(formatEther(gbzBal as bigint)).toLocaleString() : "0"}</div>
      {error && <div className="error">{error}</div>}
      {done && <div className="success">{done}</div>}
      <div className="zombie-grid">
        {listings.map((l) => {
          const meta = RARITY_META[l.rarity];
          const own = mine(l.seller);
          return (
            <div key={l.tokenId.toString()} className="zcard" style={{ borderColor: meta.color }}>
              <div className="zcard-rarity" style={{ background: meta.color }}>{meta.name}</div>
              <img className="zcard-img" src={`/zombies/${meta.name}.svg`} alt={`${meta.name} zombie`}
                onError={(e) => { (e.target as HTMLImageElement).src = "/zombies/placeholder.svg"; }} />
              <div className="zcard-body">
                <div className="zcard-id">#{l.tokenId.toString()}</div>
                <div className="price-tag">{Number(formatEther(l.price)).toLocaleString()} GBZ</div>
                <button className="btn primary full" disabled={own || busyId !== null}
                  onClick={() => buy(l)}>
                  {own ? "Your listing" : busyId === l.tokenId ? "Buying…" : "Buy"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function SellPanel() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const { zombies, loading } = useOwnedZombies();
  const { listings, refetch: refetchMarket } = useMarketListings();
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busyId, setBusyId] = useState<bigint | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});

  const { data: approvedAll, refetch: refetchApproval } = useReadContract({
    address: contracts.ZombieNFT, abi: zombieAbi, functionName: "isApprovedForAll",
    args: address ? [address, contracts.Marketplace] : undefined, query: { enabled: !!address },
  });

  const myListings = listings.filter((l) => address && l.seller.toLowerCase() === address.toLowerCase());
  const listedIds = new Set(myListings.map((l) => l.tokenId.toString()));
  const unlisted = zombies.filter((z) => !listedIds.has(z.tokenId.toString()));

  async function ensureApproval() {
    if (approvedAll) return true;
    const tx = await writeContractAsync({
      address: contracts.ZombieNFT, abi: zombieAbi, functionName: "setApprovalForAll",
      args: [contracts.Marketplace, true],
    });
    await publicClient!.waitForTransactionReceipt({ hash: tx });
    await refetchApproval();
    return true;
  }

  async function list(tokenId: bigint) {
    setError(""); setDone(""); setBusyId(tokenId);
    try {
      const p = prices[tokenId.toString()];
      if (!p || Number(p) <= 0) { setError("Enter a price in GBZ first."); setBusyId(null); return; }
      await ensureApproval();
      const tx = await writeContractAsync({
        address: contracts.Marketplace, abi: marketAbi, functionName: "list",
        args: [tokenId, parseEther(p)],
      });
      await publicClient!.waitForTransactionReceipt({ hash: tx });
      setDone(`Listed zombie #${tokenId} for ${p} GBZ.`);
      refetchMarket();
    } catch (e: any) {
      setError(parseErr(e));
    } finally { setBusyId(null); }
  }

  async function cancel(tokenId: bigint) {
    setError(""); setDone(""); setBusyId(tokenId);
    try {
      const tx = await writeContractAsync({
        address: contracts.Marketplace, abi: marketAbi, functionName: "cancel", args: [tokenId],
      });
      await publicClient!.waitForTransactionReceipt({ hash: tx });
      setDone(`Listing for #${tokenId} cancelled.`);
      refetchMarket();
    } catch (e: any) {
      setError(parseErr(e));
    } finally { setBusyId(null); }
  }

  if (loading) return <p className="hint">Loading your zombies…</p>;

  return (
    <>
      {error && <div className="error">{error}</div>}
      {done && <div className="success">{done}</div>}

      {myListings.length > 0 && (
        <>
          <h3 className="section-title">Your active listings</h3>
          <div className="zombie-grid">
            {myListings.map((l) => {
              const meta = RARITY_META[l.rarity];
              return (
                <div key={l.tokenId.toString()} className="zcard" style={{ borderColor: meta.color }}>
                  <div className="zcard-rarity" style={{ background: meta.color }}>{meta.name}</div>
                  <img className="zcard-img" src={`/zombies/${meta.name}.svg`} alt={`${meta.name} zombie`}
                    onError={(e) => { (e.target as HTMLImageElement).src = "/zombies/placeholder.svg"; }} />
                  <div className="zcard-body">
                    <div className="zcard-id">#{l.tokenId.toString()}</div>
                    <div className="price-tag">{Number(formatEther(l.price)).toLocaleString()} GBZ</div>
                    <button className="btn full" disabled={busyId !== null} onClick={() => cancel(l.tokenId)}>
                      {busyId === l.tokenId ? "Cancelling…" : "Cancel listing"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <h3 className="section-title">Your zombies</h3>
      {!approvedAll && unlisted.length > 0 && (
        <p className="hint small">First listing will ask you to approve the market to transfer your zombies (one-time).</p>
      )}
      {unlisted.length === 0 ? (
        <p className="hint">No zombies available to list. Open a Gacha box to get more.</p>
      ) : (
        <div className="zombie-grid">
          {unlisted.map((z) => {
            const meta = RARITY_META[z.rarity];
            return (
              <div key={z.tokenId.toString()} className="zcard" style={{ borderColor: meta.color }}>
                <div className="zcard-rarity" style={{ background: meta.color }}>{meta.name}</div>
                <img className="zcard-img" src={`/zombies/${meta.name}.svg`} alt={`${meta.name} zombie`}
                  onError={(e) => { (e.target as HTMLImageElement).src = "/zombies/placeholder.svg"; }} />
                <div className="zcard-body">
                  <div className="zcard-id">#{z.tokenId.toString()}</div>
                  <input className="price-input" type="number" min="0" step="1" placeholder="Price in GBZ"
                    value={prices[z.tokenId.toString()] ?? ""}
                    onChange={(e) => setPrices((p) => ({ ...p, [z.tokenId.toString()]: e.target.value }))} />
                  <button className="btn primary full" disabled={busyId !== null} onClick={() => list(z.tokenId)}>
                    {busyId === z.tokenId ? "Listing…" : "List for sale"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function parseErr(e: any): string {
  const m = e?.shortMessage || e?.message || String(e);
  if (m.includes("User rejected") || m.includes("rejected the request")) return "Transaction rejected.";
  if (m.includes("NotApproved")) return "Approve the market to transfer this zombie first.";
  if (m.includes("StaleListing")) return "This listing is no longer valid (seller moved the NFT or revoked approval).";
  if (m.includes("NotListed")) return "This zombie is not listed.";
  if (m.includes("transferFrom") || m.includes("insufficient")) return "Not enough GBZ (or allowance) to buy this.";
  return m.slice(0, 160);
}
