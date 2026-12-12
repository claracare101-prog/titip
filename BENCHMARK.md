# Benchmark — one full sponsored order (Stellar testnet)

Measured 2026-12-12 with `node scripts/benchmark.mjs`
(raw data: `docs/benchmark-2026-12-12.json`). One complete rekber order on the
sponsored/atomic path: fresh friendbot accounts, buyer buys 20 USDC
testnet on the DEX, `openOrder` creates the empty 2-of-3 escrow with
arbiter-sponsored reserves, builds and verifies the pre-signed two-phase
defaults off-chain, and only then funds the price; seller anchors the
shipment proof; buyer+seller release (1% arbiter fee = 0.2 USDC taken
from the price, seller receives 19.8 USDC) and the escrow merges back to
the arbiter.

**Read this before quoting any number:**

- **n=1 run, testnet only.** Testnet fees sit at the protocol base fee
  (100 stroops/op at measurement time). They are **not a
  mainnet quote** — mainnet fees depend on surge pricing at inclusion.
- **Ledger close is ~5 seconds.** Submit→ledger wall-clock mostly
  reflects where in the ledger cycle a submission landed, so treat
  differences smaller than one ledger interval as noise.
- Friendbot funding is testnet-only setup paid by friendbot. USDC
  trustlines are one-time per account; accounts that already trust USDC
  skip them. Setup is reported separately from the order itself.
- The 1% arbiter fee is a product fee inside the price, not a network
  fee, and is not part of the fee totals below.

## Order transactions (4 tx, 28 ops, 2800 stroops = 0.0002800 XLM network fees)

| Step | Tx | Ops | Fee (stroops) | Fee (XLM) | Fee payer | Submit→ledger (s) | Ledger |
|---|---|---:|---:|---:|---|---:|---:|
| create sponsored escrow (empty, 2-of-3) | [7b7be19c…](https://stellar.expert/explorer/testnet/tx/7b7be19cd8092fd6a0eca29a7d2a882052348f63093b236d2ed81f3cb2d46775) | 12 | 1200 | 0.0001200 | buyer | 3.98 | 6214178 |
| fund price into escrow (atomic last step) | [f70a8250…](https://stellar.expert/explorer/testnet/tx/f70a82504b70bb404bef55f45f4ddea3049807bea314638b15a1d3845801812b) | 1 | 100 | 0.0000100 | buyer | 4.58 | 6214179 |
| confirm shipment (proof hash, sponsored) | [16dbc9bd…](https://stellar.expert/explorer/testnet/tx/16dbc9bdd1d760ebcc46863b78aab79ee2a8999eae130855f556609e11f53d4a) | 3 | 300 | 0.0000300 | escrow | 3.99 | 6214180 |
| release to seller + close escrow (merge) | [b6eff604…](https://stellar.expert/explorer/testnet/tx/b6eff60411e4d21136a00061ed437afecf5619cff9140c43fb42ad49fbe8afa8) | 12 | 1200 | 0.0001200 | escrow | 4.04 | 6214181 |

Building and verifying the two pre-signed defaults (phase-1 refund,
phase-2 auto-release) happens off-chain inside `openOrder`
(9.66 s wall for create + defaults + fund): 0 transactions,
0 network fee.

Lock→release: **10 s** between the funding tx ledger
close (2026-12-12T16:55:47Z) and the release tx ledger close
(2026-12-12T16:55:57Z), including the shipment-proof step and
account snapshot reads in between — an upper bound on user-perceived
time for a happy-path order, not a protocol minimum.

## Reserve lockup (who locks what, beyond the price)

Base reserve at measurement: 0.5000000 XLM per entry.

| | Before order | After funding | After proof | After release |
|---|---:|---:|---:|---:|
| Buyer sponsoring entries | 0 | 0 | 0 | 0 |
| Arbiter sponsoring entries | 0 | 9 | 10 | 0 |
| Arbiter sponsored-reserve lockup | 0 XLM | 4.5000000 XLM | 5.0000000 XLM | 0 XLM |
| Escrow sponsored entries | — | 9 | 10 | closed |
| Escrow balance | — | 20.0000000 USDC + 0.1000000 XLM | 20.0000000 USDC + 0.0999700 XLM | merged |

The buyer locks the 20 USDC price and sponsors **zero** escrow
reserves. The arbiter locks 4.5000000 XLM of sponsored reserves
(9 entries × 0.5000000 XLM; one more entry for the shipment
proof) plus a 0.1000000 XLM fee buffer in the escrow. Sponsored
reserves are locked, not spent: closing the escrow returned sponsoring
to 0, and the buffer merged back to the arbiter minus the escrow-paid
network fees for the proof and release transactions. Sponsoring is not
a bond — it cannot be slashed and does not stop a fake seller+arbiter
colluding (see README).

## One-time setup (4 tx, 4 ops, 400 stroops = 0.0000400 XLM, excl. friendbot)

| Step | Tx | Ops | Fee (stroops) | Fee (XLM) | Fee payer | Submit→ledger (s) | Ledger |
|---|---|---:|---:|---:|---|---:|---:|
| USDC trustline (buyer) | [a55d4c67…](https://stellar.expert/explorer/testnet/tx/a55d4c671c72cdaa21a8dd8af05ae527a1800bf12a9773aec32847503276d2dd) | 1 | 100 | 0.0000100 | buyer | 2.38 | 6214174 |
| USDC trustline (seller) | [49633e1f…](https://stellar.expert/explorer/testnet/tx/49633e1f6a17231088ac9faa85440e08760b710af5a73c40944eceab9a809ae1) | 1 | 100 | 0.0000100 | seller | 4.79 | 6214175 |
| USDC trustline (arbiter) | [44536fe7…](https://stellar.expert/explorer/testnet/tx/44536fe7f393190d4772cd48fba699e8fefedd75d6d993982d5aa01bb42264de) | 1 | 100 | 0.0000100 | arbiter | 4.38 | 6214176 |
| buyer buys 20 USDC (DEX path payment) | [4f9e4835…](https://stellar.expert/explorer/testnet/tx/4f9e4835ff2db80de6e689b12dd7d581955c0071647c2dd5f09e0f6d8f35ba8e) | 1 | 100 | 0.0000100 | buyer | 5.10 | 6214177 |

Friendbot (testnet only, fees paid by friendbot): 3 tx,
300 stroops total.

| Step | Tx | Ops | Fee (stroops) | Fee (XLM) | Fee payer | Submit→ledger (s) | Ledger |
|---|---|---:|---:|---:|---|---:|---:|
| friendbot fund buyer | [9613244d…](https://stellar.expert/explorer/testnet/tx/9613244d884e62873ef857fc3005e964e290ea2ddf56fc41de6950db0c5296e7) | 1 | 100 | 0.0000100 | friendbot | 5.61 | 6214171 |
| friendbot fund seller | [6621fb43…](https://stellar.expert/explorer/testnet/tx/6621fb43b512dce5283c227f822997914b7962b81aeb4589f034bb5e1b7b7ffc) | 1 | 100 | 0.0000100 | friendbot | 2.69 | 6214172 |
| friendbot fund arbiter | [d27cc550…](https://stellar.expert/explorer/testnet/tx/d27cc550ae8e29e808f1d7eac901f14b01bc44d7ed1b1632573fdd3082b08206) | 1 | 100 | 0.0000100 | friendbot | 5.43 | 6214173 |

## Totals

| Scope | Tx | Ops | Network fees (stroops) | Network fees (XLM) |
|---|---:|---:|---:|---:|
| Order (create + fund + proof + release) | 4 | 28 | 2800 | 0.0002800 |
| Setup (trustlines + DEX buy) | 4 | 4 | 400 | 0.0000400 |
| Friendbot (testnet only) | 3 | 3 | 300 | 0.0000300 |
| Everything | 11 | 35 | 3500 | 0.0003500 |

Accounts (public keys; secrets were generated in-process, never stored):
buyer `GBIPPFMJFBQJJ6Q3BNEOPXKXCPEM7HAWMY4TEU63FE4IWMRRZSSRGDDM`, seller `GC3VZPK2ZEBQP35LHIJRBTS3YTDUNIJAYWCY3QAFHJ2MVGRJMP3EN333`,
arbiter `GCCQI3J64LP6QYLJB6L3Q555TGZ2PHKUQBI4DRRVTRBWXPKSFYQW73P6`, escrow `GAFAKNUTC6QM7265DHRKUGYNX2MMXFRN4FEMNZTNGHPM67TQHVDQUQBW` (closed).
Order id `BENCH-MXKNNZVV`.

Reproduce: `node scripts/benchmark.mjs` — fresh accounts and a fresh
order every run; it rewrites this file and writes a dated JSON under
`docs/`. Numbers will differ run to run, mainly in wall-clock.
