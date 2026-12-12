// Uji USDC + fee arbiter + deadline refund pre-signed, testnet sungguhan.
// 1. Escrow USDC Circle: buyer trustline + tukar XLM->USDC di DEX,
//    kunci 20 USDC, rilis: seller 19,8, arbiter fee 1% = 0,2 USDC.
// 2. Deadline: refund pre-signed ditolak sebelum deadline (tx_too_early),
//    diterima sesudahnya tanpa tanda tangan baru.
import { Keypair } from "@stellar/stellar-sdk";
import { Titip, USDC_TESTNET } from "../src/titip.js";
import assert from "node:assert";

const titip = new Titip();
const [buyer, seller, arbiter] = [Keypair.random(), Keypair.random(), Keypair.random()];
await Promise.all([buyer, seller, arbiter].map((k) => titip.fundFromFriendbot(k.publicKey())));
await Promise.all([buyer, seller, arbiter].map((account) =>
  titip.addTrustline({ account, asset: USDC_TESTNET })));
await titip.buyTestnetUsdc({ account: buyer, amountUsdc: "20" });
console.log("buyer USDC:", await titip.assetBalance(buyer.publicKey(), USDC_TESTNET));

const escrow = await titip.createEscrow({
  buyer, sellerPublicKey: seller.publicKey(), arbiterPublicKey: arbiter.publicKey(),
  amount: "20", asset: USDC_TESTNET, orderId: "USDC-TEST-001",
});
console.log("escrow USDC:", escrow.url);
assert.equal(await titip.assetBalance(escrow.escrowPublicKey, USDC_TESTNET), "20.0000000");

const release = await titip.release({
  escrowPublicKey: escrow.escrowPublicKey, sellerPublicKey: seller.publicKey(),
  amount: "20", asset: USDC_TESTNET, feeBps: 100, arbiterPublicKey: arbiter.publicKey(),
  mergeDestination: buyer.publicKey(), signers: [buyer, seller],
  allSignerPublicKeys: [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()],
  dataNames: ["titip:order"],
});
console.log("release:", release.url, "fee:", release.feeAmount);
assert.equal(await titip.assetBalance(seller.publicKey(), USDC_TESTNET), "19.8000000");
assert.equal(await titip.assetBalance(arbiter.publicKey(), USDC_TESTNET), "0.2000000");
console.log("OK: USDC terkunci, seller 19,8, fee arbiter 0,2");

// Deadline refund: seller tidak kirim, buyer tidak perlu arbiter online
// sesudah deadline — refund sudah ditandatangani di muka.
const deadlineUnix = Math.floor(Date.now() / 1000) + 25;
const esc2 = await titip.createEscrow({
  buyer, sellerPublicKey: seller.publicKey(), arbiterPublicKey: arbiter.publicKey(),
  amountXlm: "10", orderId: "DEADLINE-TEST-001", deadlineUnix,
});
const preSigned = await titip.buildDeadlineRefund({
  escrowPublicKey: esc2.escrowPublicKey, buyerPublicKey: buyer.publicKey(),
  arbiterPublicKey: arbiter.publicKey(), amount: "10", deadlineUnix,
  allSignerPublicKeys: [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()],
  dataNames: ["titip:order", "titip:deadline"], signers: [buyer, arbiter],
});
await assert.rejects(titip.submitXdr(preSigned.xdr), /tx_too_early|tx gagal/);
console.log("OK: refund deadline ditolak sebelum waktunya");
const waitMs = deadlineUnix * 1000 - Date.now() + 6000;
console.log(`menunggu deadline ${Math.round(waitMs / 1000)} detik...`);
await new Promise((r) => setTimeout(r, waitMs));
const refund = await titip.submitXdr(preSigned.xdr);
console.log("OK: refund deadline jalan tanpa tanda tangan baru:", refund.url);
console.log("semua uji USDC+fee+deadline lolos");
