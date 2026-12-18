export default async function handler(req: any, res: any) {
  try {
    const rawUrl = String(req.query?.url || "");
    const match = rawUrl.match(/(bafkrei[a-z0-9]+|Qm[1-9A-HJ-NP-Za-km-z]{44,})/i);
    if (!match) {
      return res.status(400).json({ error: "No poidh draft CID found in URL." });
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
            return res.status(200).json({ cid, source: gw, draft: json });
          } catch {
            // continue fallback
          }
        }
      } catch {
        // try next gateway
      }
    }

    const pageRes = await fetch(`https://poidh.xyz/d/${cid}`, {
      signal: AbortSignal.timeout(7000),
    });
    const html = await pageRes.text();
    const ogTitle = html.match(/property="og:title"\s+content="([^"]*)"/i)?.[1] || "";
    const ogDesc = html.match(/property="og:description"\s+content="([^"]*)"/i)?.[1] || "";

    return res.status(200).json({
      cid,
      source: `https://poidh.xyz/d/${cid}`,
      draft: { title: ogTitle, description: ogDesc },
    });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
}
