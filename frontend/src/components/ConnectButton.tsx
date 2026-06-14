import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { injected } from "wagmi/connectors";
import { deployChainId } from "../config/contracts";

function shortAddr(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export default function ConnectButton() {
  const { address, isConnected, chainId } = useAccount();
  const { connect, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  if (!isConnected) {
    return (
      <button
        className="btn primary"
        disabled={isPending}
        onClick={() => connect({ connector: injected() })}
      >
        {isPending ? "Connecting…" : "Connect Wallet"}
      </button>
    );
  }

  if (chainId !== deployChainId) {
    return (
      <button className="btn warn" onClick={() => switchChain({ chainId: deployChainId })}>
        Switch to OPN
      </button>
    );
  }

  return (
    <button className="btn ghost" onClick={() => disconnect()} title="Click to disconnect">
      {address ? shortAddr(address) : "Connected"}
    </button>
  );
}
