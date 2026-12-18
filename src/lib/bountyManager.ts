import { formatEther, zeroAddress, type Address, type Hex } from "viem";
import {
  basePublicClient,
  getCompanionWalletClient,
  getKnownOperators,
  getTrackedBounties,
} from "./companion";
import { POIDH_BASE } from "./poidh";
import { DELEGATE_7702_ABI, POIDH_NFT_ABI, POIDH_V3_ABI } from "./poidhAbi";

export type BountyControlMode =
  | "direct-owner"
  | "7702-delegated-owner"
  | "legacy-companion"
  | "none";

export interface OnChainClaim {
  id: string;
  issuer: Address;
  name: string;
  description: string;
  createdAt: number;
  accepted: boolean;
  nftOwner: Address | null;
  imageUrl: string | null;
}

export interface OnChainBounty {
  id: string;
  frontendId: string;
  issuer: Address;
  name: string;
  description: string;
  amountEth: string;
  claimer: Address;
  acceptedClaimId: string;
  createdAt: number;
  status: "active" | "cancelled" | "completed";
  hasExternalContributor: boolean;
  controlMode: BountyControlMode;
  claims: OnChainClaim[];
}

export function resolveIpfsUrl(uri: string): string {
  if (!uri) return "";
  if (uri.startsWith("ipfs://")) {
    return `https://beige-impossible-dragon-883.mypinata.cloud/ipfs/${uri.slice(7)}`;
  }
  return uri;
}

async function fetchClaimImage(claimId: bigint): Promise<string | null> {
  try {
    const uri = await basePublicClient.readContract({
      address: POIDH_BASE.claimNft,
      abi: POIDH_NFT_ABI,
      functionName: "tokenURI",
      args: [claimId],
    });
    if (!uri) return null;

    if (uri.startsWith("data:application/json;base64,")) {
      const json = JSON.parse(atob(uri.split(",")[1])) as { image?: string };
      return json.image ? resolveIpfsUrl(json.image) : null;
    }

    const metaUrl = resolveIpfsUrl(uri);
    const res = await fetch(metaUrl, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (contentType.startsWith("image/")) return metaUrl;
    const json = (await res.json()) as { image?: string };
    return json.image ? resolveIpfsUrl(json.image) : null;
  } catch {
    return null;
  }
}

async function fetchNftOwner(claimId: bigint): Promise<Address | null> {
  try {
    return await basePublicClient.readContract({
      address: POIDH_BASE.claimNft,
      abi: POIDH_NFT_ABI,
      functionName: "ownerOf",
      args: [claimId],
    });
  } catch {
    return null;
  }
}

export async function inspectBountyControl(
  issuer: Address,
  smartWallet?: Address,
  localOperator?: Address
): Promise<BountyControlMode> {
  if (!smartWallet) return "none";
  if (issuer.toLowerCase() === smartWallet.toLowerCase()) {
    return "direct-owner";
  }

  try {
    const code = await basePublicClient.getBytecode({ address: issuer });
    if (code && code.startsWith("0xef0100")) {
      const boundOwner = await basePublicClient.readContract({
        address: issuer,
        abi: DELEGATE_7702_ABI,
        functionName: "owner",
      });
      if (boundOwner.toLowerCase() === smartWallet.toLowerCase()) {
        return "7702-delegated-owner";
      }
    }
  } catch {
    // not a PoidhFrost7702Delegate
  }

  if (localOperator && issuer.toLowerCase() === localOperator.toLowerCase()) {
    return "legacy-companion";
  }

  return "none";
}

export async function fetchSingleBounty(
  bountyId: bigint,
  smartWallet?: Address,
  localOperator?: Address
): Promise<OnChainBounty | null> {
  try {
    const b = await basePublicClient.readContract({
      address: POIDH_BASE.poidhV3,
      abi: POIDH_V3_ABI,
      functionName: "bounties",
      args: [bountyId],
    });

    const [id, issuer, name, description, amount, claimer, createdAt, acceptedClaimId] = b;
    if (issuer === zeroAddress) return null;

    const [hasExternalContributor, controlMode] = await Promise.all([
      basePublicClient.readContract({
        address: POIDH_BASE.poidhV3,
        abi: POIDH_V3_ABI,
        functionName: "everHadExternalContributor",
        args: [bountyId],
      }),
      inspectBountyControl(issuer, smartWallet, localOperator),
    ]);

    const claimIds: bigint[] = [];
    for (let i = 0; i < 50; i++) {
      try {
        const cid = await basePublicClient.readContract({
          address: POIDH_BASE.poidhV3,
          abi: POIDH_V3_ABI,
          functionName: "bountyClaims",
          args: [bountyId, BigInt(i)],
        });
        claimIds.push(cid);
      } catch {
        break;
      }
    }

    const claims: OnChainClaim[] = await Promise.all(
      claimIds.map(async (cid) => {
        const c = await basePublicClient.readContract({
          address: POIDH_BASE.poidhV3,
          abi: POIDH_V3_ABI,
          functionName: "claims",
          args: [cid],
        });
        const [, cIssuer, , , cName, cDesc, cCreatedAt, accepted] = c;
        const [nftOwner, imageUrl] = await Promise.all([
          fetchNftOwner(cid),
          fetchClaimImage(cid),
        ]);
        return {
          id: cid.toString(),
          issuer: cIssuer,
          name: cName,
          description: cDesc,
          createdAt: Number(cCreatedAt),
          accepted,
          nftOwner,
          imageUrl,
        };
      })
    );

    const status: OnChainBounty["status"] =
      claimer === zeroAddress
        ? "active"
        : claimer.toLowerCase() === issuer.toLowerCase()
        ? "cancelled"
        : "completed";

    return {
      id: id.toString(),
      frontendId: (id + BigInt(POIDH_BASE.frontendOffset)).toString(),
      issuer,
      name,
      description,
      amountEth: formatEther(amount),
      claimer,
      acceptedClaimId: acceptedClaimId.toString(),
      createdAt: Number(createdAt),
      status,
      hasExternalContributor,
      controlMode,
      claims,
    };
  } catch {
    return null;
  }
}

export async function fetchManagedBounties(
  smartWallet: Address,
  operatorAddress: Address
): Promise<{ bounties: OnChainBounty[]; pendingWithdrawalEth: string }> {
  const idSet = new Set<string>();

  for (const t of getTrackedBounties(smartWallet)) {
    if (t.bountyId && t.bountyId !== "0") idSet.add(t.bountyId);
  }

  // Baca userBounties langsung dari Smart Wallet (Direct Mode) & semua known operators
  const accountsToScan = [
    smartWallet,
    operatorAddress,
    ...getKnownOperators(smartWallet),
  ].filter((addr, idx, arr) => arr.findIndex((x) => x.toLowerCase() === addr.toLowerCase()) === idx);

  await Promise.all(
    accountsToScan.map(async (acc) => {
      for (let i = 0; i < 25; i++) {
        try {
          const bid = await basePublicClient.readContract({
            address: POIDH_BASE.poidhV3,
            abi: POIDH_V3_ABI,
            functionName: "userBounties",
            args: [acc, BigInt(i)],
          });
          idSet.add(bid.toString());
        } catch {
          break;
        }
      }
    })
  );

  const [bountiesRaw, pendingSmartWei, pendingOpWei] = await Promise.all([
    Promise.all([...idSet].map((id) => fetchSingleBounty(BigInt(id), smartWallet, operatorAddress))),
    basePublicClient.readContract({
      address: POIDH_BASE.poidhV3,
      abi: POIDH_V3_ABI,
      functionName: "pendingWithdrawals",
      args: [smartWallet],
    }),
    basePublicClient.readContract({
      address: POIDH_BASE.poidhV3,
      abi: POIDH_V3_ABI,
      functionName: "pendingWithdrawals",
      args: [operatorAddress],
    }),
  ]);

  const bounties = bountiesRaw
    .filter((b): b is OnChainBounty => b !== null)
    .sort((a, b) => Number(b.id) - Number(a.id));

  return {
    bounties,
    pendingWithdrawalEth: formatEther(pendingSmartWei + pendingOpWei),
  };
}

// Legacy helper jika bounty dibuat sebelum EIP-7702 delegation
export async function legacyConfirmWinnerAndDeliverNft(params: {
  privateKey: Hex;
  smartWallet: Address;
  bountyId: bigint;
  claimId: bigint;
  hasExternalContributor: boolean;
}): Promise<{
  mode: "accepted" | "submitted-for-vote";
  acceptTxHash: Hex;
  nftTransferTxHash?: Hex;
}> {
  const wallet = getCompanionWalletClient(params.privateKey);
  const operator = wallet.account.address;

  if (params.hasExternalContributor) {
    const voteTxHash = await wallet.writeContract({
      address: POIDH_BASE.poidhV3,
      abi: POIDH_V3_ABI,
      functionName: "submitClaimForVote",
      args: [params.bountyId, params.claimId],
    });
    await basePublicClient.waitForTransactionReceipt({ hash: voteTxHash, pollingInterval: 2_000 });
    return { mode: "submitted-for-vote", acceptTxHash: voteTxHash };
  }

  const acceptTxHash = await wallet.writeContract({
    address: POIDH_BASE.poidhV3,
    abi: POIDH_V3_ABI,
    functionName: "acceptClaim",
    args: [params.bountyId, params.claimId],
  });
  await basePublicClient.waitForTransactionReceipt({ hash: acceptTxHash, pollingInterval: 2_000 });

  const ownerAfter = await fetchNftOwner(params.claimId);
  if (ownerAfter && ownerAfter.toLowerCase() === operator.toLowerCase()) {
    const nftTransferTxHash = await wallet.writeContract({
      address: POIDH_BASE.claimNft,
      abi: POIDH_NFT_ABI,
      functionName: "safeTransferFrom",
      args: [operator, params.smartWallet, params.claimId],
    });
    await basePublicClient.waitForTransactionReceipt({
      hash: nftTransferTxHash,
      pollingInterval: 2_000,
    });
    return { mode: "accepted", acceptTxHash, nftTransferTxHash };
  }

  return { mode: "accepted", acceptTxHash };
}

export async function deliverPendingNftViaCompanion(params: {
  privateKey: Hex;
  smartWallet: Address;
  claimId: bigint;
}): Promise<Hex> {
  const wallet = getCompanionWalletClient(params.privateKey);
  const txHash = await wallet.writeContract({
    address: POIDH_BASE.claimNft,
    abi: POIDH_NFT_ABI,
    functionName: "safeTransferFrom",
    args: [wallet.account.address, params.smartWallet, params.claimId],
  });
  await basePublicClient.waitForTransactionReceipt({ hash: txHash, pollingInterval: 2_000 });
  return txHash;
}

export async function legacyCancelAndRefund(params: {
  privateKey: Hex;
  smartWallet: Address;
  bountyId: bigint;
  isOpenBounty: boolean;
}): Promise<{ cancelTxHash: Hex; withdrawTxHash: Hex }> {
  const wallet = getCompanionWalletClient(params.privateKey);
  const cancelTxHash = await wallet.writeContract({
    address: POIDH_BASE.poidhV3,
    abi: POIDH_V3_ABI,
    functionName: params.isOpenBounty ? "cancelOpenBounty" : "cancelSoloBounty",
    args: [params.bountyId],
  });
  await basePublicClient.waitForTransactionReceipt({ hash: cancelTxHash, pollingInterval: 2_000 });

  const withdrawTxHash = await wallet.writeContract({
    address: POIDH_BASE.poidhV3,
    abi: POIDH_V3_ABI,
    functionName: "withdrawTo",
    args: [params.smartWallet],
  });
  await basePublicClient.waitForTransactionReceipt({ hash: withdrawTxHash, pollingInterval: 2_000 });
  return { cancelTxHash, withdrawTxHash };
}
