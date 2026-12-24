import { useCallback, useEffect, useState } from "react";
import { decodeEventLog, formatEther, parseEther, type Hex } from "viem";
import { useAccount, useSendTransaction, useSwitchChain, useWriteContract } from "wagmi";
import { base } from "wagmi/chains";
import ActivityFeedTab from "./components/ActivityFeedTab";
import BountyPreviewCard from "./components/BountyPreviewCard";
import BridgeSettingsTab from "./components/BridgeSettingsTab";
import FrostedDraftInput from "./components/FrostedDraftInput";
import ManageBountiesTab from "./components/ManageBountiesTab";
import {
  DesktopSidebar,
  MobileBottomNav,
  type AppTab,
} from "./components/ResponsiveNav";
import WalletConnectBar, { type ActiveWalletState } from "./components/WalletConnectBar";
import WalletShowcaseCards from "./components/WalletShowcaseCards";
import { sendFromBuiltInSafe } from "./lib/builtInSafe";
import {
  basePublicClient,
  calculateFundingRequiredWei,
  createBountyViaEip7702Bridge,
  isBridgeAccountAlreadyUsed,
  rotateFreshBridgeAccount,
  saveTrackedBounty,
  type TrackedBounty,
} from "./lib/companion";
import { resolvePoidhDraft } from "./lib/draftResolver";
import {
  EXAMPLE_DRAFT_URL,
  POIDH_BASE,
  THIS_BOUNTY_URL,
  type BountyDraft,
} from "./lib/poidh";
import { POIDH_V3_ABI } from "./lib/poidhAbi";

export default function App() {
  const { chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { sendTransactionAsync } = useSendTransaction();
  const { writeContractAsync } = useWriteContract();

  const [tab, setTab] = useState<AppTab>("home");
  const [draftUrl, setDraftUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stepMsg, setStepMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState<BountyDraft | null>(null);
  const [gatewaySource, setGatewaySource] = useState("");
  const [walletState, setWalletState] = useState<ActiveWalletState | null>(null);
  const [createdResult, setCreatedResult] = useState<TrackedBounty | null>(null);

  useEffect(() => {
    const pathMatch = window.location.pathname.match(
      /^\/d\/(bafkrei[a-z0-9]+|Qm[1-9A-HJ-NP-Za-km-z]{44,})/i
    );
    const params = new URLSearchParams(window.location.search);
    const queryDraft = params.get("draft") || params.get("d") || "";
    const target = pathMatch ? `https://poidh.xyz/d/${pathMatch[1]}` : queryDraft;

    const qAmount = params.get("amount");
    const qType = params.get("type");
    const qTitle = params.get("title");
    const qDesc = params.get("desc");

    if (!target) {
      if (qTitle || qDesc || qAmount) {
        setTab("home");
        setGatewaySource("Shareable Prefilled URL");
        setDraft({
          cid: "custom",
          sourceUrl: "https://poidh.xyz",
          title: qTitle || "",
          description: qDesc || "",
          amountEth: qAmount && Number(qAmount) >= 0.001 ? qAmount : "0.001",
          isOpenBounty: qType === "open",
        });
      }
      return;
    }

    setTab("home");
    setDraftUrl(target);
    setLoading(true);
    setError(null);
    resolvePoidhDraft(target)
      .then((res) => {
        const next = { ...res.draft };
        if (qAmount && Number(qAmount) >= 0.001) next.amountEth = qAmount;
        if (qType === "open") next.isOpenBounty = true;
        if (qType === "solo") next.isOpenBounty = false;
        if (qTitle) next.title = qTitle;
        if (qDesc) next.description = qDesc;
        setDraft(next);
        setGatewaySource(res.gatewaySource);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load draft.");
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const handleWalletReady = useCallback((state: ActiveWalletState | null) => {
    setWalletState(state);
  }, []);

  const handleLoadDraft = async (urlToLoad?: string) => {
    const target = (urlToLoad ?? draftUrl).trim();
    if (!target) return;
    setLoading(true);
    setError(null);
    setCreatedResult(null);
    try {
      const res = await resolvePoidhDraft(target);
      setDraft(res.draft);
      setGatewaySource(res.gatewaySource);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load draft.");
    } finally {
      setLoading(false);
    }
  };

  const handleFundAndCreate = async () => {
    if (!draft || !walletState) return;
    setSubmitting(true);
    setError(null);
    setCreatedResult(null);

    try {
      const { address: smartWalletAddress, mode, strategy, builtInSafe } = walletState;

      if (mode === "wagmi" && chainId !== base.id) {
        setStepMsg("Switching wallet network to Base...");
        await switchChainAsync({ chainId: base.id });
      }

      if (strategy === "direct-native") {
        setStepMsg("Confirm bounty creation directly in your Wallet...");
        const createTxHash = await writeContractAsync({
          address: POIDH_BASE.poidhV3,
          abi: POIDH_V3_ABI,
          functionName: draft.isOpenBounty ? "createOpenBounty" : "createSoloBounty",
          args: [draft.title, draft.description],
          value: parseEther(draft.amountEth),
        });

        setStepMsg(`Confirming on Base (Tx: ${createTxHash.slice(0, 10)}...)`);
        const receipt = await basePublicClient.waitForTransactionReceipt({
          hash: createTxHash,
          confirmations: 1,
          pollingInterval: 2_000,
          timeout: 45_000,
        });

        if (receipt.status !== "success") {
          throw new Error(`Bounty transaction reverted on-chain (Tx: ${createTxHash}).`);
        }

        let bountyId = 0n;
        for (const log of receipt.logs) {
          if (log.address.toLowerCase() !== POIDH_BASE.poidhV3.toLowerCase()) continue;
          try {
            const decoded = decodeEventLog({
              abi: POIDH_V3_ABI,
              data: log.data,
              topics: log.topics,
            });
            if (decoded.eventName === "BountyCreated") {
              bountyId = decoded.args.bountyId;
              break;
            }
          } catch {}
        }

        const frontendId = String(bountyId + BigInt(POIDH_BASE.frontendOffset));
        const tracked: TrackedBounty = {
          bountyId: bountyId.toString(),
          frontendId,
          issuerAddress: smartWalletAddress,
          title: draft.title,
          amountEth: draft.amountEth,
          isOpenBounty: draft.isOpenBounty,
          used7702Bridge: false,
          fundTxHash: createTxHash,
          createTxHash,
          createdAt: Date.now(),
        };
        saveTrackedBounty(smartWalletAddress, tracked);
        setCreatedResult(tracked);
        setStepMsg(null);
        return;
      }

      let bridge = walletState.companion;
      const alreadyUsed = await isBridgeAccountAlreadyUsed(bridge.operatorAddress);
      if (alreadyUsed) {
        bridge = rotateFreshBridgeAccount(smartWalletAddress);
      }

      setStepMsg("Checking EIP-7702 Bridge balance on Base...");
      const { requiredTopUpWei } = await calculateFundingRequiredWei(
        bridge.operatorAddress,
        draft.amountEth
      );

      let fundTxHash: Hex = "0x0000000000000000000000000000000000000000000000000000000000000000";
      if (requiredTopUpWei > 0n) {
        const ethDisplay = Number(formatEther(requiredTopUpWei)).toFixed(5);
        if (mode === "built-in-safe" && builtInSafe) {
          setStepMsg(`1/2 Executing Safe v1.4.1: funding ${ethDisplay} ETH to 7702 bridge...`);
          fundTxHash = await sendFromBuiltInSafe({
            safe: builtInSafe,
            to: bridge.operatorAddress,
            value: requiredTopUpWei,
          });
        } else {
          setStepMsg(`1/2 Confirm in Smart Wallet: fund ${ethDisplay} ETH...`);
          fundTxHash = await sendTransactionAsync({
            to: bridge.operatorAddress,
            value: requiredTopUpWei,
          });
          setStepMsg(`1/2 Confirming on Base (Tx: ${fundTxHash.slice(0, 10)}...)`);
          await basePublicClient.waitForTransactionReceipt({
            hash: fundTxHash,
            confirmations: 1,
            pollingInterval: 2_000,
            timeout: 45_000,
          });
        }
      } else {
        setStepMsg("Bridge balance ready, executing EIP-7702 creation...");
      }

      const { txHash: createTxHash, bountyId, used7702 } = await createBountyViaEip7702Bridge({
        privateKey: bridge.privateKey,
        smartWalletOwner: smartWalletAddress,
        title: draft.title,
        description: draft.description,
        amountEth: draft.amountEth,
        isOpenBounty: draft.isOpenBounty,
        onStatus: setStepMsg,
      });

      const frontendId = String(bountyId + BigInt(POIDH_BASE.frontendOffset));
      const tracked: TrackedBounty = {
        bountyId: bountyId.toString(),
        frontendId,
        issuerAddress: bridge.operatorAddress,
        title: draft.title,
        amountEth: draft.amountEth,
        isOpenBounty: draft.isOpenBounty,
        used7702Bridge: used7702,
        fundTxHash,
        createTxHash,
        createdAt: Date.now(),
      };
      saveTrackedBounty(smartWalletAddress, tracked);
      setCreatedResult(tracked);
      setStepMsg(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transaction failed or cancelled.");
      setStepMsg(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl gap-5 px-4 pb-24 pt-4 md:py-6">
      <DesktopSidebar activeTab={tab} onChange={setTab} walletState={walletState} />

      <div className="flex min-w-0 flex-1 flex-col justify-between space-y-5">
        <div className="space-y-5">
          <header className="relative z-30 flex items-center justify-between gap-3 rounded-3xl border border-white/10 bg-[#10141b]/90 px-4 py-3 backdrop-blur">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#c8f53b]/40 bg-[#c8f53b]/15 text-base">
                ❄️
              </div>
              <div>
                <div className="text-[11px] text-slate-400">
                  {walletState ? walletState.label : "Welcome to"}
                </div>
                <div className="text-sm font-bold text-white">poidh.frost</div>
              </div>
            </div>

            <WalletConnectBar onWalletReady={handleWalletReady} />
          </header>

          {tab === "home" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className={`space-y-5 lg:col-span-5 ${draft || loading ? "order-2 lg:order-1" : ""}`}>
                <WalletShowcaseCards
                  walletState={walletState}
                  onOpenManage={() => setTab("manage")}
                />
              </div>

              <main
                className={`space-y-4 rounded-3xl border border-white/10 bg-[#10141b]/90 p-5 backdrop-blur lg:col-span-7 ${
                  draft || loading ? "order-1 lg:order-2" : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h1 className="text-lg font-bold text-white sm:text-xl">
                      Fund Bounty from Draft
                    </h1>
                    <p className="mt-1 text-xs text-slate-400">
                      Paste a poidh draft URL, fund from any smart wallet, and receive the
                      winning NFT directly in your smart account.
                    </p>
                  </div>
                  {walletState && (
                    <span className="rounded-full border border-sky-400/25 bg-sky-500/10 px-2.5 py-1 text-[10px] font-semibold text-sky-200">
                      {walletState.strategy === "direct-native"
                        ? "⚡ Direct Mode"
                        : "🛡️ EIP-7702 Bridge"}
                    </span>
                  )}
                </div>

                <FrostedDraftInput
                  value={draftUrl}
                  onChange={setDraftUrl}
                  onSubmit={() => handleLoadDraft()}
                  loading={loading}
                />

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftUrl(EXAMPLE_DRAFT_URL);
                      handleLoadDraft(EXAMPLE_DRAFT_URL);
                    }}
                    className="rounded-full border border-[#c8f53b]/35 bg-[#c8f53b]/10 px-3 py-1 text-[11px] font-semibold text-[#d9f99d] hover:bg-[#c8f53b]/20"
                  >
                    Try Example Draft ↗
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setCreatedResult(null);
                      setGatewaySource("Custom User Input");
                      setDraft({
                        cid: "custom",
                        sourceUrl: "https://poidh.xyz",
                        title: "",
                        description: "",
                        amountEth: "0.001",
                        isOpenBounty: false,
                      });
                    }}
                    className="rounded-full border border-sky-400/35 bg-sky-500/10 px-3 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20"
                  >
                    + Custom Blank Bounty
                  </button>
                  <a
                    href="https://poidh.xyz/ideas"
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                  >
                    poidh.xyz/ideas ↗
                  </a>
                </div>

                {error && (
                  <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                    {error}
                  </div>
                )}

                {stepMsg && (
                  <div className="rounded-2xl border border-blue-400/30 bg-blue-500/15 px-3.5 py-2.5 text-xs text-blue-100">
                    ⏳ {stepMsg}
                  </div>
                )}

                {createdResult && (
                  <div className="space-y-2 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 text-xs text-emerald-100">
                    <div className="text-sm font-bold text-emerald-300">
                      🎉 Bounty Created on Base!
                    </div>
                    <div>
                      On-chain <b>#{createdResult.bountyId}</b> • poidh.xyz{" "}
                      <b>#{createdResult.frontendId}</b> •{" "}
                      {createdResult.used7702Bridge
                        ? "Bound to your Smart Wallet via EIP-7702"
                        : "Direct Wallet Issuer"}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setTab("manage")}
                        className="rounded-full bg-[#c8f53b] px-3.5 py-1.5 font-bold text-slate-950"
                      >
                        Manage Bounty →
                      </button>
                      <a
                        href={`https://poidh.xyz/base/bounty/${createdResult.frontendId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-full bg-emerald-600 px-3.5 py-1.5 font-semibold text-white"
                      >
                        poidh.xyz ↗
                      </a>
                      <a
                        href={`${POIDH_BASE.explorerUrl}/tx/${createdResult.createTxHash}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-full border border-emerald-300/30 px-3 py-1.5 font-mono text-emerald-200"
                      >
                        BaseScan ↗
                      </a>
                    </div>
                  </div>
                )}

                {draft && (
                  <BountyPreviewCard
                    draft={draft}
                    gatewaySource={gatewaySource}
                    onUpdateDraft={setDraft}
                    onFundClick={handleFundAndCreate}
                    isSubmitting={submitting}
                    canFund={!!walletState}
                  />
                )}
              </main>
            </div>
          )}

          {tab === "manage" && <ManageBountiesTab walletState={walletState} />}

          {tab === "activity" && (
            <ActivityFeedTab
              walletState={walletState}
              onGoCreate={() => setTab("home")}
            />
          )}

          {tab === "settings" && <BridgeSettingsTab walletState={walletState} />}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-[11px] text-slate-400">
          <span>
            Built for the{" "}
            <a
              href={THIS_BOUNTY_URL}
              target="_blank"
              rel="noreferrer"
              className="text-[#c8f53b] underline decoration-[#c8f53b]/40"
            >
              poidh Smart Wallet Bounty (#1608)
            </a>
          </span>
          <span className="font-mono">Base • EIP-7702 • Non-Custodial</span>
        </footer>
      </div>

      <MobileBottomNav activeTab={tab} onChange={setTab} />
    </div>
  );
}
