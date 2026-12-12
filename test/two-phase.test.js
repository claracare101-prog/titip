// Dua fase deadline: refund fase-1 hangus begitu bukti kirim masuk
// lewat escrow; refund fase-2 jalan sesudah deadline-konfirmasi.
import { Keypair } from "@stellar/stellar-sdk";
import { Titip, USDC_TESTNET } from "../src/titip.js";
import assert from "node:assert";
const titip = new Titip();
const [buyer, seller, arbiter] = [Keypair.random(), Keypair.random(), Keypair.random()];
await Promise.all([buyer, seller, arbiter].map((k) => titip.fundFromFriendbot(k.publicKey())));
await Promise.all([buyer, seller, arbiter].map((account) => titip.addTrustline({ account, asset: USDC_TESTNET })));
await titip.buyTestnetUsdc({ account: buyer, amountUsdc: "20" });
const parties = [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()];
const deadline1 = Math.floor(Date.now() / 1000) + 20;
const escrow = await titip.createEscrow({ buyer, sellerPublicKey: seller.publicKey(),
  arbiterPublicKey: arbiter.publicKey(), amount: "20", asset: USDC_TESTNET,
  orderId: "TWOPHASE-001", deadlineUnix: deadline1, confirmDeadlineUnix: Math.floor(Date.now()/1000)+25, description: "uji dua fase" });
const deadline2 = Math.floor(Date.now() / 1000) + 25;
// Kedua refund pre-signed buyer+arbiter SEJAK kunci dana. Buyer tidak
// tanda tangan apa pun lagi sesudah titik ini.
const { phase1Refund: refund1, phase2AutoRelease: autoRelease } = await titip.buildTwoPhaseDefaults({
  escrowPublicKey: escrow.escrowPublicKey, buyerPublicKey: buyer.publicKey(),
  arbiterPublicKey: arbiter.publicKey(), amount: "20", asset: USDC_TESTNET,
  sellerPublicKey: seller.publicKey(), shipDeadlineUnix: deadline1, confirmDeadlineUnix: deadline2,
  allSignerPublicKeys: parties,
  signers: [buyer, arbiter] });
assert.equal(BigInt(autoRelease.sequence) - BigInt(refund1.sequence), 1n);
assert.equal(titip.decodeXdr(autoRelease.xdr).signatures, 2);
// Seller kirim sebelum deadline1: bukti lewat escrow membatalkan refund1.
const { proof } = await titip.confirmShipment({
  escrowPublicKey: escrow.escrowPublicKey, orderId: "TWOPHASE-001",
  proofText: "JNE-REG-123, foto paket", seller, arbiter,
  buyerPublicKey: buyer.publicKey(), amount: "20", asset: USDC_TESTNET,
  confirmDeadlineUnix: deadline2, allSignerPublicKeys: parties,
  prebuiltAutoRelease: autoRelease });
console.log("bukti ter-anchor, refund1 hangus:", proof.url);
const wait1 = deadline1 * 1000 - Date.now() + 6000;
if (wait1 > 0) await new Promise((r) => setTimeout(r, wait1));
await assert.rejects(titip.submitXdr(refund1.xdr), /tx_bad_seq|tx gagal/);
console.log("OK: refund fase-1 ditolak sesudah barang dikirim (sequence hangus)");
const wait2 = deadline2 * 1000 - Date.now() + 6000;
if (wait2 > 0) await new Promise((r) => setTimeout(r, wait2));
const refund = await titip.submitXdr(autoRelease.xdr); // buyer diam: auto-release, tanpa tanda tangan baru
console.log("OK: auto-release fase-2 jalan sesudah deadline-konfirmasi (buyer diam):", refund.url);
assert.equal(await titip.assetBalance(seller.publicKey(), USDC_TESTNET), "19.8000000");
assert.equal(await titip.assetBalance(arbiter.publicKey(), USDC_TESTNET), "0.2000000");
console.log("uji dua fase lolos");
