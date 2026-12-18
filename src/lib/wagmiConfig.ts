import { createConfig, fallback, http } from "wagmi";
import { base } from "wagmi/chains";
import { coinbaseWallet, injected } from "wagmi/connectors";

const customRpc = import.meta.env.VITE_BASE_RPC_URL;

export const baseTransport = fallback(
  [
    ...(customRpc ? [http(customRpc, { batch: false, retryCount: 0, timeout: 8_000 })] : []),
    http("/api/rpc", { batch: false, retryCount: 1, timeout: 10_000 }),
    http("https://base-rpc.publicnode.com", { batch: false, retryCount: 0, timeout: 7_000 }),
  ],
  { rank: false }
);

export const wagmiConfig = createConfig({
  chains: [base],
  pollingInterval: 4_000,
  connectors: [
    coinbaseWallet({
      appName: "poidh.frost",
      preference: "smartWalletOnly",
    }),
    injected({
      shimDisconnect: true,
    }),
  ],
  transports: {
    [base.id]: baseTransport,
  },
});
