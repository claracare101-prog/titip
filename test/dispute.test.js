// Sengketa fase-2: barang dikirim tapi cacat sebagian. Buyer membuka
// sengketa sebelum deadline konfirmasi; arbiter+buyer membagi harga
// 60% seller / 40% buyer (sesudah fee 1%). Tx sengketa memakai sequence
// yang sama dengan auto-release pre-signed, jadi auto-release hangus.
import { Keypair } from "@stellar/stellar-sdk";
import { Titip, USDC_TESTNET } from "../src/titip.js";
import assert from "node:assert";
const titip = new Titip();
const [buyer, seller, arbiter] = [Keypair.random(), Keypair.random(), Keypair.random()];
await Promise.all([buyer, seller, arbiter].map((k) => titip.fundFromFriendbot(k.publicKey())));
await Promise.all([buyer, seller, arbiter].map((account) => titip.addTrustline({ account, asset: USDC_TESTNET })));
await titip.buyTestnetUsdc({ account: buyer, amountUsdc: "20" });
const parties = [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()];
const shipDeadline = Math.floor(Date.now() / 1000) + 120;
const confirmDeadline = shipDeadline + 120;
const escrow = await titip.createEscrow({ buyer, sellerPublicKey: seller.publicKey(),
  arbiterPublicKey: arbiter.publicKey(), amount: "20", asset: USDC_TESTNET,
  orderId: "DISPUTE-001", deadlineUnix: shipDeadline,
  confirmDeadlineUnix: confirmDeadline, description: "HP second, layar retak sebagian" });
const { phase2AutoRelease } = await titip.buildTwoPhaseDefaults({
  escrowPublicKey: escrow.escrowPublicKey, buyerPublicKey: buyer.publicKey(),
  sellerPublicKey: seller.publicKey(), arbiterPublicKey: arbiter.publicKey(),
  amount: "20", asset: USDC_TESTNET, shipDeadlineUnix: shipDeadline,
  confirmDeadlineUnix: confirmDeadline, allSignerPublicKeys: parties,
  signers: [buyer, arbiter] });
await titip.confirmShipment({ escrowPublicKey: escrow.escrowPublicKey,
  orderId: "DISPUTE-001", proofText: "JNE-REG-999, foto paket",
  seller, arbiter, buyerPublicKey: buyer.publicKey(), amount: "20",
  asset: USDC_TESTNET, confirmDeadlineUnix: confirmDeadline,
  allSignerPublicKeys: parties, prebuiltAutoRelease: phase2AutoRelease });
const split = await titip.disputeSplit({ escrowPublicKey: escrow.escrowPublicKey,
  buyerPublicKey: buyer.publicKey(), sellerPublicKey: seller.publicKey(),
  arbiterPublicKey: arbiter.publicKey(), amount: "20", asset: USDC_TESTNET,
  feeBps: 100, sellerBps: 6000, signers: [buyer, arbiter],
  allSignerPublicKeys: parties });
console.log("split sengketa:", split.url, split.toSeller, split.toBuyer, split.feeAmount);
assert.equal(await titip.assetBalance(seller.publicKey(), USDC_TESTNET), "11.8800000");
assert.equal(await titip.assetBalance(buyer.publicKey(), USDC_TESTNET), "7.9200000");
assert.equal(await titip.assetBalance(arbiter.publicKey(), USDC_TESTNET), "0.2000000");
await assert.rejects(titip.submitXdr(phase2AutoRelease.xdr), /tx_bad_seq|tx_too_early|tx gagal/);
console.log("OK: auto-release hangus sesudah sengketa, split 60/40 persis");
