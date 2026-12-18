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
  const amountNum = Number(draft.amountEth || "0");
  const isValidAmount = Number.isFinite(amountNum) && amountNum >= 0.001;

  return (
    <div className="rounded-2xl border border-white/15 bg-black/40 p-4 text-left backdrop-blur">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/25 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
            IPFS Draft Resolved
          </span>
          <h2 className="mt-2 text-lg font-bold text-white">{draft.title}</h2>
        </div>

        <a
          href={draft.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-sky-200 hover:bg-white/10"
        >
          {draft.cid.slice(0, 10)}... ↗
        </a>
      </div>

      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-300">
        {draft.description}
      </p>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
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
              onChange={(e) =>
                onUpdateDraft({ ...draft, amountEth: e.target.value })
              }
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
              onClick={() => onUpdateDraft({ ...draft, isOpenBounty: false })}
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
              onClick={() => onUpdateDraft({ ...draft, isOpenBounty: true })}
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

      <div className="mt-3 rounded-xl border border-sky-400/15 bg-sky-950/25 px-3 py-2 text-[11px] text-sky-200/80">
        Source: <span className="font-mono break-all">{gatewaySource}</span>
      </div>

      <button
        type="button"
        disabled={!isValidAmount || isSubmitting || !canFund}
        onClick={onFundClick}
        className="mt-4 w-full rounded-xl bg-[#c8f53b] px-4 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-[#c8f53b]/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {!canFund
          ? "Connect Smart Wallet Above to Fund"
          : isSubmitting
          ? "Executing Smart Wallet Bridge..."
          : `Fund ${draft.amountEth} ETH & Create Bounty`}
      </button>
    </div>
  );
}
