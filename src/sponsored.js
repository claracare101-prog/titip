// Titip sponsored reserves (CAP-33) — satu core dengan src/titip.js.
//
// Masalah v1: buyer ikut mengunci ~5 XLM cadangan minimum akun escrow
// di luar harga. Di sini arbiter (rekber, penerima fee 1%) mensponsori
// cadangan itu; buyer membayar harga plus fee jaringan kecil.
// Cadangan kembali ke arbiter saat escrow ditutup dan tidak bisa
// disita sebagai hukuman — sponsoring bukan jaminan anti-scam dan
// tidak menghentikan kolusi seller+arbiter palsu.
//
// Flow atomik (openOrder): escrow dibuat KOSONG dulu -> dua default
// pre-signed buyer+arbiter dibangun+diverifikasi -> BARU buyer
// mendanai harga. Kalau arbiter menolak menandatangani default,
// buyer belum mendanai harga (fee jaringan tx buat-escrow mungkin
// sudah terbayar). Funding adalah langkah
// terakhir yang hanya jalan sesudah default ada di tangan buyer.
import {
  Asset, Keypair, Operation, TransactionBuilder,
} from "@stellar/stellar-sdk";
import {
  Titip, TESTNET, USDC_TESTNET, USDC_MAINNET,
  toStroops, fromStroops, arbiterFee, hashProof, boundProofHash,
  termsHashFor, assetId, assertPublicKey, assertOrderId,
} from "./titip.js";
import { assertIdentitiesMatchParties } from "./identity.js";

export {
  TESTNET, USDC_TESTNET, USDC_MAINNET,
  toStroops, fromStroops, arbiterFee, hashProof, boundProofHash,
  termsHashFor, assetId,
};

export class TitipSponsored extends Titip {
  // Alias kompatibilitas test lama.
  async fund(pk) { return this.fundFromFriendbot(pk); }
  async build(sourcePk, ops, signers, opts = {}) {
    return this.buildTx(sourcePk, ops, signers, {
      minTime: opts.minTime ?? 0, maxTime: opts.maxTime ?? 0,
      sequenceOffset: opts.seqOffset ?? opts.sequenceOffset ?? 0,
    });
  }
  async balance(pk, asset = Asset.native()) {
    return asset.isNative() ? super.balance(pk) : this.assetBalance(pk, asset);
  }
  async sponsoring(pk) {
    const a = await this.server.loadAccount(pk);
    return { sponsoring: a.num_sponsoring, sponsored: a.num_sponsored };
  }
  async dataNames(E) { return this.escrowDataNames(E); }

  termsHashFor(args) {
    // Satu rumus dengan titip.js + app: terms v2, asset kode:issuer.
    return termsHashFor(args);
  }

  // Buat escrow 2-dari-3 cadangan tersponsori arbiter.
  // fundPrice=false: escrow lahir kosong (langkah 1 flow atomik).
  async createSponsoredEscrow({ buyer, sellerPublicKey, arbiter, amount,
      asset = Asset.native(), orderId, deadlineUnix = 0,
      confirmDeadlineUnix = 0, feeBps = 100, description = "",
      fundPrice = true, identities = null }) {
    assertPublicKey(sellerPublicKey, "sellerPublicKey");
    const parties = [buyer.publicKey(), sellerPublicKey, arbiter.publicKey()];
    if (new Set(parties).size !== 3) throw new Error("tiga pihak harus berbeda");
    assertOrderId(orderId);
    if (!Number.isInteger(deadlineUnix) || deadlineUnix < 0 ||
        !Number.isInteger(confirmDeadlineUnix) || confirmDeadlineUnix < 0)
      throw new Error("deadline harus unix integer >= 0");
    if (Buffer.byteLength(String(description)) > 512)
      throw new Error("description maks 512 byte");
    const price = fromStroops(toStroops(amount));
    if (toStroops(price) <= 0n) throw new Error("amount harus positif");
    arbiterFee(price, feeBps); // validasi feeBps 0..1000
    const now = Math.floor(Date.now() / 1000);
    if (deadlineUnix && deadlineUnix <= now) throw new Error("deadline kirim harus di masa depan");
    if (confirmDeadlineUnix && confirmDeadlineUnix <= now)
      throw new Error("deadline konfirmasi harus di masa depan");
    if (confirmDeadlineUnix && deadlineUnix && confirmDeadlineUnix <= deadlineUnix)
      throw new Error("deadline konfirmasi harus sesudah deadline kirim");
    const identityRoot = identities
      ? assertIdentitiesMatchParties({ orderId, bindings: identities,
          buyerPublicKey: buyer.publicKey(), sellerPublicKey,
          arbiterPublicKey: arbiter.publicKey() })
      : null;
    const termsHash = this.termsHashFor({ orderId, price, asset, feeBps,
      deadlineUnix, confirmDeadlineUnix, description, identityRoot });
    const escrow = Keypair.random();
    const E = escrow.publicKey();
    const ops = [
      Operation.beginSponsoringFutureReserves({ source: arbiter.publicKey(), sponsoredId: E }),
      Operation.createAccount({ source: buyer.publicKey(), destination: E, startingBalance: "0" }),
      ...parties.map((pk) => Operation.setOptions({
        source: E, signer: { ed25519PublicKey: pk, weight: 1 } })),
      Operation.setOptions({ source: E, masterWeight: 0,
        lowThreshold: 2, medThreshold: 2, highThreshold: 2 }),
      Operation.manageData({ source: E, name: "titip:order", value: orderId }),
      Operation.manageData({ source: E, name: "titip:terms", value: termsHash.slice(0, 64) }),
      ...(identityRoot ? [Operation.manageData({
        source: E, name: "titip:ident", value: identityRoot.slice(0, 64) })] : []),
      ...(deadlineUnix ? [Operation.manageData({
        source: E, name: "titip:deadline", value: String(deadlineUnix) })] : []),
      ...(asset.isNative() ? [] : [Operation.changeTrust({ source: E, asset })]),
      Operation.endSponsoringFutureReserves({ source: E }),
      // Buffer fee 0,1 XLM dari arbiter; sisanya kembali lewat merge.
      Operation.payment({ source: arbiter.publicKey(), destination: E,
        asset: Asset.native(), amount: "0.1" }),
      ...(fundPrice ? [Operation.payment({
        source: buyer.publicKey(), destination: E, asset, amount: price })] : []),
    ];
    const tx = await this.buildTx(buyer.publicKey(), ops, [buyer, arbiter, escrow]);
    const receipt = await this.submit(tx);
    return { escrowPublicKey: E, price, termsHash, identityRoot, funded: fundPrice,
      sponsoredBy: arbiter.publicKey(), ...receipt };
  }

  // Langkah terakhir flow atomik: buyer mendanai harga ke escrow yang
  // default-nya sudah ditandatangani. Tx sumber buyer — sequence
  // escrow tidak tersentuh, default seq S+1/S+2 tetap sah.
  async fundEscrow({ buyer, escrowPublicKey, amount, asset = Asset.native() }) {
    const price = fromStroops(toStroops(amount));
    const tx = await this.buildTx(buyer.publicKey(), [
      Operation.payment({ source: buyer.publicKey(),
        destination: escrowPublicKey, asset, amount: price }),
    ], [buyer]);
    const receipt = await this.submit(tx);
    return { price, ...receipt };
  }

  // Verifikasi default sebelum funding — template persis, bukan
  // daftar putih longgar. Versi lama hanya memeriksa hint tanda
  // tangan (4 byte terakhir public key, bisa dipalsukan dengan byte
  // sampah berhias hint yang benar), tujuan pembayaran, dan tipe
  // operasi. Itu meloloskan dua serangan arbiter sendirian:
  //   1. tanda tangan arbiter palsu (hint benar, signature sampah)
  //      -> buyer mendanai, default mati tx_bad_auth, dana terkunci;
  //   2. operasi ekstra bersumber buyer (payment buyer->arbiter,
  //      setOptions menambah signer di akun buyer) di dalam default
  //      yang buyer tanda tangani -> buyer terkuras / akunnya diambil
  //      alih saat keeper men-submit default sesudah deadline.
  // Sekarang: tiap tanda tangan diverifikasi kriptografis terhadap
  // hash transaksi dan harus milik buyer/arbiter (seller boleh ikut,
  // tanda tangan asing/palsu menolak), dan urutan operasi harus
  // persis pola close-out: bayar harga, bayar fee, threshold 0,
  // hapus data, lepas trustline asset yang benar, lepas tiga signer,
  // merge ke arbiter — semua bersumber escrow, tanpa operasi lain,
  // fee jaringan dibatasi.
  verifyDefaults(defaults, { buyerPublicKey, sellerPublicKey, arbiterPublicKey,
      amount, asset = Asset.native(), feeBps = 100,
      shipDeadlineUnix, confirmDeadlineUnix, escrowSequence = null, escrowPublicKey = null }) {
    const assetIdWanted = assetId(asset);
    const price = fromStroops(toStroops(amount));
    const fee = arbiterFee(price, feeBps);
    const parties = [buyerPublicKey, sellerPublicKey, arbiterPublicKey];
    const check = (xdr, { dest, feeAmount, minTime }) => {
      const tx = TransactionBuilder.fromXDR(xdr, this.config.networkPassphrase);
      const escrow = escrowPublicKey ?? tx.source;
      const net = fromStroops(toStroops(price) - toStroops(feeAmount));
      // Tanda tangan: kriptografis, bukan hint.
      const verifiedBy = new Set();
      let allSignaturesValid = tx.signatures.length > 0;
      for (const sig of tx.signatures) {
        const owner = parties.find((pk) => {
          try { return Keypair.fromPublicKey(pk).verify(tx.hash(), sig.signature); }
          catch { return false; }
        });
        if (!owner) allSignaturesValid = false; else verifiedBy.add(owner);
      }
      // Template operasi persis pola closeOutOps.
      const ops = tx.operations;
      let i = 0;
      const isPay = (op, destination, amt) => op?.type === "payment" &&
        (op.source ?? tx.source) === escrow && op.destination === destination &&
        fromStroops(toStroops(op.amount)) === amt && assetId(op.asset) === assetIdWanted;
      const mainPaymentExact = isPay(ops[i], dest, net); i += 1;
      let feeExact = true;
      if (toStroops(feeAmount) > 0n) { feeExact = isPay(ops[i], arbiterPublicKey, feeAmount); i += 1; }
      const t = ops[i]; i += 1;
      const thresholdZeroExact = t?.type === "setOptions" &&
        (t.source ?? tx.source) === escrow && !t.signer &&
        t.masterWeight === undefined && t.homeDomain === undefined &&
        t.inflationDest === undefined && !t.setFlags && !t.clearFlags &&
        t.lowThreshold === 0 && t.medThreshold === 0 && t.highThreshold === 0;
      const dataNames = [];
      while (ops[i]?.type === "manageData") {
        const op = ops[i]; i += 1;
        if ((op.source ?? tx.source) === escrow &&
            (op.value === undefined || op.value === null)) dataNames.push(op.name);
        else dataNames.push(null);
      }
      const dataDeletesExact = dataNames.length > 0 &&
        dataNames.every((n) => typeof n === "string" && n.length > 0) &&
        new Set(dataNames).size === dataNames.length;
      let trustlineExact = true;
      if (!asset.isNative()) {
        const op = ops[i]; i += 1;
        trustlineExact = op?.type === "changeTrust" &&
          (op.source ?? tx.source) === escrow && assetId(op.line ?? op.asset) === assetIdWanted &&
          fromStroops(toStroops(op.limit)) === "0.0000000";
      }
      const removed = [];
      while (ops[i]?.type === "setOptions" && ops[i]?.signer) {
        const op = ops[i]; i += 1;
        if ((op.source ?? tx.source) === escrow &&
            op.signer.ed25519PublicKey && op.signer.weight === 0 &&
            op.masterWeight === undefined && op.lowThreshold === undefined)
          removed.push(op.signer.ed25519PublicKey);
        else removed.push(null);
      }
      const signerRemovalExact = removed.length === 3 &&
        parties.every((pk) => removed.includes(pk));
      const merge = ops[i]; i += 1;
      const mergeExact = merge?.type === "accountMerge" &&
        (merge.source ?? tx.source) === escrow &&
        merge.destination === arbiterPublicKey;
      return {
        sourceIsEscrow: tx.source === escrow && !tx.innerTransaction,
        signedByBuyer: verifiedBy.has(buyerPublicKey),
        signedByArbiter: verifiedBy.has(arbiterPublicKey),
        allSignaturesValid,
        mainPaymentExact, feeExact, thresholdZeroExact, dataDeletesExact,
        trustlineExact, signerRemovalExact, mergeToArbiter: mergeExact,
        noExtraOperations: i === ops.length,
        feeCapped: BigInt(tx.fee) <= BigInt(ops.length) * 1000n,
        noMemo: !tx.memo || tx.memo.type === "none",
        windowExact: Number(tx.timeBounds?.minTime) === minTime &&
          Number(tx.timeBounds?.maxTime) === minTime + 30 * 86400,
        sequence: tx.sequence,
      };
    };
    const c1 = check(defaults.phase1Refund.xdr,
      { dest: buyerPublicKey, feeAmount: "0", minTime: shipDeadlineUnix });
    const c2 = check(defaults.phase2AutoRelease.xdr,
      { dest: sellerPublicKey, feeAmount: fee, minTime: confirmDeadlineUnix });
    const checks = { phase1: c1, phase2: c2,
      sequencesConsecutive: BigInt(c2.sequence) === BigInt(c1.sequence) + 1n,
      ...(escrowSequence !== null
        ? { sequenceMatchesEscrow: BigInt(c1.sequence) === BigInt(escrowSequence) + 1n }
        : {}) };
    const flat = [c1, c2].flatMap(({ sequence, ...rest }) => Object.values(rest));
    if (!flat.every(Boolean) || !checks.sequencesConsecutive ||
        checks.sequenceMatchesEscrow === false)
      throw new Error(`default tidak lolos verifikasi: ${JSON.stringify(checks)}`);
    return checks;
  }

  // Cek escrow on-chain sesaat sebelum funding: race seller+arbiter
  // (anchor proof / ubah threshold / tambah signer sebelum buyer
  // mendanai) harus ketahuan di sini, bukan sesudah uang masuk.
  async verifyEscrowReady({ escrowPublicKey: E, buyerPublicKey,
      sellerPublicKey, arbiterPublicKey, termsHash, identityRoot = null,
      asset = null }) {
    const a = await this.server.loadAccount(E);
    const signers = Object.fromEntries(a.signers.map((x) => [x.key, x.weight]));
    const checks = {
      masterOff: (signers[E] ?? 0) === 0,
      threePartiesWeight1: [buyerPublicKey, sellerPublicKey, arbiterPublicKey]
        .every((pk) => signers[pk] === 1),
      noForeignSigner: Object.keys(signers).every((k) =>
        [E, buyerPublicKey, sellerPublicKey, arbiterPublicKey].includes(k)),
      thresholds2: a.thresholds.low_threshold === 2 &&
        a.thresholds.med_threshold === 2 && a.thresholds.high_threshold === 2,
      termsMatch: Buffer.from(a.data_attr?.["titip:terms"] ?? "", "base64")
        .toString("utf8") === termsHash.slice(0, 64),
      noProofYet: !a.data_attr?.["titip:resi"],
      sponsored: a.num_sponsored >= 9,
      dataExact: Object.keys(a.data_attr ?? {}).every((k) =>
        ["titip:order","titip:terms","titip:deadline","titip:ident"].includes(k)),
      // Kalau order memakai binding identitas, root on-chain harus
      // sama persis — arbiter/handle yang diganti sesudah escrow
      // dibuat ketahuan di sini, sebelum buyer mendanai.
      identityMatch: !identityRoot ||
        Buffer.from(a.data_attr?.["titip:ident"] ?? "", "base64")
          .toString("utf8") === identityRoot.slice(0, 64),
      noPriceYet: a.balances.every((b) => b.asset_type === "native" ||
        toStroops(b.balance) === 0n),
      // Trustline harus persis asset order (kode+issuer). Trustline
      // USDC issuer palsu / trustline ekstra membuat default gagal
      // di accountMerge (subentry sisa) sesudah buyer mendanai.
      trustlineExact: !asset || (() => {
        const nonNative = a.balances.filter((b) => b.asset_type !== "native");
        return asset.isNative() ? nonNative.length === 0
          : nonNative.length === 1 &&
            nonNative[0].asset_code === asset.getCode() &&
            nonNative[0].asset_issuer === asset.getIssuer();
      })(),
    };
    if (!Object.values(checks).every(Boolean))
      throw new Error(`escrow tidak siap didanai: ${JSON.stringify(checks)}`);
    return { checks, sequence: a.sequence };
  }

  // Flow atomik penuh: escrow kosong -> default buyer+arbiter ->
  // verifikasi -> funding harga. Buyer tidak pernah mendanai escrow
  // yang default-nya belum ditandatangani arbiter.
  async openOrder({ buyer, sellerPublicKey, arbiter, amount,
      asset = Asset.native(), orderId, shipDeadlineUnix,
      confirmDeadlineUnix, feeBps = 100, description = "", identities = null }) {
    const created = await this.createSponsoredEscrow({ buyer, sellerPublicKey,
      arbiter, amount, asset, orderId, deadlineUnix: shipDeadlineUnix,
      confirmDeadlineUnix, feeBps, description, fundPrice: false, identities });
    const E = created.escrowPublicKey;
    const allSignerPublicKeys = [buyer.publicKey(), sellerPublicKey, arbiter.publicKey()];
    const defaults = await this.buildTwoPhaseDefaults({
      escrowPublicKey: E, buyerPublicKey: buyer.publicKey(), sellerPublicKey,
      arbiterPublicKey: arbiter.publicKey(), amount: created.price, asset,
      feeBps, shipDeadlineUnix, confirmDeadlineUnix, allSignerPublicKeys,
      signers: [buyer, arbiter] });
    try {
    const ready = await this.verifyEscrowReady({ escrowPublicKey: E,
      buyerPublicKey: buyer.publicKey(), sellerPublicKey,
      arbiterPublicKey: arbiter.publicKey(), termsHash: created.termsHash,
      identityRoot: created.identityRoot });
    const checks = this.verifyDefaults(defaults, {
      buyerPublicKey: buyer.publicKey(), sellerPublicKey,
      arbiterPublicKey: arbiter.publicKey(), amount: created.price, asset,
      feeBps, shipDeadlineUnix, confirmDeadlineUnix,
      escrowSequence: ready.sequence, escrowPublicKey: E });
    const funding = await this.fundEscrow({ buyer, escrowPublicKey: E,
      amount: created.price, asset });
    return { ...created, funded: true, defaults, defaultChecks: checks,
      funding, allSignerPublicKeys };
    } catch (e) {
      // Gagal verifikasi = escrow kosong dibersihkan, sponsor kembali.
      await this.closeEmptyEscrow({ escrowPublicKey: E,
        arbiterPublicKey: arbiter.publicKey(), asset,
        signers: [buyer, arbiter], allSignerPublicKeys }).catch(() => {});
      throw e;
    }
  }

  // Escrow kosong yang batal (default tidak ditandatangani): tutup +
  // merge, cadangan sponsor kembali ke arbiter. Butuh 2 tanda tangan.
  async closeEmptyEscrow({ escrowPublicKey: E, arbiterPublicKey,
      asset = Asset.native(), signers, allSignerPublicKeys }) {
    const dataNames = await this.escrowDataNames(E);
    const ops = [
      Operation.setOptions({ source: E, lowThreshold: 0, medThreshold: 0, highThreshold: 0 }),
      ...dataNames.map((name) => Operation.manageData({ source: E, name, value: null })),
      ...(asset.isNative() ? [] : [Operation.changeTrust({ source: E, asset, limit: "0" })]),
      ...allSignerPublicKeys.map((pk) => Operation.setOptions({
        source: E, signer: { ed25519PublicKey: pk, weight: 0 } })),
      Operation.accountMerge({ source: E, destination: arbiterPublicKey }),
    ];
    const tx = await this.buildTx(E, ops, signers);
    return this.submit(tx);
  }

  // Default dua fase di atas escrow tersponsori: merge sisa buffer ke
  // arbiter (bukan buyer), cadangan sponsor kembali otomatis.
  async buildTwoPhaseDefaults(args) {
    return super.buildTwoPhaseDefaults({ ...args,
      mergeDestination: args.arbiterPublicKey });
  }

  async closeOut(args) {
    return super.closeOut({ ...args,
      mergeDestination: args.mergeDestination ?? args.arbiterPublicKey });
  }

  // Bukti kirim: slot data baru disponsori arbiter lagi; sequence
  // escrow naik sehingga refund fase-1 hangus.
  async confirmShipment({ escrowPublicKey: E, orderId, proofText, seller, arbiter }) {
    const digest = boundProofHash({ orderId, escrowPublicKey: E, proofText });
    const tx = await this.buildTx(E, [
      Operation.beginSponsoringFutureReserves({ source: arbiter.publicKey(), sponsoredId: E }),
      Operation.manageData({ source: E, name: "titip:resi", value: digest.slice(0, 64) }),
      Operation.endSponsoringFutureReserves({ source: E }),
    ], [seller, arbiter]);
    const receipt = await this.submit(tx);
    return { digest, ...receipt };
  }
}
