# Titip — rekber escrow where the middleman never holds the money alone

**Live app:** https://claracare101-prog.github.io/titip-app/ ·
**Guided demo (no wallet, 2 min):** https://claracare101-prog.github.io/titip-app/guided.html ·
**Videos:** https://claracare101-prog.github.io/titip-app/demo.html ·
**Pilot call:** https://github.com/claracare101-prog/titip/issues/1

![Titip order flow](docs/flow.gif)

| | |
|---|---|
| ![Escrow for strangers](docs/screenshot-1.png) | ![Two defaults signed before the seller moves](docs/screenshot-2.png) |

## The problem is already solved socially — badly

Buy a used phone or game account from a stranger in Indonesia and you
won't pay the seller first. You pay a **rekber** — often the admin of
the WhatsApp, Telegram or forum group — who holds the money until the
goods arrive, forwards it, and keeps ~1%. This dates to Kaskus forum
trading around 2006; automated providers now charge the same ~1%. It
breaks one familiar way: the middleman, or someone impersonating a
known admin, vanishes with money sitting in one personal account.
Sources and competitor detail: [MARKET.md](MARKET.md). No published
rekber volume exists, so we invent no TAM.

## What Titip changes

Titip keeps the admin and removes the personal account. Each order
gets a Stellar **testnet** account — buyer, seller, arbiter as 2-of-3
signers, master key weight 0 — so nobody moves the price alone:

1. **Empty escrow first.** The arbiter sponsors the account reserve
   (CAP-33); measured buyer lockup was 0.00013 XLM of network fee
   instead of a 5.01 XLM deposit, and sponsorship returns to 0 at close.
2. **Both endings pre-signed before funding.** Buyer+arbiter sign the
   refund-if-never-ships and release-if-buyer-silent defaults; the app
   verifies them against the live account (signers, amounts, 1% split,
   sequences, windows) and only then unlocks funding. Arbiter won't
   sign → buyer never pays.
3. **Shipment proof voids the refund.** Anchoring the proof hash
   through the escrow consumes the refund's sequence number. The hash
   proves the fingerprint was recorded then — not that goods shipped;
   judging evidence stays the arbiter's human job.
4. **Defaults anyone can submit.** After a deadline, the pre-signed
   outcome is submittable by anyone, rejected by the network before it.
   It does not execute itself; a keeper (`scripts/keeper.mjs`, holds
   only the pre-signed XDR queue, no party keys) submits on time.
5. **Arbiter identity bound per order.** Seller and arbiter sign a
   handle↔key binding (SEP-53); its hash is folded into the on-chain
   terms, so a fake admin is detectable before funding. Binding proves
   the key claims the handle — check the handle in its real channel.

Release splits automatically: seller 19.8, arbiter 0.2 on a 20 USDC
order. Disputes split partially with arbiter + one party. No contract
to deploy, no server holding party keys in the three-party app — each
party signs from their own Freighter after inspecting decoded contents.
Native Stellar operations only.

Settlement asset is testnet Circle USDC, issuer
`GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` (no monetary
value; verify issuer, not just code). Mainnet USDC is a different asset
and is not used or tested here.

## Why not the alternatives

Escrow.com is a licensed custodian at 2.6% (min $50) — priced for
cars and domains, not a Rp300,000 phone. Trustless Work is Soroban
escrow-as-a-service at 0.3% protocol fee, built for platforms to
integrate; Titip is built for the community admin who already
arbitrates, with no contract and a 1% fee that matches what rekber
users already pay. Rupiah cost comparison, ramp included:
[COSTS-IDR.md](COSTS-IDR.md). Measured timing/fees:
[BENCHMARK.md](BENCHMARK.md).

## Run it

Node 20+. No keys or accounts needed; the demo creates fresh testnet
accounts and funds them from friendbot.

```bash
npm install
npm run demo        # one full USDC order, tx hash per step
npm run ui          # clickable order page, localhost:4173
npm test            # lone-signer theft, refund, USDC+fee, deadlines
npm run test:all    # + sponsored reserves, phase-2, atomic openOrder
npm run ci          # offline unit tests + syntax (CI gate)
```

On-chain proof for every claim above: [PROOF.md](PROOF.md).

## Honest limits

- **Testnet only, unaudited, not mainnet-ready.** Threat model, collusion/issuer-freeze/keeper-liveness limits: [SECURITY.md](SECURITY.md). Zero external users
  so far; the pilot ([PILOT.md](PILOT.md), [ARBITER-PILOT.md](ARBITER-PILOT.md), [TRACTION.md](TRACTION.md))
  is how that changes. Mainnet gates — audit, licensed IDR ramp,
  legal opinion, keeper uptime, arbiter identity — are listed with
  pass conditions in [MAINNET.md](MAINNET.md).
- **Two colluding parties can still move funds.** That is what 2-of-3
  means. The buyer must choose the arbiter; never accept the seller's.
- **Circle keeps issuer-level control** (`auth_revocable` can freeze a
  trustline). "No single custodian" covers buyer/seller/arbiter, not
  the asset issuer.
- **Rupiah ramp is the hard part.** Manual rekber wins today on
  QRIS/e-wallet convenience. Until a licensed partner exists, Titip's
  edge is only that the middleman cannot run off alone.
- The local demo UI holds ephemeral keys to make the flow clickable;
  never use that pattern with real funds. The deployed app is static
  and each party signs in their own wallet.
- CI: CodeQL default setup runs on push; the full test workflow sits
  in `docs/ci-workflow.yml` because GitHub rejects workflow pushes
  from a token without the `workflow` scope (verified 12 Dec 2026).

## Layout

- `src/titip.js` — escrow, two-phase defaults, dispute split, decoder
- `src/sponsored.js` — CAP-33 sponsored reserves, atomic `openOrder`
- `src/keeper.js` + `scripts/keeper.mjs` — deadline submitter
- `src/identity.js` — handle↔key binding into the terms hash
- `app/` — deployed three-party app + guided demo + video page
- `public/sign.html` — Freighter signing with XDR inspection
- `demo.js`, `server.js`, `test/` — CLI demo, local UI, testnet tests

---

**Ringkasnya (ID):** rekber tetap, tapi uangnya tidak lagi dipegang
perantara sendirian. Dana terkunci 2-dari-3 (buyer, seller, arbiter)
di Stellar testnet; dua akhir deadline ditandatangani buyer+arbiter
sebelum buyer mendanai; cadangan akun disponsori arbiter; fee arbiter
1% terpotong otomatis saat rilis; hash bukti kirim ter-anchor
on-chain. Kolusi dua pihak tetap bisa — buyer wajib memilih arbiter
sendiri. Ini testnet, belum diaudit, belum ada pengguna eksternal;
pilot gratis 15 menit: [PILOT.md](PILOT.md).
