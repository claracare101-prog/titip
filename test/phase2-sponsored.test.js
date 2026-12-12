import { Keypair } from "@stellar/stellar-sdk";
import { TitipSponsored, USDC_TESTNET } from "../src/sponsored.js";
import assert from "node:assert";
const t = new TitipSponsored();
const [buyer, seller, arbiter] = [Keypair.random(), Keypair.random(), Keypair.random()];
await Promise.all([buyer, seller, arbiter].map((k) => t.fund(k.publicKey())));
await Promise.all([buyer, seller, arbiter].map((account) =>
  t.addTrustline({ account, asset: USDC_TESTNET })));
await t.buyTestnetUsdc({ account: buyer, amountUsdc: "20" });
const now = Math.floor(Date.now() / 1000);
const esc = await t.createSponsoredEscrow({ buyer, sellerPublicKey: seller.publicKey(),
  arbiter, amount: "20", asset: USDC_TESTNET, orderId: "PHASE2-001",
  deadlineUnix: now + 25, confirmDeadlineUnix: now + 50, description: "fase2" });
console.log("escrow", esc.url);
const defaults = await t.buildTwoPhaseDefaults({
  escrowPublicKey: esc.escrowPublicKey, buyerPublicKey: buyer.publicKey(),
  sellerPublicKey: seller.publicKey(), arbiterPublicKey: arbiter.publicKey(),
  amount: "20", asset: USDC_TESTNET, shipDeadlineUnix: now + 25,
  confirmDeadlineUnix: now + 50,
  allSignerPublicKeys: [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()],
  signers: [buyer, arbiter] });
// auto-release dini harus ditolak jaringan
await assert.rejects(() => t.submitXdr(defaults.phase2AutoRelease.xdr));
console.log("auto-release dini ditolak: ok");
const proof = await t.confirmShipment({ escrowPublicKey: esc.escrowPublicKey,
  orderId: "PHASE2-001", proofText: "JNE-999", seller, arbiter });
console.log("proof", proof.url);
const wait = (now + 55) * 1000 - Date.now();
console.log("tunggu deadline konfirmasi", Math.round(wait / 1000), "detik");
await new Promise((r) => setTimeout(r, wait));
const rel = await t.submitXdr(defaults.phase2AutoRelease.xdr);
console.log("auto-release", rel.url);
assert.equal(await t.balance(seller.publicKey(), USDC_TESTNET), "19.8000000");
assert.equal(await t.balance(arbiter.publicKey(), USDC_TESTNET), "0.2000000");
assert.equal((await t.sponsoring(arbiter.publicKey())).sponsoring, 0);
console.log("PHASE2 SPONSORED PASS");
