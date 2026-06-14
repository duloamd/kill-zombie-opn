import { useState } from "react";
import { useReadContract, useWriteContract, usePublicClient, useAccount } from "wagmi";
import { formatEther, parseEther, maxUint256 } from "viem";
import { contracts } from "../config/contracts";
import { swapAbi, gbzAbi } from "../config/abis";

type Dir = "gbzToOpn" | "opnToGbz";

export default function Swap() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [dir, setDir] = useState<Dir>("opnToGbz");
  const [amount, setAmount] = useState("0.1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const { data: rate } = useReadContract({ address: contracts.SwapTreasury, abi: swapAbi, functionName: "rate" });
  const { data: feeBps } = useReadContract({ address: contracts.SwapTreasury, abi: swapAbi, functionName: "feeBps" });

  const { data: gbzBal, refetch: refetchGbz } = useReadContract({
    address: contracts.GBZToken, abi: gbzAbi, functionName: "balanceOf",
    args: address ? [address] : undefined, query: { enabled: !!address, refetchInterval: 5000 },
  });
  const { data: allowance, refetch: refetchAllow } = useReadContract({
    address: contracts.GBZToken, abi: gbzAbi, functionName: "allowance",
    args: address ? [address, contracts.SwapTreasury] : undefined, query: { enabled: !!address },
  });

  // Live quote
  let outStr = "0";
  let feeStr = "0";
  try {
    if (rate && amount && Number(amount) > 0) {
      const r = rate as bigint;
      const fb = (feeBps as bigint) ?? 0n;
      if (dir === "opnToGbz") {
        const gross = (parseEther(amount) * r) / parseEther("1");
        const fee = (gross * fb) / 10000n;
        outStr = formatEther(gross - fee); feeStr = formatEther(fee);
      } else {
        const gross = (parseEther(amount) * parseEther("1")) / r;
        const fee = (gross * fb) / 10000n;
        outStr = formatEther(gross - fee); feeStr = formatEther(fee);
      }
    }
  } catch { /* invalid input */ }

  const needsApprove =
    dir === "gbzToOpn" && allowance !== undefined && amount
      ? (() => { try { return (allowance as bigint) < parseEther(amount); } catch { return false; } })()
      : false;

  async function approve() {
    setError(""); setBusy(true);
    try {
      const tx = await writeContractAsync({
        address: contracts.GBZToken, abi: gbzAbi, functionName: "approve",
        args: [contracts.SwapTreasury, maxUint256],
      });
      await publicClient!.waitForTransactionReceipt({ hash: tx });
      refetchAllow();
    } catch (e: any) {
      setError(parseErr(e));
    } finally { setBusy(false); }
  }

  async function swap() {
    setError(""); setDone(""); setBusy(true);
    try {
      let tx: `0x${string}`;
      if (dir === "opnToGbz") {
        tx = await writeContractAsync({
          address: contracts.SwapTreasury, abi: swapAbi, functionName: "swapOpnToGbz",
          value: parseEther(amount),
        });
      } else {
        tx = await writeContractAsync({
          address: contracts.SwapTreasury, abi: swapAbi, functionName: "swapGbzToOpn",
          args: [parseEther(amount)],
        });
      }
      await publicClient!.waitForTransactionReceipt({ hash: tx });
      setDone(`Swapped! Received ≈ ${outStr} ${dir === "opnToGbz" ? "GBZ" : "OPN"}.`);
      refetchGbz(); refetchAllow();
    } catch (e: any) {
      setError(parseErr(e));
    } finally { setBusy(false); }
  }

  const fromSym = dir === "opnToGbz" ? "OPN" : "GBZ";
  const toSym = dir === "opnToGbz" ? "GBZ" : "OPN";

  return (
    <div className="page swap">
      <div className="page-head">
        <h2>Swap</h2>
        <p>Fixed-rate treasury swap between GBZ and OPN. Fee {feeBps ? Number(feeBps) / 100 : "—"}%.</p>
      </div>

      <div className="stat-row">
        <div className="stat"><span>Rate</span><b>{rate ? formatEther(rate as bigint) : "—"} GBZ / OPN</b></div>
        <div className="stat"><span>Your GBZ</span><b>{gbzBal ? formatEther(gbzBal as bigint) : "0"}</b></div>
      </div>

      <div className="swap-box">
        <div className="swap-dir">
          <button className={`pill ${dir === "opnToGbz" ? "active" : ""}`} onClick={() => setDir("opnToGbz")}>OPN → GBZ</button>
          <button className={`pill ${dir === "gbzToOpn" ? "active" : ""}`} onClick={() => setDir("gbzToOpn")}>GBZ → OPN</button>
        </div>

        <label>{fromSym} amount</label>
        <input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <div className="quote">You receive ≈ <b>{outStr} {toSym}</b> <span className="hint small">(fee {feeStr} {toSym})</span></div>

        {needsApprove ? (
          <button className="btn primary big" disabled={!address || busy} onClick={approve}>
            {busy ? "Approving…" : "Approve GBZ"}
          </button>
        ) : (
          <button className="btn primary big" disabled={!address || busy} onClick={swap}>
            {busy ? "Swapping…" : `Swap ${fromSym} → ${toSym}`}
          </button>
        )}
        {error && <div className="error">{error}</div>}
        {done && <div className="success">{done}</div>}
      </div>
    </div>
  );
}

function parseErr(e: any): string {
  const m = e?.shortMessage || e?.message || String(e);
  if (m.includes("User rejected") || m.includes("rejected the request")) return "Transaction rejected.";
  if (m.includes("InsufficientOpnReserve")) return "Treasury is low on OPN. Try a smaller amount.";
  if (m.includes("InsufficientGbzReserve")) return "Treasury is low on GBZ. Try a smaller amount.";
  return m.slice(0, 160);
}
