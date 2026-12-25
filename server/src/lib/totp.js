import crypto from 'node:crypto';

// Time-based one-time codes as authenticator apps make them (RFC 6238: SHA-1, 6 digits, 30 seconds).
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(buf) {
  let bits = 0; let value = 0; let out = '';
  for (const byte of buf) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
export function fromBase32(text) {
  let bits = 0; let value = 0; const out = [];
  for (const ch of String(text).toUpperCase().replace(/[^A-Z2-7]/g, '')) { value = (value << 5) | ALPHABET.indexOf(ch); bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
export const newSecret = () => base32(crypto.randomBytes(20));
export const stepNow = (at = Date.now()) => Math.floor(at / 30000);
export function codeAt(secret, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', fromBase32(secret)).update(msg).digest();
  const off = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(off) & 0x7fffffff) % 1000000).padStart(6, '0');
}
// The step a code belongs to, or null. One step either side allows for a clock a little off; a step already used
// (lastStep) or older is refused, so a code that was seen cannot be used again.
export function matchStep(secret, code, lastStep = null, at = Date.now()) {
  const given = String(code).replace(/\s/g, '');
  if (!/^\d{6}$/.test(given)) return null;
  const now = stepNow(at);
  for (const step of [now, now - 1, now + 1]) {
    if (lastStep !== null && step <= Number(lastStep)) continue;
    const want = codeAt(secret, step);
    if (crypto.timingSafeEqual(Buffer.from(want), Buffer.from(given))) return step;
  }
  return null;
}
export const otpauth = (issuer, account, secret) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

// Recovery codes: ten of them, shown once, each good for one sign-in when the phone is not at hand.
export const hashCode = (code) => crypto.createHash('sha256').update(String(code).toLowerCase().replace(/[^a-z0-9]/g, '')).digest('hex');
export function newRecoveryCodes() {
  const codes = Array.from({ length: 10 }, () => { const s = base32(crypto.randomBytes(5)).toLowerCase(); return `${s.slice(0, 4)}-${s.slice(4, 8)}`; });
  return { codes, hashes: codes.map(hashCode) };
}
