// Titip — rekber (escrow) tanpa custodian tunggal untuk jual-beli online.
// Testnet saja: belum diaudit, bukan mainnet-ready.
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
// Tidak ada smart contract yang perlu di-deploy. Library ini tidak
// menerima kunci peserta dari server; pemanggil yang memegang Keypair
// (demo lokal) bertanggung jawab atas kunci itu. Semua operasi native
// Stellar. Dua dari tiga pihak yang berkolusi tetap bisa menggerakkan
// dana — multisig bukan jaminan anti-scam.

import {
  Account,
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";
import { assertIdentitiesMatchParties, assertOrderId } from "./identity.js";

export {
  normalizeHandle, canonicalIdentityMessage, signIdentityBinding,
  verifyIdentityBinding, identityHash, identityRoot, verifyOrderIdentities,
  assertOrderId, ORDER_ID_RE,
} from "./identity.js";

export const TESTNET = {
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  networkPassphrase: Networks.TESTNET,
  explorerTx: (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`,
};

// Asset = kode + issuer. Pilot memakai USDC testnet Circle (tanpa
// nilai uang nyata). USDC_MAINNET hanya konstanta referensi: tidak ada
// order/tx mainnet yang dijalankan atau diuji build ini, dan mengganti
// issuer saja tidak membuat build ini mainnet-ready (perlu audit,
// ramp IDR, lisensi). Issuer Circle juga memegang kontrol level-asset
// (auth_revocable: bisa membekukan trustline mainnet).
export const USDC_TESTNET = new Asset(
  "USDC",
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5", // Circle, testnet
);
export const USDC_MAINNET = new Asset(
  "USDC",
  "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", // Circle, mainnet — referensi saja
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
  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 1000) throw new Error("feeBps harus 0..1000 (maks 10%)");
  return fromStroops((toStroops(amount) * BigInt(feeBps)) / 10_000n);
}

export function hashProof(text) {
  return createHash("sha256").update(text).digest("hex");
}
// Bukti terikat ke order+escrow: hash yang sama tidak bisa dipakai
// ulang untuk order lain.
export function boundProofHash({ orderId, escrowPublicKey, proofText }) {
  assertOrderId(orderId);
  if (!StrKey.isValidEd25519PublicKey(escrowPublicKey ?? ""))
    throw new Error("escrowPublicKey tidak valid");
  return hashProof(JSON.stringify(["titip:proof:v2", orderId, escrowPublicKey, String(proofText)]));
}

// Terms hash v2: preimage JSON (batas field tidak ambigu) dan asset
// diikat kode+ISSUER, bukan kode saja. Versi lama hanya mengikat
// "USDC", jadi USDC palsu dari issuer lain menghasilkan terms hash
// yang sama persis dengan USDC Circle. Escrow testnet lama (terms v1)
// tidak akan cocok dengan pemeriksa v2 — buat order baru, jangan
// mendanai escrow lama dengan app/library baru.
export function assetId(asset) {
  return asset.isNative() ? "XLM" : `${asset.getCode()}:${asset.getIssuer()}`;
}
export function termsHashFor({ orderId, price, asset, feeBps, deadlineUnix,
    confirmDeadlineUnix, description = "", identityRoot = null }) {
  assertOrderId(orderId);
  return hashProof(JSON.stringify(["titip:terms:v2", orderId,
    fromStroops(toStroops(price)), assetId(asset), feeBps,
    deadlineUnix, confirmDeadlineUnix, description, identityRoot]));
}
export function assertPublicKey(pk, label = "public key") {
  if (!StrKey.isValidEd25519PublicKey(pk ?? ""))
    throw new Error(`${label} bukan alamat Stellar yang valid: ${pk}`);
  return pk;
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

  async buildTx(sourcePublicKey, operations, signers, { minTime = 0, maxTime = 0, sequenceOffset = 0 } = {}) {
    const loaded = await this.server.loadAccount(sourcePublicKey);
    // sequenceOffset: bangun tx untuk sequence masa depan yang bisa
    // diprediksi (auto-release fase-2 = seq escrow + 2). Tx seperti itu hanya
    // sah sesudah tepat satu tx escrow lain (bukti kirim) ter-submit.
    const account = sequenceOffset
      ? new Account(sourcePublicKey, (BigInt(loaded.sequenceNumber()) + BigInt(sequenceOffset)).toString())
      : loaded;
    const builder = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: this.config.networkPassphrase,
      timebounds: { minTime, maxTime },
    });
    for (const op of operations) builder.addOperation(op);
    const tx = maxTime ? builder.build() : builder.setTimeout(86400).build(); // async 3 pihak via chat: jendela sign 24 jam, bukan 180 detik
    for (const kp of signers) tx.sign(kp);
    return tx;
  }

  // Buyer membuat akun escrow dan menguncinya jadi 2-dari-3.
  // Sesudah transaksi ini, kunci master akun escrow beratnya 0:
  // dana hanya bergerak dengan 2 dari {buyer, seller, arbiter}.
  // identities (opsional): binding bertanda tangan seller+arbiter
  // (lihat src/identity.js). Kalau diberikan, identityRoot ikut masuk
  // terms hash dan disimpan sebagai data "titip:ident", jadi handle +
  // public key para pihak terikat on-chain sejak dana dikunci.
  // Tanpa identities, perilaku dan terms hash persis seperti semula.
  async createEscrow({ buyer, sellerPublicKey, arbiterPublicKey, amountXlm, amount, asset = Asset.native(), orderId, deadlineUnix = 0, confirmDeadlineUnix = 0, feeBps = 100, description = "", proofSlots = 1, identities = null }) {
    assertPublicKey(sellerPublicKey, "sellerPublicKey");
    assertPublicKey(arbiterPublicKey, "arbiterPublicKey");
    const parties = [buyer.publicKey(), sellerPublicKey, arbiterPublicKey];
    if (new Set(parties).size !== 3)
      throw new Error("buyer, seller, arbiter harus tiga akun berbeda — signer duplikat meruntuhkan 2-dari-3 jadi satu orang");
    assertOrderId(orderId);
    arbiterFee(amount ?? amountXlm, feeBps); // feeBps integer 0..1000
    if (!Number.isInteger(proofSlots) || proofSlots < 0 || proofSlots > 8)
      throw new Error("proofSlots harus integer 0..8");
    if (!Number.isInteger(deadlineUnix) || deadlineUnix < 0 ||
        !Number.isInteger(confirmDeadlineUnix) || confirmDeadlineUnix < 0)
      throw new Error("deadline harus unix integer >= 0");
    if (Buffer.byteLength(String(description)) > 512)
      throw new Error("description maks 512 byte");
    const priceStroops = toStroops(amount ?? amountXlm);
    if (priceStroops <= 0n) throw new Error("amount harus positif");
    const price = fromStroops(priceStroops);
    const now = Math.floor(Date.now() / 1000);
    if (deadlineUnix && deadlineUnix <= now)
      throw new Error("deadline kirim harus di masa depan");
    if (confirmDeadlineUnix && confirmDeadlineUnix <= now)
      throw new Error("deadline konfirmasi harus di masa depan");
    if (deadlineUnix && confirmDeadlineUnix && confirmDeadlineUnix <= deadlineUnix)
      throw new Error("deadline konfirmasi harus sesudah deadline kirim");
    // Cadangan minimum: (2 + 3 signer + data order/deadline + slot bukti
    // + trustline bila asset bukan native) x 0,5 XLM. Buyer mengunci
    // cadangan dalam XLM; harga dibayar dalam asset pilihan (XLM/USDC).
    // Cadangan kembali ke buyer saat penutupan.
    const identityRoot = identities
      ? assertIdentitiesMatchParties({ orderId, bindings: identities,
          buyerPublicKey: buyer.publicKey(), sellerPublicKey, arbiterPublicKey })
      : null;
    const dataEntries = (deadlineUnix ? 2 : 1) + 1 + (identityRoot ? 1 : 0); // + titip:terms (+ titip:ident)
    // 0,5 XLM per subentry, integer stroop: USDC+2 deadline+terms+resi
    // = (2+3+3+1+1) x 0,5 = 5,0 XLM cadangan, kembali saat penutupan.
    // Syarat lengkap terikat hash on-chain: harga, fee, dua deadline,
    // deskripsi barang — tidak bisa diganti diam-diam di tengah order.
    // Dengan identities, identityRoot ikut di preimage: mengganti
    // handle/kunci seller atau arbiter mengubah terms hash.
    const termsHash = termsHashFor({ orderId, price, asset, feeBps,
      deadlineUnix, confirmDeadlineUnix, description, identityRoot });
    // +0,01 XLM buffer fee: saldo persis di cadangan membuat tx bukti
    // gagal op_low_reserve karena fee-nya sendiri.
    const reserveStroops = BigInt(2 + 3 + dataEntries + proofSlots + (asset.isNative() ? 0 : 1)) * 5_000_000n + 100_000n;
    const reserve = fromStroops(reserveStroops);
    const locked = fromStroops(asset.isNative() ? priceStroops + reserveStroops : reserveStroops);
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
        Operation.manageData({
          source: escrow.publicKey(), name: "titip:terms", value: termsHash.slice(0, 64),
        }),
        ...(identityRoot
          ? [Operation.manageData({
              source: escrow.publicKey(), name: "titip:ident", value: identityRoot.slice(0, 64),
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
                amount: price,
              }),
            ]),
      ],
      [buyer, escrow],
    );
    const receipt = await this.submit(tx);
    return { escrowPublicKey: escrow.publicKey(), lockedXlm: locked, reserveXlm: reserve, price, termsHash, identityRoot, asset: asset.isNative() ? 'XLM' : `${asset.getCode()}:${asset.getIssuer()}`, deadlineUnix, ...receipt };
  }

  // Tutup escrow ke satu tujuan dalam satu transaksi.
  // Urutannya disengaja: bayar dulu selagi threshold masih 2 (dua tanda
  // tangan di tx ini yang mengesahkan), lalu threshold diturunkan ke 0,
  // data bukti dihapus, signer dilepas, dan accountMerge menyapu sisa
  // cadangan minimum ke tujuan yang sama. Tanpa urutan ini merge gagal
  // (op_has_sub_entries) dan cadangan XLM nyangkut selamanya.
  // Operasi penutupan dipakai release/refund/deadline-refund.
  // Urutan disengaja: bayar harga + fee arbiter selagi threshold 2,
  // turunkan threshold, hapus data, lepas trustline (saldo asset sudah
  // nol), lepas signer, accountMerge menyapu cadangan XLM ke buyer.
  closeOutOps({ escrowPublicKey, destination, mergeDestination, amount, asset, feeAmount = "0", arbiterPublicKey, allSignerPublicKeys, dataNames }) {
    const netStroops = toStroops(amount) - toStroops(feeAmount);
    if (netStroops <= 0n) throw new Error("fee arbiter memakan seluruh harga");
    const net = fromStroops(netStroops);
    return [
      Operation.payment({ source: escrowPublicKey, destination, asset, amount: net }),
      ...(toStroops(feeAmount) > 0n
        ? [Operation.payment({ source: escrowPublicKey, destination: arbiterPublicKey, asset, amount: fromStroops(toStroops(feeAmount)) })]
        : []),
      Operation.setOptions({ source: escrowPublicKey, lowThreshold: 0, medThreshold: 0, highThreshold: 0 }),
      ...dataNames.map((name) => Operation.manageData({ source: escrowPublicKey, name, value: null })),
      ...(asset.isNative() ? [] : [Operation.changeTrust({ source: escrowPublicKey, asset, limit: "0" })]),
      ...allSignerPublicKeys.map((pk) =>
        Operation.setOptions({ source: escrowPublicKey, signer: { ed25519PublicKey: pk, weight: 0 } })),
      Operation.accountMerge({ source: escrowPublicKey, destination: mergeDestination || destination }),
    ];
  }

  async escrowDataNames(escrowPublicKey) {
    const acct = await this.server.loadAccount(escrowPublicKey);
    return Object.keys(acct.data_attr ?? {});
  }

  async closeOut({ escrowPublicKey, destination, mergeDestination, amountXlm, amount, asset = Asset.native(), feeBps = 0, arbiterPublicKey, signers, allSignerPublicKeys, dataNames }) {
    dataNames = [...new Set([...(dataNames ?? []), ...await this.escrowDataNames(escrowPublicKey)])];
    let price = amount ?? amountXlm;
    if (!price) {
      const acct = await this.server.loadAccount(escrowPublicKey);
      if (asset.isNative()) {
        const bal = toStroops(acct.balances.find((b) => b.asset_type === "native").balance);
        price = fromStroops(bal - BigInt(2 + acct.subentry_count) * 5_000_000n - 1_000n);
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
    return { ...receipt, price: fromStroops(toStroops(price)), feeAmount, netAmount: fromStroops(toStroops(price) - toStroops(feeAmount)) };
  }

  // Sengketa parsial: arbiter + satu pihak membagi harga (mis. barang
  // cacat sebagian) dalam satu penutupan. sellerBps dari harga sesudah
  // fee arbiter; sisanya kembali ke buyer, cadangan tersapu ke buyer.
  async disputeSplit({ escrowPublicKey, buyerPublicKey, sellerPublicKey, arbiterPublicKey, amount, asset = Asset.native(), feeBps = 100, sellerBps, signers, allSignerPublicKeys, dataNames }) {
    if (!(sellerBps >= 0 && sellerBps <= 10000)) throw new Error("sellerBps harus 0..10000");
    dataNames = [...new Set([...(dataNames ?? []), ...await this.escrowDataNames(escrowPublicKey)])];
    const fee = arbiterFee(amount, feeBps);
    const net = toStroops(amount) - toStroops(fee);
    const toSeller = (net * BigInt(sellerBps)) / 10000n;
    const toBuyer = net - toSeller;
    const ops = [
      ...(toSeller > 0n ? [Operation.payment({ source: escrowPublicKey, destination: sellerPublicKey, asset, amount: fromStroops(toSeller) })] : []),
      ...(toBuyer > 0n ? [Operation.payment({ source: escrowPublicKey, destination: buyerPublicKey, asset, amount: fromStroops(toBuyer) })] : []),
      ...(toStroops(fee) > 0n ? [Operation.payment({ source: escrowPublicKey, destination: arbiterPublicKey, asset, amount: fee })] : []),
      Operation.setOptions({ source: escrowPublicKey, lowThreshold: 0, medThreshold: 0, highThreshold: 0 }),
      ...dataNames.map((name) => Operation.manageData({ source: escrowPublicKey, name, value: null })),
      ...(asset.isNative() ? [] : [Operation.changeTrust({ source: escrowPublicKey, asset, limit: "0" })]),
      ...allSignerPublicKeys.map((pk) => Operation.setOptions({ source: escrowPublicKey, signer: { ed25519PublicKey: pk, weight: 0 } })),
      Operation.accountMerge({ source: escrowPublicKey, destination: buyerPublicKey }),
    ];
    const tx = await this.buildTx(escrowPublicKey, ops, signers);
    const receipt = await this.submit(tx);
    return { ...receipt, toSeller: fromStroops(toSeller), toBuyer: fromStroops(toBuyer), feeAmount: fee };
  }

  // Deadline tanpa custodian tunggal: refund ditandatangani di muka oleh
  // buyer+arbiter dengan timebounds minTime = deadline. Siapa pun bisa
  // submit sesudah deadline; sebelum itu jaringan menolak (tx_too_early).
  // Kalau seller kirim dan dana rilis duluan, sequence escrow terpakai
  // dan refund pre-signed ini otomatis hangus. Syaratnya: jangan ada
  // transaksi lain dari akun escrow sebelum deadline (bukti di-anchor
  // di akun seller/buyer sendiri, bukan di escrow).
  async buildDeadlineRefund({ escrowPublicKey, buyerPublicKey, arbiterPublicKey, amount, asset = Asset.native(), deadlineUnix, allSignerPublicKeys, dataNames, signers = [], sequenceOffset = 0, mergeDestination }) {
    dataNames = [...new Set([...(dataNames ?? []), ...await this.escrowDataNames(escrowPublicKey)])];
    const ops = this.closeOutOps({
      escrowPublicKey, destination: buyerPublicKey, mergeDestination: mergeDestination || buyerPublicKey,
      amount, asset, feeAmount: "0", arbiterPublicKey, allSignerPublicKeys, dataNames,
    });
    const tx = await this.buildTx(escrowPublicKey, ops, signers, {
      minTime: deadlineUnix, maxTime: deadlineUnix + 30 * 24 * 3600, sequenceOffset,
    });
    return { xdr: tx.toXDR(), deadlineUnix, sequence: tx.sequence };
  }

  // Dua default ditandatangani buyer+arbiter SEKALIGUS saat dana
  // dikunci, sebelum seller bergerak. Syarat order terkunci di muka:
  //   fase-1 seq S+1, minTime deadline kirim: seller tidak kirim ->
  //     refund ke buyer, siapa pun bisa submit sesudah deadline.
  //   bukti kirim lewat escrow juga seq S+1 -> saling menghanguskan.
  //   fase-2 seq S+2, minTime deadline konfirmasi: AUTO-RELEASE ke
  //     seller (fee arbiter terpotong). Buyer diam sesudah barang
  //     dikirim = seller dibayar, seperti escrow normal. Buyer yang
  //     keberatan harus membuka sengketa sebelum deadline itu:
  //     tx sengketa/refund buyer+arbiter memakai seq S+2 yang sama
  //     dan menghanguskan auto-release ini.
  // Deadline adalah default ekonomi, bukan penegakan mutlak: dua dari
  // tiga pihak selalu bisa bergerak kapan pun (itu arti 2-dari-3).
  async buildTwoPhaseDefaults({ escrowPublicKey, buyerPublicKey, sellerPublicKey, arbiterPublicKey, amount, asset = Asset.native(), feeBps = 100, shipDeadlineUnix, confirmDeadlineUnix, allSignerPublicKeys, dataNames, signers = [], mergeDestination }) {
    if (!(confirmDeadlineUnix > shipDeadlineUnix))
      throw new Error("deadline konfirmasi harus sesudah deadline kirim");
    if (shipDeadlineUnix <= Math.floor(Date.now() / 1000))
      throw new Error("deadline kirim harus di masa depan");
    dataNames = [...new Set([...(dataNames ?? []), ...await this.escrowDataNames(escrowPublicKey)])];
    const phase1Refund = await this.buildDeadlineRefund({
      escrowPublicKey, buyerPublicKey, arbiterPublicKey, amount, asset,
      deadlineUnix: shipDeadlineUnix, allSignerPublicKeys, dataNames, signers, mergeDestination,
    });
    const feeAmount = arbiterFee(amount, feeBps);
    const ops = this.closeOutOps({
      escrowPublicKey, destination: sellerPublicKey, mergeDestination: mergeDestination || buyerPublicKey,
      amount, asset, feeAmount, arbiterPublicKey, allSignerPublicKeys,
      dataNames: [...dataNames, "titip:resi"],
    });
    const tx = await this.buildTx(escrowPublicKey, ops, signers, {
      minTime: confirmDeadlineUnix, maxTime: confirmDeadlineUnix + 30 * 24 * 3600,
      sequenceOffset: 1,
    });
    const phase2AutoRelease = { xdr: tx.toXDR(), deadlineUnix: confirmDeadlineUnix, sequence: tx.sequence };
    return { phase1Refund, phase2AutoRelease };
  }

  // Bukti kirim lewat escrow (seller+arbiter): sequence naik, refund
  // fase-1 hangus, auto-release fase-2 pre-signed yang berlaku.
  // Arbiter harus ikut tanda tangan di titik ini — arbiter offline
  // saat kirim berarti fase-1 bisa menembak barang yang sudah jalan,
  // jadi seller jangan kirim sebelum arbiter siap co-sign bukti.
  async confirmShipment({ escrowPublicKey, orderId, proofText, seller, arbiter, buyerPublicKey, amount, asset = Asset.native(), confirmDeadlineUnix, allSignerPublicKeys, dataNames, prebuiltAutoRelease = null }) {
    const digest = boundProofHash({ orderId, escrowPublicKey, proofText });
    const tx = await this.buildTx(escrowPublicKey, [
      Operation.manageData({ source: escrowPublicKey, name: "titip:resi", value: digest.slice(0, 64) }),
    ], [seller, arbiter]);
    const proof = await this.submit(tx);
    // Jalur utama: auto-release fase-2 sudah pre-signed buyer+arbiter sejak
    // kunci dana (buildTwoPhaseDefaults), buyer tidak perlu online lagi.
    let refund2 = prebuiltAutoRelease;
    if (!refund2) {
      const names = [...new Set([...(dataNames ?? []), ...await this.escrowDataNames(escrowPublicKey), "titip:resi"])];
      const ops = this.closeOutOps({ escrowPublicKey, destination: seller.publicKey(),
        mergeDestination: buyerPublicKey, amount, asset, feeAmount: arbiterFee(amount, 100),
        arbiterPublicKey: arbiter.publicKey(), allSignerPublicKeys, dataNames: names });
      const tx2 = await this.buildTx(escrowPublicKey, ops, [arbiter], {
        minTime: confirmDeadlineUnix, maxTime: confirmDeadlineUnix + 30 * 24 * 3600 });
      refund2 = { xdr: tx2.toXDR(), deadlineUnix: confirmDeadlineUnix, sequence: tx2.sequence };
    }
    return { proof: { digest, ...proof }, autoReleasePhase2: refund2,
      note: prebuiltAutoRelease
        ? "refund fase-1 hangus (sequence naik); auto-release fase-2 sudah pre-signed sejak kunci dana — buyer diam, seller dibayar"
        : "refund fase-1 hangus; auto-release fallback masih perlu tanda tangan buyer" };
  }

  // Tanda tangan tambahan atas XDR (mis. buyer menyetujui refund
  // fase-2, atau pihak mana pun menandatangani dari wallet sendiri).
  // Menandatangani XDR mentah adalah blind-signing kalau pemanggil
  // belum decodeXdr + memeriksa warnings-nya. expectedSource membuat
  // penolakan mekanis untuk XDR yang sumbernya bukan yang dijanjikan
  // pengirim link; fee-bump ditolak kecuali eksplisit (keeper yang
  // memang membayar fee memakai jalur keeper, bukan ini).
  signXdr(xdr, keypair, { expectedSource = null, allowFeeBump = false } = {}) {
    const tx = TransactionBuilder.fromXDR(xdr, this.config.networkPassphrase);
    if (tx.innerTransaction && !allowFeeBump)
      throw new Error("XDR fee-bump: tanda tangan transaksi dalamnya, bukan bungkusnya");
    const source = tx.innerTransaction ? tx.innerTransaction.source : tx.source;
    if (expectedSource && source !== expectedSource)
      throw new Error(`sumber XDR ${source} != yang diharapkan ${expectedSource} — jangan tanda tangan`);
    tx.sign(keypair);
    return tx.toXDR();
  }

  async submitXdr(xdr) {
    const { TransactionBuilder: TB } = await import("@stellar/stellar-sdk");
    return this.submit(TB.fromXDR(xdr, this.config.networkPassphrase));
  }

  // Ringkasan XDR untuk diperiksa manusia sebelum tanda tangan di
  // wallet sendiri. SEMUA field operasi diserialkan (bukan daftar
  // putih field): daftar putih lama menyembunyikan bumpTo,
  // sendAsset/destAsset path payment (issuer palsu tak terlihat),
  // homeDomain/inflationDest/flags setOptions, clawback, dan signer
  // sha256Hash/ed25519SignedPayload — persis field yang dipakai
  // blind-signing. Asset selalu kode:issuer. Fee-bump ditandai dan
  // pembayar fee-nya ditampilkan; yang ditandatangani wallet adalah
  // transaksi dalamnya.
  decodeXdr(xdr) {
    const parsed = TransactionBuilder.fromXDR(xdr, this.config.networkPassphrase);
    const isFeeBump = Boolean(parsed.innerTransaction);
    const tx = isFeeBump ? parsed.innerTransaction : parsed;
    const ser = (v) => {
      if (v === undefined || v === null) return v ?? null;
      if (typeof v === "bigint") return v.toString();
      if (v instanceof Asset) return assetId(v);
      if (Buffer.isBuffer(v) || v instanceof Uint8Array)
        return "0x" + Buffer.from(v).toString("hex");
      if (Array.isArray(v)) return v.map(ser);
      if (typeof v === "object") {
        if (typeof v.toXDR === "function") {
          try { return { xdr: v.toXDR("base64") }; } catch { /* lanjut generik */ }
        }
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ser(x)]));
      }
      return v;
    };
    const warnings = [];
    if (isFeeBump) warnings.push(
      `fee-bump: fee dibayar ${parsed.feeSource}, transaksi dalam sumber ${tx.source} — periksa transaksi dalamnya`);
    const operations = tx.operations.map((op) => {
      const o = { type: op.type, source: op.source ?? tx.source };
      for (const [k, v] of Object.entries(op)) {
        if (k === "type" || k === "source" || v === undefined) continue;
        o[k] = ser(v);
      }
      // Kompatibilitas: signer ringkas + value manageData terbaca.
      if (op.signer) {
        const sg = op.signer;
        o.signer = {
          key: sg.ed25519PublicKey
            ?? (sg.sha256Hash ? "sha256Hash:0x" + Buffer.from(sg.sha256Hash).toString("hex") : null)
            ?? (sg.preAuthTx ? "preAuthTx:0x" + Buffer.from(sg.preAuthTx).toString("hex") : null)
            ?? sg.ed25519SignedPayload ?? JSON.stringify(ser(sg)),
          weight: sg.weight,
        };
        if (!sg.ed25519PublicKey && sg.weight > 0) warnings.push(
          `signer bukan ed25519 (preauth/hashX/signed-payload) weight ${sg.weight} di ${o.source} — jalur blind-signing, jangan tanda tangan`);
      }
      if (op.asset) o.asset = assetId(op.asset);
      if (op.value !== undefined && op.value !== null)
        o.value = Buffer.isBuffer(op.value) ? op.value.toString("utf8") : String(op.value);
      if (op.type === "bumpSequence") warnings.push(
        `bumpSequence ke ${op.bumpTo}: membakar sequence ${o.source}, bisa menghanguskan default pre-signed`);
      if (op.type === "clawback" || op.type === "clawbackClaimableBalance")
        warnings.push(`clawback dari ${op.from ?? o.source}: issuer menarik asset kembali`);
      if (op.type === "invokeHostFunction" || op.type === "extendFootprintTtl" ||
          op.type === "restoreFootprint")
        warnings.push(`${op.type}: panggilan Soroban tidak terbaca dari ringkasan ini — jangan tanda tangan membabi buta`);
      if (op.type === "setOptions" && (op.homeDomain || op.inflationDest ||
          op.setFlags || op.clearFlags))
        warnings.push(`setOptions mengubah homeDomain/inflationDest/flags di ${o.source}`);
      return o;
    });
    return {
      source: tx.source, sequence: tx.sequence, feeStroops: tx.fee,
      ...(isFeeBump ? { feeBump: { feeSource: parsed.feeSource,
        feeStroops: parsed.fee, signatures: parsed.signatures.length } } : {}),
      memo: tx.memo && tx.memo.type !== "none" ? { type: tx.memo.type, value: String(tx.memo.value) } : null,
      timeBounds: tx.timeBounds ?? null, signatures: tx.signatures.length,
      warnings, operations,
    };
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
        destAmount: fromStroops(toStroops(amountUsdc)), path: [],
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
