import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  formatEther,
  parseEther,
  parseGwei,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { POIDH_V3_ABI } from "./poidhAbi";
import { POIDH_BASE } from "./poidh";
import { baseTransport } from "./wagmiConfig";

const STORAGE_PREFIX = "poidh_frost_companion_v1_";
const BOUNTY_LINKS_PREFIX = "poidh_frost_bounties_v1_";

export const BASE_GAS_BUFFER_WEI = parseEther("0.00018");

export const basePublicClient = createPublicClient({
  chain: base,
  pollingInterval: 2_000,
  transport: baseTransport,
});

export interface CompanionRecord {
  smartWallet: Address;
  operatorAddress: Address;
  privateKey: Hex;
}

export interface TrackedBounty {
  bountyId: string;
  frontendId: string;
  title: string;
  amountEth: string;
  isOpenBounty: boolean;
  fundTxHash: Hex;
  createTxHash: Hex;
  createdAt: number;
}

export function getOrCreateCompanion(smartWallet: Address): CompanionRecord {
  const key = `${STORAGE_PREFIX}${smartWallet.toLowerCase()}`;
  const existing = localStorage.getItem(key) as Hex | null;
  if (existing && /^0x[0-9a-fA-F]{64}$/.test(existing)) {
    const account = privateKeyToAccount(existing);
    return { smartWallet, operatorAddress: account.address, privateKey: existing };
  }
  const pk = generatePrivateKey();
  localStorage.setItem(key, pk);
  const account = privateKeyToAccount(pk);
  return { smartWallet, operatorAddress: account.address, privateKey: pk };
}

export function importCompanionKey(smartWallet: Address, privateKey: string): CompanionRecord {
  const normalized = (privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`).trim() as Hex;
  if (!/^0x[0-9a-fA-F]{64}$/.test(normalized)) {
    throw new Error("Invalid private key format (expected 64 hex characters).");
  }
  const account = privateKeyToAccount(normalized);
  localStorage.setItem(`${STORAGE_PREFIX}${smartWallet.toLowerCase()}`, normalized);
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

export async function detectWalletKind(address: Address): Promise<{
  isSmartContract: boolean;
  label: string;
}> {
  const code = await basePublicClient.getBytecode({ address });
  if (!code || code === "0x") {
    return {
      isSmartContract: false,
      label: "Counterfactual Smart Wallet / EOA",
    };
  }
  if (code.startsWith("0xef0100")) {
    return { isSmartContract: true, label: "EIP-7702 Smart Account" };
  }
  return { isSmartContract: true, label: "Smart Contract Wallet (Verified)" };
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

export async function createBountyViaCompanion(params: {
  privateKey: Hex;
  title: string;
  description: string;
  amountEth: string;
  isOpenBounty: boolean;
  onStatus?: (msg: string) => void;
}): Promise<{ txHash: Hex; bountyId: bigint }> {
  const wallet = getCompanionWalletClient(params.privateKey);
  const value = parseEther(params.amountEth);
  const fnName = params.isOpenBounty ? "createOpenBounty" : "createSoloBounty";

  params.onStatus?.("2/2 Submitting transaction to PoidhV3...");
  const txHash = await wallet.writeContract({
    address: POIDH_BASE.poidhV3,
    abi: POIDH_V3_ABI,
    functionName: fnName,
    args: [params.title, params.description],
    value,
  });

  params.onStatus?.(`2/2 Confirming on Base (Tx: ${txHash.slice(0, 10)}...)`);
  const receipt = await basePublicClient.waitForTransactionReceipt({
    hash: txHash,
    confirmations: 1,
    pollingInterval: 2_000,
    timeout: 45_000,
  });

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
        bountyId = decoded.args.id;
        break;
      }
    } catch {
      // skip non-matching log
    }
  }

  return { txHash, bountyId };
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

  await basePublicClient.waitForTransactionReceipt({
    hash: txHash,
    confirmations: 1,
    pollingInterval: 2_000,
    timeout: 35_000,
  });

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
