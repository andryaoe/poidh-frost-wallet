import type { BountyDraft, DraftResolution } from "./poidh";

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'");
}

function normalizeAmount(raw: unknown): string {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw >= 0.001 ? String(raw) : "0.001";
  }
  if (typeof raw === "string") {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    const num = Number(cleaned);
    if (Number.isFinite(num) && num > 0) {
      if (num > 1e10) {
        const eth = num / 1e18;
        return eth >= 0.001 ? eth.toFixed(5).replace(/0+$/, "").replace(/\.$/, "") : "0.001";
      }
      return num >= 0.001 ? cleaned : "0.001";
    }
  }
  return "0.001";
}

export function extractDraftCid(input: string): string | null {
  const match = input.trim().match(/(bafkrei[a-z0-9]+|Qm[1-9A-HJ-NP-Za-km-z]{44,})/i);
  return match ? match[1] : null;
}

export async function resolvePoidhDraft(urlOrCid: string): Promise<DraftResolution> {
  const cid = extractDraftCid(urlOrCid);
  if (!cid) {
    throw new Error("Invalid URL. Paste a poidh.xyz/d/... draft URL or IPFS CID.");
  }

  const res = await fetch(`/api/draft?url=${encodeURIComponent(urlOrCid.trim())}`);
  const payload = await res.json();

  if (!res.ok) {
    throw new Error(payload?.error || "Failed to load poidh bounty draft.");
  }

  const raw = (payload?.draft || {}) as Record<string, unknown>;
  const rawTitle = String(raw.title || raw.name || "Untitled poidh Bounty").trim();
  const rawDesc = String(raw.description || raw.desc || "").trim();
  const rawAmount = raw.amount ?? raw.bountyAmount ?? raw.value ?? raw.reward;
  const isOpen =
    raw.isOpenBounty === true ||
    raw.open === true ||
    String(raw.type || "").toLowerCase() === "open";

  const draft: BountyDraft = {
    cid,
    sourceUrl: `https://poidh.xyz/d/${cid}`,
    title: decodeHtml(rawTitle),
    description: decodeHtml(rawDesc || "No description provided in IPFS draft."),
    amountEth: normalizeAmount(rawAmount),
    isOpenBounty: isOpen,
    raw,
  };

  return {
    draft,
    gatewaySource: String(payload?.source || draft.sourceUrl),
  };
}
