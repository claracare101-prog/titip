// Uji offline keeper + binding identitas. Tanpa jaringan: submit,
// jam, dan sleep keeper disuntik; XDR default dibangun lokal.
import assert from "node:assert";
import {
  Account, Asset, Keypair, Networks, Operation, TransactionBuilder,
} from "@stellar/stellar-sdk";
import {
  parseQueue, runKeeper, classifySubmitError, queueEntriesFromDefaults,
  inspectDefaultXdr, effectiveSubmitAfter,
} from "../src/keeper.js";
import {
  normalizeHandle, signIdentityBinding, verifyIdentityBinding,
  identityRoot, verifyOrderIdentities,
} from "../src/identity.js";
import { hashProof } from "../src/titip.js";
import { TitipSponsored } from "../src/sponsored.js";

// ---------- identitas ----------
const [buyer, seller, arbiter, impostor] =
  [Keypair.random(), Keypair.random(), Keypair.random(), Keypair.random()];
const orderId = "ORDER-IDENT-1";
const sellerBinding = signIdentityBinding(seller,
  { orderId, role: "seller", channel: "telegram", handle: "@Toko_HP_Bekas" });
const arbiterBinding = signIdentityBinding(arbiter,
  { orderId, role: "arbiter", channel: "telegram", handle: "rekber_admin" });

assert.equal(normalizeHandle("telegram", " @Rekber_Admin "), "rekber_admin");
assert.equal(normalizeHandle("whatsapp", "+62 812-3456-7890"), "+6281234567890");
assert.throws(() => normalizeHandle("telegram", "a b"));
assert.equal(sellerBinding.handle, "toko_hp_bekas");
assert.equal(verifyIdentityBinding(sellerBinding), true);
// Handle diganti sesudah tanda tangan -> tidak sah.
assert.equal(verifyIdentityBinding({ ...sellerBinding, handle: "toko_lain" }), false);
// Binding order lama dipakai ulang untuk order baru -> tidak sah.
assert.equal(verifyIdentityBinding({ ...sellerBinding, orderId: "ORDER-LAIN" }), false);
// Kunci penipu mengklaim handle arbiter: tanda tangannya sah untuk
// kuncinya sendiri, tapi bukan kunci arbiter escrow.
const impostorBinding = signIdentityBinding(impostor,
  { orderId, role: "arbiter", channel: "telegram", handle: "rekber_admin" });
assert.equal(verifyIdentityBinding(impostorBinding), true);

const expected = { buyer: buyer.publicKey(), seller: seller.publicKey(), arbiter: arbiter.publicKey() };
const okCheck = verifyOrderIdentities({ orderId, bindings: [sellerBinding, arbiterBinding], expectedPublicKeys: expected });
assert.equal(okCheck.ok, true);
assert.match(okCheck.identityRoot, /^[0-9a-f]{64}$/);
// Arbiter palsu ketahuan di signerMatches, bukan lolos diam-diam.
const fakeCheck = verifyOrderIdentities({ orderId, bindings: [sellerBinding, impostorBinding], expectedPublicKeys: expected });
assert.equal(fakeCheck.ok, false);
assert.equal(fakeCheck.checks.find((c) => c.role === "arbiter").signerMatches, false);
// Binding arbiter hilang -> tidak ok.
assert.equal(verifyOrderIdentities({ orderId, bindings: [sellerBinding], expectedPublicKeys: expected }).ok, false);
// Root berubah kalau handle/kunci berubah; urutan input tidak berpengaruh.
assert.equal(identityRoot([arbiterBinding, sellerBinding]), okCheck.identityRoot);
assert.notEqual(identityRoot([sellerBinding, impostorBinding]), okCheck.identityRoot);
assert.throws(() => identityRoot([arbiterBinding, impostorBinding])); // peran duplikat

// Terms hash v2: preimage JSON + asset kode:issuer; dengan identitas beda.
const sponsored = new TitipSponsored();
const termsArgs = { orderId, price: "20", asset: Asset.native(), feeBps: 100,
  deadlineUnix: 111, confirmDeadlineUnix: 222, description: "HP bekas" };
assert.equal(sponsored.termsHashFor(termsArgs),
  hashProof(JSON.stringify(["titip:terms:v2", orderId, "20.0000000", "XLM", 100, 111, 222, "HP bekas", null])));
assert.notEqual(sponsored.termsHashFor({ ...termsArgs, identityRoot: okCheck.identityRoot }),
  sponsored.termsHashFor(termsArgs));
console.log("OK identitas: binding sah, palsu ketahuan, root masuk terms hash");

// ---------- keeper ----------
function fakeDefaultXdr({ minTime, maxTime, signers = [buyer, arbiter] }) {
  const escrow = Keypair.random();
  const tx = new TransactionBuilder(new Account(escrow.publicKey(), "41"), {
    fee: "1000", networkPassphrase: Networks.TESTNET,
    timebounds: { minTime, maxTime },
  }).addOperation(Operation.payment({
    source: escrow.publicKey(), destination: buyer.publicKey(),
    asset: Asset.native(), amount: "2",
  })).build();
  for (const kp of signers) tx.sign(kp);
  return tx.toXDR();
}
const horizonError = (code) => Object.assign(new Error(code), {
  response: { data: { extras: { result_codes: { transaction: code } } } },
});
assert.equal(classifySubmitError(horizonError("tx_too_early")), "too_early");
assert.equal(classifySubmitError(horizonError("tx_bad_seq")), "bad_seq");
assert.equal(classifySubmitError(new Error("socket hang up")), "transient");
// Fee-bump menyembunyikan sebab di inner_transaction; escrow yang
// sudah ter-merge memberi tx_no_source_account, bukan tx_bad_seq
// (keduanya teramati di testnet saat uji keeper pertama).
const feeBumpError = Object.assign(new Error("400"), { response: { data: { extras:
  { result_codes: { transaction: "tx_fee_bump_inner_failed", inner_transaction: "tx_no_source_account" } } } } });
assert.equal(classifySubmitError(feeBumpError), "no_source");
assert.throws(() => parseQueue([{ label: "x" }]));
assert.throws(() => parseQueue({ nope: [] }));

const xdr1 = fakeDefaultXdr({ minTime: 1000, maxTime: 1000 + 30 * 86400 });
const info = inspectDefaultXdr(xdr1);
assert.equal(info.signatures, 2);
assert.equal(info.minTime, 1000);
// Jadwal antrean lebih awal dari minTime XDR tidak bisa memaksa jalan.
assert.equal(effectiveSubmitAfter({ submitAfterUnix: 500 }, info), 1000);

const entriesFromDefaults = queueEntriesFromDefaults({
  orderId,
  defaults: {
    phase1Refund: { xdr: xdr1, deadlineUnix: 1000 },
    phase2AutoRelease: { xdr: fakeDefaultXdr({ minTime: 2000, maxTime: 2000 + 30 * 86400 }), deadlineUnix: 2000 },
  },
});
assert.equal(entriesFromDefaults[0].label, `${orderId}:phase1-refund`);

// Skenario penuh dengan jam palsu: fase-1 kena tx_too_early sekali
// (jam ledger tertinggal) lalu sukses; fase-2 hangus tx_bad_seq dan
// tidak dicoba lagi; entri ketiga lewat maxTime -> expired.
let clock = 900; // sebelum deadline fase-1
const submitCalls = [];
const submit = async (xdr) => {
  submitCalls.push(xdr);
  if (xdr === entriesFromDefaults[0].xdr && submitCalls.filter((x) => x === xdr).length === 1)
    throw horizonError("tx_too_early");
  if (xdr === entriesFromDefaults[1].xdr) throw horizonError("tx_bad_seq");
  return { hash: "abc123" };
};
const expiredEntry = { label: "sudah-lewat", xdr: fakeDefaultXdr({ minTime: 100, maxTime: 500 }),
  submitAfterUnix: 100, status: "pending", attempts: 0 };
const queue = [...entriesFromDefaults, expiredEntry];
const result = await runKeeper({
  entries: queue, submit, pollMs: 1000,
  now: () => clock,
  sleep: async (ms) => { clock += Math.ceil(ms / 1000); },
});
assert.equal(queue[0].status, "submitted");
assert.equal(queue[0].hash, "abc123");
assert.equal(queue[1].status, "void");
assert.equal(submitCalls.filter((x) => x === queue[1].xdr).length, 1); // void tidak di-retry
assert.equal(queue[2].status, "expired");
assert.equal(submitCalls.includes(queue[2].xdr), false); // expired tidak di-submit
assert.deepEqual(result.summary, { submitted: 1, void: 1, expired: 1 });
console.log("OK keeper: too_early ditunggu, bad_seq void tanpa retry, lewat jendela expired");

// Dry-run tidak submit dan tidak mengubah status.
const dryQueue = parseQueue([{ label: "nanti", xdr: xdr1, submitAfterUnix: 1000 }]);
let drySubmits = 0;
const dry = await runKeeper({ entries: dryQueue, dryRun: true, now: () => 900,
  submit: async () => { drySubmits++; return { hash: "x" }; } });
assert.equal(drySubmits, 0);
assert.equal(dryQueue[0].status, "pending");
assert.match(dry.plan[0].action, /tunggu/);

// Error transient di-retry terbatas lalu failed, bukan loop selamanya.
const flaky = parseQueue([{ label: "flaky", xdr: xdr1, submitAfterUnix: 1000 }]);
let flakyCalls = 0;
await runKeeper({ entries: flaky, pollMs: 10, maxAttempts: 3, now: () => 5000,
  sleep: async () => {},
  submit: async () => { flakyCalls++; throw new Error("horizon 503"); } });
assert.equal(flaky[0].status, "failed");
assert.equal(flakyCalls, 3);

// --once: yang belum jatuh tempo dibiarkan pending untuk cron berikut.
const onceQueue = parseQueue([{ label: "besok", xdr: xdr1, submitAfterUnix: 999999 }]);
await runKeeper({ entries: onceQueue, once: true, now: () => 900,
  submit: async () => { throw new Error("tidak boleh dipanggil"); } });
assert.equal(onceQueue[0].status, "pending");
console.log("OK keeper: dry-run bersih, retry terbatas, mode once");
console.log("uji keeper+identitas lolos");
