# Titip — on-chain proof (testnet, 12 Dec 2026)

Every run below was made by the team on Stellar testnet and is publicly
verifiable. This is proof of mechanism, not traction: zero external
users so far (see TRACTION.md). Testnet USDC issuer:
`GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` (Circle testnet,
no monetary value). Mainnet USDC is a different asset
(`GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`) and is not
used or tested by this build.

## Atomic sponsored order (the current flow)

- Empty escrow created, arbiter sponsoring reserves:
  https://stellar.expert/explorer/testnet/tx/43a0bb0cb29f944eb3ef7b871743fef3ecbf2777652d1d3ec8297c922a0f97ff
- Buyer funds only after both pre-signed defaults verify:
  https://stellar.expert/explorer/testnet/tx/f3ad7cae4f41c0efe6f0063cd7d1967234bd0d1954d83588ad4284c20df4faae
- Shipment proof hash anchored (voids phase-1 refund):
  https://stellar.expert/explorer/testnet/tx/c5e1ede098c0838295b55ebe834bd68ecd4d9f3d83dfe921cc29399ccc74e36b
- Phase-2 release after confirmation deadline, seller 19.8 / arbiter
  0.2 USDC, sponsoring 9→0:
  https://stellar.expert/explorer/testnet/tx/2504e9cfc2787994a0296fabe4d034e99d3675fc5f94c9696416e68bc77acb6a

## Sponsored reserves (CAP-33)

Buyer lockup 0.00013 XLM (network fee) vs 5.01 XLM unsponsored;
arbiter sponsoring 9 subentries during the order, 0 after close.

- Escrow: https://stellar.expert/explorer/testnet/tx/0c076a9315f25662d138c71372977a6938c65c138ccddf79bdc0ea99ee4606b5
- Release 19.8/0.2: https://stellar.expert/explorer/testnet/tx/ad43496a5804b7b3982675be5773f02b445586bd8339b6228b66f725ee541034

## Keeper + identity binding

- Escrow with `titip:ident` on-chain:
  https://stellar.expert/explorer/testnet/tx/57373ee3bc87adcb700efbf708314c646ab774f9ef0cc23d6b289c525f74be60
- Keeper CLI (queue of pre-signed XDR only, no party keys) submits
  phase-1 refund after ship deadline:
  https://stellar.expert/explorer/testnet/tx/681b521423dc41ac36511a72963960bc3600f842884a180f07f6ccbe979ed2c2
- Keeper submits phase-2 auto-release, seller 19.8 / arbiter 0.2:
  https://stellar.expert/explorer/testnet/tx/3995405204790986e8cdaea978f2344cd0b5ae5479adc9d9ab48bbe3d85dfca7

## Earlier runs (v1 unsponsored, two-phase design history)

- Buyer swaps XLM → 20 USDC on Stellar DEX:
  https://stellar.expert/explorer/testnet/tx/be0f6c7e18db637e306beee5a307ef6ede5b11dda920cbe9b2a28b757ee50f8a
- Escrow created + locked 2-of-3 + deadline:
  https://stellar.expert/explorer/testnet/tx/27c167527ef21186499e8c8ba59e153195f875bd2e8ababf910611c4b9b54e58
- Proof hash anchored:
  https://stellar.expert/explorer/testnet/tx/726ba5c9436b53c703a5ff3f917ae4af5647029ea3729cd55b607243a60c282a
- Release 19.8 + fee 0.2 + escrow closed:
  https://stellar.expert/explorer/testnet/tx/69d9d8dbfa1099a495905638a8486b3f0f9516cd3adba84a1a94b2883046abeb
- Pre-signed deadline refund after deadline:
  https://stellar.expert/explorer/testnet/tx/065c7c978d80fce6624d909b5680f31f7440b815ec4755367badf4468a2afecd
- Shipment proof voids phase-1 refund:
  https://stellar.expert/explorer/testnet/tx/4118b92d98403618f3cab18ee02c15aa15a8abb878625fdf4b93a743c4a13edc
- Shipment proof (final design): 
  https://stellar.expert/explorer/testnet/tx/d5295cfb82d4a0a6d8eeb371989e3dea0b0ac30743e7fbd2094163c05f655be9
- Auto-release after confirmation deadline, 19.8/0.2:
  https://stellar.expert/explorer/testnet/tx/5a8819631a2ce658910096d20059b19bd8b101d502649727ee08c4e134862850

Reproduce: `npm install && npm run demo` (fresh testnet accounts,
prints fresh tx hashes) or `npm run test:all`.
