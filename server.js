// UI demo Titip: npm run ui -> http://localhost:4173
// Server lokal ini hanya untuk demo testnet: kunci tiga pihak dibuat
// sesaat di memori supaya alur rekber bisa diklik dari browser.
// App tiga pihak: tiap pihak tanda tangan dari wallet sendiri dan
// tidak ada server Titip yang menerima kunci peserta. Server demo ini
// berbeda — ia memegang kunci sesaat, jangan pola ini untuk dana nyata.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { Keypair } from "@stellar/stellar-sdk";
import { Titip, USDC_TESTNET } from "./src/titip.js";

const titip = new Titip();
let s = null; // state satu order demo

async function balances() {
  if (!s) return null;
  const [b, sel, a] = await Promise.all([
    titip.assetBalance(s.buyer.publicKey(), USDC_TESTNET),
    titip.assetBalance(s.seller.publicKey(), USDC_TESTNET),
    titip.assetBalance(s.arbiter.publicKey(), USDC_TESTNET),
  ]);
  return { buyer: b, seller: sel, arbiter: a };
}

const routes = {
  // 1. Buat tiga akun testnet, trustline USDC, buyer tukar XLM->20 USDC.
  async start() {
    const [buyer, seller, arbiter] = [Keypair.random(), Keypair.random(), Keypair.random()];
    await Promise.all([buyer, seller, arbiter].map((k) => titip.fundFromFriendbot(k.publicKey())));
    await Promise.all([buyer, seller, arbiter].map((account) =>
      titip.addTrustline({ account, asset: USDC_TESTNET })));
    const swap = await titip.buyTestnetUsdc({ account: buyer, amountUsdc: "20" });
    s = { buyer, seller, arbiter, step: "siap-kunci" };
    return { step: s.step, swap, balances: await balances(),
      parties: { buyer: buyer.publicKey(), seller: seller.publicKey(), arbiter: arbiter.publicKey() } };
  },
  // 2. Buyer kunci 20 USDC ke escrow 2-dari-3 + deadline refund pre-signed.
  async lock({ orderId = "HP-SECOND-001", deadlineMinutes = 3 } = {}) {
    if (!s || s.step !== "siap-kunci") throw new Error("mulai demo dulu, lalu kunci sekali saja");
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(orderId))
      throw new Error("orderId tidak valid");
    if (!Number.isFinite(deadlineMinutes) || deadlineMinutes < 1 || deadlineMinutes > 10080)
      throw new Error("deadlineMinutes harus 1..10080");
    const deadlineUnix = Math.floor(Date.now() / 1000) + deadlineMinutes * 60;
    const confirmDeadlineUnix = deadlineUnix + deadlineMinutes * 60;
    const escrow = await titip.createEscrow({
      buyer: s.buyer, sellerPublicKey: s.seller.publicKey(),
      arbiterPublicKey: s.arbiter.publicKey(), amount: "20",
      asset: USDC_TESTNET, orderId, deadlineUnix, confirmDeadlineUnix, description: "HP second, kirim antar kota",
    });
    // Dua refund pre-signed buyer+arbiter sekaligus saat kunci:
    // fase-1 deadline kirim, fase-2 (seq+2) deadline konfirmasi.
    // Sesudah deadline, seseorang tetap harus men-submit default
    // pre-signed itu (siapa pun boleh, tanpa tanda tangan baru).
    const defaults = await titip.buildTwoPhaseDefaults({
      escrowPublicKey: escrow.escrowPublicKey, buyerPublicKey: s.buyer.publicKey(),
      arbiterPublicKey: s.arbiter.publicKey(), amount: "20", asset: USDC_TESTNET,
      sellerPublicKey: s.seller.publicKey(), shipDeadlineUnix: deadlineUnix, confirmDeadlineUnix,
      allSignerPublicKeys: [s.buyer.publicKey(), s.seller.publicKey(), s.arbiter.publicKey()],
      signers: [s.buyer, s.arbiter],
    });
    Object.assign(s, { escrow, orderId, deadlineUnix, confirmDeadlineUnix,
      defaults, refundXdr: defaults.phase1Refund.xdr, step: "terkunci" });
    return { step: s.step, escrow, deadlineUnix, confirmDeadlineUnix,
      refundPhase1Xdr: defaults.phase1Refund.xdr, autoReleasePhase2Xdr: defaults.phase2AutoRelease.xdr,
      balances: await balances() };
  },
  // 3. Bukti lewat escrow (seller+arbiter): refund fase-1 hangus,
  // auto-release fase-2 pre-signed yang berlaku.
  async proof({ proofText = "JNE-REG-8829104471, foto paket + nomor seri" } = {}) {
    if (!s || s.step !== "terkunci") throw new Error("kunci dana dulu");
    if (typeof proofText !== "string" || proofText.length > 512)
      throw new Error("proofText maks 512 karakter");
    const { proof, note } = await titip.confirmShipment({
      escrowPublicKey: s.escrow.escrowPublicKey, orderId: s.orderId, proofText,
      seller: s.seller, arbiter: s.arbiter, buyerPublicKey: s.buyer.publicKey(),
      amount: "20", asset: USDC_TESTNET, confirmDeadlineUnix: s.confirmDeadlineUnix,
      allSignerPublicKeys: [s.buyer.publicKey(), s.seller.publicKey(), s.arbiter.publicKey()],
      prebuiltAutoRelease: s.defaults.phase2AutoRelease,
    });
    // Refund fase-1 hangus; yang berlaku sekarang fase-2 pre-signed.
    s.refundXdr = s.defaults.phase2AutoRelease.xdr;
    s.step = "terkirim";
    return { step: s.step, proof, note, autoReleasePhase2Xdr: s.refundXdr,
      confirmDeadlineUnix: s.confirmDeadlineUnix, balances: await balances() };
  },
  // 4a. Barang sampai: rilis, seller 19,8 USDC, arbiter fee 0,2 USDC.
  async release() {
    if (!s || !["terkunci", "terkirim"].includes(s.step)) throw new Error("belum ada escrow terkunci");
    const release = await titip.release({
      escrowPublicKey: s.escrow.escrowPublicKey, sellerPublicKey: s.seller.publicKey(),
      amount: "20", asset: USDC_TESTNET, feeBps: 100,
      arbiterPublicKey: s.arbiter.publicKey(), mergeDestination: s.buyer.publicKey(),
      signers: [s.buyer, s.seller],
      allSignerPublicKeys: [s.buyer.publicKey(), s.seller.publicKey(), s.arbiter.publicKey()],
      
    });
    s.step = "selesai";
    return { step: s.step, release, balances: await balances() };
  },
  // 4b. Seller kabur: sesudah deadline siapa pun submit refund pre-signed.
  // Decode XDR untuk halaman wallet: manusia periksa isi sebelum sign.
  async decode({ xdr }) {
    if (typeof xdr !== "string" || !xdr || xdr.length > 100_000)
      throw new Error("xdr tidak valid / kelewat besar");
    return titip.decodeXdr(xdr);
  },
  async deadlineRefund() {
    if (!s?.refundXdr) throw new Error("belum ada refund pre-signed");
    const refund = await titip.submitXdr(s.refundXdr);
    s.step = "refund";
    return { step: s.step, refund, balances: await balances() };
  },
};

const server = createServer(async (req, res) => {
  const send = (code, body, type = "application/json") => {
    res.writeHead(code, {
      "content-type": type,
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "content-security-policy":
        "default-src 'self'; script-src 'self' 'unsafe-inline'; " +
        "style-src 'self' 'unsafe-inline'; connect-src 'self' https://horizon-testnet.stellar.org; " +
        "frame-ancestors 'none'; base-uri 'none'",
    });
    res.end(type === "application/json" ? JSON.stringify(body) : body);
  };
  try {
    if (req.url === "/sign")
      return send(200, await readFile(new URL("./public/sign.html", import.meta.url), "utf8"), "text/html");
    if (req.url === "/" || req.url === "/index.html")
      return send(200, await readFile(new URL("./public/index.html", import.meta.url), "utf8"), "text/html");
    const name = req.url.replace("/api/", "");
    if (req.method === "POST" && routes[name]) {
      // Server demo memegang kunci sesaat di memori: POST lintas
      // origin (CSRF dari situs lain yang sedang dibuka) dan body
      // raksasa (DoS memori) ditolak sebelum route jalan.
      const origin = req.headers.origin;
      if (origin && origin !== `http://${req.headers.host}`)
        return send(403, { error: "origin tidak dikenal" });
      if (!String(req.headers["content-type"] ?? "").includes("application/json"))
        return send(415, { error: "content-type harus application/json" });
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 65_536) return send(413, { error: "body kelewat besar" });
      }
      return send(200, await routes[name](raw ? JSON.parse(raw) : {}));
    }
    send(404, { error: "tidak ada" });
  } catch (err) {
    send(500, { error: String(err.message || err) });
  }
});
// Bind localhost saja: demo ini memegang kunci tiga pihak sesaat,
// tidak boleh terjangkau dari LAN/internet.
server.listen(4173, "127.0.0.1", () => console.log("Titip UI: http://localhost:4173"));
