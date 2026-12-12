import { Keypair } from "@stellar/stellar-sdk";
import { TitipSponsored, USDC_TESTNET, toStroops } from "../src/sponsored.js";
import assert from "node:assert";

const t = new TitipSponsored();
const [buyer, seller, arbiter] = [Keypair.random(), Keypair.random(), Keypair.random()];
await Promise.all([buyer, seller, arbiter].map((k) => t.fund(k.publicKey())));
await Promise.all([buyer, seller, arbiter].map((account) =>
  t.addTrustline({ account, asset: USDC_TESTNET })));
await t.buyTestnetUsdc({ account: buyer, amountUsdc: "20" });

const buyerXlmBefore = toStroops(await t.balance(buyer.publicKey()));
const arbXlmBefore = toStroops(await t.balance(arbiter.publicKey()));
const now = Math.floor(Date.now() / 1000);
const esc = await t.createSponsoredEscrow({
  buyer, sellerPublicKey: seller.publicKey(), arbiter,
  amount: "20", asset: USDC_TESTNET, orderId: "SPONSORED-001",
  deadlineUnix: now + 3600, confirmDeadlineUnix: now + 7200,
  description: "HP second",
});
console.log("escrow", esc.url);
const buyerXlmAfter = toStroops(await t.balance(buyer.publicKey()));
const buyerLocked = buyerXlmBefore - buyerXlmAfter;
console.log("buyer XLM terkunci (stroop):", buyerLocked.toString());
assert.ok(buyerLocked < 100_000n, "buyer hanya bayar fee jaringan, bukan cadangan 5 XLM");
const sp = await t.sponsoring(arbiter.publicKey());
console.log("arbiter sponsoring:", sp);
assert.ok(sp.sponsoring >= 8, "cadangan escrow disponsori arbiter");
assert.equal(await t.balance(esc.escrowPublicKey, USDC_TESTNET), "20.0000000");

const defaults = await t.buildTwoPhaseDefaults({
  escrowPublicKey: esc.escrowPublicKey, buyerPublicKey: buyer.publicKey(),
  sellerPublicKey: seller.publicKey(), arbiterPublicKey: arbiter.publicKey(),
  amount: "20", asset: USDC_TESTNET,
  shipDeadlineUnix: now + 3600, confirmDeadlineUnix: now + 7200,
  allSignerPublicKeys: [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()],
  signers: [buyer, arbiter],
});
console.log("defaults pre-signed ok");
const proof = await t.confirmShipment({
  escrowPublicKey: esc.escrowPublicKey, orderId: "SPONSORED-001",
  proofText: "JNE-123", seller, arbiter });
console.log("proof", proof.url);
// refund fase-1 harus hangus sekarang
await assert.rejects(() => t.submitXdr(defaults.phase1Refund.xdr));
console.log("refund fase-1 hangus: ok");

const rel = await t.closeOut({
  escrowPublicKey: esc.escrowPublicKey, destination: seller.publicKey(),
  mergeDestination: arbiter.publicKey(), amount: "20", asset: USDC_TESTNET,
  feeBps: 100, arbiterPublicKey: arbiter.publicKey(),
  signers: [buyer, seller],
  allSignerPublicKeys: [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()],
});
console.log("release", rel.url, rel.netAmount, rel.feeAmount);
assert.equal(await t.balance(seller.publicKey(), USDC_TESTNET), "19.8000000");
assert.equal(await t.balance(arbiter.publicKey(), USDC_TESTNET), "0.2000000");
const sp2 = await t.sponsoring(arbiter.publicKey());
console.log("arbiter sponsoring sesudah tutup:", sp2);
assert.equal(sp2.sponsoring, 0, "cadangan sponsor kembali penuh");
const arbDelta = arbXlmBefore - toStroops(await t.balance(arbiter.publicKey()));
console.log("arbiter XLM delta (fee+buffer terpakai, stroop):", arbDelta.toString());
assert.ok(arbDelta < 200_000n, "arbiter hanya kehilangan fee, cadangan kembali");
console.log("SPONSORED TEST PASS");
