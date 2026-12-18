# poidh.frost — Smart Wallet Frontend & EIP-7702 Compatibility Layer

Non-custodial, bytecode-aware smart wallet frontend for poidh on Base, supporting EIP-7702 Smart Accounts, Safe v1.4.1, Coinbase Smart Wallet (ERC-4337), and EIP-6963 wallets without modifying any existing poidh contracts.

## Live Contracts (Base Mainnet - 8453)
- Deployed PoidhFrost7702Delegate: https://basescan.org/address/0x700a5a25f9bb51970da6d95f370457917a722259
- PoidhV3 (Unmodified): 0x5555Fa783936C260f77385b4E153B9725feF1719
- PoidhClaimNFT (Unmodified): 0x27E117Cc9A8DA363442e7Bd0618939E3EEEACF6A
- Target Bounty: https://poidh.xyz/base/bounty/1608

## Architecture
- EIP-7702 / EOA (0xef0100... / 0x): Direct 1-address execution (SmartWallet == issuer == NFT home).
- Contract Smart Wallets (Safe / Coinbase Smart Wallet / ERC-4337): Funds a one-time EIP-7702 bridge (PoidhFrost7702Delegate.initializeAndCreate) which locks owner = SmartWallet, creates the bounty on PoidhV3, and sweeps dust back to SmartWallet. All governance (acceptClaimAndDeliverNFT, submitClaimForVote, resolveVoteAndDeliverNFT, cancelAndWithdrawToOwner) is executed directly by the Smart Wallet on-chain, atomically delivering PoidhClaimNFT to SmartWallet.

## Setup & Testing

    npm install
    npm run build
    npm run dev

## Security Assumptions & Tradeoffs
- initializeAndCreate enforces msg.sender == address(this) and a one-time initialized lock to prevent front-running.
- No server custody: keys remain strictly client-side and on-chain ownership transfers immediately to the Smart Wallet.
- Contract-wallet bounties rotate to a fresh ephemeral bridge key per bounty while all past bounties remain permanently owned on-chain by the Smart Wallet.

## End-to-End Base Mainnet Walkthrough Evidence
- Delegate Contract: https://basescan.org/address/0x700a5a25f9bb51970da6d95f370457917a722259
- Smart Wallet Address: 0x...
- Create Bounty Tx (EIP-7702 Type-4): https://basescan.org/tx/0x...
- Confirm Winner & Atomic NFT Delivery Tx: https://basescan.org/tx/0x...
