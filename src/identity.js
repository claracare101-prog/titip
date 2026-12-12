// Binding identitas para pihak ke order.
//
// Masalah nyata di rekber forum/Telegram: buyer kenal seller dan arbiter
// dari handle chat ("@rekber_admin"), bukan dari public key Stellar.
// Tanpa binding, siapa pun bisa menyodorkan public key lain sambil
// mengaku handle yang sama, dan buyer tidak punya cara membedakan
// arbiter asli dari arbiter palsu pilihan seller sebelum dana dikunci.
//
// Cara kerja di sini sederhana dan sengaja tidak berlebihan:
//   1. Tiap pihak menandatangani pesan kanonis berisi orderId, peran,
//      kanal, handle, dan public key-nya sendiri. Digest-nya mengikuti
//      SEP-53 ("Stellar Signed Message:\n" + pesan, di-hash SHA-256),
//      jadi tanda tangan yang sama bisa dibuat dari wallet yang
//      mendukung signMessage SEP-53, bukan cuma dari library ini.
//   2. Hash tiap binding digabung jadi identityRoot, ikut masuk
//      preimage terms hash on-chain (lihat createEscrow), dan root-nya
//      sendiri disimpan sebagai data entry "titip:ident" di escrow.
//      Mengganti seller/arbiter/handle sesudah dana dikunci mengubah
//      root dan terms hash — ketahuan, tidak bisa diam-diam.
//   3. Buyer memverifikasi binding SEBELUM mendanai: tanda tangan sah
//      dan public key binding sama persis dengan signer escrow.
//
// Batas jujurnya: binding membuktikan pemilik kunci mengklaim handle
// itu untuk order ini. Ia TIDAK membuktikan handle itu milik orang
// yang buyer kira — itu tetap harus dicek lewat kanal aslinya (chat
// dari akun handle yang sudah lama dikenal, bukan akun baru yang
// mirip namanya). Ini bukan KYC dan tidak menggantikan pilihan
// arbiter yang benar.
import { Keypair } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";

export const IDENTITY_ROLES = ["buyer", "seller", "arbiter"];
export const IDENTITY_CHANNELS = ["telegram", "whatsapp", "forum"];

// Handle dinormalisasi supaya "@Rekber_Admin", "rekber_admin", dan
// " @rekber_admin " adalah identitas yang sama, bukan tiga binding
// berbeda. WhatsApp: nomor telepon, buang spasi/strip/kurung.
export function normalizeHandle(channel, handle) {
  if (!IDENTITY_CHANNELS.includes(channel))
    throw new Error(`kanal identitas tidak dikenal: ${channel} (pilih ${IDENTITY_CHANNELS.join("/")})`);
  let h = String(handle ?? "").trim();
  if (channel === "whatsapp") {
    h = h.replace(/[\s\-()]/g, "");
    if (!/^\+?\d{8,15}$/.test(h)) throw new Error(`nomor WhatsApp tidak valid: ${handle}`);
    return h.startsWith("+") ? h : `+${h}`;
  }
  h = h.replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9_.\-]{2,64}$/.test(h)) throw new Error(`handle ${channel} tidak valid: ${handle}`);
  return h;
}

// orderId masuk pesan kanonis (baris) dan preimage hash (pemisah):
// newline / "|" di dalamnya membuat dua tuple berbeda bisa menghasilkan
// byte yang sama (injeksi field). Charset ketat menutup itu.
export const ORDER_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export function assertOrderId(orderId) {
  if (typeof orderId !== "string" || !ORDER_ID_RE.test(orderId))
    throw new Error("orderId harus 1-64 karakter [A-Za-z0-9._-], diawali alfanumerik");
  return orderId;
}

function checkBindingFields({ orderId, role, channel, publicKey }) {
  assertOrderId(orderId);
  if (!IDENTITY_ROLES.includes(role))
    throw new Error(`peran identitas tidak dikenal: ${role}`);
  if (!IDENTITY_CHANNELS.includes(channel))
    throw new Error(`kanal identitas tidak dikenal: ${channel}`);
  // fromPublicKey melempar kalau formatnya bukan alamat Stellar sah.
  Keypair.fromPublicKey(publicKey);
}

// Pesan kanonis yang ditandatangani. Format baris tetap, tanpa spasi
// bebas, supaya wallet mana pun menghasilkan byte yang sama persis.
export function canonicalIdentityMessage({ orderId, role, channel, handle, publicKey }) {
  checkBindingFields({ orderId, role, channel, publicKey });
  return [
    "Titip identity binding v1",
    `order: ${orderId}`,
    `role: ${role}`,
    `channel: ${channel}`,
    `handle: ${normalizeHandle(channel, handle)}`,
    `stellar: ${publicKey}`,
  ].join("\n");
}

// Digest SEP-53: SHA-256 atas prefix + pesan. Yang ditandatangani
// adalah digest ini, bukan pesan mentahnya.
export function identityMessageDigest(message) {
  return createHash("sha256").update(`Stellar Signed Message:\n${message}`).digest();
}

// Pihak menandatangani binding-nya sendiri. Kunci tidak pernah keluar
// dari pemanggil; yang beredar cuma binding + signature (base64).
export function signIdentityBinding(keypair, { orderId, role, channel, handle }) {
  const publicKey = keypair.publicKey();
  const message = canonicalIdentityMessage({ orderId, role, channel, handle, publicKey });
  // Keypair.sign mengembalikan Uint8Array; toString("base64") padanya
  // diabaikan, jadi bungkus Buffer dulu.
  const signature = Buffer.from(keypair.sign(identityMessageDigest(message))).toString("base64");
  return {
    orderId, role, channel,
    handle: normalizeHandle(channel, handle),
    publicKey, signature,
  };
}

// Verifikasi satu binding. Mengembalikan false untuk binding rusak /
// tanda tangan tidak cocok, bukan melempar — pemanggil memeriksa
// banyak binding sekaligus dan butuh daftar hasil, bukan exception.
export function verifyIdentityBinding(binding) {
  try {
    const message = canonicalIdentityMessage(binding);
    const sig = Buffer.from(binding.signature ?? "", "base64");
    if (sig.length !== 64) return false;
    return Keypair.fromPublicKey(binding.publicKey)
      .verify(identityMessageDigest(message), sig);
  } catch {
    return false;
  }
}

// Hash satu binding untuk terms hash. Signature tidak ikut: yang
// diikat on-chain adalah klaimnya (siapa, peran apa, kunci mana),
// tanda tangannya diverifikasi off-chain sebelum funding.
export function identityHash({ orderId, role, channel, handle, publicKey }) {
  checkBindingFields({ orderId, role, channel, publicKey });
  // JSON array: batas field tidak ambigu, tidak ada pemisah yang
  // bisa diselipkan lewat isi field.
  const preimage = JSON.stringify(["titip:identity:v2", orderId, role, channel,
    normalizeHandle(channel, handle), publicKey]);
  return createHash("sha256").update(preimage).digest("hex");
}

// Root gabungan semua binding, urutan peran tetap (buyer, seller,
// arbiter) supaya urutan input tidak mengubah root. Peran duplikat
// ditolak: dua binding "arbiter" dalam satu order adalah tanda ada
// yang mencoba menyelipkan arbiter kedua.
export function identityRoot(bindings) {
  if (!Array.isArray(bindings) || bindings.length === 0)
    throw new Error("identityRoot butuh minimal satu binding");
  const roles = bindings.map((b) => b.role);
  if (new Set(roles).size !== roles.length)
    throw new Error(`peran identitas duplikat: ${roles.join(",")}`);
  const sorted = [...bindings].sort(
    (a, b) => IDENTITY_ROLES.indexOf(a.role) - IDENTITY_ROLES.indexOf(b.role));
  return createHash("sha256")
    .update(sorted.map((b) => identityHash(b)).join("|"))
    .digest("hex");
}

// Pemeriksaan yang dijalankan buyer sebelum mendanai escrow:
//   - binding seller + arbiter wajib ada (buyer boleh ikut, tidak wajib)
//   - tiap binding untuk order ini, bukan order lama yang dipakai ulang
//   - tanda tangan sah (pemilik kunci memang mengklaim handle itu)
//   - public key binding == signer escrow untuk peran itu; di sinilah
//     arbiter palsu ketahuan: handle-nya benar, kuncinya bukan kunci
//     yang diikat di escrow, atau sebaliknya.
// Mengembalikan { ok, identityRoot, checks } — tidak melempar untuk
// binding yang gagal, supaya UI bisa menunjukkan persis mana yang salah.
export function verifyOrderIdentities({ orderId, bindings, expectedPublicKeys, requiredRoles = ["seller", "arbiter"] }) {
  const checks = [];
  const seen = new Set();
  for (const b of bindings ?? []) {
    const roleOk = IDENTITY_ROLES.includes(b.role) && !seen.has(b.role);
    seen.add(b.role);
    checks.push({
      role: b.role,
      handle: (() => { try { return normalizeHandle(b.channel, b.handle); } catch { return String(b.handle ?? ""); } })(),
      channel: b.channel,
      publicKey: b.publicKey,
      roleUnique: roleOk,
      orderMatches: b.orderId === orderId,
      signatureValid: verifyIdentityBinding(b),
      signerMatches: expectedPublicKeys?.[b.role] === b.publicKey,
    });
  }
  const missingRoles = requiredRoles.filter((r) => !seen.has(r));
  const ok = missingRoles.length === 0 &&
    checks.every((c) => c.roleUnique && c.orderMatches && c.signatureValid && c.signerMatches);
  let root = null;
  try { root = identityRoot(bindings); } catch { /* root null kalau binding tidak bisa di-hash */ }
  return { ok, identityRoot: root, missingRoles, checks };
}

// Dipakai createEscrow: binding yang ikut dikunci on-chain harus
// lengkap tandatangannya dan kuncinya sama dengan pihak escrow.
// Binding tanpa signature cuma klaim buyer, tidak ada gunanya diikat.
export function assertIdentitiesMatchParties({ orderId, bindings, buyerPublicKey, sellerPublicKey, arbiterPublicKey }) {
  const { ok, identityRoot: root, missingRoles, checks } = verifyOrderIdentities({
    orderId, bindings,
    expectedPublicKeys: { buyer: buyerPublicKey, seller: sellerPublicKey, arbiter: arbiterPublicKey },
  });
  if (!ok)
    throw new Error(`binding identitas tidak lolos: ${JSON.stringify({ missingRoles, checks })}`);
  return root;
}
