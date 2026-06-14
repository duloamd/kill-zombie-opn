import { useState } from "react";
import { useReadContract, useWriteContract, usePublicClient, useAccount } from "wagmi";
import { formatEther, parseEther } from "viem";
import { contracts } from "../config/contracts";
import { presaleAbi, gbzAbi } from "../config/abis";

export default function Presale() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [opnIn, setOpnIn] = useState("0.1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const { data: rate } = useReadContract({ address: contracts.Presale, abi: presaleAbi, functionName: "rate" });
  const { data: minBuy } = useReadContract({ address: contracts.Presale, abi: presaleAbi, functionName: "minBuy" });
  const { data: maxWallet } = useReadContract({ address: contracts.Presale, abi: presaleAbi, functionName: "maxBuyPerWallet" });
  const { data: hardCap } = useReadContract({ address: contracts.Presale, abi: presaleAbi, functionName: "hardCap" });
  const { data: raised, refetch: refetchRaised } = useReadContract({
    address: contracts.Presale, abi: presaleAbi, functionName: "totalRaised",
    query: { refetchInterval: 5000 },
  });
  const { data: contributed, refetch: refetchContrib } = useReadContract({
    address: contracts.Presale, abi: presaleAbi, functionName: "contributed",
    args: address ? [address] : undefined, query: { enabled: !!address },
  });
  const { data: gbzBal, refetch: refetchBal } = useReadContract({
    address: contracts.GBZToken, abi: gbzAbi, functionName: "balanceOf",
    args: address ? [address] : undefined, query: { enabled: !!address, refetchInterval: 5000 },
  });

  let gbzOut = "0";
  try {
    if (rate && opnIn) gbzOut = formatEther((parseEther(opnIn) * (rate as bigint)) / parseEther("1"));
  } catch { /* invalid input */ }

  const pct = raised && hardCap && (hardCap as bigint) > 0n
    ? Number((raised as bigint) * 10000n / (hardCap as bigint)) / 100
    : 0;

  async function buy() {
    setError(""); setDone(""); setBusy(true);
    try {
      const tx = await writeContractAsync({
        address: contracts.Presale, abi: presaleAbi, functionName: "buy",
        value: parseEther(opnIn),
      });
      await publicClient!.waitForTransactionReceipt({ hash: tx });
      setDone(`Bought ${gbzOut} GBZ!`);
      refetchRaised(); refetchContrib(); refetchBal();
    } catch (e: any) {
      setError(parseErr(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page presale">
      <div className="page-head">
        <h2>GBZ Presale</h2>
        <p>Buy GBZ with OPN at a fixed rate before the swap goes live.</p>
      </div>

      <div className="stat-row">
        <div className="stat"><span>Rate</span><b>{rate ? formatEther(rate as bigint) : "—"} GBZ / OPN</b></div>
        <div className="stat"><span>Min buy</span><b>{minBuy ? formatEther(minBuy as bigint) : "—"} OPN</b></div>
        <div className="stat"><span>Max / wallet</span><b>{maxWallet ? formatEther(maxWallet as bigint) : "—"} OPN</b></div>
        <div className="stat"><span>Your GBZ</span><b>{gbzBal ? formatEther(gbzBal as bigint) : "0"}</b></div>
      </div>

      <div className="progress">
        <div className="progress-bar" style={{ width: `${Math.min(pct, 100)}%` }} />
        <span className="progress-label">
          {raised ? formatEther(raised as bigint) : "0"} / {hardCap ? formatEther(hardCap as bigint) : "—"} OPN raised ({pct.toFixed(1)}%)
        </span>
      </div>

      <div className="buy-box">
        <label>OPN to spend</label>
        <input type="number" min="0" step="0.01" value={opnIn} onChange={(e) => setOpnIn(e.target.value)} />
        <div className="quote">You receive ≈ <b>{gbzOut} GBZ</b></div>
        {contributed !== undefined && (
          <div className="hint small">Already contributed: {formatEther(contributed as bigint)} OPN</div>
        )}
        <button className="btn primary big" disabled={!address || busy} onClick={buy}>
          {busy ? "Buying…" : "Buy GBZ"}
        </button>
        {error && <div className="error">{error}</div>}
        {done && <div className="success">{done}</div>}
      </div>
    </div>
  );
}

function parseErr(e: any): string {
  const m = e?.shortMessage || e?.message || String(e);
  if (m.includes("User rejected") || m.includes("rejected the request")) return "Transaction rejected.";
  if (m.includes("BelowMin")) return "Amount is below the minimum buy.";
  if (m.includes("AboveWalletMax")) return "This exceeds your per-wallet limit.";
  if (m.includes("HardCapReached")) return "Presale hard cap reached.";
  if (m.includes("SoldOut")) return "Presale is sold out.";
  return m.slice(0, 160);
}
