import { useReadContract, useReadContracts } from "wagmi";
import { contracts } from "../config/contracts";
import { zombieAbi, marketAbi } from "../config/abis";

export type MarketListing = {
  tokenId: bigint;
  rarity: number;
  seller: `0x${string}`;
  price: bigint;
};

/// Discover active marketplace listings by scanning tokenIds 1..totalMinted and
/// reading the Marketplace's `listings` mapping for each. Fine for a testnet MVP
/// with low supply; a production build would use an indexer keyed on Listed/Sold.
export function useMarketListings() {
  const { data: total } = useReadContract({
    address: contracts.ZombieNFT,
    abi: zombieAbi,
    functionName: "totalMinted",
    query: { refetchInterval: 5000 },
  });

  const count = total ? Number(total) : 0;
  const ids = Array.from({ length: count }, (_, i) => BigInt(i + 1));

  const { data: rawListings, refetch: refetchListings } = useReadContracts({
    contracts: ids.map((id) => ({
      address: contracts.Marketplace,
      abi: marketAbi,
      functionName: "listings",
      args: [id],
    })),
    query: { enabled: count > 0, refetchInterval: 5000 },
  });

  const listed = ids
    .map((tokenId, i) => {
      const r = rawListings?.[i]?.result as readonly [`0x${string}`, bigint] | undefined;
      if (!r) return null;
      const [seller, price] = r;
      if (!price || price === 0n) return null;
      return { tokenId, seller, price };
    })
    .filter(Boolean) as { tokenId: bigint; seller: `0x${string}`; price: bigint }[];

  const { data: rarities, refetch: refetchRarities } = useReadContracts({
    contracts: listed.map((l) => ({
      address: contracts.ZombieNFT,
      abi: zombieAbi,
      functionName: "rarityOf",
      args: [l.tokenId],
    })),
    query: { enabled: listed.length > 0 },
  });

  const listings: MarketListing[] = listed.map((l, i) => ({
    ...l,
    rarity: Number(rarities?.[i]?.result ?? 0),
  }));

  return {
    listings,
    loading: count > 0 && !rawListings,
    refetch: () => {
      refetchListings();
      refetchRarities();
    },
  };
}
