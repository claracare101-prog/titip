import assert from "node:assert";
import { Keypair } from "@stellar/stellar-sdk";
import { arbiterFee, toStroops, fromStroops, boundProofHash } from "../src/titip.js";
const escrowPk = Keypair.random().publicKey();
assert.equal(arbiterFee("20", 100), "0.2000000");
assert.equal(arbiterFee("19.99", 100), "0.1999000");
assert.equal(arbiterFee("0.009", 100), "0.0000900");
assert.equal(arbiterFee("1000000", 100), "10000.0000000");
assert.equal(fromStroops(toStroops("19.8000000")), "19.8000000");
assert.throws(() => arbiterFee("20", 1001));
assert.notEqual(
  boundProofHash({ orderId: "A", escrowPublicKey: escrowPk, proofText: "resi" }),
  boundProofHash({ orderId: "B", escrowPublicKey: escrowPk, proofText: "resi" }));
console.log("unit test lolos");
