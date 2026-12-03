// Encrypts the backup dump so the emailed file alone exposes nothing.
// AES-256-GCM, key derived from BACKUP_KEY with scrypt (random salt per file).
// File layout: "DKBK1" | salt(16) | iv(12) | tag(16) | ciphertext
import crypto from 'node:crypto';

const MAGIC = Buffer.from('DKBK1');

const deriveKey = (secret, salt) => crypto.scryptSync(String(secret), salt, 32);

export function encryptBackup(buf, secret) {
  if (!secret) throw new Error('no backup key');
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(secret, salt), iv);
  const enc = Buffer.concat([cipher.update(buf), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), enc]);
}

export function isEncryptedBackup(buf) {
  return buf.length > 49 && buf.subarray(0, MAGIC.length).equals(MAGIC);
}

export function decryptBackup(buf, secret) {
  if (!isEncryptedBackup(buf)) throw new Error('not an encrypted Dokkani backup');
  let o = MAGIC.length;
  const salt = buf.subarray(o, (o += 16));
  const iv = buf.subarray(o, (o += 12));
  const tag = buf.subarray(o, (o += 16));
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(secret, salt), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(buf.subarray(o)), decipher.final()]);
}
