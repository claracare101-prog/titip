# Titip — rekber tanpa custodian di Stellar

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
  https://stellar.expert/explorer/testnet/tx/ba1687d87889b8a4cbb18ec6757f018cdef4330807ba1d98fb8b4e2420eb947f
- Hash bukti resi ter-anchor:
  https://stellar.expert/explorer/testnet/tx/405eab60253a07ab1060a5823eb4f827abd6f02cf4dc3fb9e751623cabfc2b3b
- Rilis ke seller + akun escrow ditutup:
  https://stellar.expert/explorer/testnet/tx/fe79b39c0fd09bedd3cf2dc9144802a18d3440a6f2cff07ecc666e201abc0cfe
  (saldo seller naik 24,99991 XLM dari 25 yang dikunci; selisihnya fee)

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
