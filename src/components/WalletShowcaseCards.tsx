import { useCallback, useEffect, useState } from "react";
import { formatEther } from "viem";
import type { ActiveWalletState } from "./WalletConnectBar";
import {
  basePublicClient,
  getCompanionBalanceWei,
  sweepCompanionEthToSmartWallet,
} from "../lib/companion";
import { POIDH_BASE } from "../lib/poidh";

interface WalletShowcaseCardsProps {
  walletState: ActiveWalletState | null;
  onOpenManage: () => void;
}

export default function WalletShowcaseCards({
  walletState,
  onOpenManage,
}: WalletShowcaseCardsProps) {
  const [smartBal, setSmartBal] = useState("0.00000");
  const [compBal, setCompBal] = useState("0.00000");
  const [activeCard, setActiveCard] = useState<0 | 1 | 2>(0);
  const [sweepMsg, setSweepMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadBalances = useCallback(async () => {
    if (!walletState) {
      setSmartBal("0.00000");
      setCompBal("0.00000");
      return;
    }
    try {
      const [sb, cb] = await Promise.all([
        basePublicClient.getBalance({ address: walletState.address }),
        getCompanionBalanceWei(walletState.companion.operatorAddress),
      ]);
      setSmartBal(Number(formatEther(sb)).toFixed(5));
      setCompBal(Number(formatEther(cb)).toFixed(5));
    } catch {
      // ignore transient RPC error
    }
  }, [walletState]);

  useEffect(() => {
    loadBalances();
  }, [loadBalances]);

  const totalCombined = (Number(smartBal) + Number(compBal)).toFixed(5);
  const [wholePart, fracPart] = totalCombined.split(".");

  const handleCopy = async () => {
    if (!walletState) return;
    await navigator.clipboard.writeText(walletState.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleSweep = async () => {
    if (!walletState) return;
    setSweepMsg("Sweeping...");
    try {
      const res = await sweepCompanionEthToSmartWallet(
        walletState.companion.privateKey,
        walletState.address
      );
      setSweepMsg(`Swept ${res.sweptEth} ETH to Smart Wallet!`);
      await loadBalances();
    } catch (err) {
      setSweepMsg(err instanceof Error ? err.message : "Balance too low to sweep.");
    }
  };

  const shortAddr = (addr?: string) =>
    addr ? `${addr.slice(0, 6)} •••• •••• ${addr.slice(-4)}` : "Not Connected";

  return (
    <section className="space-y-4">
      <div className="rounded-3xl border border-white/10 bg-[#10141b]/90 p-5 shadow-xl backdrop-blur">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-400">
              Total Smart Wallet Balance
            </div>
            <div className="mt-1 flex items-baseline gap-1 font-mono tracking-tight">
              <span className="text-3xl font-bold text-white sm:text-4xl">
                {wholePart}
              </span>
              <span className="text-xl font-semibold text-slate-400">
                .{fracPart}
              </span>
              <span className="ml-1.5 text-sm font-semibold text-[#c8f53b]">
                ETH
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={loadBalances}
            className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-medium text-slate-300 transition hover:bg-white/10"
          >
            ↻ Sync
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-slate-200">
            <span className="h-2 w-2 rounded-full bg-blue-400" />
            <span>Base ETH</span>
          </div>

          <div className="flex items-center gap-2">
            {walletState && (
              <button
                type="button"
                onClick={handleCopy}
                className="rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
              >
                {copied ? "✓ Copied" : "Copy Address"}
              </button>
            )}
            <button
              type="button"
              onClick={walletState ? handleSweep : onOpenManage}
              className="rounded-full border border-[#c8f53b]/40 bg-[#c8f53b]/10 px-4 py-1.5 text-xs font-semibold text-[#d9f99d] transition hover:bg-[#c8f53b]/20"
            >
              {walletState ? "Sweep Gas" : "Bounties"}
            </button>
          </div>
        </div>

        {sweepMsg && (
          <div className="mt-2 text-[11px] text-sky-300">{sweepMsg}</div>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold text-white">My Wallets</h2>
          <div className="flex gap-1.5 text-[11px]">
            {(["Smart Wallet", "Bridge EOA", "Protocol"] as const).map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => setActiveCard(idx as 0 | 1 | 2)}
                className={`rounded-full px-2.5 py-0.5 transition ${
                  activeCard === idx
                    ? "bg-[#c8f53b] font-semibold text-slate-950"
                    : "bg-white/5 text-slate-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative h-44 w-full select-none overflow-hidden rounded-3xl">
          <div
            onClick={() => setActiveCard(2)}
            className={`absolute inset-y-2 right-0 w-[76%] cursor-pointer rounded-3xl border border-white/10 bg-gradient-to-br from-slate-800/90 to-slate-950 p-4 transition-all duration-300 ${
              activeCard === 2
                ? "z-30 left-0 w-full scale-100 opacity-100"
                : "z-10 translate-x-4 scale-95 opacity-75"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold text-sky-300">PoidhV3 Protocol</span>
              <span className="font-mono">Base 8453</span>
            </div>
            <div className="mt-7 font-mono text-sm font-semibold text-white">
              {shortAddr(POIDH_BASE.poidhV3)}
            </div>
            <div className="mt-6 flex items-center justify-between text-[11px] text-slate-400">
              <span>Non-custodial Adapter</span>
              <span>Offset +{POIDH_BASE.frontendOffset}</span>
            </div>
          </div>

          <div
            onClick={() => setActiveCard(1)}
            className={`absolute inset-y-1 right-5 w-[82%] cursor-pointer rounded-3xl bg-gradient-to-br from-[#d9f99d] via-[#bef264] to-[#84cc16] p-4 text-slate-950 shadow-xl transition-all duration-300 ${
              activeCard === 1
                ? "z-30 left-0 right-0 w-full scale-100"
                : activeCard === 2
                ? "z-10 -translate-x-2 scale-95 opacity-80"
                : "z-20 translate-x-2 scale-[0.97]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-slate-950/15 px-2.5 py-0.5 text-[11px] font-bold">
                Companion Bridge
              </span>
              <span className="font-mono text-xs font-bold">{compBal} ETH</span>
            </div>
            <div className="mt-6 text-xs font-semibold text-slate-800">
              Client-Side EOA Operator
            </div>
            <div className="mt-1 font-mono text-sm font-bold tracking-wide">
              {shortAddr(walletState?.companion.operatorAddress)}
            </div>
            <div className="mt-4 flex items-center justify-between text-[11px] font-semibold text-slate-800">
              <span>Bypasses tx.origin check</span>
              <span>Browser Only</span>
            </div>
          </div>

          <div
            onClick={() => setActiveCard(0)}
            className={`absolute inset-0 cursor-pointer rounded-3xl border border-white/15 bg-gradient-to-br from-[#232933] via-[#151921] to-[#0b0e13] p-5 text-white shadow-2xl transition-all duration-300 ${
              activeCard === 0
                ? "z-30 w-[86%] sm:w-[82%]"
                : "z-10 w-[82%] -translate-x-3 scale-95 opacity-70"
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-white/10 text-sm">
                  ❄️
                </span>
                <span className="text-xs font-semibold text-sky-200">
                  {walletState ? walletState.label : "Smart Wallet"}
                </span>
              </div>
              <span className="font-mono text-xs text-slate-300">
                {smartBal} ETH
              </span>
            </div>

            <div className="mt-5 text-base font-bold tracking-tight text-white">
              {walletState ? "Active Smart Account" : "Connect Smart Wallet"}
            </div>
            <div className="mt-1 font-mono text-xs tracking-wider text-slate-300">
              {shortAddr(walletState?.address)}
            </div>

            <div className="mt-5 flex items-center justify-between">
              <span className="text-[11px] text-emerald-300">
                {walletState ? "● Ready for NFT Delivery" : "○ Tap Connect above"}
              </span>
              <div className="flex -space-x-2">
                <span className="h-5 w-5 rounded-full bg-white/25" />
                <span className="h-5 w-5 rounded-full bg-sky-400/50" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
