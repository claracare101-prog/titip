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
} from "./titip.js";
import { assertIdentitiesMatchParties } from "./identity.js";

export {
  TESTNET, USDC_TESTNET, USDC_MAINNET,
  toStroops, fromStroops, arbiterFee, hashProof, boundProofHash,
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

  termsHashFor({ orderId, price, asset, feeBps, deadlineUnix, confirmDeadlineUnix, description, identityRoot = null }) {
    // Rumus sama persis dengan createEscrow v1 + app (harga ternormalisasi
    // 7 desimal) — tidak ada drift hash antar library/app. identityRoot
    // hanya ikut kalau binding identitas diberikan (lihat identity.js).
    return hashProof([orderId, fromStroops(toStroops(price)),
      asset.isNative() ? "XLM" : asset.getCode(),
      feeBps, deadlineUnix, confirmDeadlineUnix, description,
      ...(identityRoot ? [identityRoot] : [])].join("|"));
  }

  // Buat escrow 2-dari-3 cadangan tersponsori arbiter.
  // fundPrice=false: escrow lahir kosong (langkah 1 flow atomik).
  async createSponsoredEscrow({ buyer, sellerPublicKey, arbiter, amount,
      asset = Asset.native(), orderId, deadlineUnix = 0,
      confirmDeadlineUnix = 0, feeBps = 100, description = "",
      fundPrice = true, identities = null }) {
    const parties = [buyer.publicKey(), sellerPublicKey, arbiter.publicKey()];
    if (new Set(parties).size !== 3) throw new Error("tiga pihak harus berbeda");
    if (!orderId || Buffer.byteLength(orderId) > 64) throw new Error("orderId wajib, maks 64 byte");
    const price = fromStroops(toStroops(amount));
    if (toStroops(price) <= 0n) throw new Error("amount harus positif");
    arbiterFee(price, feeBps); // validasi feeBps 0..1000
    const now = Math.floor(Date.now() / 1000);
    if (deadlineUnix && deadlineUnix <= now) throw new Error("deadline kirim harus di masa depan");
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

  // Verifikasi default sebelum funding — dalam, bukan permukaan:
  // identitas penanda tangan (hint buyer+arbiter), nominal/asset/fee/
  // tujuan merge tiap operasi, tidak ada pembayaran ke pihak asing,
  // sequence + jendela waktu persis.
  verifyDefaults(defaults, { buyerPublicKey, sellerPublicKey, arbiterPublicKey,
      amount, asset = Asset.native(), feeBps = 100,
      shipDeadlineUnix, confirmDeadlineUnix, escrowSequence = null, escrowPublicKey = null }) {
    const hint = (pk) => Buffer.from(Keypair.fromPublicKey(pk).signatureHint()).toString("hex");
    const assetId = asset.isNative() ? "XLM" : `${asset.getCode()}:${asset.getIssuer()}`;
    const price = fromStroops(toStroops(amount));
    const fee = arbiterFee(price, feeBps);
    const check = (xdr, { dest, feeAmount, minTime }) => {
      const tx = TransactionBuilder.fromXDR(xdr, this.config.networkPassphrase);
      const d = this.decodeXdr(xdr);
      const hints = tx.signatures.map((sig) => Buffer.from(sig.hint.value ?? sig.hint).toString("hex"));
      const pays = d.operations.filter((o) => o.type === "payment");
      const merge = d.operations.find((o) => o.type === "accountMerge");
      const net = fromStroops(toStroops(price) - toStroops(feeAmount));
      return {
        sourceIsEscrow: !escrowPublicKey || d.source === escrowPublicKey,
        opsWhitelisted: d.operations.every((o) =>
          ["payment","setOptions","manageData","changeTrust","accountMerge"].includes(o.type)),
        signedByBuyer: hints.includes(hint(buyerPublicKey)),
        signedByArbiter: hints.includes(hint(arbiterPublicKey)),
        mainPaymentExact: pays.some((o) => o.destination === dest &&
          fromStroops(toStroops(o.amount)) === net && o.asset === assetId),
        feeExact: toStroops(feeAmount) === 0n
          ? !pays.some((o) => o.destination === arbiterPublicKey)
          : pays.some((o) => o.destination === arbiterPublicKey &&
              fromStroops(toStroops(o.amount)) === feeAmount && o.asset === assetId),
        noForeignPayment: pays.every((o) =>
          [dest, arbiterPublicKey].includes(o.destination)),
        mergeToArbiter: merge?.destination === arbiterPublicKey,
        windowExact: Number(d.timeBounds?.minTime) === minTime &&
          Number(d.timeBounds?.maxTime) === minTime + 30 * 86400,
        sequence: d.sequence,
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
      sellerPublicKey, arbiterPublicKey, termsHash, identityRoot = null }) {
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
