import { createConfig, fallback, http } from "wagmi";
import { base } from "wagmi/chains";
import { coinbaseWallet, injected, walletConnect } from "wagmi/connectors";

const customRpc = import.meta.env.VITE_BASE_RPC_URL;
const wcProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID;

export const baseTransport = fallback(
  [
    ...(customRpc ? [http(customRpc, { batch: false, retryCount: 0, timeout: 8_000 })] : []),
    http("https://base-rpc.publicnode.com", { batch: false, retryCount: 1, timeout: 8_000 }),
    http("https://mainnet.base.org", { batch: false, retryCount: 0, timeout: 8_000 }),
    http("https://gateway.tenderly.co/public/base", { batch: false, retryCount: 0, timeout: 8_000 }),
  ],
  { rank: false }
);

export const hasWalletConnect = Boolean(wcProjectId);

export const wagmiConfig = createConfig({
  chains: [base],
  pollingInterval: 4_000,
  connectors: [
    coinbaseWallet({
      appName: "poidh.frost",
      preference: "all",
    }),
    ...(wcProjectId
      ? [
          walletConnect({
            projectId: wcProjectId,
            showQrModal: true,
            qrModalOptions: {
              themeVariables: {
                "--wcm-z-index": "9999",
              },
            },
            metadata: {
              name: "poidh.frost",
              description: "Non-custodial smart wallet frontend for poidh on Base",
              url: "https://poidh-frost-wallet.vercel.app",
              icons: ["https://poidh-frost-wallet.vercel.app/og-image.jpg"],
            },
          }),
        ]
      : []),
    injected({
      shimDisconnect: true,
    }),
  ],
  transports: {
    [base.id]: baseTransport,
  },
});
