# Titip — IDR Ramp Evidence & All-In Cost

> Researched from public official pages only, accessed 12 Dec 2026. No login
> was used, so anything a platform only shows inside its app is marked
> **NOT PROVEN**. Titip today is testnet-only; the mainnet column below is a
> hypothetical model, not a live service or a price quote.

## 1. Can an Indonesian user ramp IDR ⇄ USDC-on-Stellar today?

**Short answer: NOT PROVEN for every platform checked.** Indodax,
Tokocrypto, Pintu, Reku and Pluang all list USDC and/or XLM as tradable
assets, but none of their public pages states that USDC can be deposited or
withdrawn **on the Stellar network specifically**. Network choice and the
per-network withdrawal fee/minimum are shown only after login (Indodax and
Pintu say this explicitly). Listing "USDC" proves nothing about the chain —
the same ticker on Ethereum/Tron/BSC is not Stellar USDC and cannot fund a
Titip escrow. Until someone verifies the network list in-app (or a platform
publishes it), Titip has **no proven IDR on/off-ramp**.

| Platform | USDC / XLM listed (public) | USDC deposit/withdraw **on Stellar** | Published IDR-side fees |
|---|---|---|---|
| Indodax | USDC/IDR and XLM/IDR pairs exist | **NOT PROVEN** — withdrawal fee "varies by network", shown in Wallet after login; crypto deposits free | IDR deposit VA Rp1,554–3,330; QRIS 0% ≤Rp100k, 0.7% above (from 8 Dec 2026); GoPay 1.44%; IDR withdrawal Rp10,000 flat, min Rp100,000 |
| Tokocrypto | USDC/IDR pair exists | **NOT PROVEN** — no public per-network list found | Buy total 0.2222% taker / 0.1222% maker; sell total 0.4322% / 0.3322% (incl. 0.21% final income tax + ICEx fee); USDT-pair trades 0.4044%; IDR withdrawal Rp10,000; QRIS/e-wallet deposit 2% |
| Pintu | USDT/USDC marketed; XLM listed | **NOT PROVEN** — "select blockchain network" in app; send fee = blockchain fee, amount shown in app | Basic app: no separate fee, cost in spread (unpublished %); Pintu Pro spot maker 0.12% / taker 0.17% + 0.00555% CFX + 0.21% tax on sell; IDR withdrawal Rp4,500 flat, min Rp50,000 |
| Reku | Coin-status page: USDC and XLM deposit/withdraw/buy/sell all "Active" (network not named) | **NOT PROVEN** — status page names no network | Lightning 0% fee (spread in price, unpublished %); Pro 0.10% + tax/CFX; IDR withdrawal free + Rp6,500 bank admin, min Rp30,000 |
| Pluang | USDT-centric; XLM traded | **NOT PROVEN** — token/network/fee list is in-app | Instant order: no separate fee, floating spread in price; Advanced maker 0.10% / taker 0.15% + 0.00555% CFX; IDR withdrawal first/month free, then Rp4,995 |

Sources (all accessed 12 Dec 2026):

- Indodax fees: https://help.indodax.com/hc/en-us/articles/4416646599705-Details-of-Transaction-Fees-on-INDODAX
- Indodax network list is login-only: https://help.indodax.com/hc/en-us/articles/40299213186969-How-do-I-know-the-coin-network-available-on-Indodax
- Tokocrypto fees: https://support.tokocrypto.com/hc/en-us/articles/360004044591-Tokocrypto-Transaction-Fee-Details
- Pintu Pro fees: https://pintu.co.id/en/faq/spot-trading-at-pintu-pro
- Pintu IDR withdrawal: https://pintu.co.id/en/faq/rupiah-withdrawals-at-pintu-how-to-limits-fees-troubleshooting
- Pintu send/network: https://pintu.co.id/en/faq/how-to-send-crypto-assets-fees-at-pintu
- Reku coin status: https://reku.id/en/status
- Pluang fees: https://pluang.com/faq/other-issues-general/about-pluang-general/berapa-biaya-transaksi-di-pluang
- Pluang Plus / IDR withdrawal: https://pluang.com/en/faq/marketing-program/pluang/benefit-pluang-plus

### QRIS comparator (Bank Indonesia, official)

QRIS is what incumbent rekber platforms accept, so its merchant cost is the
honest benchmark for "moving IDR". Bank Indonesia sets the Merchant Discount
Rate (MDR), borne by the merchant and not chargeable to the consumer:
micro merchants 0% up to Rp500,000 and 0.3% above; small/medium/large
merchants 0% up to Rp100,000 and 0.7% above; education 0.6%, fuel stations
0.4% (above Rp100,000). MDR is a payment-acceptance cost, **not** an escrow
fee — a rekber still charges its own ~1% on top (see MARKET.md).
https://www.bi.go.id/id/publikasi/ruang-media/cerita-bi/Pages/mdr-qris.aspx
(accessed 12 Dec 2026; page updated 19 Oct 2026)

## 2. All-in cost model (hypothetical mainnet Titip)

Assumptions, explicit because several inputs are unproven:

- FX: Rp18,387/USD (BI JISDOR, 10 Dec 2026) —
  https://www.ceicdata.com/en/indonesia/rupiah-conversion-rate-bank-indonesia-bi/foreign-exchange-rate-bank-indonesia-jisdor
  (accessed 12 Dec 2026).
- **A — Manual/automated rekber:** 1% flat (convergent published rate,
  MARKET.md §1; note some providers add minimums, e.g. Rekber.com
  Rp10,000 min, which would raise the Rp300k row to Rp10,000).
- **B — Titip mainnet (hypothetical):** 1% arbiter fee + ramp in/out priced
  at Tokocrypto's published totals (buy 0.2222% taker, sell 0.4322% taker,
  tax included) + **assumed** 0.10% spread/slippage each side (0.20% total;
  no platform publishes its USDC/IDR spread, so this is an assumption, not
  evidence) + flat Rp1,665 VA deposit (cheapest Indodax VA) + Rp10,000 IDR
  withdrawal + Stellar network fees. Stellar's minimum base fee is 100
  stroops = 0.00001 XLM per operation
  (https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering,
  accessed 12 Dec 2026); even 5 transactions cost ~0.00005 XLM — under
  Rp1 at any recent XLM price, so it rounds to zero. Excluded: the
  refundable XLM base reserve locked in the escrow account/trustline
  (capital lock-up, not a fee) and any per-network USDC withdrawal fee,
  which is **NOT PROVEN** to exist at any price because the Stellar route
  itself is not proven (§1).
- **C — Escrow.com:** 2.6% with $50 minimum up to $5,000
  (https://www.escrow.com/domains, accessed 12 Dec 2026); the $50 minimum
  binds at all three ticket sizes. Excludes wire/card surcharges and FX
  conversion, so C is understated.

| Order | A: rekber 1% | B: Titip + IDR ramp (hypothetical) | C: Escrow.com ($50 min) |
|---|---|---|---|
| Rp300,000 | Rp3,000 (1.00%) | **Rp17,228 (5.74%)** | Rp919,350 (306%) |
| Rp1,000,000 | Rp10,000 (1.00%) | **Rp30,209 (3.02%)** | Rp919,350 (91.9%) |
| Rp5,000,000 | Rp50,000 (1.00%) | **Rp104,385 (2.09%)** | Rp919,350 (18.4%) |

## 3. Honest reading

- **On price alone, Titip-with-ramp loses to manual rekber at every ticket
  size modelled.** Both charge the same 1% arbiter/rekber fee; Titip then
  adds two conversions, two spreads and flat bank fees. At Rp300k the flat
  Rp11,665 of deposit+withdrawal fees alone is 3.9% of the order. Anyone
  claiming Titip is "cheaper" for an IDR-in/IDR-out user is wrong on
  current published fees.
- **Titip only reaches price parity (~1%) for users who already hold
  Stellar USDC** — ramp cost already sunk or never incurred — and there
  the pitch is custody (no single party can run with the funds), not cost.
  That is a crypto-native niche, not the mass rekber market.
- **Versus Escrow.com, Titip wins trivially** at Indonesian P2P ticket
  sizes, but that comparison flatters Titip: Escrow.com's $50 minimum was
  never aimed at Rp300k–5jt deals.
- **The binding constraint is §1, not the fee table:** no licensed
  Indonesian platform publicly proves a Stellar-network USDC route, so
  column B is arithmetic on an unproven ramp. Closing that gap (in-app
  verification, a published network list, or a Stellar anchor/SEP-24
  partner) matters more than shaving basis points.

## 4. Update 13 Dec 2026 — a Stellar-native IDR anchor exists, on testnet

lolipay describes itself as a peer-to-peer IDR ⇄ USDC-on-Stellar ramp:
SEP-1/10/12/24, per-trade Soroban escrow, rupiah leg settled directly
between user and a staked liquidity provider over bank transfer / QRIS /
e-wallet (https://lolipay.app/anchor, accessed 13 Dec 2026). Its own
integration page states the network passphrase is the Stellar **test**
network, the published asset status is `test`, and `is_asset_anchored`
is `false`. So this does **not** close §1: no licensed mainnet IDR ramp
is proven, and nobody should pay real rupiah for testnet USDC.

What it does change is the integration shape. A SEP-24 anchor with the
same testnet USDC issuer Titip already uses means a future mainnet
version has a standard ramp interface to plug into — deposit/withdraw
interactive flows inside the same wallet session — instead of sending
users to an exchange and hoping the network list includes Stellar.
Gates before any real use: mainnet deployment, published fees/limits,
Indonesian licensing status of the operator and its liquidity
providers, and a completed small-value round trip verified on-chain.
Until then Titip's honest claim stays: testnet ramp in-app, rupiah
ramp not connected.
