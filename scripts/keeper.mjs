#!/usr/bin/env node
// CLI keeper: men-submit default pre-signed (refund fase-1 /
// auto-release fase-2) sesudah deadline-nya. Default tidak jalan
// sendiri di Stellar; keeper ini yang menekan tombolnya.
//
// Keeper tidak memegang kunci peserta. Antrean cuma berisi XDR yang
// sudah ditandatangani buyer+arbiter sejak kunci dana, jadi siapa pun
// bisa menjalankan keeper atas antrean yang sama dan hasilnya sama:
// isi transaksi tidak bisa diubah keeper.
//
// Contoh:
//   node scripts/keeper.mjs add --queue keeper.json \
//     --label ORDER-1:phase1-refund --xdr-file refund1.xdr
//   node scripts/keeper.mjs run --queue keeper.json --dry-run
//   node scripts/keeper.mjs run --queue keeper.json
//   node scripts/keeper.mjs run --queue keeper.json --once   # untuk cron
//
// Fee: tanpa kunci keeper, fee dipotong dari akun escrow (sumber tx).
// Dengan TITIP_KEEPER_SECRET di env, keeper membungkus fee-bump dan
// membayar fee jaringan sendiri — berguna kalau fee terkunci di XDR
// kalah dari fee surge. Secret itu kunci keeper sendiri, bukan kunci
// peserta, dan tidak pernah dicetak. Insentif keeper jujurnya:
// buyer/seller/arbiter sendiri yang berkepentingan (refund, rilis,
// fee 1%); tidak ada hadiah protokol untuk keeper pihak ketiga.
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { Networks } from "@stellar/stellar-sdk";
import {
  parseQueue, runKeeper, makeHorizonSubmitter,
  inspectDefaultXdr, keeperKeypairFromSecret,
} from "../src/keeper.js";

const args = process.argv.slice(2);
const cmd = ["add", "run"].includes(args[0]) ? args.shift() : "run";
const opt = {};
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--dry-run") opt.dryRun = true;
  else if (a === "--once") opt.once = true;
  else if (a === "--help" || a === "-h") opt.help = true;
  else if (a.startsWith("--")) opt[a.slice(2)] = args[++i];
  else { console.error(`argumen tidak dikenal: ${a}`); process.exit(2); }
}

if (opt.help || !opt.queue) {
  console.log(`Pemakaian:
  node scripts/keeper.mjs add --queue <file> --label <label> (--xdr <xdr> | --xdr-file <file>) [--after <unix>]
  node scripts/keeper.mjs run --queue <file> [--dry-run] [--once] [--poll-ms <ms>] [--horizon <url>]

add   : masukkan satu default pre-signed ke antrean. --after boleh
        kosong; jadwal diambil dari minTime di dalam XDR.
run   : poll antrean, submit yang sudah lewat deadline, catat hash /
        void (tx_bad_seq) / expired kembali ke file antrean.
        --dry-run cuma menampilkan rencana, tidak submit, tidak menulis.
        --once satu putaran lalu keluar (cocok untuk cron/systemd timer).

Env TITIP_KEEPER_SECRET (opsional): kunci keeper untuk fee-bump,
keeper membayar fee jaringan. Tanpa itu fee dari akun escrow.`);
  process.exit(opt.help ? 0 : 2);
}

const passphrase = Networks.TESTNET;

function loadQueue() {
  if (!existsSync(opt.queue)) return [];
  return parseQueue(JSON.parse(readFileSync(opt.queue, "utf8")));
}

// Tulis atomik: file sementara lalu rename, supaya keeper yang mati
// di tengah penulisan tidak meninggalkan antrean setengah JSON.
function saveQueue(entries) {
  const tmp = `${opt.queue}.tmp`;
  writeFileSync(tmp, JSON.stringify({ entries }, null, 2) + "\n");
  renameSync(tmp, opt.queue);
}

if (cmd === "add") {
  const xdr = opt.xdr ?? (opt["xdr-file"] ? readFileSync(opt["xdr-file"], "utf8").trim() : null);
  if (!xdr || !opt.label) {
    console.error("add butuh --label dan --xdr / --xdr-file");
    process.exit(2);
  }
  const info = inspectDefaultXdr(xdr, passphrase);
  const submitAfterUnix = opt.after ? Number(opt.after) : info.minTime;
  if (!submitAfterUnix) {
    console.error("XDR tidak punya minTime dan --after tidak diberikan — default tanpa deadline bukan urusan keeper");
    process.exit(2);
  }
  const entries = loadQueue();
  if (entries.some((e) => e.xdr === xdr)) {
    console.log(`sudah ada di antrean, tidak diduplikat: ${opt.label}`);
    process.exit(0);
  }
  entries.push({ label: opt.label, xdr, submitAfterUnix, status: "pending", attempts: 0 });
  saveQueue(entries);
  console.log(`masuk antrean: ${opt.label} — submit sesudah ${new Date(submitAfterUnix * 1000).toISOString()} ` +
    `(escrow ${info.source}, seq ${info.sequence}, ${info.signatures} tanda tangan)`);
  process.exit(0);
}

// cmd === "run"
const entries = loadQueue();
if (entries.length === 0) {
  console.log(`antrean kosong: ${opt.queue}`);
  process.exit(0);
}
const keeperKeypair = keeperKeypairFromSecret(process.env.TITIP_KEEPER_SECRET);
if (keeperKeypair && !opt.dryRun)
  console.log(`fee-bump aktif: keeper ${keeperKeypair.publicKey()} membayar fee jaringan`);
const submit = makeHorizonSubmitter({
  horizonUrl: opt.horizon ?? "https://horizon-testnet.stellar.org",
  networkPassphrase: passphrase,
  keeperKeypair,
});
const result = await runKeeper({
  entries,
  submit,
  networkPassphrase: passphrase,
  dryRun: Boolean(opt.dryRun),
  once: Boolean(opt.once),
  pollMs: opt["poll-ms"] ? Number(opt["poll-ms"]) : 5000,
  log: (line) => console.log(line),
  onUpdate: opt.dryRun ? () => {} : saveQueue,
});
if (!opt.dryRun) {
  saveQueue(entries);
  console.log(`selesai: ${JSON.stringify(result.summary)}`);
  // failed = butuh mata manusia; void/expired adalah hasil sah desain
  // dua fase (jalur lain yang menang), bukan error keeper.
  process.exit(entries.some((e) => e.status === "failed") ? 1 : 0);
}
