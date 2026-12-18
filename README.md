# poidh.frost — Smart Wallet Frontend & EIP-7702 Compatibility Layer

Non-custodial, bytecode-aware smart wallet frontend for poidh on Base, supporting EIP-7702 Smart Accounts, Safe v1.4.1, Coinbase Smart Wallet / ERC-4337 accounts, and EIP-6963 wallets without modifying any existing poidh contracts.

- Live App: https://poidh-frost-wallet.vercel.app
- GitHub Repo: https://github.com/andryaoe/poidh-frost-wallet
- Safe App Manifest: https://poidh-frost-wallet.vercel.app/manifest.json
- Open Graph Card: https://poidh-frost-wallet.vercel.app/og-image.png
- Target Bounty: https://poidh.xyz/base/bounty/1608

## Live Contracts (Base Mainnet - 8453)
- Deployed PoidhFrost7702Delegate: https://basescan.org/address/0x700a5a25f9bb51970da6d95f370457917a722259
- PoidhV3 (Unmodified): 0x5555Fa783936C260f77385b4E153B9725feF1719
- PoidhClaimNFT (Unmodified): 0x27E117Cc9A8DA363442e7Bd0618939E3EEEACF6A

## Architecture
- EIP-7702 / EOA (0xef0100... / 0x): Direct 1-address execution (SmartWallet == issuer == NFT home) with zero intermediary.
- Contract Smart Wallets (Safe / Coinbase Smart Wallet / ERC-4337): Funds a one-time EIP-7702 bridge (PoidhFrost7702Delegate.initializeAndCreate) which locks owner = SmartWallet in ERC-7201-style storage, creates the bounty on PoidhV3 (satisfying msg.sender == tx.origin), and sweeps leftover dust back to SmartWallet. All governance (acceptClaimAndDeliverNFT, submitClaimForVote, resolveVoteAndDeliverNFT, cancelAndWithdrawToOwner) is executed directly by the Smart Wallet on-chain (e.g., via ERC-4337 UserOperation), atomically delivering PoidhClaimNFT straight to SmartWallet.

## Setup & Testing

    npm install
    npm run build
    npm run dev

To compile or deploy contracts/PoidhFrost7702Delegate.sol:

    node scripts/deploy-7702-delegate.mjs

## Security Assumptions, Limitations & Tradeoffs
- Anti-Frontrunning: initializeAndCreate requires msg.sender == address(this) and a one-time initialized lock so no third party can hijack owner assignment on an EIP-7702 authorization.
- Non-Custodial: Draft resolution (/api/draft) and RPC proxying (/api/rpc) are stateless; keys never leave the browser and on-chain ownership transfers permanently to the Smart Wallet upon creation.
- One-Shot Bridge per Contract Bounty: Each new contract-wallet bounty rotates to a fresh ephemeral bridge while all existing bounties remain permanently governed on-chain by the Smart Wallet.
- Open Bounty Voting: When everHadExternalContributor(bountyId) is true, confirming a winner triggers submitClaimForVote, followed by resolveVoteAndDeliverNFT once voting ends.

## Verified End-to-End Base Mainnet Walkthrough Evidence
- Smart Contract Wallet (ERC-4337): 0x5c71031D4Df35370AfC3789708289732144582d0
- One-Time EIP-7702 Bridge Issuer: 0xf01C0258118EacEB484357C5fFb8d05249eadA02
- Live Bounty on poidh.xyz: https://poidh.xyz/base/bounty/1616 (on-chain bountyId: 630)
- 1. Create Bounty (EIP-7702 Type-4 initializeAndCreate): https://basescan.org/tx/0x37859bfff850cf345e1877daf4ef12d842223eebac47e46277ef307c9d2d2da2
- 2. Claim Submitted (claimId: 5585): https://basescan.org/tx/0xf72d06e9bc7508899d1c9aef6446c02cfe8bf0f79fe39d51fb5b66128c3b5076
- 3. Confirm Winner & Atomic NFT Delivery via ERC-4337 EntryPoint v0.6 UserOperation: https://basescan.org/tx/0x8ee49077e0933c528fcb3199e6b5f5d8a82d89c07f102944af07b5fd6b906410
- Verified Final NFT Owner: PoidhClaimNFT.ownerOf(5585) == 0x5c71031D4Df35370AfC3789708289732144582d0
