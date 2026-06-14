import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { opnTestnet } from "./chain";

// Pure wagmi config with the injected (MetaMask) connector. No WalletConnect
// projectId needed — avoids the getDefaultConfig projectId requirement that
// otherwise crashes the app on load.
export const wagmiConfig = createConfig({
  chains: [opnTestnet],
  connectors: [injected()],
  transports: {
    [opnTestnet.id]: http(),
  },
});
