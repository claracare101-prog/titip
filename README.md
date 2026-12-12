# Titip — custodian-free escrow (rekber) on Stellar

**English summary.** Across Indonesia and Southeast Asia, strangers
buying and selling online — second-hand phones, game accounts, design
work, pre-orders — route payment through a human middleman ("rekber"):
buyer pays the middleman, seller ships, middleman forwards the money.
It works because the need is real, but the middleman can be slow,
takes a fee, and occasionally runs off with both sides' money.

Titip moves that exact pattern onto Stellar with no custodian: the
buyer locks funds in a per-order escrow account that is **2-of-3
multisig** (buyer, seller, arbiter; master key weight 0), shipping
proof is anchored as a SHA-256 hash on-chain, and release or refund
needs any two of the three signatures. Prices settle in Circle USDC
(trustline in the same transaction that locks the escrow), the
arbiter's 1% fee is split automatically on release. Both refunds are
signed by buyer+arbiter at lock time, before the seller moves: phase 1
(sequence S+1, ship deadline) returns the money if the seller never
ships; the shipment proof consumes that same sequence, voiding phase 1,
and phase 2 (sequence S+2, confirmation deadline) returns the money if
the buyer then goes silent — nobody has to come back online for the
money to come home. Anyone can submit either refund after its
deadline; the network rejects it before. Rekber is not a new behaviour
to teach: it has run since ~2006 on Kaskus forums, automated providers
already charge ~1%, and the documented failure mode is the holder
running off or being fake — see MARKET.md for sourced market and
competitor detail (Escrow.com 2.6% min $50; Trustless Work is a Soroban
escrow-as-a-service at 0.3% protocol fee, built for platforms, not for
the community admin who already arbitrates these deals). No contract to deploy, no
server holding keys, native Stellar operations only. Run it:
`npm install && npm run demo` (fresh testnet accounts, verifiable tx
hashes) or `npm run ui` for the clickable order page at
localhost:4173. `npm test` proves a lone signer cannot move funds,
the USDC + fee split is exact, and the deadline refund is rejected
early and accepted after. Honest limits: testnet, dispute judgement
stays human off-chain, demo UI holds ephemeral keys locally.
Indonesian details below.

---

Di Indonesia dan Asia Tenggara, jual-beli online antar orang asing —
HP second, akun game, jasa desain, barang pre-order — biasanya lewat
**rekber** (rekening bersama): buyer transfer ke perantara, seller
kirim barang, perantara meneruskan uangnya. Sistem ini jalan karena
kebutuhan nyatanya ada, tapi perantaranya manusia: lambat, ambil fee,
dan sesekali perantaranya sendiri yang kabur membawa uang dua pihak.

Titip memindahkan pola rekber yang sama ke Stellar, tanpa custodian:

- Buyer mengunci dana di akun escrow khusus per transaksi.
- Akun itu **2-dari-3 multisig**: buyer, seller, arbiter. Kunci master
  akun escrow dimatikan (weight 0), jadi tidak ada satu pihak pun —
  termasuk arbiter — yang bisa menggerakkan dana sendirian.
- Bukti kirim/terima (resi, foto serah terima, file hasil kerja)
  di-anchor sebagai hash SHA-256 di akun escrow. Isi bukti tetap di
  luar rantai; sidik jarinya on-chain dan bertimestamp, cukup untuk
  membuktikan urutan kejadian kalau sengketa.
- Harga dalam **USDC Circle**: trustline escrow dibuat di transaksi
  yang sama dengan penguncian dana, jadi tidak ada escrow setengah jadi.
- Barang diterima: dana rilis ke seller dengan 2 tanda tangan, **fee
  arbiter 1% terpotong otomatis** di transaksi yang sama.
- **Dua fase deadline, dua-duanya pre-signed saat kunci dana.**
  Buyer+arbiter menandatangani kedua refund sekaligus sebelum seller
  bergerak, jadi syarat order terkunci di muka. Fase kirim (sequence
  escrow S+1, timebounds Stellar): seller tidak kirim sampai deadline,
  siapa pun bisa submit refund itu, sebelum deadline jaringan
  menolaknya. Begitu seller kirim, hash bukti di-anchor *lewat akun
  escrow* (seller+arbiter) memakai sequence yang sama — refund fase-1
  otomatis hangus, buyer tidak bisa refund barang yang sudah dikirim.
  Fase konfirmasi (sequence S+2): buyer diam saja sampai deadline
  konfirmasi, uang tetap kembali tanpa buyer perlu online atau tanda
  tangan lagi; arbiter yang sudah memverifikasi resi bisa rilis
  bersama seller sebelum deadline itu. Hash bukti terikat
  order+escrow, tidak bisa dipakai ulang.
- Akun escrow ditutup sekalian, cadangan minimumnya ikut tersapu —
  tidak ada XLM nyangkut.

Tidak ada smart contract yang perlu di-deploy, tidak ada server yang
memegang kunci siapa pun. Semua operasi native Stellar
(`createAccount`, `setOptions`, `manageData`, `payment`,
`accountMerge`), fee-nya sepersekian sen.

## Untuk siapa

Seller dan buyer di forum/Telegram/WhatsApp yang sekarang pakai rekber
manual, dan rekber yang mau menawarkan escrow yang tidak bisa mereka
bawa kabur sendiri — itu justru nilai jualnya ke pengguna. Rekber
bukan perilaku baru: lahir ~2006 di FJB Kaskus, provider otomatis
sekarang mematok fee ~1% (Rekber.com, RekberPay, Escrow Indonesia),
dan risiko terdokumentasinya adalah perantara kabur atau rekber palsu.
Fee arbiter Titip 1% mengikuti harga pasar itu, bukan harga baru.
Bukti pasar + perbandingan kompetitor (Escrow.com, Trustless Work,
Zenland) ada di [MARKET.md](MARKET.md), tiap klaim ber-URL; tidak ada
angka volume rekber terpublikasi, jadi kami tidak mengarang TAM.

## Cara run

Butuh Node 20+. Tidak perlu kunci, `.env`, atau akun apa pun —
demo membuat tiga akun testnet baru dan mendanainya dari friendbot.

```bash
npm install
npm run demo   # CLI: satu order USDC penuh, tx hash tiap langkah
npm run ui     # halaman order klik: http://localhost:4173
npm test       # uji curi-sendiri, refund, USDC+fee, deadline
```

Demo: buyer tukar XLM testnet jadi 20 USDC Circle di DEX Stellar →
kunci ke escrow 2-dari-3 + refund deadline pre-signed → seller anchor
hash resi → rilis 19,8 USDC ke seller, 0,2 USDC fee arbiter.

## Bukti jalan di testnet

Run 12 Des 2026, semua bisa diverifikasi publik:

- Buyer tukar XLM → 20 USDC Circle (DEX Stellar):
  https://stellar.expert/explorer/testnet/tx/be0f6c7e18db637e306beee5a307ef6ede5b11dda920cbe9b2a28b757ee50f8a
- Escrow USDC dibuat + dikunci 2-dari-3 + deadline:
  https://stellar.expert/explorer/testnet/tx/27c167527ef21186499e8c8ba59e153195f875bd2e8ababf910611c4b9b54e58
- Hash bukti resi ter-anchor:
  https://stellar.expert/explorer/testnet/tx/726ba5c9436b53c703a5ff3f917ae4af5647029ea3729cd55b607243a60c282a
- Rilis 19,8 USDC ke seller + fee 0,2 USDC arbiter + escrow ditutup:
  https://stellar.expert/explorer/testnet/tx/69d9d8dbfa1099a495905638a8486b3f0f9516cd3adba84a1a94b2883046abeb
- Refund deadline pre-signed jalan sesudah deadline (uji):
  https://stellar.expert/explorer/testnet/tx/065c7c978d80fce6624d909b5680f31f7440b815ec4755367badf4468a2afecd
- Bukti kirim lewat escrow membatalkan refund fase-1 (uji dua fase):
  https://stellar.expert/explorer/testnet/tx/4118b92d98403618f3cab18ee02c15aa15a8abb878625fdf4b93a743c4a13edc
  lalu refund fase-2 sesudah deadline-konfirmasi:
  https://stellar.expert/explorer/testnet/tx/61f598b551fa217b4acc4e64273ed484b13b5f342493b0aaad666ac3c0474cbf
- Dua refund pre-signed sejak kunci dana (uji 12 Des malam): bukti
  kirim https://stellar.expert/explorer/testnet/tx/2d39dcdcfaf5bd4c12e5b9af9cc7571bab8fbf26c6c55e51d3f5eb79ff7c78e2
  menghanguskan refund fase-1, refund fase-2 jalan sesudah deadline
  konfirmasi tanpa tanda tangan buyer baru:
  https://stellar.expert/explorer/testnet/tx/b249cb62f91af6feaeb99b8efebbc8981cfc197c71d244aede35562a38078554

## Struktur

- `src/titip.js` — library: `createEscrow` (XLM/USDC + deadline),
  `buildTwoPhaseRefunds` (dua refund pre-signed saat kunci),
  `confirmShipment`, `release` (fee arbiter), `refund`, `addTrustline`,
  `decodeXdr` (periksa isi transaksi sebelum tanda tangan).
- `public/sign.html` (`/sign`) — tanda tangan wallet asli via
  Freighter: hubungkan, cek alamat+jaringan, decode XDR, baru sign.
- `demo.js` — demo CLI satu perintah. `server.js` + `public/` — UI
  order klik. `test/` — uji testnet sungguhan.

## Batas jujur

- Ini testnet. USDC-nya USDC Circle testnet asli (issuer
  GBBD47IF…FLA5). Mekanisme yang sama jalan di mainnet (issuer
  GA5ZSEJY…KZVN), tapi mainnet bukan sekadar ganti issuer: perlu
  audit, ramp IDR↔USDC, dan kejelasan lisensi/penyelenggara lokal —
  incumbent rekber menang di QRIS/VA/e-wallet hari ini.
- Keputusan sengketa (siapa yang benar) tetap manusiawi di luar
  rantai; Titip hanya memastikan dana tidak bisa bergerak sepihak
  dan bukti punya timestamp. Arbiter tetap perlu dipercaya soal
  penilaian, tidak lagi soal memegang uang.
- UI demo memegang kunci sesaat di server lokal supaya alurnya bisa
  diklik; produk aslinya tiap pihak tanda tangan dari wallet sendiri
  lewat halaman `/sign` (Freighter + decode XDR sebelum sign), server
  tidak memegang kunci.
- Cadangan minimum akun escrow (5,0 XLM untuk USDC+deadline+2 slot
  bukti: 10 subentry × 0,5 XLM) harus ikut dikunci buyer dan kembali
  utuh saat penutupan. Di mainnet ini biaya modal sementara yang
  nyata, bukan fee yang hilang.
