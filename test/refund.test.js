// Uji jalur yang tidak happy-path, di testnet sungguhan:
// 1. Satu signer sendirian mencoba mencuri dana escrow -> harus gagal.
// 2. Seller tidak kirim -> refund ke buyer via buyer+arbiter -> berhasil.
// Jalan: npm test (butuh internet, ~1 menit)
import { Keypair } from "@stellar/stellar-sdk";
import { Titip } from "../src/titip.js";
import assert from "node:assert";

const titip = new Titip();
const buyer = Keypair.random();
const seller = Keypair.random();
const arbiter = Keypair.random();
await Promise.all([buyer, seller, arbiter].map((k) => titip.fundFromFriendbot(k.publicKey())));

const escrow = await titip.createEscrow({
  buyer,
  sellerPublicKey: seller.publicKey(),
  arbiterPublicKey: arbiter.publicKey(),
  amountXlm: "10",
  orderId: "TEST-REFUND-001",
});
console.log("escrow:", escrow.url);

// 1. Arbiter sendirian mencoba rilis ke dirinya -> ditolak jaringan.
await assert.rejects(
  titip.release({
    escrowPublicKey: escrow.escrowPublicKey,
    sellerPublicKey: arbiter.publicKey(),
    amountXlm: "10",
    signers: [arbiter],
    allSignerPublicKeys: [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()],
    dataNames: ["titip:order"],
  }),
  /tx gagal/,
);
console.log("OK: satu signer tidak bisa menggerakkan dana");

// 2. Refund buyer+arbiter.
const before = Number(await titip.balance(buyer.publicKey()));
const refund = await titip.refund({
  escrowPublicKey: escrow.escrowPublicKey,
  buyerPublicKey: buyer.publicKey(),
  amountXlm: "10",
  mergeDestination: buyer.publicKey(),
  signers: [buyer, arbiter],
  allSignerPublicKeys: [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()],
  dataNames: ["titip:order"],
});
const after = Number(await titip.balance(buyer.publicKey()));
assert.ok(after - before > 13.9, `buyer harus menerima harga+cadangan, dapat ${after - before}`);
console.log("OK: refund berhasil", refund.url);
console.log("semua uji lolos");
