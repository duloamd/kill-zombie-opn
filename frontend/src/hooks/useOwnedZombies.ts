import { useAccount, useReadContract, useReadContracts } from "wagmi";
import { contracts } from "../config/contracts";
import { zombieAbi } from "../config/abis";

export type OwnedZombie = { tokenId: bigint; rarity: number };

/// Discover the zombies owned by the connected wallet by scanning tokenIds
/// 1..totalMinted and checking ownerOf. Fine for a testnet MVP with low supply;
/// a production build would use an indexer or ERC721Enumerable.
export function useOwnedZombies() {
  const { address } = useAccount();

  const { data: total } = useReadContract({
    address: contracts.ZombieNFT,
    abi: zombieAbi,
    functionName: "totalMinted",
    query: { refetchInterval: 5000 },
  });

  const count = total ? Number(total) : 0;
  const ids = Array.from({ length: count }, (_, i) => BigInt(i + 1));

  const { data: owners, refetch: refetchOwners } = useReadContracts({
    contracts: ids.map((id) => ({
      address: contracts.ZombieNFT,
      abi: zombieAbi,
      functionName: "ownerOf",
      args: [id],
    })),
    query: { enabled: count > 0 },
  });

  const mine = ids.filter((_, i) => {
    const o = owners?.[i]?.result as string | undefined;
    return o && address && o.toLowerCase() === address.toLowerCase();
  });

  const { data: rarities, refetch: refetchRarities } = useReadContracts({
    contracts: mine.map((id) => ({
      address: contracts.ZombieNFT,
      abi: zombieAbi,
      functionName: "rarityOf",
      args: [id],
    })),
    query: { enabled: mine.length > 0 },
  });

  const zombies: OwnedZombie[] = mine.map((tokenId, i) => ({
    tokenId,
    rarity: Number(rarities?.[i]?.result ?? 0),
  }));

  return {
    zombies,
    loading: count > 0 && !owners,
    refetch: () => {
      refetchOwners();
      refetchRarities();
    },
  };
}
