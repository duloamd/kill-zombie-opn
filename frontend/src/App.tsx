import { useState } from "react";
import { useAccount, useChainId, useReadContract } from "wagmi";
import ConnectButton from "./components/ConnectButton";
import { formatEther } from "viem";
import { contracts } from "./config/contracts";
import { gbzAbi } from "./config/abis";
import { deployChainId } from "./config/contracts";
import Gacha from "./pages/Gacha";
import Inventory from "./pages/Inventory";
import Farm from "./pages/Farm";
import Presale from "./pages/Presale";
import Swap from "./pages/Swap";
import Market from "./pages/Market";
import Roadmap from "./pages/Roadmap";

const TABS = ["Gacha", "Inventory", "Farm", "Market", "Presale", "Swap", "Roadmap"] as const;
type Tab = (typeof TABS)[number];

export default function App() {
  const [tab, setTab] = useState<Tab>("Gacha");
  const { address, isConnected } = useAccount();
  const chainId = useChainId();

  const { data: gbzBal } = useReadContract({
    address: contracts.GBZToken,
    abi: gbzAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!address, refetchInterval: 5000 },
  });

  const wrongChain = isConnected && chainId !== deployChainId;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">🧟</span>
          <div>
            <div className="title">KILL ZOMBIE</div>
            <div className="subtitle">GameFi on OPN Chain</div>
          </div>
        </div>
        <div className="header-right">
          {isConnected && (
            <div className="gbz-balance">
              <span className="gbz-amount">{gbzBal ? Number(formatEther(gbzBal)).toLocaleString() : "0"}</span>
              <span className="gbz-label">GBZ</span>
            </div>
          )}
          <ConnectButton />
        </div>
      </header>

      {wrongChain && (
        <div className="banner warn">
          You are on the wrong network. Switch your wallet to OPN Testnet (chainId {deployChainId}).
        </div>
      )}

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t} className={`tab ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>

      <main className="content">
        {!isConnected ? (
          tab === "Roadmap" ? (
            <Roadmap />
          ) : (
            <div className="hero">
              <div className="hero-copy">
                <div className="hero-badge">
                  <span className="hero-dot" /> Live on OPN Chain testnet
                </div>
                <h1 className="hero-title">
                  Hunt zombies.<br />Farm <span className="grad">GBZ</span>. Own the horde.
                </h1>
                <p className="hero-sub">
                  A luck-based GameFi world on OPN Chain. Open gacha boxes for rarity D→S zombies,
                  send them to farm GBZ, trade on the NFT market, and swap to OPN — fully on-chain.
                </p>
                <div className="hero-cta">
                  <ConnectButton />
                  <a className="btn ghost" href="https://testnet.iopn.tech" target="_blank" rel="noreferrer">
                    View on explorer
                  </a>
                </div>
                <div className="hero-feats">
                  <div className="hero-feat"><span>🎁</span> Gacha boxes</div>
                  <div className="hero-feat"><span>⚔️</span> Farm to earn</div>
                  <div className="hero-feat"><span>🛒</span> NFT market</div>
                  <div className="hero-feat"><span>🔁</span> GBZ ⇄ OPN swap</div>
                </div>
              </div>
              <div className="hero-art">
                <div className="hero-art-glow" />
                <img src="/zombies/S.svg" alt="Legendary zombie king" />
                <div className="hero-art-tag">S · Zombie King · 1% drop</div>
              </div>
            </div>
          )
        ) : (
          <>
            {tab === "Gacha" && <Gacha />}
            {tab === "Inventory" && <Inventory />}
            {tab === "Farm" && <Farm />}
            {tab === "Market" && <Market />}
            {tab === "Presale" && <Presale />}
            {tab === "Swap" && <Swap />}
            {tab === "Roadmap" && <Roadmap />}
          </>
        )}
      </main>

      <footer className="footer">
        <span>GBZ token · fixed 1B supply</span>
        <a href="https://testnet.iopn.tech" target="_blank" rel="noreferrer">OPN Explorer</a>
      </footer>
    </div>
  );
}
