# Security — Titip

Status jujur: **testnet saja, belum diaudit eksternal, bukan
mainnet-ready, nol pengguna eksternal sejauh ini.** Dokumen ini adalah
threat model dan batas desain apa adanya, bukan klaim aman. Jangan
kirim dana nyata ke build ini.

## Model kepercayaan

Titip adalah escrow rekber 2-dari-3 di Stellar: buyer, seller, dan
arbiter (rekber) adalah signer akun escrow per order, threshold 2,
master key escrow dimatikan. Tidak ada smart contract dan tidak ada
server Titip yang memegang kunci peserta di flow tiga pihak — tiap
pihak tanda tangan dari wallet sendiri (Freighter di app statis).

Yang **tidak** bisa dilakukan satu pihak sendirian: menggerakkan dana
escrow, mengubah signer/threshold escrow, atau membatalkan default
yang sudah ditandatangani buyer+arbiter.

Yang **tetap bisa** dan harus dipahami sebelum memakai:

- **Kolusi dua pihak mana pun menang.** Seller+arbiter bisa mengambil
  dana buyer; buyer+arbiter bisa me-refund barang yang sudah dikirim;
  buyer+seller bisa melewati fee arbiter. Multisig 2-of-3 tidak
  menyelesaikan kolusi — ia hanya menghilangkan custodian tunggal.
  Karena itu **buyer yang memilih arbiter**, idealnya admin grup yang
  sudah lama dikenal, bukan pilihan seller. Arbiter palsu yang
  disodorkan seller adalah serangan utama pola rekber, dan binding
  identitas (di bawah) hanya membantu mendeteksinya, bukan mencegah
  buyer yang tetap mendanai.
- **Arbiter tetap dipercaya menilai sengketa.** Hash bukti kirim
  membuktikan sidik jari bukti dicatat pada waktu ledger itu; apakah
  paket benar-benar berisi barang yang dijanjikan adalah penilaian
  manusia arbiter, sama seperti rekber manual. Seller bisa meng-anchor
  hash resi palsu; buyer bisa mengaku barang tidak sampai.
- **Issuer asset memegang kontrol level-asset.** USDC adalah asset
  terbitan Circle (testnet:
  `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`).
  Di mainnet issuer dapat membekukan trustline (auth_revocable /
  clawback sesuai flag asset). Escrow 2-of-3 tidak melindungi dari
  pembekuan oleh issuer. Selalu periksa **kode + issuer**, bukan kode
  saja — USDC dari issuer lain adalah asset berbeda yang tidak
  bernilai. Terms hash v2 dan pemeriksa pra-funding mengikat issuer
  ini; escrow testnet lama dengan terms v1 tidak cocok dengan
  pemeriksa baru dan tidak boleh didanai dengan app/library baru —
  buat order baru.
- **Default tidak jalan sendiri.** Refund fase-1 dan auto-release
  fase-2 adalah transaksi pre-signed buyer+arbiter dengan timebounds
  (jendela validitas 30 hari sesudah deadline). Stellar tidak punya
  cron: seseorang harus men-submit XDR-nya sesudah deadline, sebelum
  maxTime lewat. Keeper (`scripts/keeper.mjs`) melakukan itu tanpa
  memegang kunci peserta dan tanpa bisa mengubah isi transaksi, tapi
  keeper adalah proses yang harus hidup (cron/systemd/pihak sendiri).
  Tidak ada hadiah protokol untuk keeper pihak ketiga; insentifnya
  para pihak sendiri (refund, rilis, fee arbiter 1%). Kalau semua
  pihak offline melewati jendela 30 hari, default kedaluwarsa dan
  dana hanya bergerak dengan 2 tanda tangan baru.
- **Sequence adalah mekanisme hangus, bukan penegakan mutlak.** Bukti
  kirim memakai sequence refund fase-1 sehingga refund itu hangus;
  sengketa sebelum deadline konfirmasi memakai sequence auto-release
  fase-2. Dua pihak yang sepakat selalu bisa bergerak kapan pun —
  itu arti 2-dari-3. Deadline adalah default ekonomi.
- **Sponsoring cadangan bukan jaminan.** Arbiter mensponsori reserve
  akun escrow (CAP-33) dan cadangan itu kembali saat escrow ditutup;
  sponsoring tidak bisa disita sebagai hukuman dan tidak menghentikan
  kolusi.

## Tanda tangan dan link

- App statis menolak mekanis (guard) XDR di luar pola Titip: pembayaran
  ke alamat asing, asset issuer tak terpin, signer asing atau
  preauth/hashX/signed-payload, setOptions di akun sendiri,
  bumpSequence, clawback, panggilan Soroban, fee-bump wrapper, dan
  fee jaringan jauh di atas pola. Inspect menampilkan semua field
  operasi dengan asset sebagai kode:issuer.
- **Link signing adalah klaim pengirimnya.** Order di dalam link
  (`#sign=…`) bisa dikarang siapa pun; app memvalidasi bentuknya,
  mencocokkan peran penanda tangan dengan wallet yang terhubung, dan
  mencocokkan escrow ke state on-chain, tapi hanya penanda tangan
  yang tahu apakah orderId/harga/para pihak itu order yang benar-benar
  disepakati di chat. Jangan tanda tangan order yang tidak dikenali.
- **Supply chain halaman statis:** app memuat Stellar SDK dari CDN
  esm.sh dan di-host di GitHub Pages. Kompromi CDN/akun hosting =
  kompromi halaman tanda tangan. Sebelum mainnet: self-host SDK
  terpin dengan integritas terverifikasi dan proses rilis yang
  ditandatangani. Untuk pilot testnet ini risiko diterima dan dicatat,
  bukan disembunyikan.
- Binding identitas (`src/identity.js`) membuktikan pemilik kunci
  mengklaim handle chat tertentu untuk order tertentu, dan root-nya
  terikat di terms hash on-chain. Ia **tidak** membuktikan handle itu
  milik orang yang buyer kira — cek lewat kanal asli yang sudah lama
  dikenal, bukan akun mirip nama, bukan link dari seller. Ini bukan KYC.

## Verifikasi sebelum funding

Flow atomik yang didukung adalah `openOrder` / panel fund app:
escrow lahir kosong → buyer+arbiter menandatangani dua default →
buyer memverifikasi (signer/threshold on-chain, terms hash, trustline
persis asset terpin dengan saldo nol, belum ada bukti kirim, dan kedua
default sebagai template persis close-out dengan tanda tangan yang
diverifikasi kriptografis, bukan hint) → baru buyer mendanai harga.
Kalau arbiter menolak menandatangani default, buyer belum mengeluarkan
harga. Flow lama `createEscrow` mendanai harga dalam transaksi yang
sama sebelum default ada; jangan pakai flow itu untuk order yang
arbiternya belum terbukti mau menandatangani default.

Sisa risiko verifikasi: race antara verifikasi dan funding oleh dua
pihak yang berkolusi tidak bisa ditutup oleh pemeriksa mana pun
(kolusi dua pihak memang menang); Horizon yang berbohong bisa
menyesatkan tampilan state (bandingkan explorer/ledger bila ragu);
fee surge bisa membuat default gagal submit sampai keeper membungkus
fee-bump dengan fee sendiri (dibatasi 10.000 stroop/operasi).

## Server demo lokal

`server.js` (`npm run ui`) adalah demo testnet yang membuat kunci tiga
pihak sesaat di memori server lokal supaya alur bisa diklik. Ia bind
127.0.0.1, menolak POST lintas origin dan body besar, tapi polanya
**tidak boleh** dipakai untuk dana nyata: siapa pun yang mengendalikan
proses itu mengendalikan kunci demo.

## Review keamanan terakhir

Review internal (bukan audit eksternal) menemukan dan memperbaiki,
dengan test regresi offline di `test/security.test.js`: verifikasi
default yang hanya memeriksa hint tanda tangan dan tujuan pembayaran
(meloloskan tanda tangan arbiter palsu dan operasi ekstra bersumber
buyer di dalam default), terms hash yang tidak mengikat issuer asset,
decode XDR yang menyembunyikan field berbahaya (bumpSequence, issuer
path payment, flags setOptions, signer hashX, fee-bump), injeksi
field lewat orderId, keeper yang mau men-submit XDR tanpa deadline,
dan server demo yang terikat semua interface tanpa batas body/CSRF.
App statis mendapat guard anti-blind-sign dan fund-check yang sama
ketatnya dengan library. Temuan yang belum ditutup dicatat di atas
(supply chain CDN, kolusi, issuer freeze, liveness keeper).

## Melaporkan celah

Buka issue di repo ini untuk celah testnet/desain. Jangan kirim secret
key, seed phrase, atau dana nyata sebagai bukti — XDR testnet dan
langkah reproduksi cukup. Tidak ada program bounty berbayar saat ini;
jangan mengarang klaim sebaliknya.
