const BASE_RPCS = [
  process.env.BASE_RPC_URL,
  "https://base-rpc.publicnode.com",
  "https://mainnet.base.org",
  "https://gateway.tenderly.co/public/base",
  "https://base.drpc.org",
].filter((u): u is string => Boolean(u));

export default async function handler(req: any, res: any) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const bodyObj = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    if (bodyObj?.method === "eth_chainId") {
      return res.status(200).json({ jsonrpc: "2.0", id: bodyObj.id ?? 1, result: "0x2105" });
    }

    const rawBody = JSON.stringify(bodyObj);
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
        res.setHeader("Content-Type", "application/json");
        return res.status(200).send(txt);
      } catch {
        // try next rpc
      }
    }

    return res.status(502).json({ error: "All Base RPC endpoints busy." });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
}
