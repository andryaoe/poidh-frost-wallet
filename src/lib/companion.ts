import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  formatEther,
  parseEther,
  parseGwei,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { DELEGATE_7702_ABI, POIDH_V3_ABI } from "./poidhAbi";
import { POIDH_BASE } from "./poidh";
import { baseTransport } from "./wagmiConfig";

const STORAGE_PREFIX = "poidh_frost_companion_v1_";
const KNOWN_OPERATORS_PREFIX = "poidh_frost_known_ops_v1_";
const BOUNTY_LINKS_PREFIX = "poidh_frost_bounties_v1_";

export const BASE_GAS_BUFFER_WEI = parseEther("0.00018");

export const basePublicClient = createPublicClient({
  chain: base,
  pollingInterval: 2_000,
  transport: baseTransport,
});

export type WalletStrategy = "direct-native" | "contract-7702-bridge";

export interface CompanionRecord {
  smartWallet: Address;
  operatorAddress: Address;
  privateKey: Hex;
}

export interface TrackedBounty {
  bountyId: string;
  frontendId: string;
  issuerAddress: Address;
  title: string;
  amountEth: string;
  isOpenBounty: boolean;
  used7702Bridge: boolean;
  fundTxHash: Hex;
  createTxHash: Hex;
  createdAt: number;
}

function extractBountyIdFromReceipt(receipt: TransactionReceipt): bigint {
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() === POIDH_BASE.poidhV3.toLowerCase()) {
      try {
        const decoded = decodeEventLog({
          abi: POIDH_V3_ABI,
          data: log.data,
          topics: log.topics,
        });
        if (decoded.eventName === "BountyCreated") {
          return decoded.args.bountyId;
        }
      } catch {
        // fallback jika event topic[1] adalah indexed bountyId
        if (log.topics.length >= 3 && log.topics[1]) {
          try {
            return BigInt(log.topics[1]);
          } catch {}
        }
      }
    }
    try {
      const decoded7702 = decodeEventLog({
        abi: DELEGATE_7702_ABI,
        data: log.data,
        topics: log.topics,
      });
      if (decoded7702.eventName === "BountyInitializedAndCreated") {
        return decoded7702.args.bountyId;
      }
    } catch {}
  }
  return 0n;
}

function recordKnownOperator(smartWallet: Address, operatorAddress: Address) {
  const key = `${KNOWN_OPERATORS_PREFIX}${smartWallet.toLowerCase()}`;
  const current = getKnownOperators(smartWallet);
  if (!current.some((a) => a.toLowerCase() === operatorAddress.toLowerCase())) {
    localStorage.setItem(key, JSON.stringify([operatorAddress, ...current]));
  }
}

export function getKnownOperators(smartWallet: Address): Address[] {
  const key = `${KNOWN_OPERATORS_PREFIX}${smartWallet.toLowerCase()}`;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Address[]) : [];
  } catch {
    return [];
  }
}

export function getOrCreateCompanion(smartWallet: Address): CompanionRecord {
  const key = `${STORAGE_PREFIX}${smartWallet.toLowerCase()}`;
  const existing = localStorage.getItem(key) as Hex | null;
  if (existing && /^0x[0-9a-fA-F]{64}$/.test(existing)) {
    const account = privateKeyToAccount(existing);
    recordKnownOperator(smartWallet, account.address);
    return { smartWallet, operatorAddress: account.address, privateKey: existing };
  }
  const pk = generatePrivateKey();
  localStorage.setItem(key, pk);
  const account = privateKeyToAccount(pk);
  recordKnownOperator(smartWallet, account.address);
  return { smartWallet, operatorAddress: account.address, privateKey: pk };
}

export function rotateFreshBridgeAccount(smartWallet: Address): CompanionRecord {
  const pk = generatePrivateKey();
  localStorage.setItem(`${STORAGE_PREFIX}${smartWallet.toLowerCase()}`, pk);
  const account = privateKeyToAccount(pk);
  recordKnownOperator(smartWallet, account.address);
  return { smartWallet, operatorAddress: account.address, privateKey: pk };
}

export function importCompanionKey(smartWallet: Address, privateKey: string): CompanionRecord {
  const normalized = (privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`).trim() as Hex;
  if (!/^0x[0-9a-fA-F]{64}$/.test(normalized)) {
    throw new Error("Invalid private key format (expected 64 hex characters).");
  }
  const account = privateKeyToAccount(normalized);
  localStorage.setItem(`${STORAGE_PREFIX}${smartWallet.toLowerCase()}`, normalized);
  recordKnownOperator(smartWallet, account.address);
  return { smartWallet, operatorAddress: account.address, privateKey: normalized };
}

export function getCompanionWalletClient(privateKey: Hex) {
  const account = privateKeyToAccount(privateKey);
  return createWalletClient({
    account,
    chain: base,
    pollingInterval: 2_000,
    transport: baseTransport,
  });
}

export async function detectWalletKind(
  address: Address,
  connectorId?: string
): Promise<{
  isSmartContract: boolean;
  strategy: WalletStrategy;
  label: string;
}> {
  const code = await basePublicClient.getBytecode({ address });
  if (code && code.startsWith("0xef0100")) {
    return {
      isSmartContract: true,
      strategy: "direct-native",
      label: "EIP-7702 Smart Account (Direct)",
    };
  }
  if (code && code !== "0x") {
    return {
      isSmartContract: true,
      strategy: "contract-7702-bridge",
      label: "Smart Contract Wallet (EIP-7702 Bridge)",
    };
  }
  if (connectorId?.toLowerCase().includes("coinbase")) {
    return {
      isSmartContract: true,
      strategy: "contract-7702-bridge",
      label: "Coinbase Smart Wallet (Counterfactual)",
    };
  }
  return {
    isSmartContract: false,
    strategy: "direct-native",
    label: "EOA Wallet (Direct Mode)",
  };
}

export async function isBridgeAccountAlreadyUsed(operatorAddress: Address): Promise<boolean> {
  const code = await basePublicClient.getBytecode({ address: operatorAddress });
  if (!code || !code.startsWith("0xef0100")) return false;
  try {
    return await basePublicClient.readContract({
      address: operatorAddress,
      abi: DELEGATE_7702_ABI,
      functionName: "initialized",
    });
  } catch {
    return false;
  }
}

export async function getCompanionBalanceWei(operatorAddress: Address): Promise<bigint> {
  return basePublicClient.getBalance({ address: operatorAddress });
}

export async function calculateFundingRequiredWei(
  operatorAddress: Address,
  bountyAmountEth: string
): Promise<{ bountyWei: bigint; requiredTopUpWei: bigint; currentBalWei: bigint }> {
  const bountyWei = parseEther(bountyAmountEth);
  const totalNeeded = bountyWei + BASE_GAS_BUFFER_WEI;
  const currentBalWei = await getCompanionBalanceWei(operatorAddress);
  const requiredTopUpWei = totalNeeded > currentBalWei ? totalNeeded - currentBalWei : 0n;
  return { bountyWei, requiredTopUpWei, currentBalWei };
}

export async function createBountyViaEip7702Bridge(params: {
  privateKey: Hex;
  smartWalletOwner: Address;
  title: string;
  description: string;
  amountEth: string;
  isOpenBounty: boolean;
  onStatus?: (msg: string) => void;
}): Promise<{ txHash: Hex; bountyId: bigint; used7702: boolean }> {
  const wallet = getCompanionWalletClient(params.privateKey);
  const operator = wallet.account.address;
  const bountyWei = parseEther(params.amountEth);

  params.onStatus?.("2/2 Signing EIP-7702 owner-binding authorization...");
  try {
    const authorization = await wallet.signAuthorization({
      contractAddress: POIDH_BASE.delegate7702,
      executor: "self",
    });

    params.onStatus?.("2/2 Submitting EIP-7702 Type-4 tx to PoidhV3...");
    const txHash = await wallet.writeContract({
      address: operator,
      abi: DELEGATE_7702_ABI,
      functionName: "initializeAndCreate",
      args: [
        params.smartWalletOwner,
        params.title,
        params.description,
        params.isOpenBounty,
        bountyWei,
      ],
      gas: 420_000n,
      authorizationList: [authorization],
    });

    params.onStatus?.(`2/2 Confirming EIP-7702 bounty on Base (Tx: ${txHash.slice(0, 10)}...)`);
    const receipt = await basePublicClient.waitForTransactionReceipt({
      hash: txHash,
      confirmations: 1,
      pollingInterval: 2_000,
      timeout: 45_000,
    });

    if (receipt.status !== "success") {
      throw new Error(`EIP-7702 bounty transaction reverted on-chain (Tx: ${txHash}).`);
    }

    const bountyId = extractBountyIdFromReceipt(receipt);
    if (bountyId === 0n) {
      throw new Error(`BountyCreated event not found in Tx ${txHash}. Check BaseScan.`);
    }

    return { txHash, bountyId, used7702: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (msg.includes("type") || msg.includes("authorization") || msg.includes("unsupported")) {
      params.onStatus?.("2/2 Fallback: creating via Companion EOA...");
      const txHash = await wallet.writeContract({
        address: POIDH_BASE.poidhV3,
        abi: POIDH_V3_ABI,
        functionName: params.isOpenBounty ? "createOpenBounty" : "createSoloBounty",
        args: [params.title, params.description],
        value: bountyWei,
      });
      const receipt = await basePublicClient.waitForTransactionReceipt({
        hash: txHash,
        confirmations: 1,
        pollingInterval: 2_000,
        timeout: 45_000,
      });
      if (receipt.status !== "success") {
        throw new Error(`PoidhV3 creation transaction reverted (Tx: ${txHash}).`);
      }
      const bountyId = extractBountyIdFromReceipt(receipt);
      if (bountyId === 0n) {
        throw new Error(`BountyCreated event not found in Tx ${txHash}.`);
      }
      return { txHash, bountyId, used7702: false };
    }
    throw err;
  }
}

export async function upgradeLegacyOperatorTo7702(
  privateKey: Hex,
  smartWalletOwner: Address
): Promise<Hex> {
  const wallet = getCompanionWalletClient(privateKey);
  const authorization = await wallet.signAuthorization({
    contractAddress: POIDH_BASE.delegate7702,
    executor: "self",
  });
  const txHash = await wallet.writeContract({
    address: wallet.account.address,
    abi: DELEGATE_7702_ABI,
    functionName: "bindOwnerSelf",
    args: [smartWalletOwner],
    gas: 160_000n,
    authorizationList: [authorization],
  });
  const receipt = await basePublicClient.waitForTransactionReceipt({
    hash: txHash,
    confirmations: 1,
    pollingInterval: 2_000,
    timeout: 35_000,
  });
  if (receipt.status !== "success") {
    throw new Error(`EIP-7702 upgrade reverted (Tx: ${txHash}).`);
  }
  return txHash;
}

export async function sweepCompanionEthToSmartWallet(
  privateKey: Hex,
  recipient: Address
): Promise<{ txHash: Hex; sweptEth: string }> {
  const wallet = getCompanionWalletClient(privateKey);
  const from = wallet.account.address;
  const balance = await basePublicClient.getBalance({ address: from });

  if (balance <= parseEther("0.00003")) {
    throw new Error("Companion balance is too small to sweep.");
  }

  const [fees, estGas] = await Promise.all([
    basePublicClient.estimateFeesPerGas().catch(() => ({
      maxFeePerGas: parseGwei("0.05"),
      maxPriorityFeePerGas: parseGwei("0.002"),
    })),
    basePublicClient
      .estimateGas({
        account: from,
        to: recipient,
        value: balance / 2n,
      })
      .catch(() => 55_000n),
  ]);

  const gasLimit = (estGas * 135n) / 100n;
  const maxFeePerGas = fees.maxFeePerGas ?? parseGwei("0.05");
  const maxPriorityFeePerGas = fees.maxPriorityFeePerGas ?? parseGwei("0.002");
  const l1SafetyBuffer = parseEther("0.00003");
  const totalReserve = gasLimit * maxFeePerGas + l1SafetyBuffer;

  if (balance <= totalReserve) {
    throw new Error("Companion balance is too low to cover Base L2 + L1 gas.");
  }

  const sendAmount = balance - totalReserve;
  const txHash = await wallet.sendTransaction({
    to: recipient,
    value: sendAmount,
    gas: gasLimit,
    maxFeePerGas,
    maxPriorityFeePerGas,
  });

  const receipt = await basePublicClient.waitForTransactionReceipt({
    hash: txHash,
    confirmations: 1,
    pollingInterval: 2_000,
    timeout: 35_000,
  });
  if (receipt.status !== "success") {
    throw new Error(`Sweep transaction reverted (Tx: ${txHash}).`);
  }

  return { txHash, sweptEth: Number(formatEther(sendAmount)).toFixed(6) };
}

export function saveTrackedBounty(smartWallet: Address, item: TrackedBounty) {
  const key = `${BOUNTY_LINKS_PREFIX}${smartWallet.toLowerCase()}`;
  const current = getTrackedBounties(smartWallet);
  const filtered = current.filter((b) => b.bountyId !== item.bountyId);
  localStorage.setItem(key, JSON.stringify([item, ...filtered]));
}

export function getTrackedBounties(smartWallet: Address): TrackedBounty[] {
  const key = `${BOUNTY_LINKS_PREFIX}${smartWallet.toLowerCase()}`;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as TrackedBounty[]) : [];
  } catch {
    return [];
  }
}
