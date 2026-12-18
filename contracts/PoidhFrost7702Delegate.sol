// SPDX-License-Identifier: MIT
pragma solidity >=0.8.24 <0.10.0;

interface IPoidhV3 {
    function createSoloBounty(string calldata name, string calldata description) external payable returns (uint256);
    function createOpenBounty(string calldata name, string calldata description) external payable returns (uint256);
    function acceptClaim(uint256 bountyId, uint256 claimId) external;
    function submitClaimForVote(uint256 bountyId, uint256 claimId) external;
    function resolveVote(uint256 bountyId) external;
    function cancelSoloBounty(uint256 bountyId) external;
    function cancelOpenBounty(uint256 bountyId) external;
    function withdrawTo(address recipient) external;
    function bounties(uint256 bountyId)
        external
        view
        returns (
            uint256 id,
            address issuer,
            string memory name,
            string memory description,
            uint256 amount,
            address claimer,
            uint256 createdAt,
            uint256 claimId
        );
}

interface IPoidhClaimNFT {
    function ownerOf(uint256 tokenId) external view returns (address);
    function safeTransferFrom(address from, address to, uint256 tokenId) external;
    function transferFrom(address from, address to, uint256 tokenId) external;
}

/// @title PoidhFrost7702Delegate
/// @notice EIP-7702 delegation target that binds a one-time EOA issuer directly
///         to a user's Smart Contract Wallet (Safe / ERC-4337) on Base.
///         Creation satisfies PoidhV3's `msg.sender == tx.origin`, while all
///         governance & atomic NFT delivery are executed directly by the Smart Wallet.
contract PoidhFrost7702Delegate {
    IPoidhV3 public constant POIDH_V3 = IPoidhV3(0x5555Fa783936C260f77385b4E153B9725feF1719);
    IPoidhClaimNFT public constant POIDH_NFT = IPoidhClaimNFT(0x27E117Cc9A8DA363442e7Bd0618939E3EEEACF6A);

    // Deterministic ERC-7201-style storage slot to avoid collisions
    bytes32 private constant STORAGE_SLOT =
        0x706f6964682e66726f73742e373730322e64656c65676174652e763100000000;

    struct DelegateStorage {
        address owner;
        bool initialized;
    }

    event BountyInitializedAndCreated(
        address indexed smartWalletOwner,
        address indexed issuerAccount,
        uint256 indexed bountyId,
        bool isOpenBounty,
        uint256 amount
    );
    event WinnerConfirmedAndNftDelivered(
        uint256 indexed bountyId,
        uint256 indexed claimId,
        address indexed recipient
    );
    event CancelledAndRefunded(uint256 indexed bountyId, address indexed recipient);

    error OnlySelfInit();
    error AlreadyInitialized();
    error ZeroOwner();
    error NotOwner();

    function _layout() private pure returns (DelegateStorage storage s) {
        bytes32 slot = STORAGE_SLOT;
        assembly {
            s.slot := slot
        }
    }

    modifier onlyOwner() {
        if (msg.sender != _layout().owner) revert NotOwner();
        _;
    }

    function owner() external view returns (address) {
        return _layout().owner;
    }

    function initialized() external view returns (bool) {
        return _layout().initialized;
    }

    /// @notice Called once by the EOA itself inside its EIP-7702 Type-4 transaction.
    function initializeAndCreate(
        address smartWalletOwner,
        string calldata name,
        string calldata description,
        bool isOpenBounty,
        uint256 bountyAmount
    ) external payable returns (uint256 bountyId) {
        if (msg.sender != address(this)) revert OnlySelfInit();
        DelegateStorage storage s = _layout();
        if (s.initialized) revert AlreadyInitialized();
        if (smartWalletOwner == address(0)) revert ZeroOwner();

        s.owner = smartWalletOwner;
        s.initialized = true;

        if (isOpenBounty) {
            bountyId = POIDH_V3.createOpenBounty{value: bountyAmount}(name, description);
        } else {
            bountyId = POIDH_V3.createSoloBounty{value: bountyAmount}(name, description);
        }

        // Sweep any leftover ETH dust straight back to the Smart Wallet
        uint256 leftover = address(this).balance;
        if (leftover > 0) {
            (bool ok, ) = smartWalletOwner.call{value: leftover}("");
            ok; // non-fatal if smart wallet rejects excess dust
        }

        emit BountyInitializedAndCreated(
            smartWalletOwner,
            address(this),
            bountyId,
            isOpenBounty,
            bountyAmount
        );
    }

    /// @notice Bind owner if an EOA created a bounty before delegating via EIP-7702.
    function bindOwnerSelf(address smartWalletOwner) external {
        if (msg.sender != address(this)) revert OnlySelfInit();
        DelegateStorage storage s = _layout();
        if (s.initialized) revert AlreadyInitialized();
        if (smartWalletOwner == address(0)) revert ZeroOwner();
        s.owner = smartWalletOwner;
        s.initialized = true;
    }

    /// @notice Executed directly by Smart Wallet: accepts claim & atomically delivers NFT to Smart Wallet.
    function acceptClaimAndDeliverNFT(uint256 bountyId, uint256 claimId) external onlyOwner {
        address recipient = _layout().owner;
        POIDH_V3.acceptClaim(bountyId, claimId);
        _transferNftTo(recipient, claimId);
        emit WinnerConfirmedAndNftDelivered(bountyId, claimId, recipient);
    }

    function submitClaimForVote(uint256 bountyId, uint256 claimId) external onlyOwner {
        POIDH_V3.submitClaimForVote(bountyId, claimId);
    }

    function resolveVoteAndDeliverNFT(uint256 bountyId) external onlyOwner {
        address recipient = _layout().owner;
        POIDH_V3.resolveVote(bountyId);
        (, , , , , , , uint256 acceptedClaimId) = POIDH_V3.bounties(bountyId);
        if (acceptedClaimId > 0) {
            try POIDH_NFT.ownerOf(acceptedClaimId) returns (address nftHolder) {
                if (nftHolder == address(this)) {
                    _transferNftTo(recipient, acceptedClaimId);
                    emit WinnerConfirmedAndNftDelivered(bountyId, acceptedClaimId, recipient);
                }
            } catch {}
        }
    }

    function cancelAndWithdrawToOwner(uint256 bountyId, bool isOpenBounty) external onlyOwner {
        address recipient = _layout().owner;
        if (isOpenBounty) {
            POIDH_V3.cancelOpenBounty(bountyId);
        } else {
            POIDH_V3.cancelSoloBounty(bountyId);
        }
        POIDH_V3.withdrawTo(recipient);
        emit CancelledAndRefunded(bountyId, recipient);
    }

    function withdrawToOwner() external onlyOwner {
        POIDH_V3.withdrawTo(_layout().owner);
    }

    function deliverNFT(uint256 claimId) external onlyOwner {
        _transferNftTo(_layout().owner, claimId);
    }

    function sweepETH() external onlyOwner {
        uint256 bal = address(this).balance;
        if (bal > 0) {
            (bool ok, ) = _layout().owner.call{value: bal}("");
            require(ok, "Sweep failed");
        }
    }

    function _transferNftTo(address recipient, uint256 claimId) private {
        try POIDH_NFT.safeTransferFrom(address(this), recipient, claimId) {
        } catch {
            POIDH_NFT.transferFrom(address(this), recipient, claimId);
        }
    }

    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC721Received.selector;
    }

    receive() external payable {}
}
