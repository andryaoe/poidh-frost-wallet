import { formatEther, zeroAddress, type Address, type Hex } from "viem";
import {
  basePublicClient,
  getCompanionWalletClient,
  getTrackedBounties,
} from "./companion";
import { POIDH_BASE } from "./poidh";
import { POIDH_NFT_ABI, POIDH_V3_ABI } from "./poidhAbi";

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

export async function fetchSingleBounty(bountyId: bigint): Promise<OnChainBounty | null> {
  try {
    const b = await basePublicClient.readContract({
      address: POIDH_BASE.poidhV3,
      abi: POIDH_V3_ABI,
      functionName: "bounties",
      args: [bountyId],
    });

    const [id, issuer, name, description, amount, claimer, createdAt, acceptedClaimId] = b;
    if (issuer === zeroAddress) return null;

    const hasExternalContributor = await basePublicClient.readContract({
      address: POIDH_BASE.poidhV3,
      abi: POIDH_V3_ABI,
      functionName: "everHadExternalContributor",
      args: [bountyId],
    });

    // Baca semua claimId via mapping bountyClaims(bountyId, i) agar aman dari getter pagination bug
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

  // 1. Dari local tracked cache
  for (const t of getTrackedBounties(smartWallet)) {
    if (t.bountyId && t.bountyId !== "0") idSet.add(t.bountyId);
  }

  // 2. Langsung dari on-chain userBounties(operatorAddress, i)
  for (let i = 0; i < 40; i++) {
    try {
      const bid = await basePublicClient.readContract({
        address: POIDH_BASE.poidhV3,
        abi: POIDH_V3_ABI,
        functionName: "userBounties",
        args: [operatorAddress, BigInt(i)],
      });
      idSet.add(bid.toString());
    } catch {
      break;
    }
  }

  const [bountiesRaw, pendingWei] = await Promise.all([
    Promise.all([...idSet].map((id) => fetchSingleBounty(BigInt(id)))),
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
    pendingWithdrawalEth: formatEther(pendingWei),
  };
}

export async function confirmWinnerAndDeliverNft(params: {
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
    await basePublicClient.waitForTransactionReceipt({ hash: voteTxHash });
    return { mode: "submitted-for-vote", acceptTxHash: voteTxHash };
  }

  // 1. Accept claim di PoidhV3 (NFT di-mint ke operator/issuer)
  const acceptTxHash = await wallet.writeContract({
    address: POIDH_BASE.poidhV3,
    abi: POIDH_V3_ABI,
    functionName: "acceptClaim",
    args: [params.bountyId, params.claimId],
  });
  await basePublicClient.waitForTransactionReceipt({ hash: acceptTxHash });

  // 2. Auto-deliver PoidhClaimNFT ke Smart Wallet user
  const ownerAfter = await fetchNftOwner(params.claimId);
  if (ownerAfter && ownerAfter.toLowerCase() === operator.toLowerCase()) {
    const nftTransferTxHash = await wallet.writeContract({
      address: POIDH_BASE.claimNft,
      abi: POIDH_NFT_ABI,
      functionName: "safeTransferFrom",
      args: [operator, params.smartWallet, params.claimId],
    });
    await basePublicClient.waitForTransactionReceipt({ hash: nftTransferTxHash });
    return { mode: "accepted", acceptTxHash, nftTransferTxHash };
  }

  return { mode: "accepted", acceptTxHash };
}

export async function resolveOpenVoteAndDeliverNft(params: {
  privateKey: Hex;
  smartWallet: Address;
  bountyId: bigint;
  claimId: bigint;
}): Promise<{ resolveTxHash: Hex; nftTransferTxHash?: Hex }> {
  const wallet = getCompanionWalletClient(params.privateKey);
  const operator = wallet.account.address;

  const resolveTxHash = await wallet.writeContract({
    address: POIDH_BASE.poidhV3,
    abi: POIDH_V3_ABI,
    functionName: "resolveVote",
    args: [params.bountyId],
  });
  await basePublicClient.waitForTransactionReceipt({ hash: resolveTxHash });

  const ownerAfter = await fetchNftOwner(params.claimId);
  if (ownerAfter && ownerAfter.toLowerCase() === operator.toLowerCase()) {
    const nftTransferTxHash = await wallet.writeContract({
      address: POIDH_BASE.claimNft,
      abi: POIDH_NFT_ABI,
      functionName: "safeTransferFrom",
      args: [operator, params.smartWallet, params.claimId],
    });
    await basePublicClient.waitForTransactionReceipt({ hash: nftTransferTxHash });
    return { resolveTxHash, nftTransferTxHash };
  }

  return { resolveTxHash };
}

export async function deliverPendingNftToSmartWallet(params: {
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
  await basePublicClient.waitForTransactionReceipt({ hash: txHash });
  return txHash;
}

export async function cancelBountyAndRefundToSmartWallet(params: {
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
  await basePublicClient.waitForTransactionReceipt({ hash: cancelTxHash });

  const withdrawTxHash = await wallet.writeContract({
    address: POIDH_BASE.poidhV3,
    abi: POIDH_V3_ABI,
    functionName: "withdrawTo",
    args: [params.smartWallet],
  });
  await basePublicClient.waitForTransactionReceipt({ hash: withdrawTxHash });
  return { cancelTxHash, withdrawTxHash };
}

export async function withdrawPendingToSmartWallet(params: {
  privateKey: Hex;
  smartWallet: Address;
}): Promise<Hex> {
  const wallet = getCompanionWalletClient(params.privateKey);
  const txHash = await wallet.writeContract({
    address: POIDH_BASE.poidhV3,
    abi: POIDH_V3_ABI,
    functionName: "withdrawTo",
    args: [params.smartWallet],
  });
  await basePublicClient.waitForTransactionReceipt({ hash: txHash });
  return txHash;
}
