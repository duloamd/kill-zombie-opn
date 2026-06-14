import { defineChain } from "viem";

// OPN Chain testnet. RPC + chainId are read from env so they can be set once
// the exact values are confirmed (Add to MetaMask on testnet.iopn.tech).
const CHAIN_ID = Number(import.meta.env.VITE_OPN_CHAIN_ID ?? 984);
const RPC_URL = import.meta.env.VITE_OPN_RPC_URL ?? "https://testnet-rpc.iopn.tech";

export const opnTestnet = defineChain({
  id: CHAIN_ID,
  name: "OPN Testnet",
  nativeCurrency: { name: "OPN", symbol: "OPN", decimals: 18 },
  rpcUrls: {
    default: { http: [RPC_URL] },
    public: { http: [RPC_URL] },
  },
  blockExplorers: {
    default: { name: "OPN Explorer", url: "https://testnet.iopn.tech" },
  },
  testnet: true,
});
