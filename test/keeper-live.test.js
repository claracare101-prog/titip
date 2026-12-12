// Bukti testnet keeper + binding identitas, dijalankan manual:
//   node test/keeper-live.test.js
// Tidak masuk npm test karena menunggu deadline beneran (~1 menit).
//
// Alur: seller+arbiter menandatangani binding handle -> buyer mengunci
// 2 XLM testnet ke escrow 2-dari-3 dengan identityRoot on-chain ->
// dua default pre-signed buyer+arbiter masuk antrean keeper ->
// seller tidak kirim -> keeper (proses CLI terpisah, kunci keeper
// sendiri untuk fee-bump, tanpa kunci peserta) men-submit refund
// fase-1 sesudah deadline kirim -> fase-2 yang sequence-nya hangus
// ditandai void oleh keeper yang sama, tanpa retry.
import assert from "node:assert";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { Titip } from "../src/titip.js";
import { signIdentityBinding, verifyOrderIdentities } from "../src/identity.js";
import { queueEntriesFromDefaults } from "../src/keeper.js";

const execFileP = promisify(execFile);
const titip = new Titip();
const [buyer, seller, arbiter, keeper] =
  [Keypair.random(), Keypair.random(), Keypair.random(), Keypair.random()];
await Promise.all([buyer, seller, arbiter, keeper]
  .map((k) => titip.fundFromFriendbot(k.publicKey())));

const orderId = `KEEPER-${Date.now() % 100000}`;
const identities = [
  signIdentityBinding(seller, { orderId, role: "seller", channel: "telegram", handle: "@toko_hp_bekas" }),
  signIdentityBinding(arbiter, { orderId, role: "arbiter", channel: "telegram", handle: "@rekber_admin" }),
];
const check = verifyOrderIdentities({ orderId, bindings: identities,
  expectedPublicKeys: { buyer: buyer.publicKey(), seller: seller.publicKey(), arbiter: arbiter.publicKey() } });
assert.equal(check.ok, true);
console.log("binding identitas lolos, identityRoot:", check.identityRoot);

const now = Math.floor(Date.now() / 1000);
const shipDeadline = now + 25;
const confirmDeadline = now + 50;
const escrow = await titip.createEscrow({
  buyer, sellerPublicKey: seller.publicKey(), arbiterPublicKey: arbiter.publicKey(),
  amount: "2", orderId, deadlineUnix: shipDeadline,
  confirmDeadlineUnix: confirmDeadline, description: "uji keeper",
  identities,
});
assert.equal(escrow.identityRoot, check.identityRoot);
console.log("escrow terkunci:", escrow.url, "escrow:", escrow.escrowPublicKey);

// identityRoot benar-benar on-chain, bukan cuma di return value.
const acct = await titip.server.loadAccount(escrow.escrowPublicKey);
assert.equal(Buffer.from(acct.data_attr["titip:ident"], "base64").toString("utf8"),
  check.identityRoot.slice(0, 64));
console.log("titip:ident on-chain cocok dengan identityRoot");

const parties = [buyer.publicKey(), seller.publicKey(), arbiter.publicKey()];
const defaults = await titip.buildTwoPhaseDefaults({
  escrowPublicKey: escrow.escrowPublicKey, buyerPublicKey: buyer.publicKey(),
  sellerPublicKey: seller.publicKey(), arbiterPublicKey: arbiter.publicKey(),
  amount: "2", shipDeadlineUnix: shipDeadline, confirmDeadlineUnix: confirmDeadline,
  allSignerPublicKeys: parties, signers: [buyer, arbiter],
});
const queueFile = join(mkdtempSync(join(tmpdir(), "titip-keeper-")), "queue.json");
writeFileSync(queueFile, JSON.stringify(
  { entries: queueEntriesFromDefaults({ orderId, defaults }) }, null, 2));

// Dry-run dulu: rencana tampil, tidak ada yang di-submit.
const dry = await execFileP("node",
  ["scripts/keeper.mjs", "run", "--queue", queueFile, "--dry-run"]);
console.log(dry.stdout.trim());

// Keeper jalan sebagai proses terpisah. Dia hanya memegang antrean
// XDR + kunci fee-bump-nya sendiri; kunci buyer/seller/arbiter tidak
// pernah diberikan ke proses ini.
console.log(`keeper menunggu deadline kirim (${shipDeadline - Math.floor(Date.now() / 1000)} detik lagi)…`);
const run = await execFileP("node",
  ["scripts/keeper.mjs", "run", "--queue", queueFile, "--poll-ms", "2000"],
  { env: { ...process.env, TITIP_KEEPER_SECRET: keeper.secret() }, timeout: 180000 });
console.log(run.stdout.trim());

const finalQueue = JSON.parse(readFileSync(queueFile, "utf8")).entries;
const [phase1, phase2] = finalQueue;
assert.equal(phase1.status, "submitted");
assert.match(phase1.hash, /^[0-9a-f]{64}$/);
assert.equal(phase2.status, "void"); // sequence terpakai refund fase-1
console.log("refund fase-1 di-submit keeper:", titip.config.explorerTx(phase1.hash));
console.log("fase-2 void, tidak di-retry:", phase2.note);

// Escrow tertutup dan tersapu; buyer menerima kembali harga+cadangan.
await assert.rejects(titip.server.loadAccount(escrow.escrowPublicKey));
console.log("escrow tertutup, saldo buyer sekarang:", await titip.balance(buyer.publicKey()), "XLM");
console.log("BUKTI KEEPER TESTNET LOLOS");
console.log(JSON.stringify({ orderId, escrow: escrow.escrowPublicKey,
  createTx: escrow.hash, keeperRefundTx: phase1.hash,
  identityRoot: check.identityRoot }, null, 2));
