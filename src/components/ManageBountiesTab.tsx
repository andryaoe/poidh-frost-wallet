import { useCallback, useEffect, useState } from "react";
import { privateKeyToAccount } from "viem/accounts";
import { useSignTypedData } from "wagmi";
import { base } from "wagmi/chains";
import type { ActiveWalletState } from "./WalletConnectBar";
import {
  cancelBountyAndRefundToSmartWallet,
  confirmWinnerAndDeliverNft,
  deliverPendingNftToSmartWallet,
  fetchManagedBounties,
  fetchSingleBounty,
  resolveOpenVoteAndDeliverNft,
  withdrawPendingToSmartWallet,
  type OnChainBounty,
  type OnChainClaim,
} from "../lib/bountyManager";
import { POIDH_BASE } from "../lib/poidh";

interface ManageBountiesTabProps {
  walletState: ActiveWalletState | null;
}

export default function ManageBountiesTab({ walletState }: ManageBountiesTabProps) {
  const { signTypedDataAsync } = useSignTypedData();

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
  }, [walletState]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const authorizeWithSmartWallet = async (bountyId: string, claimId: string) => {
    if (!walletState) return;
    const domain = {
      name: "poidh.frost",
      version: "1",
      chainId: base.id,
      verifyingContract: POIDH_BASE.poidhV3,
    } as const;
    const types = {
      ConfirmWinner: [
        { name: "bountyId", type: "uint256" },
        { name: "claimId", type: "uint256" },
        { name: "nftRecipient", type: "address" },
      ],
    } as const;
    const message = {
      bountyId: BigInt(bountyId),
      claimId: BigInt(claimId),
      nftRecipient: walletState.address,
    };

    if (walletState.mode === "built-in-safe" && walletState.builtInSafe) {
      const ownerAcc = privateKeyToAccount(walletState.builtInSafe.ownerPrivateKey);
      await ownerAcc.signTypedData({
        domain,
        types,
        primaryType: "ConfirmWinner",
        message,
      });
      return;
    }

    await signTypedDataAsync({
      domain,
      types,
      primaryType: "ConfirmWinner",
      message,
    });
  };

  const handleConfirmWinner = async (bounty: OnChainBounty, claim: OnChainClaim) => {
    if (!walletState) return;
    setErrorMsg(null);
    setLastTxs([]);
    try {
      setActionMsg("1/3 Requesting EIP-712 authorization from Smart Wallet...");
      await authorizeWithSmartWallet(bounty.id, claim.id);

      setActionMsg("2/3 Confirming winner on PoidhV3 & delivering NFT...");
      const res = await confirmWinnerAndDeliverNft({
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

      setActionMsg(
        res.mode === "accepted"
          ? "✅ Winner confirmed & PoidhClaimNFT delivered to Smart Wallet!"
          : "🗳️ Claim submitted for Open Bounty voting!"
      );
      await loadData();
    } catch (err) {
      setActionMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to confirm winner.");
    }
  };

  const handleDeliverPendingNft = async (claimId: string) => {
    if (!walletState) return;
    setErrorMsg(null);
    try {
      setActionMsg(`Delivering PoidhClaimNFT #${claimId} to Smart Wallet...`);
      const hash = await deliverPendingNftToSmartWallet({
        privateKey: walletState.companion.privateKey,
        smartWallet: walletState.address,
        claimId: BigInt(claimId),
      });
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
      setActionMsg("Resolving Open Bounty vote & delivering NFT...");
      const res = await resolveOpenVoteAndDeliverNft({
        privateKey: walletState.companion.privateKey,
        smartWallet: walletState.address,
        bountyId: BigInt(bounty.id),
        claimId: BigInt(bounty.acceptedClaimId || "0"),
      });
      const txs = [{ label: "Resolve Vote Tx", hash: res.resolveTxHash }];
      if (res.nftTransferTxHash) {
        txs.push({ label: "NFT -> Smart Wallet Tx", hash: res.nftTransferTxHash });
      }
      setLastTxs(txs);
      setActionMsg("✅ Vote resolved!");
      await loadData();
    } catch (err) {
      setActionMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Voting window still active or failed.");
    }
  };

  const handleCancelAndRefund = async (bounty: OnChainBounty) => {
    if (!walletState) return;
    setErrorMsg(null);
    try {
      setActionMsg("Cancelling bounty & withdrawing ETH to Smart Wallet...");
      const res = await cancelBountyAndRefundToSmartWallet({
        privateKey: walletState.companion.privateKey,
        smartWallet: walletState.address,
        bountyId: BigInt(bounty.id),
        isOpenBounty: false,
      });
      setLastTxs([
        { label: "Cancel Bounty Tx", hash: res.cancelTxHash },
        { label: "WithdrawTo Smart Wallet Tx", hash: res.withdrawTxHash },
      ]);
      setActionMsg("✅ Bounty cancelled & funds refunded to Smart Wallet!");
      await loadData();
    } catch (err) {
      setActionMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to cancel bounty.");
    }
  };

  const handleWithdrawPending = async () => {
    if (!walletState) return;
    try {
      setActionMsg("Withdrawing pending balance to Smart Wallet...");
      const hash = await withdrawPendingToSmartWallet({
        privateKey: walletState.companion.privateKey,
        smartWallet: walletState.address,
      });
      setLastTxs([{ label: "WithdrawTo Smart Wallet Tx", hash }]);
      setActionMsg("✅ Pending funds withdrawn to Smart Wallet!");
      await loadData();
    } catch (err) {
      setActionMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Withdraw failed.");
    }
  };

  const handleLookup = async () => {
    const raw = lookupId.trim();
    if (!raw) return;
    setErrorMsg(null);
    const num = BigInt(raw.replace(/[^0-9]/g, "") || "0");
    let found = await fetchSingleBounty(num);
    if (!found && num > BigInt(POIDH_BASE.frontendOffset)) {
      found = await fetchSingleBounty(num - BigInt(POIDH_BASE.frontendOffset));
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
          Connect your Smart Wallet to manage bounties, review submitted claims, and
          receive <b>PoidhClaimNFT</b> rewards directly in your smart account.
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
            Confirming a winner automatically delivers the <b>PoidhClaimNFT</b> to{" "}
            <span className="font-mono text-[#c8f53b]">
              {walletState.address.slice(0, 6)}...{walletState.address.slice(-4)}
            </span>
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
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs">
          <span className="text-amber-100">
            Pending refund balance in PoidhV3: <b>{pendingEth} ETH</b>
          </span>
          <button
            type="button"
            onClick={handleWithdrawPending}
            className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-amber-400"
          >
            Withdraw to Smart Wallet
          </button>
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
          No bounties created from this Smart Wallet yet. Create one in the{" "}
          <b>Wallet</b> tab!
        </div>
      ) : (
        <div className="space-y-4">
          {displayedList.map((b) => {
            const isOwnedBridge =
              b.issuer.toLowerCase() === walletState.companion.operatorAddress.toLowerCase();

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

                {isOwnedBridge && b.status === "active" && !b.hasExternalContributor && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleCancelAndRefund(b)}
                      className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/20"
                    >
                      Cancel &amp; Refund to Smart Wallet
                    </button>
                    {b.hasExternalContributor && (
                      <button
                        type="button"
                        onClick={() => handleResolveVote(b)}
                        className="rounded-lg border border-sky-400/30 bg-sky-500/15 px-3 py-1.5 text-[11px] font-semibold text-sky-200"
                      >
                        Resolve Open Vote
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
                      const nftInCompanion =
                        c.nftOwner?.toLowerCase() ===
                        walletState.companion.operatorAddress.toLowerCase();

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

                              {isOwnedBridge && b.status === "active" && (
                                <button
                                  type="button"
                                  onClick={() => handleConfirmWinner(b, c)}
                                  className="rounded-lg bg-[#c8f53b] px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:brightness-105"
                                >
                                  Confirm Winner &amp; Deliver NFT
                                </button>
                              )}

                              {isOwnedBridge && nftInCompanion && (
                                <button
                                  type="button"
                                  onClick={() => handleDeliverPendingNft(c.id)}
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
