# poidh.frost — Smart Wallet Frontend & EIP-7702 Compatibility Layer

Non-custodial, bytecode-aware smart wallet frontend for poidh on Base, supporting EIP-7702 Smart Accounts, ERC-4337 accounts, Safe v1.4.1 (Built-in + Safe Apps), Coinbase Wallet / Smart Wallet, WalletConnect v2, and EIP-6963 browser wallets without modifying any existing poidh contracts.

- Live App: https://poidh-frost-wallet.vercel.app
- GitHub Repo: https://github.com/andryaoe/poidh-frost-wallet
- Safe App Manifest: https://poidh-frost-wallet.vercel.app/manifest.json
- Open Graph Card: https://poidh-frost-wallet.vercel.app/og-image.png
- Target Bounty: https://poidh.xyz/base/bounty/1608

## Live Contracts (Base Mainnet - 8453)
- Deployed PoidhFrost7702Delegate: https://basescan.org/address/0x700a5a25f9bb51970da6d95f370457917a722259
- PoidhV3 (Unmodified): 0x5555Fa783936C260f77385b4E153B9725feF1719
- PoidhClaimNFT (Unmodified): 0x27E117Cc9A8DA363442e7Bd0618939E3EEEACF6A

## Dual-Mode Architecture (eth_getCode Classifier)
- Mode A — EIP-7702 Smart Accounts (0xef0100...) & EOAs: Direct 1-address execution (SmartWallet == issuer == NFT home) with zero intermediaries.
- Mode B — Contract Smart Wallets (ERC-4337 / Safe / Coinbase Smart Wallet): Funds a one-time EIP-7702 bridge (PoidhFrost7702Delegate.initializeAndCreate) which locks owner = SmartWallet in ERC-7201-style storage, creates the bounty on PoidhV3 (satisfying msg.sender == tx.origin), and sweeps excess dust back to SmartWallet. All governance (acceptClaimAndDeliverNFT, submitClaimForVote, resolveVoteAndDeliverNFT, cancelAndWithdrawToOwner) is executed directly by the Smart Wallet on-chain, atomically delivering PoidhClaimNFT straight to SmartWallet.

## Setup & Testing

    npm install
    npm run build
    npm run dev

To compile or deploy contracts/PoidhFrost7702Delegate.sol:

    node scripts/deploy-7702-delegate.mjs

## Security Assumptions, Limitations & Tradeoffs
- Anti-Frontrunning: initializeAndCreate enforces msg.sender == address(this) and a one-time initialized lock so no third party can hijack owner assignment on an EIP-7702 authorization.
- Non-Custodial: Draft resolution (/api/draft) and RPC proxying (/api/rpc) are stateless; keys remain strictly client-side and on-chain ownership transfers permanently to the Smart Wallet upon creation.
- One-Shot Bridge per Contract Bounty: Each new contract-wallet bounty rotates to a fresh ephemeral bridge while all past bounties remain permanently governed on-chain by the Smart Wallet.
- Open Bounty Voting: When everHadExternalContributor(bountyId) is true, confirming a winner triggers submitClaimForVote, followed by resolveVoteAndDeliverNFT once voting ends.

## Verified End-to-End Base Mainnet Walkthrough Evidence

### Proof 1: ERC-4337 Smart Contract Wallet (EIP-7702 Owner-Bound Bridge)
- ERC-4337 Smart Wallet: 0x5c71031D4Df35370AfC3789708289732144582d0
- One-Time EIP-7702 Bridge Issuer: 0xf01C0258118EacEB484357C5fFb8d05249eadA02
- Live Bounty: https://poidh.xyz/base/bounty/1616 (on-chain bountyId: 630)
- Create Bounty (EIP-7702 Type-4 initializeAndCreate): https://basescan.org/tx/0x37859bfff850cf345e1877daf4ef12d842223eebac47e46277ef307c9d2d2da2
- Claim Submitted (claimId: 5585): https://basescan.org/tx/0xf72d06e9bc7508899d1c9aef6446c02cfe8bf0f79fe39d51fb5b66128c3b5076
- Confirm Winner & Atomic NFT Delivery (ERC-4337 EntryPoint v0.6 UserOp): https://basescan.org/tx/0x8ee49077e0933c528fcb3199e6b5f5d8a82d89c07f102944af07b5fd6b906410
- Final Verification: PoidhClaimNFT.ownerOf(5585) == 0x5c71031D4Df35370AfC3789708289732144582d0

### Proof 2: EIP-7702 Smart Account (Direct 1-Address Native Mode)
- EIP-7702 Smart Account (0xef0100612373...): 0x9E6C590252aF9ebB8c97C962E1faDe65E5F23901
- Live Bounty: https://poidh.xyz/base/bounty/1620 (on-chain bountyId: 634)
- Create Bounty (Direct from EIP-7702 Smart Account): https://basescan.org/tx/0x53b3fbdd34d436b6d92071b8b2d11fc33b0dcb8adf58f0572a9d504b5eadce75
- Claim Submitted (by EIP-7702 account 0xbaf2f4...4538, claimId: 5643): https://basescan.org/tx/0xf1c8307d391e8a8cb88420b04f025e79624672e0bafe24267dfc7b3d6f4eee04
- Confirm Winner & Direct NFT Delivery: https://basescan.org/tx/0x9c74291248a35ed5366f95564966798a170d7bed7006d58e2143982c113be4cf
- Final Verification: PoidhClaimNFT.ownerOf(5643) == 0x9E6C590252aF9ebB8c97C962E1faDe65E5F23901
