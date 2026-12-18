import {
  concat,
  createWalletClient,
  encodeFunctionData,
  pad,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { basePublicClient } from "./companion";
import { baseTransport } from "./wagmiConfig";

// Alamat resmi Safe v1.4.1 di Base (8453)
export const SAFE_V141 = {
  proxyFactory: "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67" as const,
  safeL2: "0x29fcB43b46531BcA003ddC8FCB67FFE91900C762" as const,
  fallbackHandler: "0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99" as const,
  saltNonce: 20261218n,
};

const SAFE_OWNER_KEY = "poidh_frost_safe_owner_v1";

const SAFE_FACTORY_ABI = [
  {
    type: "function",
    name: "createProxyWithNonce",
    stateMutability: "nonpayable",
    inputs: [
      { name: "_singleton", type: "address" },
      { name: "initializer", type: "bytes" },
      { name: "saltNonce", type: "uint256" },
    ],
    outputs: [{ name: "proxy", type: "address" }],
  },
] as const;

const SAFE_L2_ABI = [
  {
    type: "function",
    name: "setup",
    stateMutability: "nonpayable",
    inputs: [
      { name: "_owners", type: "address[]" },
      { name: "_threshold", type: "uint256" },
      { name: "to", type: "address" },
      { name: "data", type: "bytes" },
      { name: "fallbackHandler", type: "address" },
      { name: "paymentToken", type: "address" },
      { name: "payment", type: "uint256" },
      { name: "paymentReceiver", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "execTransaction",
    stateMutability: "payable",
    inputs: [
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
      { name: "data", type: "bytes" },
      { name: "operation", type: "uint8" },
      { name: "safeTxGas", type: "uint256" },
      { name: "baseGas", type: "uint256" },
      { name: "gasPrice", type: "uint256" },
      { name: "gasToken", type: "address" },
      { name: "refundReceiver", type: "address" },
      { name: "signatures", type: "bytes" },
    ],
    outputs: [{ name: "success", type: "bool" }],
  },
] as const;

export interface BuiltInSafeAccount {
  safeAddress: Address;
  ownerAddress: Address;
  ownerPrivateKey: Hex;
  initializer: Hex;
  isDeployed: boolean;
}

export function getOrCreateSafeOwnerKey(): Hex {
  const existing = localStorage.getItem(SAFE_OWNER_KEY) as Hex | null;
  if (existing && /^0x[0-9a-fA-F]{64}$/.test(existing)) return existing;
  const pk = generatePrivateKey();
  localStorage.setItem(SAFE_OWNER_KEY, pk);
  return pk;
}

export async function loadBuiltInSafeAccount(): Promise<BuiltInSafeAccount> {
  const ownerPrivateKey = getOrCreateSafeOwnerKey();
  const owner = privateKeyToAccount(ownerPrivateKey);

  const initializer = encodeFunctionData({
    abi: SAFE_L2_ABI,
    functionName: "setup",
    args: [
      [owner.address],
      1n,
      zeroAddress,
      "0x",
      SAFE_V141.fallbackHandler,
      zeroAddress,
      0n,
      zeroAddress,
    ],
  });

  const { result: safeAddress } = await basePublicClient.simulateContract({
    address: SAFE_V141.proxyFactory,
    abi: SAFE_FACTORY_ABI,
    functionName: "createProxyWithNonce",
    args: [SAFE_V141.safeL2, initializer, SAFE_V141.saltNonce],
  });

  const code = await basePublicClient.getBytecode({ address: safeAddress });
  const isDeployed = !!code && code !== "0x";

  return {
    safeAddress,
    ownerAddress: owner.address,
    ownerPrivateKey,
    initializer,
    isDeployed,
  };
}

export async function sendFromBuiltInSafe(params: {
  safe: BuiltInSafeAccount;
  to: Address;
  value: bigint;
  data?: Hex;
}): Promise<Hex> {
  const owner = privateKeyToAccount(params.safe.ownerPrivateKey);
  const client = createWalletClient({
    account: owner,
    chain: base,
    transport: baseTransport,
  });

  // 1. Deploy Safe v1.4.1 proxy jika masih counterfactual
  const code = await basePublicClient.getBytecode({
    address: params.safe.safeAddress,
  });
  if (!code || code === "0x") {
    const deployTx = await client.writeContract({
      address: SAFE_V141.proxyFactory,
      abi: SAFE_FACTORY_ABI,
      functionName: "createProxyWithNonce",
      args: [SAFE_V141.safeL2, params.safe.initializer, SAFE_V141.saltNonce],
    });
    await basePublicClient.waitForTransactionReceipt({ hash: deployTx });
  }

  // 2. Pre-validated Safe v1.4.1 signature (owner == msg.sender)
  const preValidatedSig = concat([
    pad(owner.address, { size: 32 }),
    pad("0x", { size: 32 }),
    "0x01",
  ]);

  const txHash = await client.writeContract({
    address: params.safe.safeAddress,
    abi: SAFE_L2_ABI,
    functionName: "execTransaction",
    args: [
      params.to,
      params.value,
      params.data ?? "0x",
      0,
      0n,
      0n,
      0n,
      zeroAddress,
      zeroAddress,
      preValidatedSig,
    ],
  });

  await basePublicClient.waitForTransactionReceipt({ hash: txHash });
  return txHash;
}
