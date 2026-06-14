// Minimal ABIs — only the functions/events the frontend calls.
export const gbzAbi = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "s", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "v", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
] as const;

export const zombieAbi = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "o", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "ownerOf", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "rarityOf", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "uint8" }] },
  { type: "function", name: "totalMinted", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "getApproved", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "isApprovedForAll", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "op", type: "address" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "setApprovalForAll", stateMutability: "nonpayable", inputs: [{ name: "op", type: "address" }, { name: "ok", type: "bool" }], outputs: [] },
] as const;

export const marketAbi = [
  { type: "function", name: "feeBps", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "listings", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ name: "seller", type: "address" }, { name: "price", type: "uint256" }] },
  { type: "function", name: "isListed", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "list", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }, { name: "price", type: "uint256" }], outputs: [] },
  { type: "function", name: "updatePrice", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }, { name: "price", type: "uint256" }], outputs: [] },
  { type: "function", name: "cancel", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }], outputs: [] },
  { type: "function", name: "buy", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }], outputs: [] },
  { type: "event", name: "Listed", inputs: [{ name: "tokenId", type: "uint256", indexed: true }, { name: "seller", type: "address", indexed: true }, { name: "price", type: "uint256", indexed: false }] },
  { type: "event", name: "Sold", inputs: [{ name: "tokenId", type: "uint256", indexed: true }, { name: "seller", type: "address", indexed: true }, { name: "buyer", type: "address", indexed: true }, { name: "price", type: "uint256", indexed: false }, { name: "fee", type: "uint256", indexed: false }] },
] as const;

export const gachaAbi = [
  { type: "function", name: "boxPrice", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "commits", stateMutability: "view", inputs: [{ name: "p", type: "address" }], outputs: [{ name: "block", type: "uint64" }, { name: "pending", type: "bool" }] },
  { type: "function", name: "commitOpen", stateMutability: "payable", inputs: [], outputs: [] },
  { type: "function", name: "revealOpen", stateMutability: "nonpayable", inputs: [], outputs: [{ name: "tokenId", type: "uint256" }, { name: "rarity", type: "uint8" }] },
  { type: "function", name: "cancelExpired", stateMutability: "nonpayable", inputs: [], outputs: [] },
  { type: "event", name: "Revealed", inputs: [{ name: "player", type: "address", indexed: true }, { name: "tokenId", type: "uint256", indexed: true }, { name: "rarity", type: "uint8", indexed: false }] },
] as const;

export const farmingAbi = [
  { type: "function", name: "cooldown", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "cooldownEndsAt", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "commits", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ name: "block", type: "uint64" }, { name: "pending", type: "bool" }] },
  { type: "function", name: "rewardOf", stateMutability: "view", inputs: [{ name: "r", type: "uint8" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "commitFarm", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }], outputs: [] },
  { type: "function", name: "revealFarm", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }], outputs: [{ name: "won", type: "bool" }, { name: "reward", type: "uint256" }] },
  { type: "event", name: "FarmRevealed", inputs: [{ name: "player", type: "address", indexed: true }, { name: "tokenId", type: "uint256", indexed: true }, { name: "won", type: "bool", indexed: false }, { name: "reward", type: "uint256", indexed: false }] },
] as const;

export const presaleAbi = [
  { type: "function", name: "rate", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "minBuy", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "maxBuyPerWallet", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "hardCap", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "totalRaised", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "contributed", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "quote", stateMutability: "view", inputs: [{ name: "o", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "buy", stateMutability: "payable", inputs: [], outputs: [] },
] as const;

export const swapAbi = [
  { type: "function", name: "rate", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "feeBps", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "quoteGbzToOpn", stateMutability: "view", inputs: [{ name: "g", type: "uint256" }], outputs: [{ name: "opnOut", type: "uint256" }, { name: "fee", type: "uint256" }] },
  { type: "function", name: "quoteOpnToGbz", stateMutability: "view", inputs: [{ name: "o", type: "uint256" }], outputs: [{ name: "gbzOut", type: "uint256" }, { name: "fee", type: "uint256" }] },
  { type: "function", name: "swapGbzToOpn", stateMutability: "nonpayable", inputs: [{ name: "g", type: "uint256" }], outputs: [] },
  { type: "function", name: "swapOpnToGbz", stateMutability: "payable", inputs: [], outputs: [] },
] as const;
