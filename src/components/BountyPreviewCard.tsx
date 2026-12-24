import { useEffect, useState } from "react";
import type { BountyDraft } from "../lib/poidh";
import { POIDH_BASE } from "../lib/poidh";

interface BountyPreviewCardProps {
  draft: BountyDraft;
  gatewaySource: string;
  onUpdateDraft: (updated: BountyDraft) => void;
  onFundClick?: () => void;
  isSubmitting?: boolean;
  canFund?: boolean;
}

export default function BountyPreviewCard({
  draft,
  gatewaySource,
  onUpdateDraft,
  onFundClick,
  isSubmitting = false,
  canFund = true,
}: BountyPreviewCardProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [isEdited, setIsEdited] = useState(false);

  useEffect(() => {
    setIsEdited(false);
  }, [draft.cid]);

  const amountNum = Number(draft.amountEth || "0");
  const isValidAmount = Number.isFinite(amountNum) && amountNum >= 0.001;
  const isValidTitle = draft.title.trim().length > 0;
  const isValidDesc = draft.description.trim().length > 0;
  const isCustom = draft.cid === "custom";
  const formValid = isValidAmount && isValidTitle && isValidDesc;

  const updateField = (patch: Partial<BountyDraft>) => {
    setIsEdited(true);
    onUpdateDraft({ ...draft, ...patch });
  };

  const buildShareUrl = () => {
    if (typeof window === "undefined") return "";
    const origin = window.location.origin;
    if (!isCustom && !isEdited) {
      return `${origin}/d/${draft.cid}`;
    }
    const params = new URLSearchParams();
    if (draft.title.trim()) params.set("title", draft.title.trim());
    if (draft.description.trim()) params.set("desc", draft.description.trim());
    if (draft.amountEth) params.set("amount", draft.amountEth);
    params.set("type", draft.isOpenBounty ? "open" : "solo");
    const basePath = !isCustom ? `/d/${draft.cid}` : "/";
    return `${origin}${basePath}?${params.toString()}`;
  };

  const handleCopyShareLink = async () => {
    const shareUrl = buildShareUrl();
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {}
  };

  return (
    <div className="space-y-3.5 rounded-2xl border border-white/15 bg-black/40 p-4 text-left backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/25 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
          {isCustom ? "Custom Bounty Draft" : "IPFS Draft Ready (Editable)"}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyShareLink}
            disabled={!isValidTitle && !isValidDesc && isCustom}
            className="rounded-lg border border-[#c8f53b]/35 bg-[#c8f53b]/15 px-2.5 py-1 text-[11px] font-semibold text-[#d9f99d] hover:bg-[#c8f53b]/25 disabled:opacity-40"
          >
            {copiedLink ? "✓ Share URL Copied!" : "Copy Shareable URL"}
          </button>
          {!isCustom && (
            <a
              href={draft.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-sky-200 hover:bg-white/10"
            >
              {draft.cid.slice(0, 8)}... ↗
            </a>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3">
        <label
          htmlFor="bounty-title-edit"
          className="block text-[11px] font-medium text-slate-400"
        >
          Bounty Title (Editable)
        </label>
        <input
          id="bounty-title-edit"
          type="text"
          value={draft.title}
          onChange={(e) => updateField({ title: e.target.value })}
          placeholder="Enter your custom bounty title..."
          className="mt-1 w-full bg-transparent text-base font-bold text-white placeholder:text-slate-500 focus:outline-none"
        />
        {!isValidTitle && (
          <p className="mt-1 text-[11px] text-rose-400">Title cannot be empty.</p>
        )}
      </div>

      <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3">
        <label
          htmlFor="bounty-desc-edit"
          className="block text-[11px] font-medium text-slate-400"
        >
          Bounty Description (Editable)
        </label>
        <textarea
          id="bounty-desc-edit"
          rows={4}
          value={draft.description}
          onChange={(e) => updateField({ description: e.target.value })}
          placeholder="Describe what claimants need to submit..."
          className="mt-1 w-full resize-y bg-transparent text-sm leading-relaxed text-slate-200 placeholder:text-slate-500 focus:outline-none"
        />
        {!isValidDesc && (
          <p className="mt-1 text-[11px] text-rose-400">
            Description cannot be empty.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3">
          <label className="block text-[11px] font-medium text-slate-400">
            Reward Amount (Base ETH • min {POIDH_BASE.minBountyEth})
          </label>
          <div className="mt-1 flex items-center gap-2">
            <input
              type="number"
              step="0.001"
              min="0.001"
              value={draft.amountEth}
              onChange={(e) => updateField({ amountEth: e.target.value })}
              className="w-full bg-transparent font-mono text-base font-semibold text-white focus:outline-none"
            />
            <span className="text-xs font-semibold text-[#c8f53b]">ETH</span>
          </div>
          {!isValidAmount && (
            <p className="mt-1 text-[11px] text-rose-400">
              Minimum bounty on Base is 0.001 ETH.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3">
          <span className="block text-[11px] font-medium text-slate-400">
            Bounty Type
          </span>
          <div className="mt-1.5 flex gap-2">
            <button
              type="button"
              onClick={() => updateField({ isOpenBounty: false })}
              className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                !draft.isOpenBounty
                  ? "bg-[#c8f53b] text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              Solo Bounty
            </button>
            <button
              type="button"
              onClick={() => updateField({ isOpenBounty: true })}
              className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                draft.isOpenBounty
                  ? "bg-[#c8f53b] text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              Open Bounty
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-sky-400/15 bg-sky-950/25 px-3 py-2 text-[11px] text-sky-200/80">
        Source: <span className="font-mono break-all">{gatewaySource}</span>
      </div>

      {!canFund ? (
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("poidh:open-connect"))}
          className="w-full rounded-xl bg-[#c8f53b] px-4 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-[#c8f53b]/25 transition hover:brightness-105"
        >
          Connect Smart Wallet to Fund ({draft.amountEth} ETH)
        </button>
      ) : (
        <button
          type="button"
          disabled={!formValid || isSubmitting}
          onClick={onFundClick}
          className="w-full rounded-xl bg-[#c8f53b] px-4 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-[#c8f53b]/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isSubmitting
            ? "Executing Smart Wallet Bridge..."
            : `Fund ${draft.amountEth} ETH & Create Bounty`}
        </button>
      )}
    </div>
  );
}
