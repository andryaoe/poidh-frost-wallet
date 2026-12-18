import type { ActiveWalletState } from "./WalletConnectBar";
import { THIS_BOUNTY_URL } from "../lib/poidh";

export type AppTab = "home" | "manage" | "activity" | "settings";

interface ResponsiveNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
  walletState: ActiveWalletState | null;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: "home", label: "Wallet" },
  { id: "manage", label: "Manage" },
  { id: "activity", label: "Activity" },
  { id: "settings", label: "Bridge" },
];

function NavIcon({ id, active }: { id: AppTab; active: boolean }) {
  const cls = active ? "h-5 w-5 text-slate-950" : "h-5 w-5 text-slate-400";
  if (id === "home") {
    return (
      <svg className={cls} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z" />
      </svg>
    );
  }
  if (id === "manage") {
    return (
      <svg className={cls} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h10m-10 6h16" />
      </svg>
    );
  }
  if (id === "activity") {
    return (
      <svg className={cls} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
      </svg>
    );
  }
  return (
    <svg className={cls} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317a1 1 0 0 1 1.35-.936l.74.33a1 1 0 0 0 .82 0l.74-.33a1 1 0 0 1 1.35.936l.06.81a1 1 0 0 0 .54.81l.72.37a1 1 0 0 1 .39 1.46l-.46.67a1 1 0 0 0 0 1.13l.46.67a1 1 0 0 1-.39 1.46l-.72.37a1 1 0 0 0-.54.81l-.06.81a1 1 0 0 1-1.35.936l-.74-.33a1 1 0 0 0-.82 0l-.74.33a1 1 0 0 1-1.35-.936l-.06-.81a1 1 0 0 0-.54-.81l-.72-.37a1 1 0 0 1-.39-1.46l.46-.67a1 1 0 0 0 0-1.13l-.46-.67a1 1 0 0 1 .39-1.46l.72-.37a1 1 0 0 0 .54-.81l.06-.81Z" />
      <circle cx="12" cy="12" r="2.5" />
    </svg>
  );
}

export function DesktopSidebar({ activeTab, onChange, walletState }: ResponsiveNavProps) {
  return (
    <aside className="hidden w-64 shrink-0 flex-col justify-between rounded-3xl border border-white/10 bg-[#10141b]/90 p-5 backdrop-blur md:flex">
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-sky-400/30 bg-sky-500/15 text-lg">
            ❄️
          </div>
          <div>
            <div className="text-sm font-bold text-white">poidh.frost</div>
            <div className="text-[11px] text-slate-400">Smart Wallet OS</div>
          </div>
        </div>

        <nav className="space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChange(item.id)}
                className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                  active
                    ? "bg-[#c8f53b] text-slate-950 shadow-lg shadow-[#c8f53b]/15"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                <NavIcon id={item.id} active={active} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-white/10 pt-4 text-[11px]">
        <div className="rounded-2xl border border-white/10 bg-black/40 p-3">
          <div className="text-slate-400">Bridge Status</div>
          <div className="mt-1 font-semibold text-emerald-300">
            {walletState ? `● ${walletState.label}` : "○ Not Connected"}
          </div>
        </div>
        <a
          href={THIS_BOUNTY_URL}
          target="_blank"
          rel="noreferrer"
          className="block text-center text-sky-300 hover:underline"
        >
          Built for poidh Bounty ↗
        </a>
      </div>
    </aside>
  );
}

export function MobileBottomNav({ activeTab, onChange }: Omit<ResponsiveNavProps, "walletState">) {
  return (
    <div className="fixed bottom-4 left-0 right-0 z-40 flex justify-center px-4 md:hidden">
      <nav className="flex w-full max-w-xs items-center justify-between rounded-full border border-white/15 bg-[#12161d]/95 px-3 py-2 shadow-2xl shadow-black/70 backdrop-blur-xl">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.label}
              onClick={() => onChange(item.id)}
              className={`flex h-11 w-11 items-center justify-center rounded-full transition-all duration-200 ${
                active
                  ? "scale-105 bg-[#c8f53b] shadow-lg shadow-[#c8f53b]/30"
                  : "hover:bg-white/10"
              }`}
            >
              <NavIcon id={item.id} active={active} />
            </button>
          );
        })}
      </nav>
    </div>
  );
}
