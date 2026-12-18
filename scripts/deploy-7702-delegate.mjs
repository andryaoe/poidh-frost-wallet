import fs from "node:fs";
import solc from "solc";
import { createPublicClient, createWalletClient, formatEther, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

const source = fs.readFileSync("contracts/PoidhFrost7702Delegate.sol", "utf8");
const input = {
  language: "Solidity",
  sources: {
    "PoidhFrost7702Delegate.sol": { content: source },
  },
  settings: {
    evmVersion: "cancun",
    optimizer: { enabled: true, runs: 200 },
    outputSelection: {
      "*": { "*": ["abi", "evm.bytecode.object"] },
    },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input)));
if (output.errors) {
  const fatal = output.errors.filter((e) => e.severity === "error");
  if (fatal.length) {
    console.error(fatal.map((e) => e.formattedMessage).join("\n"));
    process.exit(1);
  }
}

const compiled = output.contracts["PoidhFrost7702Delegate.sol"]["PoidhFrost7702Delegate"];
const abi = compiled.abi;
const bytecode = `0x${compiled.evm.bytecode.object}`;

fs.writeFileSync(
  "contracts/PoidhFrost7702Delegate.json",
  JSON.stringify({ abi, bytecode }, null, 2)
);
console.log("Compiled PoidhFrost7702Delegate! Bytecode bytes:", compiled.evm.bytecode.object.length / 2);

const pk = process.env.DEPLOYER_PRIVATE_KEY;
if (!pk) {
  console.log("\nCompilation OK! To deploy to Base Mainnet, run:");
  console.log("DEPLOYER_PRIVATE_KEY=0xYOUR_KEY node scripts/deploy-7702-delegate.mjs");
  process.exit(0);
}

const normalizedPk = pk.startsWith("0x") ? pk : `0x${pk}`;
const account = privateKeyToAccount(normalizedPk);
const rpcUrl = process.env.BASE_RPC_URL || "https://base-rpc.publicnode.com";
const publicClient = createPublicClient({ chain: base, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account, chain: base, transport: http(rpcUrl) });

const bal = await publicClient.getBalance({ address: account.address });
console.log("Deployer:", account.address, "| Balance:", formatEther(bal), "ETH");

const hash = await walletClient.deployContract({
  abi,
  bytecode,
  args: [],
});
console.log("Deploy Tx:", `https://basescan.org/tx/${hash}`);

const receipt = await publicClient.waitForTransactionReceipt({ hash });
console.log("\n✅ DEPLOYED PoidhFrost7702Delegate at:", receipt.contractAddress);
console.log("Explorer:", `https://basescan.org/address/${receipt.contractAddress}`);
