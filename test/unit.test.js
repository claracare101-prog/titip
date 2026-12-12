import assert from "node:assert";
import { arbiterFee, toStroops, fromStroops, boundProofHash } from "../src/titip.js";
assert.equal(arbiterFee("20", 100), "0.2000000");
assert.equal(arbiterFee("19.99", 100), "0.1999000");
assert.equal(arbiterFee("0.009", 100), "0.0000900");
assert.equal(arbiterFee("1000000", 100), "10000.0000000");
assert.equal(fromStroops(toStroops("19.8000000")), "19.8000000");
assert.throws(() => arbiterFee("20", 1001));
assert.notEqual(
  boundProofHash({ orderId: "A", escrowPublicKey: "G1", proofText: "resi" }),
  boundProofHash({ orderId: "B", escrowPublicKey: "G1", proofText: "resi" }));
console.log("unit test lolos");
