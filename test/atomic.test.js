// Flow atomik: escrow kosong -> default buyer+arbiter terverifikasi ->
// funding harga -> bukti kirim -> auto-release fase-2.
// Buyer tidak mendanai sebelum default ditandatangani arbiter.
import { Keypair } from "@stellar/stellar-sdk";
import { TitipSponsored, USDC_TESTNET, toStroops } from "../src/sponsored.js";
import assert from "node:assert";

const t = new TitipSponsored();
const buyer = Keypair.random(), seller = Keypair.random(), arbiter = Keypair.random();
for (const k of [buyer, seller, arbiter]) await t.fund(k.publicKey());
for (const k of [buyer, seller, arbiter])
  await t.addTrustline({ account: k, asset: USDC_TESTNET });
await t.buyTestnetUsdc({ account: buyer, amountUsdc: "20" });

const now = Math.floor(Date.now() / 1000);
const shipDl = now + 35, confDl = now + 75;
const order = await t.openOrder({ buyer, sellerPublicKey: seller.publicKey(),
  arbiter, amount: "20", asset: USDC_TESTNET,
  orderId: "ATOMIC-" + now.toString(36).toUpperCase(),
  shipDeadlineUnix: shipDl, confirmDeadlineUnix: confDl,
  description: "atomic test" });
console.log("escrow", order.escrowPublicKey, "create", order.url);
console.log("funding", order.funding.url);
assert.equal(order.funded, true);
assert.ok(Object.values(order.defaultChecks).every(Boolean), "default checks");
const sp = await t.sponsoring(arbiter.publicKey());
console.log("arbiter sponsoring", sp);
assert.ok(sp.sponsoring >= 9, "arbiter mensponsori cadangan");
assert.equal(await t.balance(order.escrowPublicKey, USDC_TESTNET), "20.0000000");

// Auto-release dini harus ditolak jaringan.
await assert.rejects(() => t.submitXdr(order.defaults.phase2AutoRelease.xdr),
  /tx_too_early|tx_bad_seq/, "fase-2 dini ditolak");

const proof = await t.confirmShipment({ escrowPublicKey: order.escrowPublicKey,
  orderId: "ATOMIC-" + now.toString(36).toUpperCase(),
  proofText: "RESI-ATOMIC-1", seller, arbiter });
console.log("proof", proof.url);
// Refund fase-1 hangus sesudah bukti (sequence terpakai).
await assert.rejects(() => t.submitXdr(order.defaults.phase1Refund.xdr),
  /tx_bad_seq|tx_too_early/, "fase-1 hangus");

const waitMs = Math.max(0, (confDl + 3) * 1000 - Date.now());
console.log("tunggu deadline konfirmasi", Math.round(waitMs / 1000), "detik");
await new Promise((r) => setTimeout(r, waitMs));
const rel = await t.submitXdr(order.defaults.phase2AutoRelease.xdr);
console.log("auto-release", rel.url);
assert.equal(await t.balance(seller.publicKey(), USDC_TESTNET), "19.8000000");
assert.equal(await t.balance(arbiter.publicKey(), USDC_TESTNET), "0.2000000");
const sp2 = await t.sponsoring(arbiter.publicKey());
console.log("arbiter sponsoring sesudah tutup", sp2);
assert.equal(sp2.sponsoring, 0);
console.log("ATOMIC OK seller 19.8 arbiter 0.2 sponsoring 9->0");
