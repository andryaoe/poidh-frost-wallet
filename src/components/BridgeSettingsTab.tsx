import { useEffect, useState } from "react";
import { formatEther } from "viem";
import type { ActiveWalletState } from "./WalletConnectBar";
import {
  basePublicClient,
  getCompanionBalanceWei,
  importCompanionKey,
  sweepCompanionEthToSmartWallet,
} from "../lib/companion";
import { POIDH_BASE, THIS_BOUNTY_URL } from "../lib/poidh";

interface BridgeSettingsTabProps {
  walletState: ActiveWalletState | null;
}

export default function BridgeSettingsTab({ walletState }: BridgeSettingsTabProps) {
  const [compBal, setCompBal] = useState("0.00000");
  const [ownerBal, setOwnerBal] = useState("0.00000");
  const [showKey, setShowKey] = useState(false);
  const [importKey, setImportKey] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!walletState) return;
    getCompanionBalanceWei(walletState.companion.operatorAddress).then((b) =>
      setCompBal(Number(formatEther(b)).toFixed(5))
    );
    if (walletState.builtInSafe) {
      basePublicClient
        .getBalance({ address: walletState.builtInSafe.ownerAddress })
        .then((b) => setOwnerBal(Number(formatEther(b)).toFixed(5)));
    }
  }, [walletState]);

  const handleSweep = async () => {
    if (!walletState) return;
    setMsg("Sweeping remaining ETH to Smart Wallet...");
    try {
      const res = await sweepCompanionEthToSmartWallet(
        walletState.companion.privateKey,
        walletState.address
      );
      setMsg(`Swept ${res.sweptEth} ETH to Smart Wallet!`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed to sweep.");
    }
  };

  const handleImport = () => {
    if (!walletState || !importKey.trim()) return;
    try {
      importCompanionKey(walletState.address, importKey);
      setImportKey("");
      setMsg("Key restored! Refresh page to reload.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Invalid key format.");
    }
  };

  return (
    <section className="space-y-4 rounded-3xl border border-white/10 bg-[#10141b]/90 p-5 backdrop-blur">
      <div>
        <h2 className="text-base font-bold text-white">Bridge &amp; Security Settings</h2>
        <p className="text-xs text-slate-400">
          Non-custodial controls for your Companion EOA, Safe Signer, and key backup.
        </p>
      </div>

      {!walletState ? (
        <div className="rounded-2xl border border-white/10 bg-black/30 p-5 text-center text-xs text-slate-400">
          Connect your Smart Wallet first to manage Bridge Keys.
        </div>
      ) : (
        <div className="space-y-3">
          {walletState.builtInSafe && (
            <div className="rounded-2xl border border-white/10 bg-black/40 p-3.5 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Built-in Safe Signer Gas Key</span>
                <span className="font-mono text-white">{ownerBal} ETH</span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-sky-200 break-all">
                {walletState.builtInSafe.ownerAddress}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-white/10 bg-black/40 p-3.5 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>Local Companion EOA</span>
              <span className="font-mono text-white">{compBal} ETH</span>
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-200 break-all">
              {walletState.companion.operatorAddress}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSweep}
                className="rounded-full bg-[#c8f53b] px-3.5 py-1.5 text-[11px] font-bold text-slate-950"
              >
                Sweep ETH to Smart Wallet
              </button>
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="rounded-full border border-white/15 px-3.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/10"
              >
                {showKey ? "Hide Private Key" : "Export Backup Key"}
              </button>
            </div>
            {showKey && (
              <div className="mt-2.5 rounded-xl bg-black/70 p-2.5 font-mono text-[10px] text-amber-200 break-all">
                {walletState.companion.privateKey}
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <input
              type="password"
              value={importKey}
              onChange={(e) => setImportKey(e.target.value)}
              placeholder="Import backup Companion private key (0x...)"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-white"
            />
            <button
              type="button"
              onClick={handleImport}
              className="shrink-0 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white"
            >
              Import
            </button>
          </div>

          {msg && <div className="text-xs text-sky-300">{msg}</div>}
        </div>
      )}

      <div className="rounded-2xl border border-sky-400/15 bg-sky-950/20 p-3.5 text-[11px] leading-relaxed text-slate-300">
        <div className="font-semibold text-sky-200">Protocol Contracts (Base):</div>
        <div className="mt-1 font-mono text-slate-400 break-all">
          PoidhV3: {POIDH_BASE.poidhV3}
        </div>
        <div className="font-mono text-slate-400 break-all">
          PoidhClaimNFT: {POIDH_BASE.claimNft}
        </div>
        <a
          href={THIS_BOUNTY_URL}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-block font-semibold text-[#c8f53b] hover:underline"
        >
          View poidh Smart Wallet Bounty ↗
        </a>
      </div>
    </section>
  );
}
