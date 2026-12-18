import { useCallback, useEffect, useState } from "react";
import { encodeFunctionData, type Address, type Hex } from "viem";
import { useWriteContract } from "wagmi";
import type { ActiveWalletState } from "./WalletConnectBar";
import { sendFromBuiltInSafe } from "../lib/builtInSafe";
import {
  deliverPendingNftViaCompanion,
  fetchManagedBounties,
  fetchSingleBounty,
  legacyCancelAndRefund,
  legacyConfirmWinnerAndDeliverNft,
  type OnChainBounty,
  type OnChainClaim,
} from "../lib/bountyManager";
import {
  basePublicClient,
  getTrackedBounties,
  upgradeLegacyOperatorTo7702,
} from "../lib/companion";
import { POIDH_BASE } from "../lib/poidh";
import { DELEGATE_7702_ABI, POIDH_V3_ABI } from "../lib/poidhAbi";

interface ManageBountiesTabProps {
  walletState: ActiveWalletState | null;
}

export default function ManageBountiesTab({ walletState }: ManageBountiesTabProps) {
  const { writeContractAsync } = useWriteContract();

  const [bounties, setBounties] = useState<OnChainBounty[]>([]);
  const [pendingEth, setPendingEth] = useState("0");
  const [loading, setLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTxs, setLastTxs] = useState<{ label: string; hash: string }[]>([]);
  const [lookupId, setLookupId] = useState("");
  const [lookupResult, setLookupResult] = useState<OnChainBounty | null>(null);

  const loadData = useCallback(async () => {
    if (!walletState) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchManagedBounties(
        walletState.address,
        walletState.companion.operatorAddress
      );
      setBounties(res.bounties);
      setPendingEth(res.pendingWithdrawalEth);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load on-chain bounties.");
    } finally {
      setLoading(false);
    }
  }, [walletState?.address, walletState?.companion.operatorAddress]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Helper mengirim transaksi langsung dari Smart Wallet utama (Built-in Safe atau Wagmi)
  const executeFromSmartWallet = async (params: {
    to: Address;
    abi: typeof DELEGATE_7702_ABI | typeof POIDH_V3_ABI;
    functionName: string;
    args: readonly unknown[];
  }): Promise<Hex> => {
    if (!walletState) throw new Error("Wallet not connected.");
    if (walletState.mode === "built-in-safe" && walletState.builtInSafe) {
      const data = encodeFunctionData({
        abi: params.abi as readonly unknown[],
        functionName: params.functionName,
        args: params.args as unknown[],
      });
      return sendFromBuiltInSafe({
        safe: walletState.builtInSafe,
        to: params.to,
        value: 0n,
        data,
      });
    }

    const txHash = await writeContractAsync({
      address: params.to,
      abi: params.abi as readonly unknown[],
      functionName: params.functionName,
      args: params.args as unknown[],
    });
    await basePublicClient.waitForTransactionReceipt({
      hash: txHash,
      confirmations: 1,
      pollingInterval: 2_000,
    });
    return txHash;
  };

  const handleConfirmWinner = async (bounty: OnChainBounty, claim: OnChainClaim) => {
    if (!walletState) return;
    setErrorMsg(null);
    setLastTxs([]);
    try {
      // 1. DIRECT OWNER (EIP-7702 Smart Account / EOA)
      if (bounty.controlMode === "direct-owner") {
        setActionMsg("Confirming winner directly from your Wallet on PoidhV3...");
        const fn = bounty.hasExternalContributor ? "submitClaimForVote" : "acceptClaim";
        const txHash = await executeFromSmartWallet({
          to: POIDH_BASE.poidhV3,
          abi: POIDH_V3_ABI,
          functionName: fn,
          args: [BigInt(bounty.id), BigInt(claim.id)],
        });
        setLastTxs([{ label: "Direct Smart Wallet Tx", hash: txHash }]);
        setActionMsg(
          bounty.hasExternalContributor
            ? "🗳️ Claim submitted for Open Bounty vote!"
            : "✅ Winner confirmed & PoidhClaimNFT minted directly to your Wallet!"
        );
        await loadData();
        return;
      }

      // 2. 7702-DELEGATED OWNER (Safe / Coinbase Smart Wallet memanggil langsung proxy 7702)
      if (bounty.controlMode === "7702-delegated-owner") {
        setActionMsg("Confirming winner directly from your Smart Wallet (1 atomic tx)...");
        const fn = bounty.hasExternalContributor
          ? "submitClaimForVote"
          : "acceptClaimAndDeliverNFT";
        const txHash = await executeFromSmartWallet({
          to: bounty.issuer,
          abi: DELEGATE_7702_ABI,
          functionName: fn,
          args: [BigInt(bounty.id), BigInt(claim.id)],
        });
        setLastTxs([{ label: "Smart Wallet Atomic Tx", hash: txHash }]);
        setActionMsg(
          bounty.hasExternalContributor
            ? "🗳️ Claim submitted for Open Bounty vote!"
            : "✅ Confirmed by Smart Wallet & PoidhClaimNFT delivered atomically to your Smart Wallet!"
        );
        await loadData();
        return;
      }

      // 3. LEGACY COMPANION FALLBACK
      setActionMsg("Confirming winner via legacy companion & delivering NFT...");
      const res = await legacyConfirmWinnerAndDeliverNft({
        privateKey: walletState.companion.privateKey,
        smartWallet: walletState.address,
        bountyId: BigInt(bounty.id),
        claimId: BigInt(claim.id),
        hasExternalContributor: bounty.hasExternalContributor,
      });
      const txs = [{ label: "PoidhV3 Confirm Tx", hash: res.acceptTxHash }];
      if (res.nftTransferTxHash) {
        txs.push({ label: "NFT -> Smart Wallet Tx", hash: res.nftTransferTxHash });
      }
      setLastTxs(txs);
      setActionMsg("✅ Winner confirmed & PoidhClaimNFT delivered to Smart Wallet!");
      await loadData();
    } catch (err) {
      setActionMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to confirm winner.");
    }
  };

  const handleDeliverPendingNft = async (bounty: OnChainBounty, claimId: string) => {
    if (!walletState) return;
    setErrorMsg(null);
    try {
      setActionMsg(`Delivering PoidhClaimNFT #${claimId} to Smart Wallet...`);
      let hash: Hex;
      if (bounty.controlMode === "7702-delegated-owner") {
        hash = await executeFromSmartWallet({
          to: bounty.issuer,
          abi: DELEGATE_7702_ABI,
          functionName: "deliverNFT",
          args: [BigInt(claimId)],
        });
      } else {
        hash = await deliverPendingNftViaCompanion({
          privateKey: walletState.companion.privateKey,
          smartWallet: walletState.address,
          claimId: BigInt(claimId),
        });
      }
      setLastTxs([{ label: "NFT -> Smart Wallet Tx", hash }]);
      setActionMsg(`✅ PoidhClaimNFT #${claimId} delivered to Smart Wallet!`);
      await loadData();
    } catch (err) {
      setActionMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to deliver NFT.");
    }
  };

  const handleResolveVote = async (bounty: OnChainBounty) => {
    if (!walletState) return;
    setErrorMsg(null);
    try {
      setActionMsg("Resolving Open Bounty vote from Smart Wallet...");
      if (bounty.controlMode === "direct-owner") {
        const hash = await executeFromSmartWallet({
          to: POIDH_BASE.poidhV3,
          abi: POIDH_V3_ABI,
          functionName: "resolveVote",
          args: [BigInt(bounty.id)],
        });
        setLastTxs([{ label: "Resolve Vote Tx", hash }]);
      } else if (bounty.controlMode === "7702-delegated-owner") {
        const hash = await executeFromSmartWallet({
          to: bounty.issuer,
          abi: DELEGATE_7702_ABI,
          functionName: "resolveVoteAndDeliverNFT",
          args: [BigInt(bounty.id)],
        });
        setLastTxs([{ label: "Resolve & Deliver NFT Tx", hash }]);
      }
      setActionMsg("✅ Open vote resolved!");
      await loadData();
    } catch (err) {
      setActionMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Voting window still active or failed.");
    }
  };

  const handleCancelAndRefund = async (bounty: OnChainBounty) => {
    if (!walletState) return;
    setErrorMsg(null);
    const tracked = getTrackedBounties(walletState.address).find(
      (t) => t.bountyId === bounty.id
    );
    const isOpen = tracked?.isOpenBounty ?? false;

    try {
      if (bounty.controlMode === "direct-owner") {
        setActionMsg("Cancelling bounty directly from your Wallet...");
        const cancelTx = await executeFromSmartWallet({
          to: POIDH_BASE.poidhV3,
          abi: POIDH_V3_ABI,
          functionName: isOpen ? "cancelOpenBounty" : "cancelSoloBounty",
          args: [BigInt(bounty.id)],
        });
        setActionMsg("Withdrawing refunded ETH to your Wallet...");
        const withdrawTx = await executeFromSmartWallet({
          to: POIDH_BASE.poidhV3,
          abi: POIDH_V3_ABI,
          functionName: "withdrawTo",
          args: [walletState.address],
        });
        setLastTxs([
          { label: "Cancel Tx", hash: cancelTx },
          { label: "WithdrawTo Tx", hash: withdrawTx },
        ]);
      } else if (bounty.controlMode === "7702-delegated-owner") {
        setActionMsg("Cancelling & refunding directly from Smart Wallet (1 atomic tx)...");
        const txHash = await executeFromSmartWallet({
          to: bounty.issuer,
          abi: DELEGATE_7702_ABI,
          functionName: "cancelAndWithdrawToOwner",
          args: [BigInt(bounty.id), isOpen],
        });
        setLastTxs([{ label: "Cancel & Refund Tx", hash: txHash }]);
      } else {
        setActionMsg("Cancelling bounty & withdrawing ETH to Smart Wallet...");
        const res = await legacyCancelAndRefund({
          privateKey: walletState.companion.privateKey,
          smartWallet: walletState.address,
          bountyId: BigInt(bounty.id),
          isOpenBounty: isOpen,
        });
        setLastTxs([
          { label: "Cancel Tx", hash: res.cancelTxHash },
          { label: "WithdrawTo Tx", hash: res.withdrawTxHash },
        ]);
      }
      setActionMsg("✅ Bounty cancelled & funds returned to Smart Wallet!");
      await loadData();
    } catch (err) {
      setActionMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to cancel bounty.");
    }
  };

  const handleUpgradeLegacyTo7702 = async () => {
    if (!walletState) return;
    setErrorMsg(null);
    try {
      setActionMsg("Upgrading legacy issuer to EIP-7702 Smart Wallet ownership...");
      const hash = await upgradeLegacyOperatorTo7702(
        walletState.companion.privateKey,
        walletState.address
      );
      setLastTxs([{ label: "EIP-7702 Upgrade Tx", hash }]);
      setActionMsg("✅ Upgraded! Your Smart Wallet now controls this bounty on-chain.");
      await loadData();
    } catch (err) {
      setActionMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "EIP-7702 upgrade failed.");
    }
  };

  const handleLookup = async () => {
    const raw = lookupId.trim();
    if (!raw || !walletState) return;
    setErrorMsg(null);
    const num = BigInt(raw.replace(/[^0-9]/g, "") || "0");
    let found = await fetchSingleBounty(
      num,
      walletState.address,
      walletState.companion.operatorAddress
    );
    if (!found && num > BigInt(POIDH_BASE.frontendOffset)) {
      found = await fetchSingleBounty(
        num - BigInt(POIDH_BASE.frontendOffset),
        walletState.address,
        walletState.companion.operatorAddress
      );
    }
    if (!found) {
      setLookupResult(null);
      setErrorMsg(`Bounty #${raw} was not found on PoidhV3 Base.`);
      return;
    }
    setLookupResult(found);
  };

  if (!walletState) {
    return (
      <main className="rounded-3xl border border-white/10 bg-[#10141b]/90 p-6 text-center backdrop-blur">
        <h2 className="text-lg font-bold text-white">Connect Smart Wallet First</h2>
        <p className="mt-2 text-xs text-slate-300">
          Connect your Smart Wallet to manage bounties directly on-chain and receive{" "}
          <b>PoidhClaimNFT</b> rewards in your smart account.
        </p>
      </main>
    );
  }

  const displayedList = lookupResult
    ? [lookupResult, ...bounties.filter((b) => b.id !== lookupResult.id)]
    : bounties;

  return (
    <main className="space-y-4 rounded-3xl border border-white/10 bg-[#10141b]/90 p-5 text-left backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Manage Bounties &amp; Claims</h2>
          <p className="text-xs text-slate-300">
            Smart Wallet{" "}
            <span className="font-mono text-[#c8f53b]">
              {walletState.address.slice(0, 6)}...{walletState.address.slice(-4)}
            </span>{" "}
            controls governance &amp; receives winning <b>PoidhClaimNFT</b>s.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-white/10"
        >
          {loading ? "Refreshing..." : "↻ Refresh On-Chain"}
        </button>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={lookupId}
          onChange={(e) => setLookupId(e.target.value)}
          placeholder="Inspect Bounty ID (on-chain or poidh.xyz ID)"
          className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-[#c8f53b] focus:outline-none"
        />
        <button
          type="button"
          onClick={handleLookup}
          className="shrink-0 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700"
        >
          Inspect
        </button>
      </div>

      {Number(pendingEth) > 0 && (
        <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-100">
          Pending refund balance detected on PoidhV3: <b>{pendingEth} ETH</b>
        </div>
      )}

      {actionMsg && (
        <div className="rounded-xl border border-blue-400/30 bg-blue-500/15 px-3.5 py-2.5 text-xs text-blue-100">
          {actionMsg}
        </div>
      )}

      {lastTxs.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {lastTxs.map((tx) => (
            <a
              key={tx.hash}
              href={`${POIDH_BASE.explorerUrl}/tx/${tx.hash}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] text-emerald-200 hover:bg-emerald-500/20"
            >
              {tx.label} ↗
            </a>
          ))}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {displayedList.length === 0 && !loading ? (
        <div className="rounded-2xl border border-white/10 bg-black/30 p-6 text-center text-xs text-slate-400">
          No bounties found for this Smart Wallet yet. Create one in the <b>Wallet</b> tab!
        </div>
      ) : (
        <div className="space-y-4">
          {displayedList.map((b) => {
            const canControl = b.controlMode !== "none";

            return (
              <div
                key={b.id}
                className="space-y-3 rounded-2xl border border-white/15 bg-black/40 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-sky-300">
                        On-chain #{b.id} • poidh #{b.frontendId}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          b.status === "active"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : b.status === "completed"
                            ? "bg-blue-500/15 text-blue-300"
                            : "bg-slate-700 text-slate-300"
                        }`}
                      >
                        {b.status}
                      </span>
                      {b.controlMode === "direct-owner" && (
                        <span className="rounded-full bg-[#c8f53b]/20 px-2 py-0.5 text-[10px] font-semibold text-[#d9f99d]">
                          ⚡ Direct Wallet Owner
                        </span>
                      )}
                      {b.controlMode === "7702-delegated-owner" && (
                        <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                          ⚡ 7702 Smart-Wallet Bound
                        </span>
                      )}
                      {b.controlMode === "legacy-companion" && (
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                          Legacy EOA Issuer
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-white">{b.name}</h3>
                  </div>

                  <div className="text-right">
                    <div className="font-mono text-sm font-bold text-white">
                      {b.amountEth} ETH
                    </div>
                    <a
                      href={`https://poidh.xyz/base/bounty/${b.frontendId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-[#c8f53b] hover:underline"
                    >
                      View on poidh.xyz ↗
                    </a>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-slate-300">{b.description}</p>

                {canControl && (
                  <div className="flex flex-wrap gap-2">
                    {b.status === "active" && !b.hasExternalContributor && (
                      <button
                        type="button"
                        onClick={() => handleCancelAndRefund(b)}
                        className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/20"
                      >
                        Cancel &amp; Refund to Smart Wallet
                      </button>
                    )}
                    {b.status === "active" && b.hasExternalContributor && (
                      <button
                        type="button"
                        onClick={() => handleResolveVote(b)}
                        className="rounded-lg border border-sky-400/30 bg-sky-500/15 px-3 py-1.5 text-[11px] font-semibold text-sky-200"
                      >
                        Resolve Open Vote
                      </button>
                    )}
                    {b.controlMode === "legacy-companion" && (
                      <button
                        type="button"
                        onClick={handleUpgradeLegacyTo7702}
                        className="rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                      >
                        ⚡ Upgrade to EIP-7702 Smart Wallet Control
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-2 border-t border-white/10 pt-3">
                  <div className="text-xs font-semibold text-slate-300">
                    Submitted Claims ({b.claims.length})
                  </div>

                  {b.claims.length === 0 ? (
                    <div className="text-[11px] text-slate-400">
                      No claims submitted for this bounty yet.
                    </div>
                  ) : (
                    b.claims.map((c) => {
                      const nftInSmartWallet =
                        c.nftOwner?.toLowerCase() === walletState.address.toLowerCase();
                      const nftInIssuer =
                        c.nftOwner?.toLowerCase() === b.issuer.toLowerCase() &&
                        b.issuer.toLowerCase() !== walletState.address.toLowerCase();

                      return (
                        <div
                          key={c.id}
                          className="flex flex-col gap-3 rounded-xl border border-white/10 bg-slate-900/75 p-3 sm:flex-row"
                        >
                          {c.imageUrl && (
                            <img
                              src={c.imageUrl}
                              alt={c.name}
                              className="h-24 w-full rounded-lg object-cover sm:w-24"
                            />
                          )}

                          <div className="flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-white">
                                Claim #{c.id}: {c.name}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400">
                                by {c.issuer.slice(0, 6)}...{c.issuer.slice(-4)}
                              </span>
                            </div>

                            <p className="text-[11px] text-slate-300">{c.description}</p>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {nftInSmartWallet && (
                                <a
                                  href={`${POIDH_BASE.explorerUrl}/nft/${POIDH_BASE.claimNft}/${c.id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200"
                                >
                                  ✅ NFT Delivered to Smart Wallet ↗
                                </a>
                              )}

                              {canControl && b.status === "active" && (
                                <button
                                  type="button"
                                  onClick={() => handleConfirmWinner(b, c)}
                                  className="rounded-lg bg-[#c8f53b] px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:brightness-105"
                                >
                                  {b.controlMode === "legacy-companion"
                                    ? "Confirm Winner & Deliver NFT"
                                    : "Confirm Winner & Deliver NFT (Atomic)"}
                                </button>
                              )}

                              {canControl && nftInIssuer && (
                                <button
                                  type="button"
                                  onClick={() => handleDeliverPendingNft(b, c.id)}
                                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-500"
                                >
                                  Deliver NFT to Smart Wallet
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
