// Measured benchmark: ONE full sponsored/atomic order on Stellar TESTNET.
//
//   node scripts/benchmark.mjs [--json docs/benchmark-YYYY-MM-DD.json]
//                              [--md BENCHMARK.md] [--no-write]
//
// Fresh friendbot accounts every run; secret keys live only in this
// process and are never printed or written to disk. Testnet USDC comes
// from the DEX exactly like demo.js (path payment, XLM -> 20 USDC).
//
// What is measured per transaction: wall-clock from just before submit
// until Horizon returns the included transaction, fee_charged (stroops)
// and operation_count read back from Horizon, ledger sequence and
// ledger close time (created_at). Account snapshots before the order,
// after funding, after shipment proof and after release capture the
// reserve lockup (num_sponsoring / num_sponsored) for buyer and arbiter.
//
// openOrder() internally submits two transactions (create empty
// sponsored escrow, then fund the price after the pre-signed defaults
// verify). To time them separately without changing the library, this
// script wraps titip.submit and records every submission it makes.
//
// Honesty notes (also written into BENCHMARK.md): n=1 run. Testnet fees
// sit at the protocol base fee and are NOT a mainnet quote — mainnet
// fees depend on surge pricing. Ledger close is ~5 s, so wall-clock
// submit->ledger numbers mostly measure where in the ledger cycle the
// submission landed; treat sub-ledger differences as noise.
import { Keypair } from "@stellar/stellar-sdk";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { TitipSponsored, USDC_TESTNET, fromStroops } from "../src/sponsored.js";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const today = new Date().toISOString().slice(0, 10);
const jsonPath = opt("--json", `docs/benchmark-${today}.json`);
const mdPath = opt("--md", "BENCHMARK.md");
const writeFiles = !args.includes("--no-write");

const PRICE = "20"; // USDC testnet
const FEE_BPS = 100; // 1% arbiter fee, paid out of the price at release
const t = new TitipSponsored();
const buyer = Keypair.random(), seller = Keypair.random(), arbiter = Keypair.random();
const roleOf = new Map([
  [buyer.publicKey(), "buyer"], [seller.publicKey(), "seller"],
  [arbiter.publicKey(), "arbiter"],
]);
const orderId = "BENCH-" + Date.now().toString(36).toUpperCase();
const runStart = performance.now();

// --- submit instrumentation ---------------------------------------------
const steps = [];
let current = { category: "setup", labels: [] };
const origSubmit = t.submit.bind(t);
t.submit = async (tx) => {
  const label = current.labels.shift() ?? "transaction";
  const category = current.category;
  const startedAt = new Date().toISOString();
  const t0 = performance.now();
  const receipt = await origSubmit(tx);
  const wallMs = Math.round(performance.now() - t0);
  const rec = await horizonTx(receipt.hash);
  const step = {
    category, label, hash: receipt.hash, url: receipt.url,
    operations: rec.operation_count,
    feeChargedStroops: Number(rec.fee_charged),
    feeChargedXlm: fromStroops(BigInt(rec.fee_charged)),
    feePayer: roleOf.get(rec.source_account) ?? rec.source_account,
    ledger: rec.ledger_attr, ledgerCloseTime: rec.created_at,
    submitStartedAt: startedAt, submitToLedgerWallMs: wallMs,
    successful: rec.successful,
  };
  steps.push(step);
  console.log(`  ${label}: ${step.operations} ops, fee ${step.feeChargedStroops} stroops, ` +
    `${(wallMs / 1000).toFixed(2)}s, ledger ${step.ledger}`);
  console.log(`    ${step.url}`);
  return receipt;
};

async function horizonTx(hash) {
  for (let i = 0; i < 10; i++) {
    try { return await t.server.transactions().transaction(hash).call(); }
    catch { await new Promise((r) => setTimeout(r, 1000)); }
  }
  throw new Error(`Horizon never returned tx ${hash}`);
}

async function snapshot(label, escrowPk = null) {
  const one = async (pk) => {
    try {
      const a = await t.server.loadAccount(pk);
      return {
        exists: true,
        nativeXlm: a.balances.find((b) => b.asset_type === "native")?.balance ?? "0",
        usdc: a.balances.find((b) => b.asset_code === "USDC" &&
          b.asset_issuer === USDC_TESTNET.getIssuer())?.balance ?? "0",
        subentryCount: a.subentry_count,
        numSponsoring: a.num_sponsoring, numSponsored: a.num_sponsored,
      };
    } catch { return { exists: false }; }
  };
  const snap = {
    label, at: new Date().toISOString(),
    buyer: await one(buyer.publicKey()),
    seller: await one(seller.publicKey()),
    arbiter: await one(arbiter.publicKey()),
    ...(escrowPk ? { escrow: await one(escrowPk) } : {}),
  };
  console.log(`  snapshot ${label}: arbiter sponsoring=${snap.arbiter.numSponsoring} ` +
    `buyer sponsoring=${snap.buyer.numSponsoring}` +
    (snap.escrow ? ` escrow sponsored=${snap.escrow.numSponsored ?? "gone"} ` +
      `escrow XLM=${snap.escrow.nativeXlm ?? "-"} escrow USDC=${snap.escrow.usdc ?? "-"}` : ""));
  return snap;
}

const phase = async (category, labels, fn) => {
  current = { category, labels: [...labels] };
  const t0 = performance.now();
  const out = await fn();
  return { out, wallMs: Math.round(performance.now() - t0) };
};

// --- setup: friendbot + trustlines + DEX USDC (one-time, like demo.js) --
console.log(`Benchmark order ${orderId}: ${PRICE} USDC, sponsored/atomic path, testnet`);
console.log(`buyer ${buyer.publicKey()}\nseller ${seller.publicKey()}\narbiter ${arbiter.publicKey()}`);
console.log("setup: friendbot (3 fresh accounts)…");
for (const [role, kp] of [["buyer", buyer], ["seller", seller], ["arbiter", arbiter]]) {
  const startedAt = new Date().toISOString();
  const t0 = performance.now();
  const res = await t.fundFromFriendbot(kp.publicKey());
  const wallMs = Math.round(performance.now() - t0);
  const rec = res.hash ? await horizonTx(res.hash) : null;
  steps.push({
    category: "friendbot", label: `friendbot fund ${role}`,
    hash: res.hash ?? null, url: res.hash ? t.config.explorerTx(res.hash) : null,
    operations: rec?.operation_count ?? null,
    feeChargedStroops: rec ? Number(rec.fee_charged) : null,
    feeChargedXlm: rec ? fromStroops(BigInt(rec.fee_charged)) : null,
    feePayer: "friendbot", ledger: rec?.ledger_attr ?? null,
    ledgerCloseTime: rec?.created_at ?? null,
    submitStartedAt: startedAt, submitToLedgerWallMs: wallMs,
    successful: rec?.successful ?? true,
  });
  console.log(`  friendbot ${role}: ${(wallMs / 1000).toFixed(2)}s ledger ${rec?.ledger_attr}`);
}

console.log("setup: USDC trustlines + buyer buys 20 USDC on the DEX…");
for (const [role, kp] of [["buyer", buyer], ["seller", seller], ["arbiter", arbiter]])
  await phase("setup", [`USDC trustline (${role})`],
    () => t.addTrustline({ account: kp, asset: USDC_TESTNET }));
await phase("setup", ["buyer buys 20 USDC (DEX path payment)"],
  () => t.buyTestnetUsdc({ account: buyer, amountUsdc: PRICE }));

const snapshots = [];
snapshots.push(await snapshot("beforeOrder"));

// --- the order: openOrder = create empty sponsored escrow, build +
// verify pre-signed two-phase defaults off-chain, then fund the price.
const now = Math.floor(Date.now() / 1000);
const shipDeadlineUnix = now + 3 * 24 * 3600;
const confirmDeadlineUnix = shipDeadlineUnix + 3 * 24 * 3600;
console.log("order: openOrder (create sponsored escrow -> defaults -> fund)…");
const open = await phase("order",
  ["create sponsored escrow (empty, 2-of-3)", "fund price into escrow (atomic last step)"],
  () => t.openOrder({
    buyer, sellerPublicKey: seller.publicKey(), arbiter,
    amount: PRICE, asset: USDC_TESTNET, orderId,
    shipDeadlineUnix, confirmDeadlineUnix, feeBps: FEE_BPS,
    description: "benchmark order",
  }));
const order = open.out;
const escrowPk = order.escrowPublicKey;
roleOf.set(escrowPk, "escrow");
for (const s of steps) if (s.feePayer === escrowPk) s.feePayer = "escrow";
console.log(`  escrow ${escrowPk}; defaults pre-signed off-chain ` +
  `(phase1 seq ${order.defaults.phase1Refund.sequence}, ` +
  `phase2 seq ${order.defaults.phase2AutoRelease.sequence}; 0 tx, 0 fee)`);
snapshots.push(await snapshot("afterFunding", escrowPk));

console.log("order: seller anchors shipment proof (sponsored data entry)…");
await phase("order", ["confirm shipment (proof hash, sponsored)"],
  () => t.confirmShipment({
    escrowPublicKey: escrowPk, orderId,
    proofText: "BENCH-RESI-1 shipped, parcel photo + serial",
    seller, arbiter,
  }));
snapshots.push(await snapshot("afterProof", escrowPk));

console.log("order: buyer+seller release (1% arbiter fee, merge to arbiter)…");
const release = await phase("order", ["release to seller + close escrow (merge)"],
  () => t.release({
    escrowPublicKey: escrowPk, sellerPublicKey: seller.publicKey(),
    amount: PRICE, asset: USDC_TESTNET, feeBps: FEE_BPS,
    arbiterPublicKey: arbiter.publicKey(), signers: [buyer, seller],
    allSignerPublicKeys: [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()],
  }));
snapshots.push(await snapshot("afterRelease", escrowPk));

// --- totals ---------------------------------------------------------------
const latest = (await t.server.ledgers().order("desc").limit(1).call()).records[0];
const baseReserveStroops = Number(latest.base_reserve_in_stroops);
const sum = (list) => ({
  transactions: list.length,
  operations: list.reduce((n, s) => n + (s.operations ?? 0), 0),
  feeStroops: list.reduce((n, s) => n + (s.feeChargedStroops ?? 0), 0),
  submitToLedgerWallMs: list.reduce((n, s) => n + s.submitToLedgerWallMs, 0),
});
const totals = {};
for (const cat of ["friendbot", "setup", "order"])
  totals[cat] = { ...sum(steps.filter((s) => s.category === cat)) };
for (const v of Object.values(totals)) v.feeXlm = fromStroops(BigInt(v.feeStroops));
totals.all = { ...sum(steps) };
totals.all.feeXlm = fromStroops(BigInt(totals.all.feeStroops));

const fundStep = steps.find((s) => s.label.startsWith("fund price"));
const releaseStep = steps.find((s) => s.label.startsWith("release"));
const lockToReleaseLedgerSec =
  (Date.parse(releaseStep.ledgerCloseTime) - Date.parse(fundStep.ledgerCloseTime)) / 1000;
const lockToReleaseWallMs =
  Date.parse(releaseStep.submitStartedAt) + releaseStep.submitToLedgerWallMs -
  Date.parse(fundStep.submitStartedAt);

const afterFunding = snapshots.find((s) => s.label === "afterFunding");
const afterProof = snapshots.find((s) => s.label === "afterProof");
const afterRelease = snapshots.find((s) => s.label === "afterRelease");
const lockup = {
  baseReserveStroops,
  baseReserveXlm: fromStroops(BigInt(baseReserveStroops)),
  buyer: {
    sponsoringBefore: snapshots[0].buyer.numSponsoring,
    sponsoringAfterFunding: afterFunding.buyer.numSponsoring,
    sponsoringAfterRelease: afterRelease.buyer.numSponsoring,
    reserveLockupXlm: fromStroops(BigInt(afterFunding.buyer.numSponsoring * baseReserveStroops)),
    note: "buyer locks the price (20 USDC) and pays the create+fund network fees; " +
      "buyer sponsors zero escrow reserves",
  },
  arbiter: {
    sponsoringBefore: snapshots[0].arbiter.numSponsoring,
    sponsoringAfterFunding: afterFunding.arbiter.numSponsoring,
    sponsoringAfterProof: afterProof.arbiter.numSponsoring,
    sponsoringAfterRelease: afterRelease.arbiter.numSponsoring,
    sponsoredReserveLockupXlmAfterFunding:
      fromStroops(BigInt(afterFunding.arbiter.numSponsoring * baseReserveStroops)),
    sponsoredReserveLockupXlmAfterProof:
      fromStroops(BigInt(afterProof.arbiter.numSponsoring * baseReserveStroops)),
    feeBufferXlmInEscrowAfterFunding: afterFunding.escrow.nativeXlm,
    note: "sponsored reserves are locked, not spent: they return to the arbiter " +
      "when the escrow closes; the 0.1 XLM fee buffer merges back minus " +
      "escrow-paid network fees (proof + release)",
  },
  escrowSponsoredEntriesAfterFunding: afterFunding.escrow.numSponsored,
  escrowSponsoredEntriesAfterProof: afterProof.escrow.numSponsored,
  escrowExistsAfterRelease: afterRelease.escrow.exists,
};

// Sanity: the measured run must also be a correct order.
const checks = {
  sellerReceived198Usdc: afterRelease.seller.usdc === "19.8000000",
  arbiterReceived02Usdc: afterRelease.arbiter.usdc === "0.2000000",
  sponsoringBackToZero: afterRelease.arbiter.numSponsoring === 0,
  escrowClosed: afterRelease.escrow.exists === false,
  allTxSuccessful: steps.every((s) => s.successful),
};
if (!Object.values(checks).every(Boolean))
  throw new Error(`benchmark sanity checks failed: ${JSON.stringify(checks)}`);

const result = {
  meta: {
    generatedAt: new Date().toISOString(), network: "stellar-testnet",
    horizonUrl: t.config.horizonUrl, runs: 1, orderId,
    priceUsdc: PRICE, asset: `USDC:${USDC_TESTNET.getIssuer()}`,
    arbiterFeeBps: FEE_BPS, shipDeadlineUnix, confirmDeadlineUnix,
    accounts: {
      buyer: buyer.publicKey(), seller: seller.publicKey(),
      arbiter: arbiter.publicKey(), escrow: escrowPk,
    },
    baseFeeStroops: Number(latest.base_fee_in_stroops),
    baseReserveStroops,
    path: "sponsored/atomic: openOrder (create empty sponsored escrow -> " +
      "pre-signed two-phase defaults verified off-chain -> fund price) -> " +
      "confirmShipment -> release (closeOut, merge to arbiter)",
    caveats: [
      "n=1 run on testnet; testnet fees sit at the base fee and are not a mainnet quote (mainnet fees depend on surge pricing)",
      "ledger close is ~5 s; submit->ledger wall-clock mostly reflects position in the ledger cycle",
      "friendbot funding is testnet-only setup, paid by friendbot, excluded from order totals",
      "trustlines are one-time per account/asset; an account that already trusts USDC skips that step",
      "the 1% arbiter fee (0.2 USDC) is a product fee taken from the price, not a network fee",
    ],
  },
  steps, totals, lockup, snapshots,
  timing: {
    openOrderWallMs: open.wallMs,
    releaseWallMs: release.wallMs,
    lockToReleaseLedgerSec, lockToReleaseWallMs,
    totalBenchmarkWallMs: Math.round(performance.now() - runStart),
    note: "lock = funding tx ledger close; release = release tx ledger close " +
      "(Horizon created_at, 1 s resolution). Wall variant runs from funding " +
      "submit start to release submit return and includes the proof step and " +
      "snapshot reads in between, so it is an upper bound on user-perceived time.",
  },
  defaults: {
    phase1RefundSequence: order.defaults.phase1Refund.sequence,
    phase2AutoReleaseSequence: order.defaults.phase2AutoRelease.sequence,
    note: "pre-signed buyer+arbiter before funding; building/verifying them is " +
      "off-chain (0 transactions, 0 network fee) inside openOrderWallMs",
  },
  checks,
};

// --- markdown ---------------------------------------------------------------
const sec = (ms) => (ms / 1000).toFixed(2);
const shortHash = (h) => h ? `[${h.slice(0, 8)}…](${t.config.explorerTx(h)})` : "—";
const table = (list) => [
  "| Step | Tx | Ops | Fee (stroops) | Fee (XLM) | Fee payer | Submit→ledger (s) | Ledger |",
  "|---|---|---:|---:|---:|---|---:|---:|",
  ...list.map((s) => `| ${s.label} | ${shortHash(s.hash)} | ${s.operations ?? "—"} | ` +
    `${s.feeChargedStroops ?? "—"} | ${s.feeChargedXlm ?? "—"} | ${s.feePayer} | ` +
    `${sec(s.submitToLedgerWallMs)} | ${s.ledger ?? "—"} |`),
].join("\n");
const o = totals.order, su = totals.setup, fb = totals.friendbot;
const md = `# Benchmark — one full sponsored order (Stellar testnet)

Measured ${result.meta.generatedAt.slice(0, 10)} with \`node scripts/benchmark.mjs\`
(raw data: \`${jsonPath}\`). One complete rekber order on the
sponsored/atomic path: fresh friendbot accounts, buyer buys ${PRICE} USDC
testnet on the DEX, \`openOrder\` creates the empty 2-of-3 escrow with
arbiter-sponsored reserves, builds and verifies the pre-signed two-phase
defaults off-chain, and only then funds the price; seller anchors the
shipment proof; buyer+seller release (1% arbiter fee = 0.2 USDC taken
from the price, seller receives 19.8 USDC) and the escrow merges back to
the arbiter.

**Read this before quoting any number:**

- **n=1 run, testnet only.** Testnet fees sit at the protocol base fee
  (${result.meta.baseFeeStroops} stroops/op at measurement time). They are **not a
  mainnet quote** — mainnet fees depend on surge pricing at inclusion.
- **Ledger close is ~5 seconds.** Submit→ledger wall-clock mostly
  reflects where in the ledger cycle a submission landed, so treat
  differences smaller than one ledger interval as noise.
- Friendbot funding is testnet-only setup paid by friendbot. USDC
  trustlines are one-time per account; accounts that already trust USDC
  skip them. Setup is reported separately from the order itself.
- The 1% arbiter fee is a product fee inside the price, not a network
  fee, and is not part of the fee totals below.

## Order transactions (${o.transactions} tx, ${o.operations} ops, ${o.feeStroops} stroops = ${o.feeXlm} XLM network fees)

${table(steps.filter((s) => s.category === "order"))}

Building and verifying the two pre-signed defaults (phase-1 refund,
phase-2 auto-release) happens off-chain inside \`openOrder\`
(${sec(open.wallMs)} s wall for create + defaults + fund): 0 transactions,
0 network fee.

Lock→release: **${lockToReleaseLedgerSec} s** between the funding tx ledger
close (${fundStep.ledgerCloseTime}) and the release tx ledger close
(${releaseStep.ledgerCloseTime}), including the shipment-proof step and
account snapshot reads in between — an upper bound on user-perceived
time for a happy-path order, not a protocol minimum.

## Reserve lockup (who locks what, beyond the price)

Base reserve at measurement: ${lockup.baseReserveXlm} XLM per entry.

| | Before order | After funding | After proof | After release |
|---|---:|---:|---:|---:|
| Buyer sponsoring entries | ${lockup.buyer.sponsoringBefore} | ${lockup.buyer.sponsoringAfterFunding} | ${afterProof.buyer.numSponsoring} | ${lockup.buyer.sponsoringAfterRelease} |
| Arbiter sponsoring entries | ${lockup.arbiter.sponsoringBefore} | ${lockup.arbiter.sponsoringAfterFunding} | ${lockup.arbiter.sponsoringAfterProof} | ${lockup.arbiter.sponsoringAfterRelease} |
| Arbiter sponsored-reserve lockup | 0 XLM | ${lockup.arbiter.sponsoredReserveLockupXlmAfterFunding} XLM | ${lockup.arbiter.sponsoredReserveLockupXlmAfterProof} XLM | 0 XLM |
| Escrow sponsored entries | — | ${lockup.escrowSponsoredEntriesAfterFunding} | ${lockup.escrowSponsoredEntriesAfterProof} | closed |
| Escrow balance | — | ${afterFunding.escrow.usdc} USDC + ${afterFunding.escrow.nativeXlm} XLM | ${afterProof.escrow.usdc} USDC + ${afterProof.escrow.nativeXlm} XLM | merged |

The buyer locks the ${PRICE} USDC price and sponsors **zero** escrow
reserves. The arbiter locks ${lockup.arbiter.sponsoredReserveLockupXlmAfterFunding} XLM of sponsored reserves
(${lockup.arbiter.sponsoringAfterFunding} entries × ${lockup.baseReserveXlm} XLM; one more entry for the shipment
proof) plus a ${lockup.arbiter.feeBufferXlmInEscrowAfterFunding} XLM fee buffer in the escrow. Sponsored
reserves are locked, not spent: closing the escrow returned sponsoring
to 0, and the buffer merged back to the arbiter minus the escrow-paid
network fees for the proof and release transactions. Sponsoring is not
a bond — it cannot be slashed and does not stop a fake seller+arbiter
colluding (see README).

## One-time setup (${su.transactions} tx, ${su.operations} ops, ${su.feeStroops} stroops = ${su.feeXlm} XLM, excl. friendbot)

${table(steps.filter((s) => s.category === "setup"))}

Friendbot (testnet only, fees paid by friendbot): ${fb.transactions} tx,
${fb.feeStroops} stroops total.

${table(steps.filter((s) => s.category === "friendbot"))}

## Totals

| Scope | Tx | Ops | Network fees (stroops) | Network fees (XLM) |
|---|---:|---:|---:|---:|
| Order (create + fund + proof + release) | ${o.transactions} | ${o.operations} | ${o.feeStroops} | ${o.feeXlm} |
| Setup (trustlines + DEX buy) | ${su.transactions} | ${su.operations} | ${su.feeStroops} | ${su.feeXlm} |
| Friendbot (testnet only) | ${fb.transactions} | ${fb.operations} | ${fb.feeStroops} | ${fb.feeXlm} |
| Everything | ${totals.all.transactions} | ${totals.all.operations} | ${totals.all.feeStroops} | ${totals.all.feeXlm} |

Accounts (public keys; secrets were generated in-process, never stored):
buyer \`${buyer.publicKey()}\`, seller \`${seller.publicKey()}\`,
arbiter \`${arbiter.publicKey()}\`, escrow \`${escrowPk}\` (closed).
Order id \`${orderId}\`.

Reproduce: \`node scripts/benchmark.mjs\` — fresh accounts and a fresh
order every run; it rewrites this file and writes a dated JSON under
\`docs/\`. Numbers will differ run to run, mainly in wall-clock.
`;

console.log("\n" + table(steps.filter((s) => s.category === "order")));
console.log(`\norder totals: ${o.transactions} tx, ${o.operations} ops, ` +
  `${o.feeStroops} stroops (${o.feeXlm} XLM); lock->release ${lockToReleaseLedgerSec}s (ledger), ` +
  `${sec(lockToReleaseWallMs)}s wall`);
console.log(`lockup: buyer sponsoring ${lockup.buyer.sponsoringAfterFunding}, ` +
  `arbiter sponsoring ${lockup.arbiter.sponsoringAfterFunding}->${lockup.arbiter.sponsoringAfterProof}->0 ` +
  `(${lockup.arbiter.sponsoredReserveLockupXlmAfterFunding} XLM locked, returned)`);
console.log("checks:", JSON.stringify(checks));

if (writeFiles) {
  mkdirSync(dirname(jsonPath), { recursive: true });
  writeFileSync(jsonPath, JSON.stringify(result, null, 2) + "\n");
  writeFileSync(mdPath, md);
  console.log(`wrote ${jsonPath} and ${mdPath}`);
} else {
  console.log(JSON.stringify(result, null, 2));
}
