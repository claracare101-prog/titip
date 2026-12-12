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
needs any two of the three signatures. No contract to deploy, no
server holding keys, native Stellar operations only. Run it:
`npm install && npm run demo` (creates and funds fresh testnet
accounts, prints verifiable tx hashes). `npm test` proves a lone
signer cannot move funds and the refund path works. Honest limits:
testnet XLM for now (USDC = trustline, not yet done), dispute
judgement stays human off-chain, no UI yet. Indonesian details below.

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
- Barang diterima: dana rilis ke seller dengan 2 tanda tangan.
  Seller tidak kirim: dana refund ke buyer dengan 2 tanda tangan.
  Akun escrow ditutup sekalian, cadangan minimumnya ikut tersapu —
  tidak ada XLM nyangkut.

Tidak ada smart contract yang perlu di-deploy, tidak ada server yang
memegang kunci siapa pun. Semua operasi native Stellar
(`createAccount`, `setOptions`, `manageData`, `payment`,
`accountMerge`), fee-nya sepersekian sen.

## Untuk siapa

Seller dan buyer di forum/Telegram/WhatsApp yang sekarang pakai rekber
manual, dan rekber yang mau menawarkan escrow yang tidak bisa mereka
bawa kabur sendiri — itu justru nilai jualnya ke pengguna.

## Cara run

Butuh Node 20+. Tidak perlu kunci, `.env`, atau akun apa pun —
demo membuat tiga akun testnet baru dan mendanainya dari friendbot.

```bash
npm install
npm run demo
```

Demo menjalankan satu transaksi penuh: buyer kunci 25 XLM → seller
anchor hash resi → buyer terima barang → dana rilis ke seller,
lalu mencetak tx hash tiap langkah.

## Bukti jalan di testnet

Run 12 Des 2026, semua bisa diverifikasi publik:

- Escrow dibuat + dikunci 2-dari-3:
  https://stellar.expert/explorer/testnet/tx/b94ac04cb664f94ce77fa6acd9a9077504b9ffcceaf0e736f320f994c2fe5094
- Hash bukti resi ter-anchor:
  https://stellar.expert/explorer/testnet/tx/4c242716ef9a8fc68df8e9822f0f7d29e3ca9a5aa0f03d6c882a741edce53655
- Rilis ke seller + akun escrow ditutup:
  https://stellar.expert/explorer/testnet/tx/fab9926e8baf6a89c2fcac808cca8232923e80859941e68288d8ba495dc35bed
  (seller menerima tepat 25 XLM harga barang; cadangan akun kembali ke buyer)

## Struktur

- `src/titip.js` — library: `createEscrow`, `anchorProof`,
  `release`, `refund`.
- `demo.js` — demo end-to-end satu perintah di atas.

## Batas jujur

- Ini testnet dengan XLM native. USDC tinggal tambah trustline di
  akun escrow dan ganti asset di `payment` — belum dikerjakan.
- Keputusan sengketa (siapa yang benar) tetap manusiawi di luar
  rantai; Titip hanya memastikan dana tidak bisa bergerak sepihak
  dan bukti punya timestamp. Arbiter tetap perlu dipercaya soal
  penilaian, tidak lagi soal memegang uang.
- Belum ada UI. Library + demo CLI dulu, karena yang dinilai di sini
  mekanismenya jalan atau tidak.
- Cadangan minimum akun escrow (~3,5 XLM selama transaksi berjalan)
  harus ikut dikunci buyer dan kembali saat penutupan. Di mainnet
  ini biaya modal sementara yang nyata, bukan fee yang hilang.
