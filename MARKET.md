# Titip — Market & Differentiation

> Every external claim below carries its source URL. Figures are quoted as
> published; where sources disagree or no public figure exists, we say so
> instead of estimating.

## 1. The behaviour already exists: *rekber* in Indonesia / SEA

*Rekber* (short for *rekening bersama*, "joint account") is Indonesia's
long-running peer-to-peer escrow habit: a trusted third party holds the
buyer's money until the goods arrive, then forwards it to the seller.

- **Origin in forum commerce.** Rekber emerged around 2006 on Kaskus's
  Forum Jual Beli (FJB), after online-fraud cases damaged seller
  reputation and buyers became afraid to trade there; FJB sellers agreed
  to route payments through a neutral third party to restore trust.
  A peer-reviewed history dates the term's spread to 2006, when Kaskus
  trading-forum business was "attacked by online fraudsters," and
  describes the same flow: buyer deposits to the rekber's bank account,
  rekber releases to the seller after shipment and buyer confirmation.
  - https://journal.uinsuku.ac.id/index.php/tawazun/article/download/13997/pdf
  - https://gvpress.com/journals/IJMUE/vol11_no3/38.pdf
- **Still where strangers trade.** Rekber is described today as the
  standard intermediary for forum sales (Kaskus), Facebook Marketplace,
  Telegram communities and Discord — i.e. exactly the channels where no
  marketplace escrow exists.
  - https://www.bayarind.id/blog/apa-itu-rekber/
- **Manual admin model persists.** A current Indonesian rekber platform
  notes that most rekber services in circulation are still manual, run
  over Messenger or WhatsApp — "and some are fake" — which is why it was
  built as an automated alternative.
  - https://infomalang.com/rekening-bersama-rekber-com-malang/
- **Game-account trading is a live niche.** Indonesian game-account
  rekber services run the whole deal in a WhatsApp group guided by an
  admin, with published fee tables (e.g. Rp5,000 on deals under
  Rp100,000 up to a Rp80,000 cap above Rp2,000,000), seller data
  handover within 1 hour of verified payment, and a 3-hour buyer
  inspection window. A 2022 field study of Mobile Legends account
  trading found the rekber is typically the social-media admin
  themselves, charging a fee of **10% of the account price**, usually
  paid by the buyer.
  - https://tamorashop.id/rekber
  - https://id.scribd.com/document/795653481/422-Article-Text-738-1-10-20220216

### What users already pay

| Provider | Published fee | Source |
|---|---|---|
| Rekber.com | 1% up to Rp100,000,000; 0.5% above; Rp10,000 minimum | https://www.rekber.com/jasa-rekber |
| RekberPay | from 1%, Rp2,500 minimum, no signup fee | https://rekberpay.com/about |
| Escrow Indonesia | 1%, Rp500 minimum, only on successful deals | https://www.escrow-indonesia.com/jasa-rekber |
| Game-account admin (study) | 10% of account price | https://id.scribd.com/document/795653481/422-Article-Text-738-1-10-20220216 |

The convergent price point for automated rekber is **~1%** — the same
arbiter fee Titip splits automatically on release. Users are not being
asked to learn a new price, only a safer custody model.

### The failure mode Titip narrows

- The core risk of manual rekber is the holder: a provider without a
  clear identity or reputation "can run away with the money after the
  buyer transfers." Fake-rekber scams impersonate real admins, use
  doctored transfer screenshots, and demand extra "verification" or
  "disbursement" fees.
  - https://stiestekom.ac.id/berita/apa-saja-risiko-yang-perlu-diperhatikan-sebelum-menggunakan-rekening-bersama-20261121093330/2026-11-21
  - https://stiestekom.ac.id/berita/bagaimana-cara-menghindari-penipuan-berkedok-jasa-rekening-bersama-20261121093142/2026-11-21
- Game-account groups on Discord, Telegram and Facebook are
  specifically targeted by fake rekber admins who DM victims with
  look-alike accounts, or sellers who force their own "rekber."
  - https://rekberpay.com/blog/rekber-jual-beli-akun-game
- Academic work on rekber notes many operators run bank-like businesses
  with no legal entity or licence, creating the risk that a fictitious
  operator steals the buyer's deposit; a 2022 legal study likewise
  notes rekber has no clear legal umbrella in Indonesia.
  - https://gvpress.com/journals/IJMUE/vol11_no3/38.pdf
  - https://journal.uinsuku.ac.id/index.php/tawazun/article/download/13997/pdf
- Adjacent fraud is large and documented: East Java police dismantled a
  fake-intermediary ("triangle") online car-sale syndicate in November
  2026 with ~20 victims and reported losses around Rp6–6.5 billion,
  where the scammer posed as the go-between and directed payment to an
  account they controlled. This is not a rekber case per se, but it is
  the same trust gap — a fake middleman — that rekber exists to fill.
  - https://mediaindonesiatimes.id/berita/penipuan-jual-beli-mobil-online-tembus-rp-65-miliar-dibongkar-polda-jatim

In a 2-of-3 multisig account (buyer, seller, arbiter; master weight 0)
no single party — including a fake or fleeing arbiter — can move the
funds alone. That narrows the documented failure mode; it does not
remove it: any two of the three can still move funds, so a seller
colluding with a fake arbiter they supplied can still take the price,
and the buyer must choose the arbiter. It is a structural constraint,
not a reputation promise and not an anti-scam guarantee.

### Market size: what we can and cannot claim

- **No public rekber volume figure was found.** No provider or regulator
  publishes rekber transaction volume, so we do not quote a rekber TAM.
- Context only: Indonesia's e-commerce GMV in 2025 is put at **$71B**
  by e-Conomy SEA 2025 (Google/Temasek/Bain) and **$57.7B** of platform
  GMV by Momentum Works — a $13.3B definitional gap; both agree
  Indonesia is roughly 37% of Southeast Asian e-commerce. These are
  marketplace figures, **not** rekber volume, and most of that GMV
  already sits inside marketplace escrow.
  - https://newsroom.seaprwire.com/press-releases/finance/indonesias-e-commerce-grew-2-2-last-year-or-14-both-numbers-are-published/
  - https://www.marketing-interactive.com/indonesia-s-digital-economy-closes-in-on-us-100b-as-video-commerce-ai-adoption-surge
- The addressable wedge is off-marketplace P2P trade (forums, chat
  groups, game accounts, digital goods, freelance) plus a large
  crypto-familiar population: OJK counted **20.19 million** registered
  crypto investors in Indonesia at end-2025, with Rp482.23 trillion
  traded that year.
  - https://news.bitcoin.com/indonesias-crypto-users-grow-to-20-million-despite-reduced-trading-activity/
- USDC is issued natively on Stellar by Circle (official chain since
  2020), so the settlement asset is not a bridge or wrapped token.
  Asset identity is code + issuer: testnet `USDC` issuer
  `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` (what Titip's pilot uses, no
  monetary value) vs mainnet `USDC` issuer
  `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` (not used or tested by this
  build). Circle retains issuer-level controls — the mainnet issuer's
  `auth_revocable` flag lets Circle freeze a trustline — so "no single
  custodian" describes buyer/seller/arbiter, not the asset issuer.
  - https://stellar.org/press/centre-consortium-announces-stellar-as-an-official-chain-for-usdc
  - https://www.circle.com/multi-chain-usdc/stellar

## 2. Competitors

| | Custody | Fee (published) | Who it's for | Source |
|---|---|---|---|---|
| Manual rekber admin | Admin's personal account | ~1% automated; up to 10% game accounts | Forum/chat P2P | §1 above |
| Rekber.com / RekberPay / Escrow Indonesia | Company / payment-gateway partner | 1% (mins Rp500–10,000) | Indonesian P2P, fiat rails (QRIS/VA/e-wallet) | §1 above |
| Escrow.com | Licensed company holds funds | 2.6% ≤$5,000 (min $50), 2.4% to $50k, 1.9% to $200k; +3.05% card/PayPal ≤$5k; +$25 intl wire | Domains, vehicles, high-value goods; wire-based | https://indiemaker.com/compare-platforms/escrow-com-review |
| Trustless Work (Stellar) | Soroban smart contract (marketed non-custodial) | 0.3% protocol fee per release + integrator platform fee | Developers/platforms integrating milestone escrow via API/SDK | https://www.trustlesswork.com/terms-of-service |
| Zenland (Ethereum) | Smart contract (marketed non-custodial) | 1%, min $0.50, max $50, + Ethereum gas | One-off P2P/B2B USDC/USDT deals | https://docs.zen.land/resources/faq |
| DIY Soroban escrow | Your own deployed contract | Gas + audit burden | Teams who can write/audit Rust contracts | https://dev.to/berkebey01/building-milestone-escrow-crowdfunding-on-soroban-5hc |

Notes on the closest competitor: Trustless Work is Escrow-as-a-Service
on Soroban — milestone escrows, approvals and disputes driven via API
or SDK, mainly USDC on Stellar. A December 2026 comparison, citing
Circle's partner directory, reports **more than 1,200 mainnet escrows
and over $250,000 released by September 2026**, and flags its con as
"Stellar only, so users need Stellar wallets and trustlines."
- https://communityfund.stellar.org/submissions/recNs5mLS2K2GFKVu
- https://stablecoininsider.org/best-stablecoin-escrow-services/

## 3. Titip's differentiation

Titip is not "another escrow contract." It ports the rekber social
pattern — buyer, seller, and a known community arbiter — onto Stellar
**native account features**, with no contract to deploy or audit:

1. **No deployed contract.** Funds sit in a per-order Stellar account
   configured 2-of-3 (buyer/seller/arbiter, master weight 0) using
   Stellar's built-in signer weights and thresholds; transactions can
   bundle 1–100 operations, and time bounds make a transaction valid
   only inside a set window. There is no Soroban bytecode and no
   contract admin key — unlike Trustless Work/Zenland/DIY escrows,
   where custody logic is a smart contract. That removes one audit
   surface, not auditing itself: Titip's library and signing app still
   need security review before any mainnet use, and none has been done.
   - https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions
2. **Two-phase pre-signed defaults.** A refund transaction signed in
   advance with a timebound deadline returns the buyer's money if the
   seller never ships; after shipment is anchored, a second-phase
   deadline governs buyer confirmation. Neither default executes
   itself — after its deadline someone must submit the pre-signed
   transaction (anyone may, within its validity window) — but neither
   side needs a new signature or the arbiter online for that outcome. Pre-authorized /
   time-locked refund transactions are a long-documented Stellar
   escrow pattern (2-party multisig escrow with time-lock recovery).
   - https://galactictalk.org/d/1320-enforce-pre-prepared-transactions
3. **Arbiter fee is automatic and familiar.** The arbiter's 1% — the
   going rekber rate (§1) — is split in the same release transaction,
   not invoiced or trusted to be forwarded. Contrast Escrow.com's
   2.6%-with-$50-minimum schedule, which prices out small P2P deals,
   and manual admins who simply keep whatever was transferred.
   - https://indiemaker.com/compare-platforms/escrow-com-review
4. **Built for the existing channel, not a marketplace.** The arbiter
   role maps 1:1 onto the Telegram/WhatsApp/forum admin users already
   pick; Titip removes that admin's ability to run with the money
   alone while keeping their dispute role (two-party collusion
   remains possible, §1). Trustless Work targets platforms
   integrating an API; Zenland targets Ethereum USDC/USDT deals with
   gas costs; neither is packaged as a consumer rekber replacement for
   SEA chat commerce.
   - https://www.trustlesswork.com/terms-of-service
   - https://docs.zen.land/resources/faq

## 4. Honest limits (what we do not claim)

- **2-of-3 multisig escrow itself is not new** — it was demoed on
  Stellar as early as a 2021 hackathon project. Titip's claim is the
  rekber-shaped product around it (two-phase pre-signed deadlines,
  automatic arbiter fee, SEA P2P positioning), not the primitive.
  - https://devpost.com/software/escrow-system-on-stellar-network
- **Titip is not the cheapest escrow on Stellar.** Trustless Work's
  0.3% protocol fee undercuts a 1% arbiter fee; the 1% pays a human
  arbiter the community already trusts, which is the rekber model.
  - https://www.trustlesswork.com/terms-of-service
- **No rekber TAM is quoted**, because none is published (§1). E-commerce
  GMV and crypto-investor counts are context, not addressable market.
- **Fiat on/off-ramp and local licensing are out of scope** for the
  hackathon build; incumbent rekber platforms win today on QRIS/VA/
  e-wallet rails (e.g. RekberPay lists QRIS, virtual account, GoPay/
  OVO/DANA/ShopeePay).
  - https://enterprise.rekberpay.com/llms-full.txt
