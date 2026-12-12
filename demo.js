// Demo satu perintah: npm run demo
// Membuat tiga akun testnet baru (buyer, seller, arbiter), menjalankan
// satu transaksi rekber penuh, dan mencetak tx hash yang bisa dicek
// siapa pun di stellar.expert testnet. Tidak perlu kunci atau .env.

import { Keypair } from "@stellar/stellar-sdk";
import { Titip } from "./src/titip.js";

const titip = new Titip();
const buyer = Keypair.random();
const seller = Keypair.random();
const arbiter = Keypair.random();

console.log("Buyer   :", buyer.publicKey());
console.log("Seller  :", seller.publicKey());
console.log("Arbiter :", arbiter.publicKey());

console.log("\n1. Danai akun testnet dari friendbot...");
await Promise.all([
  titip.fundFromFriendbot(buyer.publicKey()),
  titip.fundFromFriendbot(seller.publicKey()),
  titip.fundFromFriendbot(arbiter.publicKey()),
]);

console.log("2. Buyer kunci harga 25 XLM + cadangan akun ke escrow 2-dari-3...");
const escrow = await titip.createEscrow({
  buyer,
  sellerPublicKey: seller.publicKey(),
  arbiterPublicKey: arbiter.publicKey(),
  amountXlm: "25",
  orderId: "HP-SECOND-001",
});
console.log("   Escrow :", escrow.escrowPublicKey);
console.log("   Tx     :", escrow.url);

console.log("3. Seller anchor bukti kirim (hash resi)...");
const proof = await titip.anchorOwnProof({
  account: seller,
  label: "resi",
  proofText: "JNE-REG-8829104471 dikirim 12 Des, foto paket + nomor seri",
});
console.log("   SHA-256:", proof.digest);
console.log("   Tx     :", proof.url);

console.log("4. Buyer terima barang, dana rilis ke seller (buyer+seller)...");
const sellerBefore = await titip.balance(seller.publicKey());
const release = await titip.release({
  escrowPublicKey: escrow.escrowPublicKey,
  sellerPublicKey: seller.publicKey(),
  // Harga 25 ke seller; cadangan akun disapu merge balik ke buyer.
  amountXlm: "25",
  mergeDestination: buyer.publicKey(),
  signers: [buyer, seller],
  allSignerPublicKeys: [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()],
  dataNames: ["titip:order"],
});
console.log("   Tx     :", release.url);
console.log(
  `   Saldo seller ${sellerBefore} -> ${await titip.balance(seller.publicKey())} XLM`,
);
console.log("\nSelesai. Semua tx di atas nyata di Stellar testnet.");
