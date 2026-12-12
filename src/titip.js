// Titip — rekber (escrow) tanpa custodian untuk jual-beli online.
//
// Di forum dan Telegram Indonesia, transaksi barang/jasa antar orang asing
// biasanya lewat "rekber": buyer transfer ke perantara, seller kirim barang,
// perantara meneruskan uang. Masalahnya perantara itu sendiri bisa kabur,
// dan prosesnya manual berjam-jam.
//
// Titip memindahkan pola yang sama ke Stellar:
//   - Dana buyer masuk ke akun escrow khusus per transaksi.
//   - Akun itu 2-dari-3 multisig: buyer, seller, arbiter (rekber).
//     Tidak ada satu pihak pun yang bisa menggerakkan dana sendirian,
//     termasuk arbiternya.
//   - Bukti kirim/terima di-anchor sebagai hash SHA-256 di akun escrow,
//     jadi kalau sengketa, urutan buktinya bertimestamp on-chain.
//   - Rilis ke seller butuh 2 tanda tangan (seller+arbiter setelah buyer
//     konfirmasi, atau buyer+seller langsung). Refund ke buyer juga 2.
//
// Tidak ada smart contract yang perlu di-deploy dan tidak ada server yang
// memegang kunci siapa pun. Semua operasi native Stellar.

import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";

export const TESTNET = {
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  networkPassphrase: Networks.TESTNET,
  explorerTx: (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`,
};

export function hashProof(text) {
  return createHash("sha256").update(text).digest("hex");
}

export class Titip {
  constructor(config = TESTNET) {
    this.config = config;
    this.server = new Horizon.Server(config.horizonUrl);
  }

  async fundFromFriendbot(publicKey) {
    const res = await fetch(`${this.config.friendbotUrl}?addr=${publicKey}`);
    if (!res.ok) throw new Error(`friendbot gagal untuk ${publicKey}: ${res.status}`);
    return res.json();
  }

  async submit(tx) {
    try {
      const result = await this.server.submitTransaction(tx);
      return { hash: result.hash, url: this.config.explorerTx(result.hash) };
    } catch (err) {
      const codes = err?.response?.data?.extras?.result_codes;
      if (codes) throw new Error(`tx gagal: ${JSON.stringify(codes)}`);
      throw err;
    }
  }

  async buildTx(sourcePublicKey, operations, signers) {
    const account = await this.server.loadAccount(sourcePublicKey);
    const builder = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: this.config.networkPassphrase,
    });
    for (const op of operations) builder.addOperation(op);
    const tx = builder.setTimeout(180).build();
    for (const kp of signers) tx.sign(kp);
    return tx;
  }

  // Buyer membuat akun escrow dan menguncinya jadi 2-dari-3.
  // Sesudah transaksi ini, kunci master akun escrow beratnya 0:
  // dana hanya bergerak dengan 2 dari {buyer, seller, arbiter}.
  async createEscrow({ buyer, sellerPublicKey, arbiterPublicKey, amountXlm, orderId, proofSlots = 2 }) {
    const parties = [buyer.publicKey(), sellerPublicKey, arbiterPublicKey];
    if (new Set(parties).size !== 3)
      throw new Error("buyer, seller, arbiter harus tiga akun berbeda — signer duplikat meruntuhkan 2-dari-3 jadi satu orang");
    if (!orderId || Buffer.byteLength(orderId) > 64)
      throw new Error("orderId wajib ada dan maks 64 byte");
    if (!(Number(amountXlm) > 0)) throw new Error("amountXlm harus positif");
    // Cadangan minimum: (2 + 3 signer + 1 data order + slot bukti) x 0,5 XLM.
    // Buyer mengunci harga + cadangan; cadangan kembali saat penutupan.
    const reserve = (2 + 3 + 1 + proofSlots) * 0.5;
    const locked = (Number(amountXlm) + reserve).toFixed(7);
    const escrow = Keypair.random();
    const tx = await this.buildTx(
      buyer.publicKey(),
      [
        Operation.createAccount({
          destination: escrow.publicKey(),
          startingBalance: locked,
        }),
        // Urutan penting: daftarkan tiga signer dulu selagi kunci master
        // masih berkuasa, kunci master dimatikan paling akhir. Kalau
        // dibalik, operasi berikutnya tidak lagi punya bobot cukup.
        Operation.setOptions({
          source: escrow.publicKey(),
          signer: { ed25519PublicKey: buyer.publicKey(), weight: 1 },
        }),
        Operation.setOptions({
          source: escrow.publicKey(),
          signer: { ed25519PublicKey: sellerPublicKey, weight: 1 },
        }),
        Operation.setOptions({
          source: escrow.publicKey(),
          signer: { ed25519PublicKey: arbiterPublicKey, weight: 1 },
        }),
        Operation.setOptions({
          source: escrow.publicKey(),
          masterWeight: 0,
          lowThreshold: 2,
          medThreshold: 2,
          highThreshold: 2,
        }),
        Operation.manageData({
          source: escrow.publicKey(),
          name: "titip:order",
          value: orderId,
        }),
      ],
      [buyer, escrow],
    );
    const receipt = await this.submit(tx);
    return { escrowPublicKey: escrow.publicKey(), lockedXlm: locked, reserveXlm: reserve, ...receipt };
  }

  // Anchor bukti (resi, foto serah terima, file hasil kerja) sebagai hash.
  // Isi buktinya tetap di luar rantai; yang on-chain cuma sidik jarinya,
  // cukup untuk membuktikan bukti itu sudah ada pada waktu tersebut.
  async anchorProof({ escrowPublicKey, label, proofText, signers }) {
    const digest = hashProof(proofText);
    const tx = await this.buildTx(
      escrowPublicKey,
      [
        Operation.manageData({
          source: escrowPublicKey,
          name: `titip:${label}`,
          value: digest.slice(0, 64),
        }),
      ],
      signers,
    );
    const receipt = await this.submit(tx);
    return { digest, ...receipt };
  }

  // Tutup escrow ke satu tujuan dalam satu transaksi.
  // Urutannya disengaja: bayar dulu selagi threshold masih 2 (dua tanda
  // tangan di tx ini yang mengesahkan), lalu threshold diturunkan ke 0,
  // data bukti dihapus, signer dilepas, dan accountMerge menyapu sisa
  // cadangan minimum ke tujuan yang sama. Tanpa urutan ini merge gagal
  // (op_has_sub_entries) dan cadangan ~3,5 XLM nyangkut selamanya.
  // Anchor bukti di akun pihak yang mengirim bukti (seller/buyer),
  // cukup tanda tangannya sendiri — tidak perlu co-sign escrow.
  // Hash yang sama dirujuk di order; timestamp on-chain tetap sah.
  async anchorOwnProof({ account, label, proofText }) {
    if (Buffer.byteLength(`titip:${label}`) > 64) throw new Error("label bukti kepanjangan");
    const digest = hashProof(proofText);
    const tx = await this.buildTx(account.publicKey(), [
      Operation.manageData({ name: `titip:${label}`, value: digest.slice(0, 64) }),
    ], [account]);
    const receipt = await this.submit(tx);
    return { digest, ...receipt };
  }

  async closeOut({ escrowPublicKey, destination, mergeDestination, amountXlm, signers, allSignerPublicKeys, dataNames }) {
    if (!amountXlm) {
      // Bayar semua di atas cadangan minimum saat ini; merge menyapu sisanya.
      const acct = await this.server.loadAccount(escrowPublicKey);
      const bal = Number(acct.balances.find((b) => b.asset_type === "native").balance);
      const reserve = (2 + acct.subentry_count) * 0.5;
      amountXlm = (bal - reserve - 0.0001).toFixed(7);
    }
    const ops = [
      Operation.payment({
        source: escrowPublicKey,
        destination,
        asset: Asset.native(),
        amount: amountXlm,
      }),
      Operation.setOptions({
        source: escrowPublicKey,
        lowThreshold: 0,
        medThreshold: 0,
        highThreshold: 0,
      }),
      ...dataNames.map((name) =>
        Operation.manageData({ source: escrowPublicKey, name, value: null }),
      ),
      ...allSignerPublicKeys.map((pk) =>
        Operation.setOptions({
          source: escrowPublicKey,
          signer: { ed25519PublicKey: pk, weight: 0 },
        }),
      ),
      Operation.accountMerge({ source: escrowPublicKey, destination: mergeDestination || destination }),
    ];
    const tx = await this.buildTx(escrowPublicKey, ops, signers);
    return this.submit(tx);
  }

  // Rilis dana ke seller. signers = dua dari tiga pihak.
  async release(args) {
    return this.closeOut({ ...args, destination: args.sellerPublicKey });
  }

  // Refund ke buyer, pola yang sama. Dipakai kalau seller tidak kirim
  // sampai deadline yang disepakati di luar rantai.
  async refund(args) {
    return this.closeOut({ ...args, destination: args.buyerPublicKey });
  }

  async balance(publicKey) {
    const account = await this.server.loadAccount(publicKey);
    const native = account.balances.find((b) => b.asset_type === "native");
    return native ? native.balance : "0";
  }
}
