# Titip — what mainnet would actually take

Status, 12 Dec 2026: testnet only, unaudited, zero external users, no
mainnet funds have ever moved through this code. Nothing below is a
partnership, a licence, or legal advice — we have none of the three.
This file exists so "mainnet later" is a list of gates with numbers,
not a hand-wave. Until every gate in §7 passes, Titip stays on testnet.

## 1. The asset switch is not a config flip

On Stellar an asset is code **plus issuer**. The pilot settles in
testnet USDC, issuer
`GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`, which has
no monetary value. Circle's mainnet USDC is a different asset, issuer
`GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`. Pointing
the app at mainnet therefore means, at minimum:

- Pinning code+issuer in the library and in the transaction decoder,
  with a test that rejects a look-alike `USDC` from any other issuer
  before anyone signs. A buyer verifying "USDC" alone verifies nothing.
- Network passphrase and Freighter network checks, so a testnet-signed
  order can never be replayed or confused with a mainnet one, and the
  app refuses to build an order when the wallet is on the wrong network.
- Real trustlines and real XLM. There is no friendbot. The arbiter
  sponsoring reserves (CAP-33) floats roughly 5 XLM per open order —
  the 5.01 XLM the buyer did *not* lock in our testnet run — returned
  when sponsorship ends at close. Ten concurrent orders is ~50 XLM of
  arbiter float, and an order opened but never funded locks that float
  until it expires or is cancelled. Expiry and sponsor-reclaim paths
  need explicit tests, or griefing an arbiter costs an attacker nothing.
- Price denomination. Rekber trades are priced in rupiah; settling in
  USDC puts FX movement between agreement and release on someone.
  The order terms must state the rate source and who carries the move,
  or prices must be quoted in USDC up front. We have not solved this.
- Issuer control stays. Circle's mainnet issuer has `auth_revocable`
  set and can freeze a trustline. "No single custodian" describes
  buyer/seller/arbiter; it stops at the issuer, on mainnet exactly as
  disclosed for the pilot. A frozen escrow trustline is an incident
  case (§6), not an impossibility.

## 2. Audit scope: library and app, because there is no contract

Titip deploys no Soroban contract, so there is no bytecode to audit.
That removes one surface, not the audit. What needs independent review
before real money:

- `src/titip.js` and `src/sponsored.js`: operation composition,
  thresholds and signer weights, sequence-number handling for the two
  pre-signed defaults, time bounds and validity windows, stroop
  arithmetic and rounding on the 1% arbiter split and partial dispute
  splits (dust must go somewhere stated), account-merge destination,
  sponsorship start/revoke ordering.
- `app/index.html`: the decoder that tells a human what they are about
  to sign. Signing links carry an order and a transaction to the next
  party, so link parsing is an attack surface — a malicious seller or
  fake arbiter will send crafted links. Review must cover XDR
  injection, order-terms hash mismatch, unexpected signers, pre-auth
  warnings, wrong-issuer and wrong-network rejection.
- Threat cases, explicitly: sequence race between shipment anchoring
  and the refund default; release to an account with no USDC trustline;
  deadline/timezone confusion in the UI; a default whose validity
  window lapses unsubmitted; static-hosting compromise (the app is
  served from GitHub Pages — whoever controls that account controls
  what users sign, so release integrity and account security are part
  of the audit, not an afterthought); dependency supply chain.
- Deliverable: a named independent reviewer, a public summary of
  findings, regression tests for each fixed finding, and zero open
  critical/high issues. "We reviewed it ourselves" does not pass.

## 3. Rupiah in and out: the hard part, through licensed partners

Incumbent rekber services win today because buyers pay by QRIS,
virtual account or e-wallet (GoPay/OVO/DANA/ShopeePay) and sellers
receive rupiah. A buyer who must first buy crypto on an exchange,
withdraw it to Freighter, then fund an order will mostly not bother
for a Rp300,000 phone. The ramp has two legs — buyer IDR → Stellar
USDC, and seller/arbiter USDC → IDR — and Titip must not run either
leg through its own accounts. Realistic routes to evaluate, in order
of increasing integration and regulatory weight:

1. **User-side conversion at an OJK-licensed crypto trader (PAKD).**
   The buyer buys USDC at a licensed Indonesian exchange and withdraws
   to their own Freighter; the seller reverses it. Candidate platforms
   exist (e.g. Tokocrypto, Indodax, Pluang — named as examples of the
   licensed category only; we have no contact or agreement with any
   of them). First check per platform: does it support USDC deposits
   and withdrawals **on the Stellar network** specifically? Many list
   USDC only on other chains, which does not help. Then withdrawal
   fees and minimums against a typical rekber ticket — if the ramp
   costs more than the 1% arbiter fee, the product is dead for small
   trades and we should say so.
2. **Licensed payment partner for QRIS/e-wallet, paired with a
   licensed conversion partner.** A Bank Indonesia-licensed payment
   service provider (PJP) — the payment-gateway category that
   companies such as Xendit, Midtrans and DOKU operate in; again,
   examples, not partners — accepts QRIS/VA/e-wallet and disburses to
   bank/e-wallet, while a PAKD or liquidity partner does IDR↔USDC.
   Client rupiah sits in the partner's regulated accounts, never
   Titip's. The contract has to answer: who is merchant of record,
   when is the FX rate locked, what happens on a refunded order paid
   by QRIS (refund in rupiah, at what rate, minus what), and who
   carries a frozen-trustline or failed-withdrawal loss.
3. **A Stellar anchor (SEP-24/31) with IDR support**, if one exists
   with Indonesian licensing we can verify. We have not identified
   one; this stays a research item, not a claim.

QRIS MDR and e-wallet fees come out of somebody's margin. Any quote
shown to a buyer must be all-in — price, arbiter 1%, ramp fees, FX
spread — compared against the ~1% a manual rekber charges today.

## 4. Licensing: questions we cannot answer ourselves

We have had no Indonesian legal advice. These are the questions a
written opinion must answer against the exact funds-flow diagram,
before any mainnet launch aimed at Indonesian users:

- **Bank Indonesia (PJP):** administering sources of funds, payment
  initiation/acquiring, and remittance/fund-transfer are licensed
  PJP activities. Pure software where users self-custody and a human
  arbiter co-signs may sit outside that; the moment an operator
  accepts rupiah, forwards proceeds to sellers, or markets itself as
  holding escrow, it likely does not. Where exactly does Titip cross
  the line, and does the arbiter — a community admin co-signing for a
  1% fee — cross it themselves?
- **OJK (digital financial assets):** crypto trading supervision sits
  with OJK under POJK 27/2024 (as amended), with licensed traders
  (PAKD) for conversion. If Titip ever touches conversion, custody or
  order-matching for the asset leg, that regime applies; if conversion
  stays entirely inside a PAKD partner, what obligations still land
  on Titip as the referring/front-end party?
- **Everything around it:** AML/KYC duties (and whose they are —
  partner's, arbiter's, ours), consumer-protection and dispute
  obligations, electronic-system-provider registration, personal-data
  (PDP) handling for the arbiter registry in §6, and tax treatment of
  the arbiter's 1%.

If the opinion says a licence is required and no licensed partner
structure covers it, the answer is no mainnet launch in Indonesia,
not launch-and-hope.

## 5. Keeper: defaults don't submit themselves

Both deadline outcomes are pre-signed, but a person or program still
has to submit each one after its deadline, inside its validity
window. On testnet that someone is whoever is watching. Mainnet needs
a keeper: a service that tracks open orders' deadlines and submits
the already-signed transaction unchanged (it cannot alter it — the
signatures bind the contents; it can fee-bump with its own XLM).
Requirements:

- The keeper holds no signer key on any escrow and cannot redirect
  funds; its worst failure is delay. So redundancy is the design:
  keeper, plus in-app prompts to buyer/seller/arbiter, plus exportable
  pre-signed XDR so literally anyone can submit manually.
- Validity windows long enough that a keeper outage is an annoyance,
  not a loss — to be set and tested explicitly (target: at least
  7 days past each deadline), with alerts well before expiry.
- Handling for the sequence already being consumed (shipment anchored,
  dispute settled) so the keeper doesn't spam dead transactions, and
  a public log of submissions so "the keeper censored my refund" is
  checkable rather than arguable.

## 6. Binding an arbiter's wallet to the admin buyers trust

Multisig stops a lone arbiter stealing; it does nothing about a fake
arbiter — the documented rekber scam is impersonation. Before mainnet,
an arbiter's Stellar address must be bound to the community identity
buyers already trust: the arbiter signs a statement linking their
handle/community to their `G…` address, pins it in the channel they
actually admin, and the app displays a short fingerprint of the
address for the buyer to compare against that pinned post — reached
through the community itself, never through a link the seller sent.
The registry is opt-in signed entries with a revocation and
key-rotation procedure; it collects no KTP or personal documents
(KYC, if any, belongs to the licensed ramp partner). Completed-order
counts can be read from chain, but wash orders between colluding
accounts make raw counts gameable, so we will not publish a
"reputation score" we can't defend. Lost keys: with 2-of-3, the other
two parties can still settle an open order — that recovery path, and
the frozen-trustline case from §1, go in a written incident runbook
tested on testnet before launch.

## 7. Gates: pilot → mainnet, all measurable, all required

| Gate | Pass condition |
|---|---|
| External pilot | ≥10 completed testnet orders, ≥3 distinct external arbiters, buyers/sellers who are not the team; at least one dispute split, one refund default and one release default submitted by a non-team party; zero orders stuck past validity |
| Audit | Independent review of library + app (§2) published in summary; 0 open critical/high findings; regression tests merged |
| Ramp | Signed agreement with a named licensed partner (§3 route 1 or 2); all-in cost on a Rp300,000-equivalent order measured and published, ramp fees included |
| Legal | Written Indonesian counsel opinion on the §4 questions for the exact launch flow; launch structure matches it |
| Keeper | 30 days running on testnet, submitting within 1 hour of deadline in drills, manual fallback demonstrated by a non-team user |
| Arbiter identity | ≥3 arbiters with pinned, signed wallet bindings (§6) verified from their own channels |
| Capped launch | Per-order cap (start ≤ Rp500,000 equivalent) and total concurrent exposure cap; stop-new-orders switch that never blocks submitting existing defaults; caps raised only after a clean review period |

Any gate failing means testnet continues. In particular: no audit,
no ramp partner, or no legal opinion each independently block
mainnet, however well the pilot goes.
