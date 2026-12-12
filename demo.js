// Demo satu perintah: npm run demo
// Tiga akun testnet baru, satu order rekber USDC penuh:
// buyer kunci 20 USDC -> seller anchor resi -> rilis 19,8 ke seller,
// fee arbiter 0,2 otomatis. Refund deadline ditandatangani di muka.
// Tidak perlu kunci atau .env. UI klik: npm run ui
import { Keypair } from "@stellar/stellar-sdk";
import { Titip, USDC_TESTNET } from "./src/titip.js";

const titip = new Titip();
const [buyer, seller, arbiter] = [Keypair.random(), Keypair.random(), Keypair.random()];
console.log("Buyer   :", buyer.publicKey());
console.log("Seller  :", seller.publicKey());
console.log("Arbiter :", arbiter.publicKey());

console.log("\n1. Danai testnet + trustline USDC Circle...");
await Promise.all([buyer, seller, arbiter].map((k) => titip.fundFromFriendbot(k.publicKey())));
await Promise.all([buyer, seller, arbiter].map((account) =>
  titip.addTrustline({ account, asset: USDC_TESTNET })));
const swap = await titip.buyTestnetUsdc({ account: buyer, amountUsdc: "20" });
console.log("   Buyer tukar XLM -> 20 USDC di DEX:", swap.url);

console.log("2. Buyer kunci 20 USDC ke escrow 2-dari-3, deadline 3 hari...");
const deadlineUnix = Math.floor(Date.now() / 1000) + 3 * 24 * 3600;
const escrow = await titip.createEscrow({
  buyer, sellerPublicKey: seller.publicKey(), arbiterPublicKey: arbiter.publicKey(),
  amount: "20", asset: USDC_TESTNET, orderId: "HP-SECOND-001", deadlineUnix,
});
console.log("   Escrow:", escrow.escrowPublicKey, "\n   Tx    :", escrow.url);
await titip.buildDeadlineRefund({
  escrowPublicKey: escrow.escrowPublicKey, buyerPublicKey: buyer.publicKey(),
  arbiterPublicKey: arbiter.publicKey(), amount: "20", asset: USDC_TESTNET, deadlineUnix,
  allSignerPublicKeys: [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()],
  dataNames: ["titip:order", "titip:deadline"], signers: [buyer, arbiter],
});
console.log("   Refund deadline pre-signed siap (jalan sendiri sesudah deadline).");

console.log("3. Seller anchor hash resi...");
const proof = await titip.anchorOwnProof({
  account: seller, label: "resi",
  proofText: "JNE-REG-8829104471 dikirim, foto paket + nomor seri",
});
console.log("   SHA-256:", proof.digest, "\n   Tx     :", proof.url);

console.log("4. Barang sampai, rilis (fee arbiter 1% otomatis)...");
const release = await titip.release({
  escrowPublicKey: escrow.escrowPublicKey, sellerPublicKey: seller.publicKey(),
  amount: "20", asset: USDC_TESTNET, feeBps: 100, arbiterPublicKey: arbiter.publicKey(),
  mergeDestination: buyer.publicKey(), signers: [buyer, seller],
  allSignerPublicKeys: [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()],
  dataNames: ["titip:order", "titip:deadline"],
});
console.log("   Tx:", release.url);
console.log(`   Seller ${await titip.assetBalance(seller.publicKey(), USDC_TESTNET)} USDC, ` +
  `arbiter ${await titip.assetBalance(arbiter.publicKey(), USDC_TESTNET)} USDC`);
console.log("\nSelesai. Semua tx nyata di Stellar testnet.");
