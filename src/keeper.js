// Keeper submitter untuk default pre-signed.
//
// Lubang nyata desain dua fase: refund fase-1 dan auto-release fase-2
// adalah transaksi pre-signed dengan timebounds. Stellar tidak punya
// cron — sesudah deadline, transaksi itu tidak jalan sendiri. Seseorang
// harus men-submit XDR-nya ke Horizon, dan kalau semua pihak offline /
// lupa, dana diam di escrow sampai ada yang ingat.
//
// Keeper ini menutup lubang itu tanpa memegang kunci peserta:
//   - Inputnya antrean JSON berisi { label, xdr, submitAfterUnix }.
//     XDR sudah ditandatangani buyer+arbiter sejak kunci dana; keeper
//     tidak bisa mengubah isi, tujuan, atau nominalnya — satu byte
//     berubah, tanda tangan hangus.
//   - Siapa pun bisa menjalankan keeper yang sama atas antrean yang
//     sama: arbiter, buyer, seller, atau pihak ketiga. Tidak ada
//     keeper resmi yang harus dipercaya; yang dipercaya cuma XDR-nya,
//     dan itu bisa didecode siapa pun sebelum deadline.
//   - Fee: transaksi default sumbernya akun escrow, jadi fee dasarnya
//     dipotong dari escrow. Kalau keeper mau membayar sendiri (mis.
//     saldo XLM escrow mepet, atau fee jaringan naik di atas fee yang
//     terkunci di XDR), keeper membungkusnya fee-bump transaction
//     dengan kuncinya sendiri — kunci keeper, bukan kunci peserta.
//     Fee-bump tidak mengubah transaksi di dalamnya.
//
// Insentifnya jujur saja: tidak ada hadiah protokol untuk keeper pihak
// ketiga di desain ini. Yang berkepentingan men-submit memang para
// pihak sendiri — buyer menunggu refund fase-1, seller menunggu
// auto-release fase-2, dan arbiter menerima fee 1% hanya kalau fase-2
// jalan. Fee jaringan satu transaksi kecil (orde 100 stroop per
// operasi di fee dasar), jadi men-submit default sendiri jauh lebih
// murah daripada dana nyangkut. Keeper pihak ketiga berbayar butuh
// tip eksplisit di dalam transaksi default; itu belum ada dan tidak
// diklaim ada.
//
// Perilaku terhadap penolakan jaringan:
//   - tx_too_early  -> belum waktunya (jam keeper vs ledger beda).
//                      Tunggu, coba lagi. Bukan kegagalan.
//   - tx_bad_seq / tx_no_source_account -> default ini hangus karena
//                      jalur lain yang jalan: bukti kirim memakai
//                      sequence refund fase-1 (bad_seq), atau refund
//                      fase-1 menutup+merge escrow sehingga sumber
//                      fase-2 sudah tidak ada (no_source_account,
//                      teramati di testnet 12 Des). Ditandai "void"
//                      dan TIDAK dicoba lagi — retry tidak akan pernah
//                      berhasil dan, pada fee-bump, membakar fee keeper
//                      tiap percobaan.
//   - tx_too_late   -> jendela validitas (maxTime) lewat. "expired".
//   - tx_bad_auth   -> tanda tangan kurang/salah. Retry tidak menolong.
//                      "failed".
//   - lainnya (jaringan, fee surge) -> retry terbatas dengan jeda,
//                      lalu "failed" supaya manusia yang memeriksa.
import { Horizon, Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";

export const KEEPER_TERMINAL_STATUSES = ["submitted", "void", "expired", "failed"];

// Antrean diterima sebagai array polos atau { entries: [...] }.
// Tiap entri minimal { label, xdr, submitAfterUnix }; field status /
// attempts / hash dari run sebelumnya dipertahankan supaya keeper yang
// restart tidak men-submit ulang yang sudah beres.
export function parseQueue(data) {
  const entries = Array.isArray(data) ? data : data?.entries;
  if (!Array.isArray(entries)) throw new Error("antrean keeper harus array atau { entries: [...] }");
  return entries.map((e, i) => {
    if (!e || typeof e.xdr !== "string" || !e.xdr || e.xdr.length > 100_000)
      throw new Error(`entri antrean #${i} tidak punya xdr (atau xdr kelewat besar)`);
    const submitAfterUnix = Number(e.submitAfterUnix ?? 0);
    if (!Number.isFinite(submitAfterUnix) || submitAfterUnix < 0)
      throw new Error(`entri antrean #${i} submitAfterUnix tidak valid: ${e.submitAfterUnix}`);
    return {
      label: String(e.label ?? `entry-${i}`).slice(0, 128),
      xdr: e.xdr,
      submitAfterUnix,
      status: KEEPER_TERMINAL_STATUSES.includes(e.status) ? e.status : "pending",
      attempts: Number(e.attempts ?? 0) || 0,
      ...(e.hash ? { hash: e.hash } : {}),
      ...(e.note ? { note: e.note } : {}),
    };
  });
}

// Ringkasan XDR default untuk log / dry-run: keeper memeriksa apa yang
// akan dia submit, bukan asal meneruskan byte dari file antrean.
export function inspectDefaultXdr(xdr, networkPassphrase = Networks.TESTNET) {
  const parsed = TransactionBuilder.fromXDR(xdr, networkPassphrase);
  const tx = parsed.innerTransaction ?? parsed;
  return {
    feeBump: Boolean(parsed.innerTransaction),
    source: tx.source,
    sequence: tx.sequence,
    feeStroops: tx.fee,
    signatures: tx.signatures.length,
    operations: tx.operations.length,
    minTime: Number(tx.timeBounds?.minTime ?? 0),
    maxTime: Number(tx.timeBounds?.maxTime ?? 0),
  };
}

// Waktu submit efektif: yang lebih akhir antara jadwal antrean dan
// minTime di dalam XDR. Antrean yang salah jadwal tidak bisa memaksa
// transaksi jalan sebelum deadline-nya; jaringan juga menolaknya.
export function effectiveSubmitAfter(entry, info) {
  return Math.max(entry.submitAfterUnix, info?.minTime ?? 0);
}

// Klasifikasi penolakan Horizon. result_codes adalah sumber utama;
// pesan error dipakai sebagai cadangan karena sebagian jalur submit
// membungkus error jadi string.
export function classifySubmitError(err) {
  const codes = err?.response?.data?.extras?.result_codes;
  // Fee-bump: kode luarnya tx_fee_bump_inner_failed, sebab aslinya di
  // inner_transaction. Tanpa membaca field itu, default hangus akan
  // terlihat seperti error transient dan di-retry membakar fee.
  // Hanya result_codes dari Horizon yang dipercaya untuk vonis
  // terminal (void/expired/failed). Pesan error bebas bisa berisi
  // substring "tx_bad_seq" dari jalur lain dan membuat keeper
  // menyerah pada default yang sebenarnya masih hidup.
  const text = [codes?.transaction, codes?.inner_transaction,
    ...(codes?.operations ?? [])].join(" ");
  if (text.includes("tx_too_early")) return "too_early";
  if (text.includes("tx_bad_seq")) return "bad_seq";
  if (text.includes("tx_no_source_account")) return "no_source";
  if (text.includes("tx_too_late")) return "too_late";
  if (text.includes("tx_bad_auth")) return "bad_auth";
  if (text.includes("tx_insufficient_fee")) return "insufficient_fee";
  return "transient";
}

// Entri antrean langsung dari hasil buildTwoPhaseDefaults, supaya
// tidak ada langkah salin-tempel XDR manual yang bisa tertukar label.
export function queueEntriesFromDefaults({ orderId, defaults }) {
  return [
    {
      label: `${orderId}:phase1-refund`,
      xdr: defaults.phase1Refund.xdr,
      submitAfterUnix: defaults.phase1Refund.deadlineUnix,
      status: "pending", attempts: 0,
    },
    {
      label: `${orderId}:phase2-auto-release`,
      xdr: defaults.phase2AutoRelease.xdr,
      submitAfterUnix: defaults.phase2AutoRelease.deadlineUnix,
      status: "pending", attempts: 0,
    },
  ];
}

// Pabrik fungsi submit ke Horizon. Tanpa keeperKeypair, XDR di-submit
// apa adanya (fee dari akun escrow). Dengan keeperKeypair, transaksi
// dibungkus fee-bump dan keeper yang membayar fee jaringan; isi
// transaksi dalamnya tidak berubah dan tanda tangan peserta tetap sah.
export function makeHorizonSubmitter({
  horizonUrl = "https://horizon-testnet.stellar.org",
  networkPassphrase = Networks.TESTNET,
  keeperKeypair = null,
  feeBumpBaseFeeStroops = null,
} = {}) {
  const url = new URL(horizonUrl);
  if (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))
    throw new Error(`horizonUrl harus https (atau http localhost): ${horizonUrl}`);
  if (feeBumpBaseFeeStroops !== null &&
      !(feeBumpBaseFeeStroops > 0 && feeBumpBaseFeeStroops <= 10_000))
    throw new Error("feeBumpBaseFeeStroops harus 1..10000 stroop per operasi");
  const server = new Horizon.Server(horizonUrl);
  return async function submit(xdr) {
    const inner = TransactionBuilder.fromXDR(xdr, networkPassphrase);
    let tx = inner;
    if (keeperKeypair) {
      // Antrean yang diracuni tidak boleh membakar fee keeper untuk
      // transaksi raksasa: default Titip <= ~12 operasi.
      if (inner.operations.length > 20)
        throw new Error(`keeper menolak fee-bump ${inner.operations.length} operasi (maks 20)`);
      const innerBaseFee = Math.ceil(Number(inner.fee) / inner.operations.length);
      // Fee-bump harus melebihi fee dasar transaksi dalam. 1000 stroop
      // per operasi memberi ruang saat jaringan ramai; tetap receh.
      const baseFee = Math.min(10_000, feeBumpBaseFeeStroops ?? Math.max(1000, innerBaseFee + 100));
      tx = TransactionBuilder.buildFeeBumpTransaction(
        keeperKeypair, String(baseFee), inner, networkPassphrase);
      tx.sign(keeperKeypair);
    }
    const result = await server.submitTransaction(tx);
    return { hash: result.hash };
  };
}

// Loop keeper. submit/now/sleep bisa disuntik supaya logika antrean
// teruji offline tanpa Horizon dan tanpa menunggu deadline beneran.
// onUpdate(entries) dipanggil sesudah tiap perubahan status — CLI
// memakainya untuk menulis ulang file antrean secara atomik, jadi
// keeper yang mati di tengah jalan tidak kehilangan catatan hash.
export async function runKeeper({
  entries,
  submit,
  networkPassphrase = Networks.TESTNET,
  dryRun = false,
  once = false,
  pollMs = 5000,
  maxAttempts = 5,
  now = () => Math.floor(Date.now() / 1000),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  log = () => {},
  onUpdate = () => {},
} = {}) {
  if (!Array.isArray(entries)) throw new Error("runKeeper butuh entries array");
  if (!dryRun && typeof submit !== "function") throw new Error("runKeeper butuh fungsi submit");

  // Decode semua XDR di muka: antrean berisi XDR rusak harus ketahuan
  // saat keeper start, bukan pas deadline lewat.
  const infos = entries.map((e) => {
    try { return inspectDefaultXdr(e.xdr, networkPassphrase); }
    catch (err) { throw new Error(`XDR entri "${e.label}" tidak bisa didecode: ${err.message}`); }
  });

  if (dryRun) {
    const t = now();
    const plan = entries.map((e, i) => ({
      label: e.label,
      status: e.status,
      source: infos[i].source,
      sequence: infos[i].sequence,
      signatures: infos[i].signatures,
      submitAfterUnix: effectiveSubmitAfter(e, infos[i]),
      maxTime: infos[i].maxTime,
      action: e.status !== "pending" ? `skip (${e.status})`
        : t >= effectiveSubmitAfter(e, infos[i]) ? "submit sekarang"
        : `tunggu sampai ${new Date(effectiveSubmitAfter(e, infos[i]) * 1000).toISOString()}`,
    }));
    for (const p of plan) log(`[dry-run] ${p.label}: ${p.action} (seq ${p.sequence}, ${p.signatures} tanda tangan)`);
    return { dryRun: true, plan, entries };
  }

  const pending = () => entries.filter((e) => e.status === "pending");
  while (pending().length > 0) {
    const t = now();
    let nextDueInMs = Infinity;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.status !== "pending") continue;
      const info = infos[i];
      const due = effectiveSubmitAfter(e, info);
      if (info.minTime <= 0 || info.signatures < 2) {
        // Bukan default Titip: tanpa minTime keeper akan men-submit
        // XDR bertanda tangan apa pun dari file antrean secepatnya,
        // dan default 2-of-3 yang sah selalu punya >=2 tanda tangan.
        e.status = "failed";
        e.note = info.minTime <= 0
          ? "XDR tanpa minTime bukan default berdeadline — keeper menolak submit"
          : `XDR hanya ${info.signatures} tanda tangan (<2) — bukan default 2-of-3 yang lengkap`;
        log(`${e.label}: failed — ${e.note}`);
        onUpdate(entries);
        continue;
      }
      if (info.maxTime > 0 && t > info.maxTime) {
        e.status = "expired";
        e.note = `jendela validitas lewat (maxTime ${info.maxTime}) sebelum sempat di-submit`;
        log(`${e.label}: expired — ${e.note}`);
        onUpdate(entries);
        continue;
      }
      if (t < due) {
        nextDueInMs = Math.min(nextDueInMs, (due - t) * 1000);
        continue;
      }
      e.attempts += 1;
      try {
        const { hash } = await submit(e.xdr);
        e.status = "submitted";
        e.hash = hash;
        e.note = `submitted sesudah deadline oleh keeper (percobaan ${e.attempts})`;
        log(`${e.label}: submitted ${hash}`);
      } catch (err) {
        const kind = classifySubmitError(err);
        if (kind === "too_early") {
          // Jam lokal mendahului ledger. Bukan kegagalan: tunggu poll
          // berikutnya. attempts tidak dihitung sebagai kegagalan.
          e.attempts -= 1;
          nextDueInMs = Math.min(nextDueInMs, pollMs);
          log(`${e.label}: tx_too_early — jaringan belum sampai deadline, tunggu`);
        } else if (kind === "bad_seq" || kind === "no_source") {
          e.status = "void";
          e.note = kind === "bad_seq"
            ? "tx_bad_seq: sequence sudah terpakai jalur lain, default ini hangus dan tidak dicoba lagi"
            : "tx_no_source_account: akun escrow sudah tertutup jalur lain, default ini hangus dan tidak dicoba lagi";
          log(`${e.label}: void — ${e.note}`);
        } else if (kind === "too_late") {
          e.status = "expired";
          e.note = "tx_too_late: jendela validitas default sudah lewat";
          log(`${e.label}: expired — ${e.note}`);
        } else if (kind === "bad_auth") {
          e.status = "failed";
          e.note = "tx_bad_auth: tanda tangan default kurang/salah, retry tidak menolong";
          log(`${e.label}: failed — ${e.note}`);
        } else if (e.attempts >= maxAttempts) {
          e.status = "failed";
          e.note = `${kind}: menyerah sesudah ${e.attempts} percobaan (${err?.message ?? err})`;
          log(`${e.label}: failed — ${e.note}`);
        } else {
          nextDueInMs = Math.min(nextDueInMs, pollMs);
          log(`${e.label}: ${kind} (percobaan ${e.attempts}/${maxAttempts}), coba lagi nanti`);
        }
      }
      onUpdate(entries);
    }
    if (pending().length === 0 || once) break;
    // Tidur sampai entri berikutnya jatuh tempo, tapi bangun berkala
    // juga (pollMs) supaya antrean yang diubah dari luar / jam yang
    // bergeser tidak membuat keeper tidur melewati deadline.
    const waitMs = Math.max(250, Math.min(pollMs, nextDueInMs === Infinity ? pollMs : nextDueInMs));
    await sleep(waitMs);
  }

  const summary = {};
  for (const e of entries) summary[e.status] = (summary[e.status] ?? 0) + 1;
  return { dryRun: false, summary, entries };
}

// Kunci keeper hanya untuk fee-bump, dibaca dari env oleh CLI.
// Fungsi ini memvalidasi tanpa pernah mencetak secret-nya.
export function keeperKeypairFromSecret(secret) {
  if (!secret) return null;
  try { return Keypair.fromSecret(secret); }
  catch { throw new Error("secret keeper tidak valid (format S...)"); }
}
