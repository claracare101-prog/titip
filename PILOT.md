# Titip — pilot testnet (runbook, tanpa dana nyata)

Status jujur per 13 Des 2026 00:03 WIB: **belum ada pengguna eksternal
dan belum ada order pilot dari pihak luar (0 peserta).** Pilot call
publik dibuka 12 Des 2026:
https://github.com/claracare101-prog/titip/issues/1 — dicek ulang
13 Des 00:03 WIB: masih terbuka, hanya 1 komentar owner sendiri,
0 reaksi. Satu post tambahan di Discussions repo sendiri:
https://github.com/claracare101-prog/titip/discussions/2 (0 komentar,
0 reaksi saat dicatat). File ini adalah jalur pilot yang siap
dijalankan, bukan bukti traction. Traction hanya boleh diklaim dari
baris terisi di tabel log bawah, dengan tx hash publik + izin kutip
dari pesertanya.

Semua pilot di **Stellar testnet**: XLM dari friendbot dan USDC testnet
tidak bernilai uang nyata. Jangan pernah minta peserta mengirim dana
mainnet, seed phrase, atau secret key — yang dibutuhkan hanya alamat
publik `G…` dan tanda tangan dari wallet Freighter mereka sendiri.

Asset yang dipakai app pilot (cek sebelum sign, kode asset saja tidak
cukup — issuer menentukan asset-nya):

| Jaringan | Asset | Issuer |
|---|---|---|
| Testnet (pilot ini) | `USDC` | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` (Circle testnet) |
| Mainnet (TIDAK dipakai pilot, belum diaudit) | `USDC` | `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` (Circle mainnet) |

## Order pilot publik yang sudah terdokumentasi (internal, bukan traction)

Order testnet end-to-end yang bisa dibuka siapa pun untuk memeriksa
mekanismenya sebelum ikut pilot — dibuat tim sendiri, jadi ini bukti
mekanisme, bukan pengguna:

- Buat escrow kosong: https://stellar.expert/explorer/testnet/tx/43a0bb0cb29f944eb3ef7b871743fef3ecbf2777652d1d3ec8297c922a0f97ff
- Buyer mendanai sesudah dua default terverifikasi: https://stellar.expert/explorer/testnet/tx/f3ad7cae4f41c0efe6f0063cd7d1967234bd0d1954d83588ad4284c20df4faae
- Hash bukti kirim ter-anchor (refund fase-1 hangus): https://stellar.expert/explorer/testnet/tx/c5e1ede098c0838295b55ebe834bd68ecd4d9f3d83dfe921cc29399ccc74e36b
- Rilis fase-2 sesudah deadline konfirmasi, seller 19,8 / arbiter 0,2 USDC testnet, sponsoring 9→0: https://stellar.expert/explorer/testnet/tx/2504e9cfc2787994a0296fabe4d034e99d3675fc5f94c9696416e68bc77acb6a

Catatan presisi: default fase-1/fase-2 tidak mengeksekusi dirinya
sendiri. Sesudah deadline, **seseorang harus men-submit** transaksi
pre-signed itu (siapa pun boleh, tanpa tanda tangan baru) selagi masih
dalam jendela validitasnya.

## Jalur pilot 15 menit (3 orang, 1 order)

Prasyarat tiap peserta: ekstensi Freighter, jaringan **testnet**,
akun terdanai friendbot. Buyer + seller + arbiter harus alamat berbeda.
Buyer yang memilih arbiter — jangan terima arbiter pilihan seller
(kolusi seller+arbiter tidak diselesaikan multisig 2-dari-3).

1. **Sepakati di chat yang sudah ada** (grup/DM tempat mereka biasa
   rekber): barang/jasa contoh, harga contoh (mis. 20 USDC testnet),
   deadline kirim + konfirmasi pendek untuk pilot (mis. 1 jam + 1 jam),
   siapa arbiternya. Tulis kesepakatan itu; hash syaratnya masuk order.
2. **Tiap pihak** buka https://claracare101-prog.github.io/titip-app/ ,
   hubungkan Freighter testnet, danai friendbot, buat trustline USDC
   testnet (issuer di tabel atas). Buyer ambil USDC testnet dari DEX
   lewat tombol app. Semua gratis; ada yang minta bayar = berhenti.
3. **Buyer** buat order (panel 2): alamat seller + arbiter, harga,
   deskripsi, deadline. Escrow lahir **kosong**; kirim link sign ke
   arbiter, arbiter periksa isi XDR lalu co-sign, buyer sign + submit.
4. **Buyer+arbiter** buat dua default pre-signed (panel 4) dan saling
   kirim link sign sampai keduanya lengkap di tangan buyer. Buyer
   tempel kedua default ke kolom verifikasi — app menolak mendanai
   kalau signer/threshold/sequence/nominal/tujuan tidak cocok state
   on-chain. **Belum ada harga yang berpindah sampai langkah ini hijau.**
5. **Buyer** danai harga (panel 4). Catat tx hash-nya di log bawah.
6. **Seller** anchor hash bukti kirim (panel 4, seller+arbiter sign).
   Yang on-chain hanya hash-nya; hash membuktikan sidik jari bukti itu
   tercatat pada waktu ledger itu, bukan membuktikan barang benar-benar
   dikirim — penilaian itu tetap tugas arbiter.
7. **Selesaikan salah satu jalur** dan catat tx hash-nya:
   - normal: buyer konfirmasi → rilis 2 tanda tangan (fee arbiter 1%
     terpotong di transaksi yang sama); atau
   - diam: lewati deadline konfirmasi → siapa pun submit default
     fase-2; atau
   - sengketa: arbiter + satu pihak sign pembagian parsial **sebelum**
     deadline konfirmasi.
8. **Tutup loop**: tanya tiap peserta satu kalimat — mau pakai lagi
   untuk order berikutnya, dan bagian mana yang membingungkan. Kutip
   hanya dengan izin eksplisit; catat jawaban apa adanya, termasuk
   yang negatif.

Kalau macet di langkah mana pun: berhenti, catat langkah + pesan
error + tx hash terakhir di issue pilot (template di
`.github/ISSUE_TEMPLATE/pilot.yml`). Jangan ganti jaringan ke mainnet
untuk "memperbaiki" pilot.

## Daftar pilot

Buka issue dari template **Pilot Titip**:
https://github.com/claracare101-prog/titip/issues/new?template=pilot.yml
Isi peran + komunitas (tanpa data pribadi: jangan tulis nomor HP,
alamat rumah, atau secret key). Balasan hanya untuk yang mendaftar
sendiri — tidak ada DM massal ke orang asing.

## Outreach kit (siap kirim, hanya ke yang relevan + tidak spam)

Aturan kirim: satu pesan ke admin/komunitas yang memang menjalankan
rekber, lewat kanal yang mereka buka untuk umum; tidak diulang kalau
tidak dibalas; tidak pakai bot/akun kloningan; berhenti kalau diminta.
Belum ada pesan yang dikirim dari kit ini per 12 Des 2026 — catat
pengiriman nyata di log bawah sebelum mengklaim apa pun.

Arbiter/admin rekber:

> Halo min, saya lagi bikin alat rekber yang uangnya tidak dipegang
> perantara sendirian. Dana buyer terkunci 2-dari-3 (buyer, seller,
> admin) di Stellar testnet; admin tetap dapat fee 1% saat rilis, tapi
> tidak bisa menggerakkan uangnya sendirian. Seller tidak kirim sampai
> deadline, refund pre-signed bisa di-submit siapa pun sesudahnya.
> Lagi cari admin buat pilot testnet gratis (tanpa uang nyata), saya
> dampingi order pertamanya, panduannya 15 menit. Boleh saya kirim
> link demo + panduannya? https://claracare101-prog.github.io/titip-app/

Seller langganan rekber:

> Halo, lagi pilot alat rekber testnet: buyer tidak perlu percaya
> seller maupun perantara sendirian, karena dana terkunci 2-dari-3 dan
> dua hasil deadline-nya ditandatangani sebelum buyer mendanai. Gratis,
> tanpa uang nyata, 15 menit didampingi. Mau coba satu order contoh
> sebagai seller? https://claracare101-prog.github.io/titip-app/

Post forum/komunitas (hanya di tempat yang mengizinkan post proyek):

Judul: Rekber tapi perantaranya nggak pegang uang sendirian — pilot testnet

> Di jual-beli antar orang asing kita biasa pakai rekber: buyer
> transfer ke perantara, seller kirim, perantara meneruskan. Risikonya
> perantara kabur atau rekber palsu. Titip memindahkan pola itu ke
> Stellar: dana terkunci di akun escrow 2-dari-3 (buyer, seller,
> arbiter), fee arbiter 1% terpotong saat rilis, dan dua default
> deadline ditandatangani buyer+arbiter sebelum buyer mendanai —
> seller tidak kirim, refund bisa di-submit siapa pun sesudah deadline;
> buyer diam sesudah kirim, rilis ke seller bisa di-submit sesudah
> deadline konfirmasi. Batas jujurnya: ini testnet (USDC testnet
> issuer GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5,
> tanpa nilai uang nyata), belum ada pengguna eksternal, sengketa tetap
> dinilai manusia, dan buyer wajib memilih arbiternya sendiri karena
> kolusi dua pihak tidak diselesaikan multisig. Cari 3 arbiter/admin
> komunitas buat pilot gratis 15 menit: daftar lewat issue
> https://github.com/claracare101-prog/titip/issues/new?template=pilot.yml
> — demo: https://claracare101-prog.github.io/titip-app/

## Target outreach terverifikasi (belum dikirim, 12 Des 2026)

Kanal resmi yang membuka kontak publik — kirim satu pesan kit di atas,
tidak diulang kalau tidak dibalas, catat tanggal kirim di log:

1. **Pasar DOSMOS** — marketplace akun game + jasa rekber admin,
   kontak resmi WhatsApp/Instagram tercantum di dosmos.id/market/
   (admin rekber mereka memang menjalankan pola yang Titip ganti).
2. **Stellar Indonesia / Rise In** — komunitas builder Stellar
   Indonesia (hub Jakarta/Bandung/Surabaya/Yogya/Banjarmasin);
   jalur pilot arbiter dari builder yang sudah pegang Freighter.
3. **Pilot call publik** — issue #1 repo ini, sudah terbuka
   12 Des 2026, dipantau; belum ada komentar/peserta.

## Log outreach terkirim (bukan peserta, bukan traction)

| Waktu (WIB) | Kanal | Bukti |
|---|---|---|
| 12 Des 2026 23:43 | X @Meganxyz_ standalone via IFTTT, pilot call + link demo + issue #1, jujur testnet/tanpa uang nyata | IFTTT run_id `4fb23b89102d47d1828b655f48626257` success; activity event `12fc48e0f8494bb89a4255f0de30de08`. URL tweet tidak dikembalikan IFTTT |
| 12 Des 2026 23:44 | Komentar update issue #1 (sebelumnya 0 balasan) | https://github.com/claracare101-prog/titip/issues/1#issuecomment-7655812268 |
| 13 Des 2026 00:02 | GitHub Discussions repo sendiri diaktifkan, satu post pilot call (General) | https://github.com/claracare101-prog/titip/discussions/2 |
| 13 Des 2026 00:03 | Cek ulang live: issue #1 OPEN, 1 komentar owner, 0 reaksi; repo 0 stars/0 forks/0 watchers; diskusi #2 0 komentar/0 reaksi; app+demo+guided HTTP 200; peserta eksternal tetap 0 | https://github.com/claracare101-prog/titip/issues/1 ; https://github.com/claracare101-prog/titip/discussions/2 |

Ditolak 12 Des 2026: issue promosi di repo Stellar Indonesia/resmi
(tidak ada forum diskusi pilot yang pantas = spam), dan kanal Clara
Care Threads/Instagram/Facebook (brand persona, audiens salah).
Dinilai lagi 13 Des 2026: Stellar org Discussions (topiknya
masalah/ide proyek Stellar, bukan rekrut pilot), Stellar Exchange
(Q&A), Reddit r/Stellar (tidak ada rute posting tanpa login pemilik
akun di sesi ini), dev.to/Hashnode (tidak ditemukan akun Clara),
Discord/login X langsung (dilarang). Detail: `TRACTION.md`.

## Log pilot (satu-satunya sumber klaim traction)

| Tanggal | Peran peserta (tanpa data pribadi) | Order | Tx hash publik | Hasil | Mau order kedua? | Kutipan (izin?) |
|---|---|---|---|---|---|---|
| — | belum ada peserta eksternal | — | — | — | — | — |

Target sebelum tutup submit 30 Des 03:00 WIB: 3 arbiter pilot,
10 order testnet selesai dari pihak berbeda. Belum tercapai = tulis
apa adanya di submission; target bukan hasil.
