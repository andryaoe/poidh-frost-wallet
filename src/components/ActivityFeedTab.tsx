import type { ActiveWalletState } from "./WalletConnectBar";
import { getTrackedBounties } from "../lib/companion";
import { POIDH_BASE } from "../lib/poidh";

interface ActivityFeedTabProps {
  walletState: ActiveWalletState | null;
  onGoCreate: () => void;
}

export default function ActivityFeedTab({
  walletState,
  onGoCreate,
}: ActivityFeedTabProps) {
  const items = walletState ? getTrackedBounties(walletState.address) : [];

  return (
    <section className="space-y-4 rounded-3xl border border-white/10 bg-[#10141b]/90 p-5 backdrop-blur">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-white">Transactions &amp; Activity</h2>
          <p className="text-xs text-slate-400">
            Bounties funded and created via this Smart Wallet
          </p>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-slate-300">
          {items.length} tx
        </span>
      </div>

      {!walletState ? (
        <div className="rounded-2xl border border-white/10 bg-black/30 p-6 text-center text-xs text-slate-400">
          Connect your Smart Wallet first to view activity.
        </div>
      ) : items.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-white/10 bg-black/30 p-6 text-center">
          <p className="text-xs text-slate-400">
            No bounty transactions recorded in this browser session yet.
          </p>
          <button
            type="button"
            onClick={onGoCreate}
            className="rounded-full bg-[#c8f53b] px-4 py-1.5 text-xs font-bold text-slate-950"
          >
            Create First Bounty
          </button>
        </div>
      ) : (
        <div className="divide-y divide-white/10">
          {items.map((item) => (
            <div
              key={item.createTxHash}
              className="flex flex-wrap items-center justify-between gap-3 py-3.5"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-sm font-bold text-[#c8f53b]">
                  #{item.bountyId}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">
                    {item.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {item.isOpenBounty ? "Open Bounty" : "Solo Bounty"} •{" "}
                    {new Date(item.createdAt).toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="font-mono text-xs font-bold text-white">
                  -{item.amountEth} ETH
                </div>
                <div className="mt-1 flex justify-end gap-2 text-[10px]">
                  <a
                    href={`https://poidh.xyz/base/bounty/${item.frontendId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sky-300 hover:underline"
                  >
                    poidh ↗
                  </a>
                  <a
                    href={`${POIDH_BASE.explorerUrl}/tx/${item.createTxHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-slate-400 hover:text-white"
                  >
                    BaseScan ↗
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
