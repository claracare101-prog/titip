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

export const USDC_TESTNET = new Asset(
  "USDC",
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5", // Circle, testnet
);
export const USDC_MAINNET = new Asset(
  "USDC",
  "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", // Circle, mainnet
);

// Fee arbiter dihitung dari harga, dibulatkan ke stroop (7 desimal).
// 100 bps = 1%, pola fee rekber manual di forum.
// Uang dihitung integer stroop (1 unit = 10^7), bukan float.
export function toStroops(amount) {
  const [whole, frac = ""] = String(amount).split(".");
  if (!/^\d+$/.test(whole) || !/^\d{0,7}$/.test(frac))
    throw new Error(`nominal tidak valid: ${amount}`);
  return BigInt(whole) * 10_000_000n + BigInt(frac.padEnd(7, "0"));
}
export function fromStroops(stroops) {
  const neg = stroops < 0n; const v = neg ? -stroops : stroops;
  return `${neg ? "-" : ""}${v / 10_000_000n}.${String(v % 10_000_000n).padStart(7, "0")}`;
}
export function arbiterFee(amount, feeBps = 100) {
  if (!(feeBps >= 0 && feeBps <= 1000)) throw new Error("feeBps harus 0..1000 (maks 10%)");
  return fromStroops((toStroops(amount) * BigInt(feeBps)) / 10_000n);
}

export function hashProof(text) {
  return createHash("sha256").update(text).digest("hex");
}
// Bukti terikat ke order+escrow: hash yang sama tidak bisa dipakai
// ulang untuk order lain.
export function boundProofHash({ orderId, escrowPublicKey, proofText }) {
  return hashProof(`${orderId}|${escrowPublicKey}|${proofText}`);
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

  async buildTx(sourcePublicKey, operations, signers, { minTime = 0, maxTime = 0 } = {}) {
    const account = await this.server.loadAccount(sourcePublicKey);
    const builder = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: this.config.networkPassphrase,
      timebounds: { minTime, maxTime },
    });
    for (const op of operations) builder.addOperation(op);
    const tx = maxTime ? builder.build() : builder.setTimeout(180).build();
    for (const kp of signers) tx.sign(kp);
    return tx;
  }

  // Buyer membuat akun escrow dan menguncinya jadi 2-dari-3.
  // Sesudah transaksi ini, kunci master akun escrow beratnya 0:
  // dana hanya bergerak dengan 2 dari {buyer, seller, arbiter}.
  async createEscrow({ buyer, sellerPublicKey, arbiterPublicKey, amountXlm, amount, asset = Asset.native(), orderId, deadlineUnix = 0, proofSlots = 2 }) {
    const parties = [buyer.publicKey(), sellerPublicKey, arbiterPublicKey];
    if (new Set(parties).size !== 3)
      throw new Error("buyer, seller, arbiter harus tiga akun berbeda — signer duplikat meruntuhkan 2-dari-3 jadi satu orang");
    if (!orderId || Buffer.byteLength(orderId) > 64)
      throw new Error("orderId wajib ada dan maks 64 byte");
    const price = Number(amount ?? amountXlm);
    if (!(price > 0)) throw new Error("amount harus positif");
    if (deadlineUnix && deadlineUnix <= Math.floor(Date.now() / 1000))
      throw new Error("deadline harus di masa depan");
    // Cadangan minimum: (2 + 3 signer + data order/deadline + slot bukti
    // + trustline bila asset bukan native) x 0,5 XLM. Buyer mengunci
    // cadangan dalam XLM; harga dibayar dalam asset pilihan (XLM/USDC).
    // Cadangan kembali ke buyer saat penutupan.
    const dataEntries = deadlineUnix ? 2 : 1;
    const reserve = (2 + 3 + dataEntries + proofSlots + (asset.isNative() ? 0 : 1)) * 0.5;
    const locked = (asset.isNative() ? price + reserve : reserve).toFixed(7);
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
        ...(deadlineUnix
          ? [Operation.manageData({
              source: escrow.publicKey(),
              name: "titip:deadline",
              value: String(deadlineUnix),
            })]
          : []),
        // Trustline dulu, baru harga USDC masuk — satu transaksi, jadi
        // tidak ada jendela escrow setengah jadi yang bisa diserang.
        ...(asset.isNative()
          ? []
          : [
              Operation.changeTrust({ source: escrow.publicKey(), asset }),
              Operation.payment({
                source: buyer.publicKey(),
                destination: escrow.publicKey(),
                asset,
                amount: price.toFixed(7),
              }),
            ]),
      ],
      [buyer, escrow],
    );
    const receipt = await this.submit(tx);
    return { escrowPublicKey: escrow.publicKey(), lockedXlm: locked, reserveXlm: reserve, price: price.toFixed(7), asset: asset.isNative() ? 'XLM' : `${asset.getCode()}:${asset.getIssuer()}`, deadlineUnix, ...receipt };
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
  async anchorOwnProof({ account, label, proofText, orderId, escrowPublicKey }) {
    if (Buffer.byteLength(`titip:${label}`) > 64) throw new Error("label bukti kepanjangan");
    const digest = orderId && escrowPublicKey
      ? boundProofHash({ orderId, escrowPublicKey, proofText })
      : hashProof(proofText);
    const tx = await this.buildTx(account.publicKey(), [
      Operation.manageData({ name: `titip:${label}`, value: digest.slice(0, 64) }),
    ], [account]);
    const receipt = await this.submit(tx);
    return { digest, ...receipt };
  }

  // Operasi penutupan dipakai release/refund/deadline-refund.
  // Urutan disengaja: bayar harga + fee arbiter selagi threshold 2,
  // turunkan threshold, hapus data, lepas trustline (saldo asset sudah
  // nol), lepas signer, accountMerge menyapu cadangan XLM ke buyer.
  closeOutOps({ escrowPublicKey, destination, mergeDestination, amount, asset, feeAmount = "0", arbiterPublicKey, allSignerPublicKeys, dataNames }) {
    const net = (Number(amount) - Number(feeAmount)).toFixed(7);
    if (Number(net) <= 0) throw new Error("fee arbiter memakan seluruh harga");
    return [
      Operation.payment({ source: escrowPublicKey, destination, asset, amount: net }),
      ...(Number(feeAmount) > 0
        ? [Operation.payment({ source: escrowPublicKey, destination: arbiterPublicKey, asset, amount: Number(feeAmount).toFixed(7) })]
        : []),
      Operation.setOptions({ source: escrowPublicKey, lowThreshold: 0, medThreshold: 0, highThreshold: 0 }),
      ...dataNames.map((name) => Operation.manageData({ source: escrowPublicKey, name, value: null })),
      ...(asset.isNative() ? [] : [Operation.changeTrust({ source: escrowPublicKey, asset, limit: "0" })]),
      ...allSignerPublicKeys.map((pk) =>
        Operation.setOptions({ source: escrowPublicKey, signer: { ed25519PublicKey: pk, weight: 0 } })),
      Operation.accountMerge({ source: escrowPublicKey, destination: mergeDestination || destination }),
    ];
  }

  async closeOut({ escrowPublicKey, destination, mergeDestination, amountXlm, amount, asset = Asset.native(), feeBps = 0, arbiterPublicKey, signers, allSignerPublicKeys, dataNames }) {
    let price = amount ?? amountXlm;
    if (!price) {
      const acct = await this.server.loadAccount(escrowPublicKey);
      if (asset.isNative()) {
        const bal = Number(acct.balances.find((b) => b.asset_type === "native").balance);
        price = (bal - (2 + acct.subentry_count) * 0.5 - 0.0001).toFixed(7);
      } else {
        price = acct.balances.find((b) => b.asset_code === asset.getCode() && b.asset_issuer === asset.getIssuer())?.balance;
        if (!price) throw new Error("escrow tidak memegang asset itu");
      }
    }
    if (!asset.isNative()) {
      for (const pk of [destination, ...(feeBps > 0 ? [arbiterPublicKey] : [])]) {
        const acct = await this.server.loadAccount(pk);
        const ok = acct.balances.some((b) => b.asset_code === asset.getCode() && b.asset_issuer === asset.getIssuer());
        if (!ok) throw new Error(`penerima ${pk.slice(0, 8)}… belum trustline ${asset.getCode()} — rilis akan gagal, minta dia addTrustline dulu`);
      }
    }
    const feeAmount = arbiterFee(price, feeBps);
    const ops = this.closeOutOps({ escrowPublicKey, destination, mergeDestination, amount: price, asset, feeAmount, arbiterPublicKey, allSignerPublicKeys, dataNames });
    const tx = await this.buildTx(escrowPublicKey, ops, signers);
    const receipt = await this.submit(tx);
    return { ...receipt, price: Number(price).toFixed(7), feeAmount, netAmount: (Number(price) - Number(feeAmount)).toFixed(7) };
  }

  // Deadline tanpa custodian: refund ditandatangani di muka oleh
  // buyer+arbiter dengan timebounds minTime = deadline. Siapa pun bisa
  // submit sesudah deadline; sebelum itu jaringan menolak (tx_too_early).
  // Kalau seller kirim dan dana rilis duluan, sequence escrow terpakai
  // dan refund pre-signed ini otomatis hangus. Syaratnya: jangan ada
  // transaksi lain dari akun escrow sebelum deadline (bukti di-anchor
  // di akun seller/buyer sendiri, bukan di escrow).
  async buildDeadlineRefund({ escrowPublicKey, buyerPublicKey, arbiterPublicKey, amount, asset = Asset.native(), deadlineUnix, allSignerPublicKeys, dataNames, signers = [] }) {
    const ops = this.closeOutOps({
      escrowPublicKey, destination: buyerPublicKey, mergeDestination: buyerPublicKey,
      amount, asset, feeAmount: "0", arbiterPublicKey, allSignerPublicKeys, dataNames,
    });
    const tx = await this.buildTx(escrowPublicKey, ops, signers, {
      minTime: deadlineUnix, maxTime: deadlineUnix + 30 * 24 * 3600,
    });
    return { xdr: tx.toXDR(), deadlineUnix };
  }

  // Dua fase deadline. Fase 1 (kirim): refund pre-signed deadline-kirim.
  // Begitu seller kirim, bukti di-anchor LEWAT akun escrow (seller+
  // arbiter): sequence escrow naik, refund fase-1 otomatis hangus —
  // buyer tidak bisa refund barang yang sudah dikirim. Lalu refund
  // fase-2 (deadline-konfirmasi) ditandatangani buyer+arbiter: buyer
  // diam saja sampai deadline itu, uang tetap kembali; seller yang
  // sudah kirim dilindungi arbiter yang bisa rilis bersama seller.
  async confirmShipment({ escrowPublicKey, orderId, proofText, seller, arbiter, buyerPublicKey, amount, asset = Asset.native(), confirmDeadlineUnix, allSignerPublicKeys, dataNames }) {
    const digest = boundProofHash({ orderId, escrowPublicKey, proofText });
    const tx = await this.buildTx(escrowPublicKey, [
      Operation.manageData({ source: escrowPublicKey, name: "titip:resi", value: digest.slice(0, 64) }),
    ], [seller, arbiter]);
    const proof = await this.submit(tx);
    const refund2 = await this.buildDeadlineRefund({
      escrowPublicKey, buyerPublicKey, arbiterPublicKey: arbiter.publicKey(),
      amount, asset, deadlineUnix: confirmDeadlineUnix, allSignerPublicKeys,
      dataNames: [...dataNames, "titip:resi"], signers: [arbiter],
    });
    return { proof: { digest, ...proof }, refundPhase2: refund2,
      note: "refund fase-1 hangus (sequence naik); refund fase-2 perlu tanda tangan buyer juga" };
  }

  // Tanda tangan tambahan atas XDR (mis. buyer menyetujui refund
  // fase-2, atau pihak mana pun menandatangani dari wallet sendiri).
  signXdr(xdr, keypair) {
    const tx = TransactionBuilder.fromXDR(xdr, this.config.networkPassphrase);
    tx.sign(keypair);
    return tx.toXDR();
  }

  async submitXdr(xdr) {
    const { TransactionBuilder: TB } = await import("@stellar/stellar-sdk");
    return this.submit(TB.fromXDR(xdr, this.config.networkPassphrase));
  }

  // Trustline untuk penerima USDC (seller/arbiter/buyer).
  async addTrustline({ account, asset }) {
    const tx = await this.buildTx(account.publicKey(), [Operation.changeTrust({ asset })], [account]);
    return this.submit(tx);
  }

  // Testnet saja: tukar XLM friendbot jadi USDC Circle lewat DEX
  // Stellar (path payment). Di mainnet buyer sudah pegang USDC.
  async buyTestnetUsdc({ account, amountUsdc, sendMaxXlm = "500" }) {
    const tx = await this.buildTx(account.publicKey(), [
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(), sendMax: sendMaxXlm,
        destination: account.publicKey(), destAsset: USDC_TESTNET,
        destAmount: Number(amountUsdc).toFixed(7), path: [],
      }),
    ], [account]);
    return this.submit(tx);
  }

  async assetBalance(publicKey, asset) {
    const acct = await this.server.loadAccount(publicKey);
    if (asset.isNative()) return acct.balances.find((b) => b.asset_type === "native")?.balance ?? "0";
    return acct.balances.find((b) => b.asset_code === asset.getCode() && b.asset_issuer === asset.getIssuer())?.balance ?? "0";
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
