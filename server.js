// UI demo Titip: npm run ui -> http://localhost:4173
// Server lokal ini hanya untuk demo testnet: kunci tiga pihak dibuat
// sesaat di memori supaya alur rekber bisa diklik dari browser.
// Produk aslinya: tiap pihak tanda tangan dari wallet sendiri,
// server tidak pernah memegang kunci siapa pun.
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
    const deadlineUnix = Math.floor(Date.now() / 1000) + deadlineMinutes * 60;
    const escrow = await titip.createEscrow({
      buyer: s.buyer, sellerPublicKey: s.seller.publicKey(),
      arbiterPublicKey: s.arbiter.publicKey(), amount: "20",
      asset: USDC_TESTNET, orderId, deadlineUnix,
    });
    const preSigned = await titip.buildDeadlineRefund({
      escrowPublicKey: escrow.escrowPublicKey, buyerPublicKey: s.buyer.publicKey(),
      arbiterPublicKey: s.arbiter.publicKey(), amount: "20", asset: USDC_TESTNET,
      deadlineUnix,
      allSignerPublicKeys: [s.buyer.publicKey(), s.seller.publicKey(), s.arbiter.publicKey()],
      dataNames: ["titip:order", "titip:deadline"], signers: [s.buyer, s.arbiter],
    });
    Object.assign(s, { escrow, deadlineUnix, refundXdr: preSigned.xdr, step: "terkunci" });
    return { step: s.step, escrow, deadlineUnix, balances: await balances() };
  },
  // 3. Seller anchor hash resi di akunnya sendiri.
  async proof({ proofText = "JNE-REG-8829104471, foto paket + nomor seri" } = {}) {
    const proof = await titip.anchorOwnProof({ account: s.seller, label: "resi", proofText });
    s.step = "terkirim";
    return { step: s.step, proof, balances: await balances() };
  },
  // 4a. Barang sampai: rilis, seller 19,8 USDC, arbiter fee 0,2 USDC.
  async release() {
    const release = await titip.release({
      escrowPublicKey: s.escrow.escrowPublicKey, sellerPublicKey: s.seller.publicKey(),
      amount: "20", asset: USDC_TESTNET, feeBps: 100,
      arbiterPublicKey: s.arbiter.publicKey(), mergeDestination: s.buyer.publicKey(),
      signers: [s.buyer, s.seller],
      allSignerPublicKeys: [s.buyer.publicKey(), s.seller.publicKey(), s.arbiter.publicKey()],
      dataNames: ["titip:order", "titip:deadline"],
    });
    s.step = "selesai";
    return { step: s.step, release, balances: await balances() };
  },
  // 4b. Seller kabur: sesudah deadline siapa pun submit refund pre-signed.
  async deadlineRefund() {
    const refund = await titip.submitXdr(s.refundXdr);
    s.step = "refund";
    return { step: s.step, refund, balances: await balances() };
  },
};

const server = createServer(async (req, res) => {
  const send = (code, body, type = "application/json") => {
    res.writeHead(code, { "content-type": type });
    res.end(type === "application/json" ? JSON.stringify(body) : body);
  };
  try {
    if (req.url === "/" || req.url === "/index.html")
      return send(200, await readFile(new URL("./public/index.html", import.meta.url), "utf8"), "text/html");
    const name = req.url.replace("/api/", "");
    if (req.method === "POST" && routes[name]) {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      return send(200, await routes[name](raw ? JSON.parse(raw) : {}));
    }
    send(404, { error: "tidak ada" });
  } catch (err) {
    send(500, { error: String(err.message || err) });
  }
});
server.listen(4173, () => console.log("Titip UI: http://localhost:4173"));
