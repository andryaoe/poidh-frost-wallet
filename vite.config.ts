import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const BASE_RPCS = [
  "https://base-rpc.publicnode.com",
  "https://mainnet.base.org",
  "https://gateway.tenderly.co/public/base",
  "https://base.drpc.org",
];

function localPoidhApi(): Plugin {
  return {
    name: "local-poidh-api",
    configureServer(server) {
      server.middlewares.use("/api/rpc", async (req, res) => {
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const rawBody = Buffer.concat(chunks).toString("utf8") || "{}";
          const parsed = JSON.parse(rawBody);

          if (parsed?.method === "eth_chainId") {
            res.statusCode = 200;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ jsonrpc: "2.0", id: parsed.id ?? 1, result: "0x2105" }));
            return;
          }

          for (const rpc of BASE_RPCS) {
            try {
              const r = await fetch(rpc, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: rawBody,
                signal: AbortSignal.timeout(6000),
              });
              if (r.status === 429 || !r.ok) continue;
              const txt = await r.text();
              if (txt.includes("rate limit") || txt.includes("usage limit")) continue;
              res.statusCode = 200;
              res.setHeader("Content-Type", "application/json");
              res.end(txt);
              return;
            } catch {
              // try next rpc
            }
          }

          res.statusCode = 502;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: "All Base RPC endpoints busy. Retry shortly." }));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: String(err) }));
        }
      });

      server.middlewares.use("/api/draft", async (req, res) => {
        try {
          const parsed = new URL(req.url || "", "http://localhost");
          const rawUrl = parsed.searchParams.get("url") || "";
          const match = rawUrl.match(/(bafkrei[a-z0-9]+|Qm[1-9A-HJ-NP-Za-km-z]{44,})/i);
          if (!match) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "No poidh draft CID found in URL." }));
            return;
          }
          const cid = match[1];
          const gateways = [
            `https://beige-impossible-dragon-883.mypinata.cloud/ipfs/${cid}`,
            `https://gateway.pinata.cloud/ipfs/${cid}`,
            `https://ipfs.io/ipfs/${cid}`,
          ];

          for (const gw of gateways) {
            try {
              const r = await fetch(gw, { signal: AbortSignal.timeout(6000) });
              if (r.ok) {
                const text = await r.text();
                try {
                  const json = JSON.parse(text);
                  res.statusCode = 200;
                  res.setHeader("Content-Type", "application/json");
                  res.end(JSON.stringify({ cid, source: gw, draft: json }));
                  return;
                } catch {
                  // continue fallback
                }
              }
            } catch {
              // next gateway
            }
          }

          const pageRes = await fetch(`https://poidh.xyz/d/${cid}`, {
            signal: AbortSignal.timeout(7000),
          });
          const html = await pageRes.text();
          const ogTitle = html.match(/property="og:title"\s+content="([^"]*)"/i)?.[1] || "";
          const ogDesc = html.match(/property="og:description"\s+content="([^"]*)"/i)?.[1] || "";
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              cid,
              source: `https://poidh.xyz/d/${cid}`,
              draft: { title: ogTitle, description: ogDesc },
            })
          );
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: String(err) }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localPoidhApi()],
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react")) return "vendor-react";
          if (id.includes("node_modules/viem") || id.includes("node_modules/wagmi")) return "vendor-web3";
          if (id.includes("node_modules/@walletconnect") || id.includes("node_modules/@reown")) return "vendor-wc";
          if (id.includes("node_modules/@coinbase")) return "vendor-cb";
        },
      },
    },
  },
});
