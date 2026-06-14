type Status = "done" | "active" | "next" | "future";

type Milestone = { title: string; detail: string };
type Phase = {
  tag: string;
  name: string;
  status: Status;
  blurb: string;
  items: Milestone[];
};

const STATUS_META: Record<Status, { label: string; color: string }> = {
  done: { label: "Shipped", color: "#4ade80" },
  active: { label: "Live now", color: "#22c55e" },
  next: { label: "In progress", color: "#f5b342" },
  future: { label: "Planned", color: "#8ba18b" },
};

const PHASES: Phase[] = [
  {
    tag: "Q1",
    name: "Core game loop",
    status: "done",
    blurb: "The foundation: token, NFTs, and the play-to-earn loop, live on OPN testnet.",
    items: [
      { title: "GBZ token", detail: "ERC-20, fixed 1B supply, no mint after deploy." },
      { title: "Zombie NFTs", detail: "ERC-721 with on-chain rarity D→S." },
      { title: "Gacha boxes", detail: "Buy random zombies with OPN via commit-reveal." },
      { title: "Farming", detail: "Click-to-earn GBZ with a 20% lose chance and per-NFT cooldown." },
    ],
  },
  {
    tag: "Q2",
    name: "Economy & trading",
    status: "active",
    blurb: "Give GBZ real utility and let players trade what they earn.",
    items: [
      { title: "GBZ presale", detail: "Fixed-rate sale (1 OPN → 10 GBZ) with per-wallet caps." },
      { title: "Treasury swap", detail: "Fixed-rate GBZ↔OPN swap backed by reserves." },
      { title: "NFT marketplace", detail: "Peer-to-peer zombie trading priced in GBZ, 2.5% protocol fee." },
      { title: "Contracts verified", detail: "All 7 contracts verified on the OPN explorer." },
    ],
  },
  {
    tag: "Q3",
    name: "Trust & polish",
    status: "next",
    blurb: "Harden the game for a wider audience and replace MVP shortcuts.",
    items: [
      { title: "Chainlink VRF", detail: "Replace blockhash commit-reveal with verifiable randomness." },
      { title: "Real zombie art", detail: "Swap placeholder SVGs for full rarity artwork + metadata." },
      { title: "Indexer", detail: "Replace tokenId scanning with a subgraph for inventory & listings." },
      { title: "Marketplace offers", detail: "Let buyers bid below ask; sellers accept best offer." },
    ],
  },
  {
    tag: "Q4",
    name: "Scale & community",
    status: "future",
    blurb: "Turn the demo into a living game with depth and social hooks.",
    items: [
      { title: "Staking & boosts", detail: "Stake GBZ to boost farm yield or improve gacha odds." },
      { title: "Zombie fusion", detail: "Burn lower-tier zombies to roll for a higher rarity." },
      { title: "Leaderboards", detail: "Seasonal rankings by GBZ farmed and rarest collection." },
      { title: "Mainnet launch", detail: "Audit, AMM liquidity, and deploy to OPN mainnet." },
    ],
  },
];

export default function Roadmap() {
  return (
    <div className="page roadmap">
      <div className="page-head">
        <h2>Roadmap</h2>
        <p>
          Where Kill Zombie is headed. The core loop and the GBZ economy are live on OPN testnet
          today; the phases ahead replace MVP shortcuts and add depth.
        </p>
      </div>

      <div className="roadmap-track">
        {PHASES.map((p) => {
          const meta = STATUS_META[p.status];
          return (
            <div key={p.tag} className={`roadmap-phase ${p.status}`}>
              <div className="roadmap-node" style={{ background: meta.color }}>
                <span>{p.tag}</span>
              </div>
              <div className="roadmap-card" style={{ borderColor: meta.color }}>
                <div className="roadmap-card-head">
                  <h3>{p.name}</h3>
                  <span className="roadmap-badge" style={{ background: meta.color }}>
                    {meta.label}
                  </span>
                </div>
                <p className="roadmap-blurb">{p.blurb}</p>
                <ul className="roadmap-items">
                  {p.items.map((m) => (
                    <li key={m.title}>
                      <span className="roadmap-check" style={{ color: meta.color }}>
                        {p.status === "done" || p.status === "active" ? "✓" : "•"}
                      </span>
                      <span>
                        <b>{m.title}</b> — {m.detail}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
