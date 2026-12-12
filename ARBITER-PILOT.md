# Titip pilot — one page for a rekber admin / arbiter

You already do this job: buyer pays you, seller ships, you forward the
money and keep ~1%. Titip keeps you and removes the part where the
money sits in your personal account — the part that makes impersonators
and runaway admins possible.

## What changes for you

- Each order is a Stellar testnet account with three signers: buyer,
  seller, you. Any two can move funds; nobody can alone — including you.
- Before the buyer funds anything, you and the buyer sign both endings:
  refund if the seller never ships, release to the seller if the buyer
  goes silent after shipment. The app verifies those signatures against
  the live account before funding unlocks.
- Your 1% fee is split automatically in the release transaction
  (20 USDC order → seller 19.8, you 0.2). No manual forwarding.
- You sponsor the escrow account reserve (testnet XLM from friendbot,
  returned at close). Buyer lockup beyond the price measured 0.00013 XLM.
- Disputes stay your human call: you plus one party sign a partial split.

## The pilot (15 minutes, no real money)

Testnet only. XLM from friendbot, USDC is a test asset with no monetary
value. Never send mainnet funds, a seed phrase, or a secret key — only
your public `G…` address and signatures from your own Freighter wallet.

1. Install Freighter, switch to testnet, fund from friendbot.
2. Open the app, connect, add the testnet USDC trustline
   (issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`).
3. Buyer creates an order naming you as arbiter; you inspect the decoded
   transaction and co-sign the two defaults.
4. Buyer funds, seller anchors shipment proof, then resolve one path:
   confirm, silence past deadline, or dispute split.
5. Tell us one sentence: would you run a second order, and what confused you?

## Honest limits

Zero external users so far — you would be the first, and we will say so
only with your permission. Two colluding parties can still move funds,
so buyers must choose their arbiter. No rupiah ramp is connected yet;
manual rekber still wins on QRIS convenience today. This is a testnet
pilot to prove the flow with a real admin, not a product launch.

App: https://claracare101-prog.github.io/titip-app/
Guided demo (no wallet): https://claracare101-prog.github.io/titip-app/guided.html
Repo: https://github.com/claracare101-prog/titip
