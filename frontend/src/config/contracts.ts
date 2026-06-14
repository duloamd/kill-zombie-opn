import deployment from "./deployment.json";

export const contracts = deployment.contracts as Record<
  "GBZToken" | "ZombieNFT" | "GachaBox" | "Farming" | "Presale" | "SwapTreasury" | "Marketplace",
  `0x${string}`
>;

export const deployConfig = deployment.config;
export const deployChainId = deployment.chainId;

export const RARITY_NAMES = ["D", "C", "B", "A", "S"] as const;
export type RarityIdx = 0 | 1 | 2 | 3 | 4;

export const RARITY_META: Record<number, { name: string; color: string; reward: string; drop: string }> = {
  0: { name: "D", color: "#9ca3af", reward: "10", drop: "50%" },
  1: { name: "C", color: "#22c55e", reward: "25", drop: "30%" },
  2: { name: "B", color: "#3b82f6", reward: "60", drop: "14%" },
  3: { name: "A", color: "#a855f7", reward: "150", drop: "5%" },
  4: { name: "S", color: "#f59e0b", reward: "400", drop: "1%" },
};
