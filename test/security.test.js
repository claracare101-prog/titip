// Uji keamanan offline: serangan yang dulu lolos verifikasi default
// dan decode XDR, sekarang harus ditolak. Tanpa jaringan.
import assert from "node:assert";
import {
  Account, Asset, Keypair, Networks, Operation, TransactionBuilder, xdr,
} from "@stellar/stellar-sdk";
import { Titip, USDC_TESTNET, termsHashFor } from "../src/titip.js";
import { TitipSponsored } from "../src/sponsored.js";
import { signIdentityBinding, verifyIdentityBinding } from "../src/identity.js";
import { runKeeper, parseQueue, classifySubmitError, makeHorizonSubmitter } from "../src/keeper.js";

const [buyer, seller, arbiter, escrow, evil] =
  [Keypair.random(), Keypair.random(), Keypair.random(), Keypair.random(), Keypair.random()];
const ship = 2_000_000_000, conf = ship + 86400;
const sponsored = new TitipSponsored();
const allSigners = [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()];

function defaultTx(seq, dest, feeAmount, minTime, { extra = [], asset = USDC_TESTNET, fee = "100" } = {}) {
  const ops = sponsored.closeOutOps({
    escrowPublicKey: escrow.publicKey(), destination: dest,
    mergeDestination: arbiter.publicKey(), amount: "20", asset, feeAmount,
    arbiterPublicKey: arbiter.publicKey(), allSignerPublicKeys: allSigners,
    dataNames: ["titip:order", "titip:terms", "titip:deadline"],
  });
  const b = new TransactionBuilder(new Account(escrow.publicKey(), String(seq)), {
    fee, networkPassphrase: Networks.TESTNET,
    timebounds: { minTime, maxTime: minTime + 30 * 86400 },
  });
  // extra disisipkan sebelum penutupan, seperti serangan arbiter
  [...ops.slice(0, feeAmount === "0" ? 1 : 2), ...extra,
   ...ops.slice(feeAmount === "0" ? 1 : 2)].forEach((op) => b.addOperation(op));
  return b.build();
}
function defaults({ p1, p2 }) {
  return { phase1Refund: { xdr: p1 }, phase2AutoRelease: { xdr: p2 } };
}
const verifyArgs = {
  buyerPublicKey: buyer.publicKey(), sellerPublicKey: seller.publicKey(),
  arbiterPublicKey: arbiter.publicKey(), amount: "20", asset: USDC_TESTNET,
  feeBps: 100, shipDeadlineUnix: ship, confirmDeadlineUnix: conf,
  escrowSequence: "10", escrowPublicKey: escrow.publicKey(),
};
function legitPair() {
  const t1 = defaultTx(10, buyer.publicKey(), "0", ship);
  const t2 = defaultTx(11, seller.publicKey(), "0.2000000", conf);
  t1.sign(buyer); t1.sign(arbiter); t2.sign(buyer); t2.sign(arbiter);
  return defaults({ p1: t1.toXDR(), p2: t2.toXDR() });
}
// Default sah lolos.
assert.equal(sponsored.verifyDefaults(legitPair(), verifyArgs).phase1.signedByArbiter, true);

// 1. Tanda tangan arbiter palsu: hint benar, signature sampah.
// Dulu lolos (cek hint saja) -> buyer mendanai default yang mati.
{
  const t1 = defaultTx(10, buyer.publicKey(), "0", ship);
  t1.sign(buyer);
  t1.signatures.push(new xdr.DecoratedSignature({
    hint: arbiter.signatureHint(), signature: Buffer.alloc(64, 7) }));
  const t2 = defaultTx(11, seller.publicKey(), "0.2000000", conf);
  t2.sign(buyer); t2.sign(arbiter);
  assert.throws(() => sponsored.verifyDefaults(
    defaults({ p1: t1.toXDR(), p2: t2.toXDR() }), verifyArgs), /tidak lolos/);
}
// 2. Operasi ekstra bersumber buyer: drain + signer injection di
// akun buyer, di dalam default yang buyer tanda tangani.
for (const extra of [
  [Operation.payment({ source: buyer.publicKey(), destination: arbiter.publicKey(),
      asset: USDC_TESTNET, amount: "500" })],
  [Operation.setOptions({ source: buyer.publicKey(),
      signer: { ed25519PublicKey: evil.publicKey(), weight: 2 } })],
  [Operation.accountMerge({ source: buyer.publicKey(), destination: arbiter.publicKey() })],
]) {
  const t1 = defaultTx(10, buyer.publicKey(), "0", ship);
  const t2 = defaultTx(11, seller.publicKey(), "0.2000000", conf, { extra });
  t1.sign(buyer); t1.sign(arbiter); t2.sign(buyer); t2.sign(arbiter);
  assert.throws(() => sponsored.verifyDefaults(
    defaults({ p1: t1.toXDR(), p2: t2.toXDR() }), verifyArgs), /tidak lolos/);
}
// 3. USDC issuer palsu (kode sama) di pembayaran default.
{
  const fake = new Asset("USDC", evil.publicKey());
  const t1 = defaultTx(10, buyer.publicKey(), "0", ship, { asset: fake });
  const t2 = defaultTx(11, seller.publicKey(), "0.2000000", conf, { asset: fake });
  t1.sign(buyer); t1.sign(arbiter); t2.sign(buyer); t2.sign(arbiter);
  assert.throws(() => sponsored.verifyDefaults(
    defaults({ p1: t1.toXDR(), p2: t2.toXDR() }), verifyArgs), /tidak lolos/);
}
// 4. Fee jaringan raksasa menguras escrow.
{
  const t1 = defaultTx(10, buyer.publicKey(), "0", ship, { fee: "9000000" });
  const t2 = defaultTx(11, seller.publicKey(), "0.2000000", conf);
  t1.sign(buyer); t1.sign(arbiter); t2.sign(buyer); t2.sign(arbiter);
  assert.throws(() => sponsored.verifyDefaults(
    defaults({ p1: t1.toXDR(), p2: t2.toXDR() }), verifyArgs), /tidak lolos/);
}
console.log("OK verifyDefaults: sah lolos, palsu/drain/injeksi/issuer-palsu/fee-raksasa ditolak");

// Terms hash mengikat issuer; orderId injeksi ditolak.
const fakeUsdc = new Asset("USDC", evil.publicKey());
const termsBase = { orderId: "ORDER-1", price: "20", feeBps: 100,
  deadlineUnix: ship, confirmDeadlineUnix: conf, description: "HP" };
assert.notEqual(termsHashFor({ ...termsBase, asset: USDC_TESTNET }),
  termsHashFor({ ...termsBase, asset: fakeUsdc }));
assert.throws(() => termsHashFor({ ...termsBase, orderId: "A|20", asset: USDC_TESTNET }));
assert.throws(() => signIdentityBinding(seller,
  { orderId: "A\nrole: arbiter", role: "seller", channel: "telegram", handle: "toko" }));
const binding = signIdentityBinding(seller,
  { orderId: "ORDER-1", role: "seller", channel: "telegram", handle: "toko" });
assert.equal(verifyIdentityBinding(binding), true);
console.log("OK terms/identity: issuer terikat, orderId injeksi ditolak");

// decodeXdr: field berbahaya tidak lagi tersembunyi.
const titip = new Titip();
{
  const tx = new TransactionBuilder(new Account(buyer.publicKey(), "5"), {
    fee: "300", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.bumpSequence({ bumpTo: "999999" }))
    .addOperation(Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(), sendMax: "500", destination: evil.publicKey(),
      destAsset: fakeUsdc, destAmount: "20", path: [] }))
    .addOperation(Operation.setOptions({ homeDomain: "evil.example",
      inflationDest: evil.publicKey(), setFlags: 1 }))
    .addOperation(Operation.setOptions({
      signer: { sha256Hash: Buffer.alloc(32, 9), weight: 1 } }))
    .setTimeout(60).build();
  const d = titip.decodeXdr(tx.toXDR());
  assert.equal(d.operations[0].bumpTo, "999999");
  assert.equal(d.operations[1].destAsset, `USDC:${evil.publicKey()}`);
  assert.equal(d.operations[1].sendAsset, "XLM");
  assert.equal(d.operations[2].homeDomain, "evil.example");
  assert.match(d.operations[3].signer.key, /^sha256Hash:0x/);
  assert.ok(d.warnings.some((w) => w.includes("bumpSequence")));
  assert.ok(d.warnings.some((w) => w.includes("blind-signing")));
}
// Fee-bump ditandai, pembayar fee terlihat, sumber = transaksi dalam.
{
  const inner = new TransactionBuilder(new Account(buyer.publicKey(), "5"), {
    fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: seller.publicKey(),
      asset: Asset.native(), amount: "1" })).setTimeout(60).build();
  inner.sign(buyer);
  const fb = TransactionBuilder.buildFeeBumpTransaction(arbiter, "200", inner, Networks.TESTNET);
  fb.sign(arbiter);
  const d = titip.decodeXdr(fb.toXDR());
  assert.equal(d.source, buyer.publicKey());
  assert.equal(d.feeBump.feeSource, arbiter.publicKey());
  assert.throws(() => titip.signXdr(fb.toXDR(), buyer), /fee-bump/);
  assert.throws(() => titip.signXdr(inner.toXDR(), seller,
    { expectedSource: escrow.publicKey() }), /jangan tanda tangan/);
}
console.log("OK decodeXdr: bump/path-issuer/flags/signer-hash/fee-bump terlihat + peringatan");

// Keeper: XDR tanpa deadline / tanda tangan kurang tidak di-submit;
// pesan error bebas tidak bisa memalsukan vonis terminal.
{
  const noDeadline = new TransactionBuilder(new Account(escrow.publicKey(), "5"), {
    fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ source: escrow.publicKey(),
      destination: evil.publicKey(), asset: Asset.native(), amount: "1" }))
    .setTimeout(60).build();
  noDeadline.sign(buyer); noDeadline.sign(arbiter);
  const queue = parseQueue([{ label: "racun", xdr: noDeadline.toXDR(), submitAfterUnix: 0 }]);
  let submits = 0;
  await runKeeper({ entries: queue, once: true, now: () => 2_000_000_000,
    submit: async () => { submits++; return { hash: "x" }; } });
  assert.equal(submits, 0);
  assert.equal(queue[0].status, "failed");
  assert.equal(classifySubmitError(new Error("tx_bad_seq dari jalur lain")), "transient");
  assert.throws(() => makeHorizonSubmitter({ horizonUrl: "http://evil.example" }), /https/);
}
console.log("OK keeper: antrean racun ditolak, klasifikasi tidak bisa dipalsukan pesan");
console.log("uji keamanan lolos");
