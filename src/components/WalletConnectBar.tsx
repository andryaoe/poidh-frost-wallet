import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatEther, type Address } from "viem";
import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { base } from "wagmi/chains";
import { loadBuiltInSafeAccount, type BuiltInSafeAccount } from "../lib/builtInSafe";
import {
  basePublicClient,
  detectWalletKind,
  getCompanionBalanceWei,
  getOrCreateCompanion,
  importCompanionKey,
  sweepCompanionEthToSmartWallet,
  type CompanionRecord,
  type WalletStrategy,
} from "../lib/companion";
import { POIDH_BASE } from "../lib/poidh";
import { hasWalletConnect } from "../lib/wagmiConfig";

export interface ActiveWalletState {
  address: Address;
  mode: "built-in-safe" | "wagmi";
  strategy: WalletStrategy;
  label: string;
  builtInSafe: BuiltInSafeAccount | null;
  companion: CompanionRecord;
}

interface WalletConnectBarProps {
  onWalletReady: (state: ActiveWalletState | null) => void;
}

export default function WalletConnectBar({ onWalletReady }: WalletConnectBarProps) {
  const { address: wagmiAddress, isConnected, chainId, connector: activeConnector } = useAccount();
  const { connectors, connectAsync, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  const [builtInSafe, setBuiltInSafe] = useState<BuiltInSafeAccount | null>(null);
  const [loadingSafe, setLoadingSafe] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [connectErr, setConnectErr] = useState<string | null>(null);

  const [walletLabel, setWalletLabel] = useState("Smart Wallet");
  const [walletStrategy, setWalletStrategy] = useState<WalletStrategy>("contract-7702-bridge");
  const [companion, setCompanion] = useState<CompanionRecord | null>(null);
  const [safeEth, setSafeEth] = useState("0.00000");
  const [ownerEth, setOwnerEth] = useState("0.00000");
  const [compBal, setCompBal] = useState("0.00000");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [importInput, setImportInput] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const onWalletReadyRef = useRef(onWalletReady);
  onWalletReadyRef.current = onWalletReady;

  useEffect(() => {
    const openHandler = () => {
      setConnectErr(null);
      setMenuOpen(true);
    };
    window.addEventListener("poidh:open-connect", openHandler);
    return () => window.removeEventListener("poidh:open-connect", openHandler);
  }, []);

  const activeAddress: Address | undefined =
    builtInSafe?.safeAddress ?? (isConnected ? wagmiAddress : undefined);
  const activeMode: "built-in-safe" | "wagmi" | null = builtInSafe
    ? "built-in-safe"
    : isConnected && wagmiAddress
    ? "wagmi"
    : null;

  const fetchBalancesOnce = useCallback(
    async (addr: Address, comp: CompanionRecord, safeAcc: BuiltInSafeAccount | null) => {
      const [sb, cb] = await Promise.all([
        basePublicClient.getBalance({ address: addr }).catch(() => 0n),
        getCompanionBalanceWei(comp.operatorAddress).catch(() => 0n),
      ]);
      setSafeEth(Number(formatEther(sb)).toFixed(5));
      setCompBal(Number(formatEther(cb)).toFixed(5));

      if (safeAcc) {
        const ob = await basePublicClient
          .getBalance({ address: safeAcc.ownerAddress })
          .catch(() => 0n);
        setOwnerEth(Number(formatEther(ob)).toFixed(5));
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;

    if (!activeAddress || !activeMode) {
      setCompanion(null);
      onWalletReadyRef.current(null);
      return;
    }

    const rec = getOrCreateCompanion(activeAddress);
    setCompanion(rec);

    if (activeMode === "built-in-safe" && builtInSafe) {
      const label = builtInSafe.isDeployed ? "Safe v1.4.1 (Deployed)" : "Safe v1.4.1";
      setWalletLabel(label);
      setWalletStrategy("contract-7702-bridge");
      onWalletReadyRef.current({
        address: activeAddress,
        mode: "built-in-safe",
        strategy: "contract-7702-bridge",
        label,
        builtInSafe,
        companion: rec,
      });
      fetchBalancesOnce(activeAddress, rec, builtInSafe);
    } else {
      detectWalletKind(activeAddress, activeConnector?.id)
        .then((info) => {
          if (cancelled) return;
          setWalletLabel(info.label);
          setWalletStrategy(info.strategy);
          onWalletReadyRef.current({
            address: activeAddress,
            mode: "wagmi",
            strategy: info.strategy,
            label: info.label,
            builtInSafe: null,
            companion: rec,
          });
        })
        .catch(() => {
          if (cancelled) return;
          onWalletReadyRef.current({
            address: activeAddress,
            mode: "wagmi",
            strategy: "contract-7702-bridge",
            label: "Smart Wallet",
            builtInSafe: null,
            companion: rec,
          });
        });
      fetchBalancesOnce(activeAddress, rec, null);
    }

    return () => {
      cancelled = true;
    };
  }, [activeAddress, activeMode, builtInSafe, activeConnector?.id, fetchBalancesOnce]);

  const refreshBalances = () => {
    if (activeAddress && companion) {
      fetchBalancesOnce(activeAddress, companion, builtInSafe);
    }
  };

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
      setStatusMsg("Please copy the address manually.");
    }
  };

  const handleUseBuiltInSafe = async () => {
    setLoadingSafe(true);
    setConnectErr(null);
    try {
      const safe = await loadBuiltInSafeAccount();
      setBuiltInSafe(safe);
      setMenuOpen(false);
    } catch (err) {
      setConnectErr(err instanceof Error ? err.message : "Failed to initialize Safe v1.4.1.");
    } finally {
      setLoadingSafe(false);
    }
  };

  const handleConnectConnector = async (connector: (typeof connectors)[number]) => {
    setConnectErr(null);
    // Tutup modal kita dulu agar tidak menghalangi popup QR WalletConnect / Coinbase!
    setMenuOpen(false);
    try {
      await connectAsync({ connector });
      setBuiltInSafe(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to connect wallet.";
      setMenuOpen(true);
      if (msg.toLowerCase().includes("timeout")) {
        setConnectErr(
          "Connection timed out (ensure browser pop-ups are allowed, or use WalletConnect / Built-in Safe v1.4.1)."
        );
      } else if (msg.toLowerCase().includes("provider not found")) {
        setConnectErr(
          "No browser extension detected here. Use WalletConnect (QR / Mobile) or open this link inside your Wallet App browser."
        );
      } else {
        setConnectErr(msg);
      }
    }
  };

  const handleSweep = async () => {
    if (!companion || !activeAddress) return;
    setStatusMsg("Sweeping remaining ETH to Smart Wallet...");
    try {
      const res = await sweepCompanionEthToSmartWallet(companion.privateKey, activeAddress);
      setStatusMsg(`Swept ${res.sweptEth} ETH to Smart Wallet!`);
      refreshBalances();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to sweep.");
    }
  };

  const handleImport = () => {
    if (!activeAddress || !importInput.trim()) return;
    try {
      const rec = importCompanionKey(activeAddress, importInput);
      setCompanion(rec);
      setImportInput("");
      setStatusMsg("Bridge key imported successfully!");
      fetchBalancesOnce(activeAddress, rec, builtInSafe);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Invalid key format.");
    }
  };

  if (!activeAddress) {
    const hasWindowEth =
      typeof window !== "undefined" && Boolean((window as unknown as { ethereum?: unknown }).ethereum);

    const coinbaseConn = connectors.find((c) => c.id.toLowerCase().includes("coinbase"));
    const wcConn = connectors.find((c) => c.id.toLowerCase().includes("walletconnect"));
    const otherConns = connectors.filter((c) => {
      const id = c.id.toLowerCase();
      if (id.includes("coinbase") || id.includes("walletconnect")) return false;
      // Sembunyikan generic "injected" jika browser biasa tidak punya extension window.ethereum
      if (c.id === "injected" && !hasWindowEth) return false;
      return true;
    });

    return (
      <>
        <button
          type="button"
          onClick={() => {
            setConnectErr(null);
            setMenuOpen(true);
          }}
          disabled={isPending || loadingSafe}
          className="rounded-xl border border-[#c8f53b]/40 bg-[#c8f53b] px-3.5 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-[#c8f53b]/15 transition hover:brightness-105"
        >
          {isPending || loadingSafe ? "Connecting..." : "Connect Wallet"}
        </button>

        {menuOpen &&
          createPortal(
            <div
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="max-h-[85vh] w-full max-w-sm space-y-2.5 overflow-y-auto rounded-3xl border border-white/15 bg-[#10141b] p-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-sky-300">
                    Connect Any Wallet
                  </span>
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    className="rounded-lg px-2 py-0.5 text-xs text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    ✕
                  </button>
                </div>

                {wcConn && (
                  <button
                    type="button"
                    onClick={() => handleConnectConnector(wcConn)}
                    className="flex w-full items-center justify-between rounded-2xl border border-sky-400/35 bg-sky-500/15 px-3.5 py-3 text-left text-xs font-semibold text-white hover:bg-sky-500/25"
                  >
                    <div>
                      <div>🔗 WalletConnect (QR / Mobile)</div>
                      <div className="mt-0.5 text-[10px] font-normal text-sky-200/80">
                        Safe, MetaMask, Rainbow, Trust, Ambire (300+ Wallets)
                      </div>
                    </div>
                    <span className="rounded bg-sky-400/20 px-1.5 py-0.5 text-[10px] text-sky-200">
                      Universal
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleUseBuiltInSafe}
                  disabled={loadingSafe}
                  className="flex w-full items-center justify-between rounded-2xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-3 text-left text-xs font-semibold text-white hover:bg-emerald-500/25"
                >
                  <div>
                    <div>🛡️ Built-in Safe v1.4.1</div>
                    <div className="mt-0.5 text-[10px] font-normal text-emerald-200/80">
                      Canonical Safe + EIP-7702 Bridge • Instant
                    </div>
                  </div>
                  <span className="rounded bg-emerald-400/20 px-1.5 py-0.5 text-[10px] text-emerald-200">
                    Built-in
                  </span>
                </button>

                {coinbaseConn && (
                  <button
                    type="button"
                    onClick={() => handleConnectConnector(coinbaseConn)}
                    className="flex w-full items-center justify-between rounded-2xl border border-blue-400/25 bg-blue-500/15 px-3.5 py-3 text-left text-xs font-semibold text-white hover:bg-blue-500/25"
                  >
                    <div>
                      <div>🔵 Coinbase Wallet / Smart Wallet</div>
                      <div className="mt-0.5 text-[10px] font-normal text-blue-200/80">
                        Passkey ERC-4337 or Coinbase EOA
                      </div>
                    </div>
                    <span className="text-[10px] text-blue-300">All</span>
                  </button>
                )}

                {otherConns.map((conn) => (
                  <button
                    key={conn.uid}
                    type="button"
                    onClick={() => handleConnectConnector(conn)}
                    className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-3.5 py-3 text-left text-xs font-semibold text-slate-100 hover:bg-white/10"
                  >
                    <div className="flex items-center gap-2.5">
                      {conn.icon ? (
                        <img src={conn.icon} alt={conn.name} className="h-5 w-5 rounded" />
                      ) : (
                        <span>🦊</span>
                      )}
                      <div>
                        <div>{conn.name}</div>
                        <div className="mt-0.5 text-[10px] font-normal text-slate-400">
                          Auto-detects EIP-7702 / Safe / EOA
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-400">EIP-6963</span>
                  </button>
                ))}

                {!hasWalletConnect && (
                  <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-[10px] text-slate-400">
                    Add <span className="font-mono text-slate-200">VITE_WALLETCONNECT_PROJECT_ID</span> in Vercel env for mobile/QR WalletConnect.
                  </div>
                )}

                {connectErr && (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200">
                    {connectErr}
                  </div>
                )}
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {activeMode === "wagmi" && chainId !== base.id && (
          <button
            type="button"
            onClick={() => switchChain({ chainId: base.id })}
            className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200"
          >
            Switch to Base
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setDrawerOpen(true);
            refreshBalances();
          }}
          className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10"
        >
          <span className="h-2 w-2 rounded-full bg-[#c8f53b]" />
          <span className="font-mono">
            {activeAddress.slice(0, 6)}...{activeAddress.slice(-4)}
          </span>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-200">
            {safeEth} ETH
          </span>
        </button>
      </div>

      {drawerOpen &&
        companion &&
        createPortal(
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-h-[88vh] w-full max-w-md space-y-3 overflow-y-auto rounded-3xl border border-white/15 bg-[#10141b] p-4 text-left shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div>
                  <div className="text-sm font-bold text-white">Smart Wallet &amp; Bridge</div>
                  <div className="text-[11px] text-emerald-300">{walletLabel}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={refreshBalances}
                    className="rounded-lg border border-white/15 px-2 py-1 text-[11px] text-sky-200 hover:bg-white/10"
                  >
                    ↻ Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-sky-400/20 bg-black/40 p-3 text-[11px]">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Connected Wallet (Base):</span>
                  <span className="font-mono font-bold text-white">{safeEth} ETH</span>
                </div>
                <div className="mt-1 font-mono text-xs text-sky-200 break-all">
                  {activeAddress}
                </div>
                <div className="mt-1.5 text-[10px] text-[#c8f53b]">
                  Mode:{" "}
                  {walletStrategy === "direct-native"
                    ? "Direct 1-Address (No Bridge Needed)"
                    : "EIP-7702 Owner-Bound Bridge (Main Wallet Controls On-Chain)"}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => copyText("smart", activeAddress)}
                    className="rounded-lg bg-sky-500/20 px-2.5 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/30"
                  >
                    {copiedField === "smart" ? "✓ Copied!" : "Copy Address"}
                  </button>
                  <a
                    href={`${POIDH_BASE.explorerUrl}/address/${activeAddress}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-white/15 px-2.5 py-1 text-[10px] text-slate-300 hover:bg-white/10"
                  >
                    BaseScan ↗
                  </a>
                </div>
              </div>

              {builtInSafe && (
                <div className="rounded-2xl border border-white/10 bg-black/40 p-3 text-[11px]">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Safe Signer Gas Key:</span>
                    <span className="font-mono font-semibold text-white">{ownerEth} ETH</span>
                  </div>
                  <div className="mt-1 font-mono text-slate-300 break-all">
                    {builtInSafe.ownerAddress}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText("owner", builtInSafe.ownerAddress)}
                    className="mt-2 rounded-lg border border-white/15 px-2.5 py-1 text-[10px] text-slate-200 hover:bg-white/10"
                  >
                    {copiedField === "owner" ? "✓ Copied!" : "Copy Signer Address"}
                  </button>
                </div>
              )}

              {walletStrategy === "contract-7702-bridge" && (
                <div className="rounded-2xl border border-white/10 bg-black/40 p-3 text-[11px]">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Next Ephemeral 7702 Bridge:</span>
                    <span className="font-mono font-semibold text-white">{compBal} ETH</span>
                  </div>
                  <div className="mt-1 font-mono text-slate-300 break-all">
                    {companion.operatorAddress}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={handleSweep}
                      className="rounded-lg bg-[#c8f53b] px-2.5 py-1 text-[10px] font-bold text-slate-950"
                    >
                      Sweep ETH to Smart Wallet
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="rounded-lg border border-white/15 px-2.5 py-1 text-[10px] text-slate-200 hover:bg-white/10"
                    >
                      {showKey ? "Hide Key" : "Export Key"}
                    </button>
                  </div>
                  {showKey && (
                    <div className="mt-2 rounded bg-black/60 p-2 font-mono text-[10px] text-amber-200 break-all">
                      {companion.privateKey}
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-1.5">
                <input
                  type="password"
                  value={importInput}
                  onChange={(e) => setImportInput(e.target.value)}
                  placeholder="Restore bridge key (0x...)"
                  className="w-full rounded-xl border border-white/10 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white"
                />
                <button
                  type="button"
                  onClick={handleImport}
                  className="shrink-0 rounded-xl bg-slate-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-600"
                >
                  Import
                </button>
              </div>

              {statusMsg && <div className="text-[11px] text-sky-300">{statusMsg}</div>}

              <button
                type="button"
                onClick={() => {
                  setBuiltInSafe(null);
                  disconnect();
                  setDrawerOpen(false);
                }}
                className="w-full rounded-xl border border-rose-400/30 bg-rose-500/10 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                Disconnect Wallet
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
