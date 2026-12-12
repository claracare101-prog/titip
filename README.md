# Titip — rekber escrow with no single custodian, on Stellar (testnet)

**Live app (English):** https://claracare101-prog.github.io/titip-app/ ·
**Watch the demo:** https://claracare101-prog.github.io/titip-app/demo.html
(84-second walkthrough + three-wallet run, streamable in the browser)

![Titip order flow](docs/flow.gif)

| | |
|---|---|
| ![Escrow for strangers](docs/screenshot-1.png) | ![Two defaults signed before the seller moves](docs/screenshot-2.png) |

**English summary.** Across Indonesia and Southeast Asia, strangers
buying and selling online — second-hand phones, game accounts, design
work, pre-orders — route payment through a human middleman ("rekber"):
buyer pays the middleman, seller ships, middleman forwards the money.
It works because the need is real, but the middleman can be slow,
takes a fee, and occasionally runs off with both sides' money.

Titip moves that exact pattern onto Stellar with no single custodian: the
buyer locks funds in a per-order escrow account that is **2-of-3
multisig** (buyer, seller, arbiter; master key weight 0), shipping
proof is anchored as a SHA-256 hash on-chain, and release or refund
needs any two of the three signatures. Prices settle in testnet Circle USDC — asset `USDC`, issuer
`GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` (the mainnet Circle issuer
`GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` is a different asset and is not used or tested
by this build; testnet USDC has no monetary value) — with the escrow
trustline created before funding, the
arbiter's 1% fee is split automatically on release. Both defaults are
signed by buyer+arbiter at lock time, before the seller moves: phase 1
(sequence S+1, ship deadline) refunds the buyer if the seller never
ships; the shipment proof consumes that same sequence, voiding phase 1,
and phase 2 (sequence S+2, confirmation deadline) releases to the
seller if the buyer then goes silent — neither default executes
itself: after its deadline someone must submit the pre-signed
transaction (anyone may, no new signature needed, within its
validity window) — silence pays the seller, as in
normal escrow, and a buyer who objects must dispute before that
deadline. Deadlines are economic defaults, not absolute enforcement:
any two of the three can always move funds (that is what 2-of-3
means), so collusion between seller and a fake arbiter the seller
supplied is not solved by multisig alone — the buyer must choose the
arbiter, ideally from a known community admin, never accept the
seller's. Anyone can submit either refund after its
deadline; the network rejects it before. That "someone must submit"
gap is closed by a keeper (`scripts/keeper.mjs`): it holds only the
pre-signed XDR queue — no party keys — polls Horizon, submits each
default after its deadline (optionally fee-bumping with its own key),
and records the hash, or marks the default void when the other path
already consumed its sequence / closed the escrow. Party identity is
bound the same way: seller and arbiter sign a canonical message
(order, role, channel, handle, Stellar key; SEP-53 digest), and the
hash of those bindings (`identityRoot`) is folded into the on-chain
terms hash and stored as `titip:ident`, so swapping the arbiter or
their handle after funding is detectable before the buyer pays. Rekber is not a new behaviour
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
early and accepted after. Honest limits: testnet only, not audited and not mainnet-ready,
dispute judgement stays human off-chain, demo UI holds ephemeral
keys locally, and Circle as USDC issuer retains asset-level controls
(see Batas jujur).
CI: `npm run ci` runs the offline unit tests + syntax checks (verified
passing). GitHub CodeQL default setup is enabled on this repo, so pushes
get a real Actions run without any workflow file in the repo. The full
test workflow is ready at `docs/ci-workflow.yml`; it moves to
`.github/workflows/ci.yml` once the pushing token carries the `workflow`
scope — GitHub rejects workflow pushes without it (verified 12 Dec 2026:
remote rejected the push for exactly that reason), which is the only
reason it is not live yet.

Indonesian details below.

---

Di Indonesia dan Asia Tenggara, jual-beli online antar orang asing —
HP second, akun game, jasa desain, barang pre-order — biasanya lewat
**rekber** (rekening bersama): buyer transfer ke perantara, seller
kirim barang, perantara meneruskan uangnya. Sistem ini jalan karena
kebutuhan nyatanya ada, tapi perantaranya manusia: lambat, ambil fee,
dan sesekali perantaranya sendiri yang kabur membawa uang dua pihak.

Titip memindahkan pola rekber yang sama ke Stellar, tanpa custodian
tunggal:

- Buyer mengunci dana di akun escrow khusus per transaksi.
- Akun itu **2-dari-3 multisig**: buyer, seller, arbiter. Kunci master
  akun escrow dimatikan (weight 0), jadi tidak ada satu pihak pun —
  termasuk arbiter — yang bisa menggerakkan dana sendirian.
- Bukti kirim/terima (resi, foto serah terima, file hasil kerja)
  di-anchor sebagai hash SHA-256 di akun escrow. Isi bukti tetap di
  luar rantai; hash on-chain membuktikan sidik jari itu tercatat pada
  waktu ledger tersebut — bukan membuktikan barang benar-benar
  dikirim. Penilaian kebenaran bukti tetap tugas arbiter.
- Harga dalam **USDC Circle testnet** (asset `USDC`, issuer
  `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`; USDC testnet tidak bernilai uang
  nyata): trustline escrow dibuat sebelum pendanaan harga.
- Barang diterima: dana rilis ke seller dengan 2 tanda tangan, **fee
  arbiter 1% terpotong otomatis** di transaksi yang sama.
- **Dua fase deadline, dua-duanya pre-signed saat kunci dana.**
  Buyer+arbiter menandatangani kedua default sekaligus sebelum seller
  bergerak, jadi syarat order terkunci di muka (hash syarat lengkap —
  harga, fee, dua deadline, deskripsi — juga on-chain). Fase kirim
  (sequence escrow S+1, timebounds Stellar): seller tidak kirim sampai
  deadline, siapa pun bisa submit refund itu, sebelum deadline
  jaringan menolaknya. Begitu seller kirim, hash bukti di-anchor
  *lewat akun escrow* (seller+arbiter) memakai sequence yang sama —
  refund fase-1 otomatis hangus. Fase konfirmasi (sequence S+2):
  rilis ke seller; buyer diam sesudah barang dikirim = seller dibayar
  begitu default fase-2 di-submit sesudah deadline, seperti escrow
  normal. Kedua default tidak mengeksekusi dirinya sendiri — sesudah
  deadline seseorang harus men-submit transaksi pre-signed itu
  (siapa pun boleh, tanpa tanda tangan baru, selagi dalam jendela
  validitasnya). Buyer keberatan harus sengketa
  sebelum deadline konfirmasi (tx sengketa memakai sequence yang sama
  dan menghanguskan auto-release; pembagian parsial tersedia lewat
  `disputeSplit`). Hash bukti terikat order+escrow.
- Akun escrow ditutup sekalian, cadangan minimumnya ikut tersapu —
  tidak ada XLM nyangkut.
- **Keeper submitter** (`src/keeper.js` + `scripts/keeper.mjs`):
  default pre-signed tidak jalan sendiri, jadi keeper memegang antrean
  JSON `{label, xdr, submitAfterUnix}`, poll Horizon, dan men-submit
  tiap default sesudah deadline-nya. Keeper tidak memegang kunci
  peserta dan tidak bisa mengubah isi transaksi; siapa pun bisa
  menjalankannya atas antrean yang sama. `tx_too_early` ditunggu,
  default yang hangus karena jalur lain menang (`tx_bad_seq`, atau
  `tx_no_source_account` kalau escrow sudah ter-merge) ditandai
  `void` dan tidak di-retry, lewat jendela validitas ditandai
  `expired`, sukses dicatat hash-nya ke file antrean. Ada
  `--dry-run` dan `--once` (cron). Fee dasar dipotong dari escrow;
  dengan `TITIP_KEEPER_SECRET` keeper membungkus fee-bump dan membayar
  fee jaringan sendiri. Insentifnya para pihak sendiri — buyer
  menunggu refund, seller menunggu rilis, arbiter dapat fee 1% hanya
  kalau fase-2 jalan — tidak ada hadiah protokol untuk keeper pihak
  ketiga di desain ini.
- **Binding identitas** (`src/identity.js`): seller dan arbiter
  menandatangani pesan kanonis berisi orderId, peran, kanal
  (Telegram/WhatsApp/forum), handle, dan public key mereka (digest
  SEP-53, bisa dibuat dari wallet yang mendukung signMessage).
  `identityRoot` dari binding itu masuk preimage terms hash dan data
  entry `titip:ident` on-chain; buyer memverifikasi tanda tangan +
  kesesuaian public key dengan signer escrow sebelum mendanai, jadi
  arbiter palsu yang mengaku handle admin komunitas ketahuan sebelum
  uang masuk. Binding membuktikan pemilik kunci mengklaim handle itu
  untuk order ini — bukan KYC, dan handle tetap harus dicek lewat
  kanal aslinya.

Tidak ada smart contract yang perlu di-deploy. Di app tiga pihak
tidak ada server yang memegang kunci peserta (tiap pihak sign dari
Freighter sendiri); UI demo lokal berbeda — server demo memegang
kunci sesaat, lihat Batas jujur. Semua operasi native Stellar
(`createAccount`, `setOptions`, `manageData`, `payment`,
`accountMerge`); fee jaringan yang teramati di testnet kecil, tapi
fee mainnet berubah mengikuti kondisi jaringan dan tidak dijamin
sepersekian sen.

## Untuk siapa

Seller dan buyer di forum/Telegram/WhatsApp yang sekarang pakai rekber
manual, dan rekber yang mau menawarkan escrow yang tidak bisa mereka
bawa kabur sendirian — itu justru nilai jualnya ke pengguna (kolusi
dua pihak tetap bisa menggerakkan dana; lihat Batas jujur). Rekber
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
  lalu refund fase-2 desain lama sesudah deadline-konfirmasi:
  https://stellar.expert/explorer/testnet/tx/61f598b551fa217b4acc4e64273ed484b13b5f342493b0aaad666ac3c0474cbf
- Default pre-signed sejak kunci dana (uji 12 Des malam): bukti
  kirim menghanguskan refund fase-1; desain final membalik fase-2
  jadi auto-release ke seller (buyer diam = seller dibayar): bukti
  https://stellar.expert/explorer/testnet/tx/d5295cfb82d4a0a6d8eeb371989e3dea0b0ac30743e7fbd2094163c05f655be9
  auto-release sesudah deadline konfirmasi, seller 19,8 + fee 0,2:
  https://stellar.expert/explorer/testnet/tx/5a8819631a2ce658910096d20059b19bd8b101d502649727ee08c4e134862850

## Sponsored reserves + flow atomik + app tiga pihak

Cadangan escrow tidak lagi dikunci buyer: arbiter mensponsori
cadangan akun escrow (CAP-33), buyer membayar harga plus fee
jaringan kecil —
terbukti buyer lockup 0,00013 XLM (fee jaringan) vs 5,01 XLM,
arbiter sponsoring 9 subentry selama order dan 0 sesudah tutup:
https://stellar.expert/explorer/testnet/tx/0c076a9315f25662d138c71372977a6938c65c138ccddf79bdc0ea99ee4606b5
rilis 19,8/0,2 USDC:
https://stellar.expert/explorer/testnet/tx/ad43496a5804b7b3982675be5773f02b445586bd8339b6228b66f725ee541034

Flow atomik (`openOrder` di `src/sponsored.js`, satu core dengan
`src/titip.js`): escrow dibuat kosong -> dua default pre-signed
buyer+arbiter dibangun dan diverifikasi (2 tanda tangan, sequence
berurutan, jendela + tujuan benar) -> baru buyer mendanai harga.
Arbiter menolak sign default = buyer belum keluar uang. Terbukti
end-to-end 12 Des: buat escrow kosong
https://stellar.expert/explorer/testnet/tx/43a0bb0cb29f944eb3ef7b871743fef3ecbf2777652d1d3ec8297c922a0f97ff
funding sesudah default lengkap
https://stellar.expert/explorer/testnet/tx/f3ad7cae4f41c0efe6f0063cd7d1967234bd0d1954d83588ad4284c20df4faae
bukti kirim
https://stellar.expert/explorer/testnet/tx/c5e1ede098c0838295b55ebe834bd68ecd4d9f3d83dfe921cc29399ccc74e36b
auto-release fase-2, seller 19,8 / arbiter 0,2, sponsoring 9->0:
https://stellar.expert/explorer/testnet/tx/2504e9cfc2787994a0296fabe4d034e99d3675fc5f94c9696416e68bc77acb6a
Uji: `npm run test:sponsored`.

Keeper + binding identitas terbukti testnet 12 Des malam
(`node test/keeper-live.test.js`, ~1 menit): escrow 2 XLM dengan
`titip:ident` on-chain
https://stellar.expert/explorer/testnet/tx/57373ee3bc87adcb700efbf708314c646ab774f9ef0cc23d6b289c525f74be60
seller tidak kirim, lalu keeper sebagai proses CLI terpisah — hanya
memegang antrean XDR dan kunci fee-bump-nya sendiri, tanpa kunci
peserta — men-submit refund fase-1 sesudah deadline kirim:
https://stellar.expert/explorer/testnet/tx/681b521423dc41ac36511a72963960bc3600f842884a180f07f6ccbe979ed2c2
dan menandai fase-2 `void` (`tx_no_source_account`, escrow sudah
tertutup refund) tanpa retry. Jalur sebaliknya juga terbukti di uji
atomik tersponsori yang sama malamnya: bukti kirim menghanguskan
fase-1 (`tx_bad_seq` -> `void`), keeper men-submit auto-release
fase-2 sesudah deadline konfirmasi, seller 19,8 / arbiter 0,2 USDC:
https://stellar.expert/explorer/testnet/tx/3995405204790986e8cdaea978f2344cd0b5ae5479adc9d9ab48bbe3d85dfca7 Uji offline keeper+identitas masuk
`npm run ci`.

App tiga pihak live (halaman statis tanpa server Titip, tiap pihak
sign Freighter sendiri, link sign per pihak berisi XDR+peran, decode
menampilkan threshold + peringatan signer asing/preauth):
https://claracare101-prog.github.io/titip-app/ — sumber di `app/`.
Video demo Inggris 84 detik: `demo-en.mp4`. Pilot: `PILOT.md`
(runbook 15 menit + log traction) dan `TRACTION.md` (jujur: belum
ada pengguna eksternal, kit outreach siap, belum ada pesan terkirim).

## Struktur

- `src/keeper.js` + `scripts/keeper.mjs` — keeper submitter default
  pre-signed (antrean XDR, dry-run, fee-bump opsional).
- `src/identity.js` — binding handle↔public key per order (SEP-53),
  `identityRoot` masuk terms hash + `titip:ident`.
- `src/sponsored.js` — sponsored reserves CAP-33 + `openOrder` atomik.
- `src/titip.js` — library: `createEscrow` (XLM/USDC + deadline),
  `buildTwoPhaseDefaults` (refund + auto-release pre-signed saat kunci), `disputeSplit`,
  `confirmShipment`, `release` (fee arbiter), `refund`, `addTrustline`,
  `decodeXdr` (periksa isi transaksi sebelum tanda tangan).
- `public/sign.html` (`/sign`) — tanda tangan wallet asli via
  Freighter: hubungkan, cek alamat+jaringan, decode XDR, baru sign.
- `demo.js` — demo CLI satu perintah. `server.js` + `public/` — UI
  order klik. `test/` — uji testnet sungguhan.

## Batas jujur

- Ini testnet, belum diaudit, dan **bukan mainnet-ready**. Asset
  pilot: `USDC` testnet, issuer Circle
  `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` — tidak bernilai uang nyata.
  USDC mainnet adalah asset berbeda: `USDC`, issuer Circle
  `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`. Konstanta issuer mainnet ada di
  kode tapi tidak ada order/tx mainnet yang pernah dijalankan build
  ini, dan mainnet bukan sekadar ganti issuer: perlu audit keamanan,
  ramp IDR↔USDC, penanganan fee/kongesti mainnet, dan kejelasan
  lisensi/penyelenggara lokal — incumbent rekber menang di
  QRIS/VA/e-wallet hari ini.
- "Tanpa custodian tunggal" berlaku antar buyer/seller/arbiter, bukan
  terhadap issuer asset: USDC adalah asset terbitan Circle dengan
  kontrol level-asset (flag `auth_revocable` pada issuer mainnet
  memungkinkan Circle membekukan trustline). Dana di escrow tetap
  tunduk pada kontrol issuer itu.
- Keputusan sengketa (siapa yang benar) tetap manusiawi di luar
  rantai; Titip hanya memastikan dana tidak bisa bergerak sepihak
  dan bukti punya timestamp. Arbiter tetap perlu dipercaya soal
  penilaian, tidak lagi soal memegang uang. Kolusi dua pihak —
  seller + arbiter palsu pilihannya sendiri — TIDAK diselesaikan
  multisig: buyer wajib memilih arbiter sendiri (admin komunitas
  yang dikenal), jangan terima arbiter dari seller. Deadline adalah
  default ekonomi, bukan penegakan mutlak: dua dari tiga pihak
  selalu bisa bergerak kapan pun.
- UI demo memegang kunci sesaat di server lokal supaya alurnya bisa
  diklik — jangan pakai pola itu untuk dana nyata. Di app tiga pihak
  dan halaman `/sign`, tiap pihak tanda tangan dari wallet sendiri
  (Freighter + decode XDR sebelum sign) dan tidak ada server Titip
  yang menerima kunci peserta; halaman statisnya sendiri tetap harus
  dipercaya/diperiksa seperti web app mana pun.
- Keeper tidak menciptakan insentif baru: kalau semua pihak offline
  dan tidak ada yang menjalankan keeper, default tetap menunggu
  sampai ada yang men-submit (jendela validitasnya 30 hari sesudah
  deadline). Binding identitas juga bukan verifikasi orang: ia
  mengikat klaim handle ke kunci untuk satu order, tapi akun handle
  palsu yang mirip nama tetap harus dikenali lewat kanal aslinya.
- Cadangan minimum escrow disponsori arbiter (CAP-33, di atas);
  jalur v1 tanpa sponsor tetap ada untuk arbiter tanpa XLM, di sana
  buyer mengunci 5,01 XLM dan kembali utuh saat penutupan.
