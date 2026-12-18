export const POIDH_BASE = {
  chainId: 8453,
  chainName: "Base",
  poidhV3: "0x5555Fa783936C260f77385b4E153B9725feF1719" as const,
  claimNft: "0x27e117Cc9A8dA363442E7BD0618939e3EEEaCf6a" as const,
  frontendOffset: 986,
  minBountyEth: "0.001",
  explorerUrl: "https://basescan.org",
  indexerApi: "https://indexer.poidh.xyz/api/v1",
} as const;

export const EXAMPLE_DRAFT_URL =
  "https://poidh.xyz/d/bafkreibk5inddzrd6obxrrc4jlih3icpdsoperai7w3a2upak72fhjkgkm";

export const THIS_BOUNTY_URL = "https://poidh.xyz/ideas";

export interface BountyDraft {
  cid: string;
  sourceUrl: string;
  title: string;
  description: string;
  amountEth: string;
  isOpenBounty: boolean;
  raw?: Record<string, unknown>;
}

export interface DraftResolution {
  draft: BountyDraft;
  gatewaySource: string;
}
