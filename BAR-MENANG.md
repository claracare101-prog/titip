# BAR MENANG — Stellar Hacks: Full Orbit

Ditulis 12 Des 2026 sebelum build.

## Hadiah (kurva payout resmi, bukan total pool)
Pool $10.000 dibayar XLM, top 10: J1 $3.000, J2 $2.000, J3 $1.250, J4 $1.000,
J5 $750, J6–J10 $400. Target: J1 $3.000. Fee $0. Indonesia eligible
(worldwide, 18+). Submit buka 14 Des 2026, deadline 29 Des 20:00 UTC =
30 Des 03:00 WIB. Platform DoraHacks, akun Clara.

## Kriteria juri resmi (100 poin)
- Working product 30 — build, run, sesuai README. Yang tidak bisa
  dikonfirmasi juri = tidak dikerjakan. Tie-break di skor ini.
- Innovation 25 — baru untuk Stellar / twist nyata dari ide dikenal.
- Market fit 25 — untuk siapa, bakal dipakai beneran atau tidak.
- Code quality 20 — developer lain percaya dan mau bangun di atasnya.
Syarat: repo open-source publik + README jelas, jalan di Stellar
(testnet boleh) + contract ID / tx hash buat verifikasi, instruksi run
satu perintah. Video demo opsional.

## Pembanding / bar
Hackathon Stellar tahunan, tema bebas ("Full Orbit" mixtape 2026:
ZK, smart-account delegation, agent payments x402, stablecoin baru,
cross-chain, confidential tokens, oracle). Entri generik yang bakal
banjir: wallet clone, DEX/swap UI, NFT mint, chatbot agent tanpa
pembayaran nyata, dashboard harga. Semua itu kalah di innovation +
market fit karena tidak ada pengguna spesifik.

## Konsep juara: TITIP — escrow titip-bayar untuk jual-beli online SEA
Masalah nyata: freelancer & seller online Indonesia/SEA sering kena
"transfer dulu baru kabur" dua arah. Rekber (rekening bersama) manual
di forum/Telegram itu pasar yang sudah terbukti, tapi lambat, mahal,
dan rekber-nya sendiri bisa kabur.

Titip memindahkan rekber ke Stellar tanpa smart contract deploy:
- Buyer mengunci dana sebagai **claimable balance** native Stellar
  dengan predicate waktu: seller hanya bisa claim sesudah jendela
  pengiriman, buyer otomatis bisa reclaim sesudah deadline lewat.
- Bukti kirim/terima di-anchor sebagai hash SHA-256 di transaksi
  (manageData), jadi sengketa punya bukti on-chain bertimestamp.
- Satu perintah demo: buat akun testnet, danai friendbot, kunci,
  anchor bukti, claim, cetak tx hash yang bisa diverifikasi juri di
  stellar.expert testnet.
Twist-nya: escrow tanpa contract, tanpa custodian, tanpa gas war —
fitur native Stellar yang jarang dipakai hackathon. Market fit
spesifik (rekber SEA), bukan "payments for everyone".

## Gate sebelum submit
- Demo jalan end-to-end di testnet, tx hash nyata tercatat di README.
- Juri internal paling keras ≥9,0 + gate ketahuan-AI bersih.
- Repo publik GitHub claracare101-prog, README: apa, untuk siapa,
  cara run satu perintah, batas jujur (testnet, XLM native dulu,
  USDC = trustline, sengketa manual di luar rantai).
- Submit DoraHacks sesudah 14 Des, jauh sebelum 30 Des 03:00 WIB.
  Ganti hanya kalau versi baru terbukti lebih baik.
