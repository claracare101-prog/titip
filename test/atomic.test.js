// Flow atomik: escrow kosong -> default buyer+arbiter terverifikasi ->
// funding harga -> bukti kirim -> auto-release fase-2.
// Buyer tidak mendanai sebelum default ditandatangani arbiter.
import { Keypair } from "@stellar/stellar-sdk";
import { TitipSponsored, USDC_TESTNET, toStroops } from "../src/sponsored.js";
import { signIdentityBinding } from "../src/identity.js";
import { queueEntriesFromDefaults, runKeeper, makeHorizonSubmitter } from "../src/keeper.js";
import assert from "node:assert";

const t = new TitipSponsored();
const buyer = Keypair.random(), seller = Keypair.random(), arbiter = Keypair.random();
for (const k of [buyer, seller, arbiter]) await t.fund(k.publicKey());
for (const k of [buyer, seller, arbiter])
  await t.addTrustline({ account: k, asset: USDC_TESTNET });
await t.buyTestnetUsdc({ account: buyer, amountUsdc: "20" });

const now = Math.floor(Date.now() / 1000);
const shipDl = now + 35, confDl = now + 75;
const orderId = "ATOMIC-" + now.toString(36).toUpperCase();
// Binding handle seller+arbiter ikut dikunci: identityRoot masuk
// terms hash + data titip:ident di escrow tersponsori.
const identities = [
  signIdentityBinding(seller, { orderId, role: "seller", channel: "telegram", handle: "@toko_atomic" }),
  signIdentityBinding(arbiter, { orderId, role: "arbiter", channel: "telegram", handle: "@rekber_atomic" }),
];
const order = await t.openOrder({ buyer, sellerPublicKey: seller.publicKey(),
  arbiter, amount: "20", asset: USDC_TESTNET,
  orderId,
  shipDeadlineUnix: shipDl, confirmDeadlineUnix: confDl,
  description: "atomic test", identities });
assert.match(order.identityRoot, /^[0-9a-f]{64}$/);
const escrowAcct = await t.server.loadAccount(order.escrowPublicKey);
assert.equal(Buffer.from(escrowAcct.data_attr["titip:ident"], "base64").toString("utf8"),
  order.identityRoot.slice(0, 64));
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
  orderId,
  proofText: "RESI-ATOMIC-1", seller, arbiter });
console.log("proof", proof.url);
// Refund fase-1 hangus sesudah bukti (sequence terpakai).
await assert.rejects(() => t.submitXdr(order.defaults.phase1Refund.xdr),
  /tx_bad_seq|tx_too_early/, "fase-1 hangus");

// Keeper yang men-submit default sesudah deadline, bukan submit
// manual: fase-1 yang hangus ditandai void, fase-2 jalan sendiri
// dari antrean tanpa tanda tangan baru.
const queue = queueEntriesFromDefaults({ orderId, defaults: order.defaults });
console.log("keeper menunggu deadline konfirmasi…");
const kept = await runKeeper({ entries: queue, submit: makeHorizonSubmitter({}),
  pollMs: 2000, log: (l) => console.log("keeper:", l) });
assert.equal(queue[0].status, "void");
assert.equal(queue[1].status, "submitted");
console.log("auto-release via keeper", t.config.explorerTx(queue[1].hash), kept.summary);
assert.equal(await t.balance(seller.publicKey(), USDC_TESTNET), "19.8000000");
assert.equal(await t.balance(arbiter.publicKey(), USDC_TESTNET), "0.2000000");
const sp2 = await t.sponsoring(arbiter.publicKey());
console.log("arbiter sponsoring sesudah tutup", sp2);
assert.equal(sp2.sponsoring, 0);
console.log("ATOMIC OK seller 19.8 arbiter 0.2 sponsoring kembali 0");
