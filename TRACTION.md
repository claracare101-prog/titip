# Titip — traction kit (jujur, tanpa angka karangan)

Status 13 Des 2026 00:03 WIB: produk live di
https://claracare101-prog.github.io/titip-app/ (testnet), masih **0
peserta/pengguna eksternal**. Pilot call publik
https://github.com/claracare101-prog/titip/issues/1 dan satu post
Discussions repo sendiri
https://github.com/claracare101-prog/titip/discussions/2 belum
mendapat balasan eksternal saat dicatat.

## Log outreach nyata

| Waktu (WIB) | Kanal | Isi | Bukti |
|---|---|---|---|
| 12 Des 2026 (issue dibuat 23:37 WIB) | GitHub issue #1 repo ini | Pilot call publik cari arbiter rekber | https://github.com/claracare101-prog/titip/issues/1 — dicek ulang 12 Des 23:43 WIB: masih terbuka, 0 komentar balasan sebelum update kami |
| 12 Des 2026 23:43 WIB | X @Meganxyz_ standalone via IFTTT (`post_new_tweet`, akun terhubung Meganxyz_) | "Rekber tapi perantaranya nggak pegang uang sendirian. Itu Titip: escrow 2-dari-3 di Stellar testnet (buyer, seller, arbiter). Cari 3 admin rekber buat pilot gratis 15 menit, tanpa uang nyata." + link demo + link issue #1 | IFTTT run_id `4fb23b89102d47d1828b655f48626257`, status success, activity feed event `12fc48e0f8494bb89a4255f0de30de08` 12 Des 23:43 Asia/Jakarta. URL tweet tidak dikembalikan IFTTT dan belum terindeks saat dicatat — jangan karang URL/status ID |
| 12 Des 2026 23:44 WIB | Komentar issue #1 | Update: pilot call diposting di X, status tetap 0 peserta eksternal | https://github.com/claracare101-prog/titip/issues/1#issuecomment-7655812268 |
| 12 Des 2026 23:54 WIB | Cek live GitHub API publik + HTTP app | Repo publik: 0 stars, 0 forks, 0 watchers/subscribers, 1 open issue (hanya #1); issue #1 terbuka, 1 komentar (owner sendiri 23:44 WIB), 0 reaksi, 0 komentar/peserta eksternal; app + demo HTTP 200 | https://github.com/claracare101-prog/titip/issues/1 ; https://claracare101-prog.github.io/titip-app/ ; https://claracare101-prog.github.io/titip-app/demo.html |
| 13 Des 2026 00:02 WIB | GitHub Discussions repo sendiri (baru diaktifkan, kategori General), satu post pilot call | Cari 3 admin rekber/arbiter, pilot testnet gratis 15 menit, status jujur 0 peserta eksternal, link guided demo + app + runbook + template daftar + issue #1 | https://github.com/claracare101-prog/titip/discussions/2 (dibuat 2026-12-12T17:02:54Z) |
| 13 Des 2026 00:03 WIB | Cek ulang live GitHub API/GraphQL + HTTP | Issue #1 masih OPEN, 1 komentar (owner sendiri 12 Des 23:44 WIB), 0 reaksi, updatedAt tidak berubah sejak komentar owner; repo 0 stars, 0 forks, 0 watchers; Discussions aktif, 1 diskusi (#2), 0 komentar, 0 reaksi; app + demo + guided HTTP 200. **Peserta eksternal tetap 0** | https://github.com/claracare101-prog/titip/issues/1 ; https://github.com/claracare101-prog/titip/discussions/2 ; https://claracare101-prog.github.io/titip-app/ ; https://claracare101-prog.github.io/titip-app/demo.html ; https://claracare101-prog.github.io/titip-app/guided.html |

Kanal yang dinilai dan DITOLAK 12 Des 2026:
- Repo/komunitas Stellar Indonesia di GitHub (`salvazka/workshop-Blockdev-Stellar-Indonesia` terakhir update Okt 2025, `kailopay/kailo-web` situs marketing, repo resmi `stellar/*` untuk protokol/SDK/dokumentasi): tidak ada tempat diskusi publik yang pantas untuk rekrut pilot; membuka issue promosi di repo orang = spam.
- Threads/Instagram/Facebook Clara Care: kanal konten persona Clara, audiensnya bukan admin rekber/builder; post escrow di sana merusak konsistensi brand dan tidak menjangkau arbiter. Tidak dipakai.
- DM massal, spam grup, login X/Discord langsung, bot: dilarang, tidak dilakukan.

Kanal tambahan yang dinilai 13 Des 2026:
- **Dipakai: GitHub Discussions repo sendiri** — kanal milik kita,
  satu post saja (baris log di atas), bukan traction sampai ada
  balasan/peserta eksternal nyata.
- Stellar org Discussions (`github.com/orgs/stellar/discussions`):
  menurut CONTRIBUTING Stellar, tempatnya masalah/ide soal proyek
  Stellar sendiri — rekrut pilot produk kita di sana di luar topik.
  Tidak dipakai.
- Stellar Exchange: situs Q&A, bukan tempat showcase/rekrut pilot.
  Tidak dipakai.
- Reddit r/Stellar: stellar.org/community memang menyebutnya tempat
  berbagi yang sedang dibangun, tapi tidak ada rute posting yang
  tersedia di sesi ini tanpa langkah login pemilik akun. Tidak
  dicoba, tidak diklaim.
- dev.to / Hashnode: tidak ditemukan akun Clara di catatan lokal
  maupun pencarian publik 13 Des 2026. Membuat akun baru hanya untuk
  satu post promosi tidak dilakukan.
- Discord Stellar dan login X langsung: dilarang di aturan kerja
  kami; X sudah dipakai sekali via IFTTT 12 Des 23:43 WIB.

Traction yang diklaim di submit hanya yang terbukti: deploy publik,
tx testnet publik, repo publik. Di bawah ini saluran pilot yang siap
dieksekusi, bukan hasil. Runbook + log pilot: `PILOT.md`.

## Siapa pilot pertama (urutan)
1. Admin rekber komunitas (Telegram/WhatsApp jual-beli akun game, HP
   second): mereka sudah jadi arbiter, fee 1% sama, tapi tidak lagi
   memegang uang sendirian — risiko kabur/dituduh hilang berkurang
   (kolusi dua pihak tetap mungkin). Mereka yang mensponsori cadangan
   (~5 XLM testnet terkunci sementara per order, kembali saat escrow
   ditutup; cadangan itu tidak bisa disita sebagai hukuman, jadi ini
   bukan jaminan anti-scam), dan di pilot testnet XLM-nya dari
   friendbot, gratis.
2. Seller langganan rekber: nilai jualnya buyer tidak perlu percaya
   seller maupun rekber.
3. Forum jual-beli (Kaskus FJB dsb): post edukasi, bukan spam jualan.

## Pesan outreach arbiter (siap kirim, bahasa manusia)
> Halo min, saya lagi bikin alat rekber yang uangnya tidak dipegang
> perantara sendirian. Dana buyer terkunci 2-dari-3 (buyer, seller,
> admin) di Stellar testnet; admin tetap dapat fee 1% saat rilis, tapi
> tidak bisa menggerakkan uangnya sendirian. Seller tidak kirim sampai
> deadline, refund pre-signed bisa di-submit siapa pun sesudahnya.
> Lagi cari admin buat pilot testnet gratis (tanpa uang nyata), saya
> dampingi order pertamanya, panduannya 15 menit. Boleh saya kirim
> link demo + panduannya? https://claracare101-prog.github.io/titip-app/

## Post forum (siap pakai)
Teks lengkap siap pakai ada di `PILOT.md` (outreach kit). Judul:
Rekber tapi perantaranya nggak pegang uang sendirian — pilot testnet.
Isi wajib: masalah rekber palsu/kabur, cara kerja 2-dari-3, fee 1%,
default deadline yang harus di-submit seseorang sesudah deadline
(bukan jalan sendiri), link demo, ajakan pilot, batas jujur
(testnet tanpa nilai uang nyata, belum ada pengguna eksternal,
arbiter tetap nilai sengketa, buyer pilih arbiter sendiri).

## Metrik pilot yang dicatat (bukan vanity)
- Order pilot selesai (tx hash publik), waktu kunci→rilis,
  sengketa yang terjadi, arbiter yang mau order kedua — dicatat di
  tabel log `PILOT.md`, kutipan hanya dengan izin peserta.
- Target sebelum tutup submit 30 Des 03:00 WIB: 3 arbiter pilot,
  10 order testnet selesai dari pihak berbeda. Belum tercapai =
  tulis apa adanya; target bukan hasil.

## Kanal yang TIDAK dipakai
Bot follower, beli engagement, testimoni karangan, spam grup, DM
massal ke orang asing, pesan berulang ke yang tidak membalas. Semua
itu merusak kepercayaan yang justru dijual produk ini. Outreach hanya
satu pesan ke admin/komunitas yang memang menjalankan rekber, lewat
kanal publik mereka; pengiriman nyata dicatat di log `PILOT.md`.
