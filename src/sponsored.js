// Titip sponsored reserves (CAP-33) — satu core dengan src/titip.js.
//
// Masalah v1: buyer ikut mengunci ~5 XLM cadangan minimum akun escrow
// di luar harga. Di sini arbiter (rekber, penerima fee 1%) mensponsori
// cadangan itu; buyer hanya membayar harga. Cadangan kembali otomatis
// ke arbiter saat escrow ditutup, dan arbiter palsu harus mengunci
// XLM-nya sendiri di tiap order (skin in the game).
//
// Flow atomik (openOrder): escrow dibuat KOSONG dulu -> dua default
// pre-signed buyer+arbiter dibangun+diverifikasi -> BARU buyer
// mendanai harga. Kalau arbiter menolak menandatangani default,
// buyer belum mengeluarkan uang sepeser pun. Funding adalah langkah
// terakhir yang hanya jalan sesudah default ada di tangan buyer.
import {
  Asset, Keypair, Operation, TransactionBuilder,
} from "@stellar/stellar-sdk";
import {
  Titip, TESTNET, USDC_TESTNET, USDC_MAINNET,
  toStroops, fromStroops, arbiterFee, hashProof, boundProofHash,
} from "./titip.js";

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

  termsHashFor({ orderId, price, asset, feeBps, deadlineUnix, confirmDeadlineUnix, description }) {
    // Rumus sama persis dengan createEscrow v1 + app (harga ternormalisasi
    // 7 desimal) — tidak ada drift hash antar library/app.
    return hashProof([orderId, fromStroops(toStroops(price)),
      asset.isNative() ? "XLM" : asset.getCode(),
      feeBps, deadlineUnix, confirmDeadlineUnix, description].join("|"));
  }

  // Buat escrow 2-dari-3 cadangan tersponsori arbiter.
  // fundPrice=false: escrow lahir kosong (langkah 1 flow atomik).
  async createSponsoredEscrow({ buyer, sellerPublicKey, arbiter, amount,
      asset = Asset.native(), orderId, deadlineUnix = 0,
      confirmDeadlineUnix = 0, feeBps = 100, description = "",
      fundPrice = true }) {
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
    const termsHash = this.termsHashFor({ orderId, price, asset, feeBps,
      deadlineUnix, confirmDeadlineUnix, description });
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
    return { escrowPublicKey: E, price, termsHash, funded: fundPrice,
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

  // Verifikasi default sebelum funding: dua tanda tangan, sequence
  // berurutan, jendela waktu benar, tujuan fase-1 buyer / fase-2 seller.
  verifyDefaults(defaults, { buyerPublicKey, sellerPublicKey,
      shipDeadlineUnix, confirmDeadlineUnix }) {
    const d1 = this.decodeXdr(defaults.phase1Refund.xdr);
    const d2 = this.decodeXdr(defaults.phase2AutoRelease.xdr);
    const checks = {
      phase1TwoSignatures: d1.signatures >= 2,
      phase2TwoSignatures: d2.signatures >= 2,
      sequencesConsecutive: BigInt(d2.sequence) === BigInt(d1.sequence) + 1n,
      phase1Window: Number(d1.timeBounds?.minTime) === shipDeadlineUnix,
      phase2Window: Number(d2.timeBounds?.minTime) === confirmDeadlineUnix,
      phase1PaysBuyer: d1.operations[0]?.destination === buyerPublicKey,
      phase2PaysSeller: d2.operations[0]?.destination === sellerPublicKey,
    };
    if (!Object.values(checks).every(Boolean))
      throw new Error(`default tidak lolos verifikasi: ${JSON.stringify(checks)}`);
    return checks;
  }

  // Flow atomik penuh: escrow kosong -> default buyer+arbiter ->
  // verifikasi -> funding harga. Buyer tidak pernah mendanai escrow
  // yang default-nya belum ditandatangani arbiter.
  async openOrder({ buyer, sellerPublicKey, arbiter, amount,
      asset = Asset.native(), orderId, shipDeadlineUnix,
      confirmDeadlineUnix, feeBps = 100, description = "" }) {
    const created = await this.createSponsoredEscrow({ buyer, sellerPublicKey,
      arbiter, amount, asset, orderId, deadlineUnix: shipDeadlineUnix,
      confirmDeadlineUnix, feeBps, description, fundPrice: false });
    const E = created.escrowPublicKey;
    const allSignerPublicKeys = [buyer.publicKey(), sellerPublicKey, arbiter.publicKey()];
    const defaults = await this.buildTwoPhaseDefaults({
      escrowPublicKey: E, buyerPublicKey: buyer.publicKey(), sellerPublicKey,
      arbiterPublicKey: arbiter.publicKey(), amount: created.price, asset,
      feeBps, shipDeadlineUnix, confirmDeadlineUnix, allSignerPublicKeys,
      signers: [buyer, arbiter] });
    const checks = this.verifyDefaults(defaults, {
      buyerPublicKey: buyer.publicKey(), sellerPublicKey,
      shipDeadlineUnix, confirmDeadlineUnix });
    const funding = await this.fundEscrow({ buyer, escrowPublicKey: E,
      amount: created.price, asset });
    return { ...created, funded: true, defaults, defaultChecks: checks,
      funding, allSignerPublicKeys };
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
