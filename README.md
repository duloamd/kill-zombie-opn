# Kill Zombie — GameFi on OPN Chain

A "hên xui" (luck-based) GameFi project. Players own zombie NFTs (rarity D→C→B→A→S),
farm **GBZ** tokens with them (20% chance to lose to the horde and earn nothing), open
gacha boxes for random zombies, trade zombies peer-to-peer on the NFT marketplace, join
the GBZ presale, and swap GBZ↔OPN.

Built for the **Builders on OPN Chain @Sovereign** programme. OPN Chain testnet is
EVM-compatible (Blockscout explorer), so everything is standard Solidity + EVM tooling.

## Repo layout

```
contracts/    Hardhat project — Solidity contracts, tests, deploy script
frontend/     Vite + React + wagmi (injected/MetaMask connector) dApp
```

## Contracts

| Contract | Purpose |
|---|---|
| `GBZToken` | ERC-20, fixed 1B supply minted once at deploy |
| `ZombieNFT` | ERC-721 with on-chain rarity; only GachaBox can mint |
| `GachaBox` | Buy a random zombie with OPN via commit-reveal |
| `Farming` | Click-to-earn GBZ; 20% lose rate; per-NFT cooldown; commit-reveal |
| `Presale` | Sell GBZ for OPN at fixed rate (1 OPN → 10 GBZ), with caps |
| `SwapTreasury` | Fixed-rate GBZ↔OPN swap backed by treasury reserves |
| `Marketplace` | Peer-to-peer zombie trading priced in GBZ; approval-based (no escrow), 2.5% protocol fee |

**Randomness:** two-step commit-reveal seeded by a future blockhash. This blocks the
simulate-then-revert exploit (where a player only finalizes winning rolls). For a
testnet MVP this is sufficient; production should migrate to Chainlink VRF.

### Tokenomics (GBZ — 1,000,000,000 fixed)

| Allocation | % | Amount |
|---|---|---|
| Farming rewards | 40% | 400M |
| Swap treasury | 20% | 200M |
| Presale | 15% | 150M |
| Team | 10% | 100M |
| Marketing | 10% | 100M |
| Reserve | 5% | 50M |

Farm reward / gacha drop by rarity: D 10 GBZ / 50% · C 25 / 30% · B 60 / 14% · A 150 / 5% · S 400 / 1%.
OPN spent on gacha boxes flows into the treasury — the main token sink against inflation.

## Run it

### 1. Contracts — test locally

```powershell
cd contracts
npm install
npm test            # 18 tests: gacha distribution, 20% lose rate, commit-reveal, presale, swap
```

### 2. Deploy to a local chain (full click-through before testnet)

```powershell
cd contracts
npm run node                       # terminal 1: local hardhat chain
npm run deploy:local               # terminal 2: deploys + wires + writes frontend/src/config/deployment.json
```

### 3. Frontend

```powershell
cd frontend
npm install
npm run dev                        # http://localhost:5173
```

Connect MetaMask, switch to the target network, then: Gacha → Inventory → Farm → Market → Presale → Swap.

## Deploy to OPN testnet

**Prerequisite — confirm the network params** (the explorer doesn't expose them publicly):
on https://testnet.iopn.tech use "Add to MetaMask" / "Add Network" and copy the **RPC URL**
and **Chain ID**.

1. `contracts/.env` (copy from `.env.example`):
   ```
   PRIVATE_KEY=0x...            # deployer key, funded with testnet OPN from the faucet
   OPN_RPC_URL=https://...      # from MetaMask
   OPN_CHAIN_ID=...             # from MetaMask
   BASE_URI=https://<host>/meta/   # NFT metadata base (optional)
   ```
2. Deploy + wire:
   ```powershell
   cd contracts
   npm run deploy:opn
   ```
   This writes addresses to `contracts/deployments/opn.json` and copies them to
   `frontend/src/config/deployment.json`.

   The Marketplace deploys separately (incremental — it reuses the existing
   GBZToken/ZombieNFT and also fixes the presale rate to 1 OPN → 10 GBZ, without
   redeploying the core game):
   ```powershell
   npm run deploy:market
   ```
   This patches `Marketplace` into both `deployments/opn.json` and the frontend copy.
3. `frontend/.env`:
   ```
   VITE_OPN_RPC_URL=https://...
   VITE_OPN_CHAIN_ID=...
   ```
4. `cd frontend; npm run build` and serve `dist/` (or `npm run dev` for the demo).

### After deploy — seed the pools
The deploy script funds the farming pool, presale inventory, and swap GBZ reserve from
the deployer. To enable GBZ→OPN swaps you must also fund the swap's **OPN** reserve
(`SwapTreasury.fundOpn{value: ...}()`) — the script seeds 1 OPN if the deployer balance
allows, top it up as needed.

## Notes / honest limitations
- `useOwnedZombies` scans tokenIds 1..totalMinted — fine for a testnet MVP, swap for an
  indexer (or ERC721Enumerable) at scale.
- Commit-reveal randomness is validator-influenceable; production → Chainlink VRF.
- Zombie art is placeholder SVG (one per tier). Drop real art at
  `frontend/public/zombies/{D,C,B,A,S}.png` and switch the extension in `ZombieCard.tsx`.
- The swap is a fixed-rate treasury, not an AMM — price is set by the owner and backed by
  reserves; it can run dry, so monitor reserves.
