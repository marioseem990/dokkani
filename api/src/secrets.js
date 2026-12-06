// Encryption at rest for secrets the app has to keep (seller WhatsApp tokens).
// AES-256-GCM, key derived with scrypt from TOKEN_ENC_KEY (falls back to BACKUP_KEY
// so the app never runs without a key: both live only in the environment).
// Stored value layout: "enc:v1:" + base64( salt(16) | iv(12) | tag(16) | ciphertext )
// A value without the prefix is a legacy plaintext row and is returned unchanged,
// so old data keeps working while it is re-encrypted.
import crypto from 'node:crypto';

const PREFIX = 'enc:v1:';

const secret = () => String(process.env.TOKEN_ENC_KEY || process.env.BACKUP_KEY || '');

const derive = (salt) => crypto.scryptSync(secret(), salt, 32);

export function isEncryptedSecret(value) {
  return String(value || '').startsWith(PREFIX);
}

export function encryptSecret(plain) {
  const text = String(plain || '');
  if (!text) return '';
  if (isEncryptedSecret(text)) return text;
  const key = secret();
  if (!key) throw new Error('no encryption key configured');
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', derive(salt), iv);
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([salt, iv, cipher.getAuthTag(), enc]).toString('base64');
}

export function decryptSecret(value) {
  const v = String(value || '');
  if (!v || !isEncryptedSecret(v)) return v;
  const key = secret();
  if (!key) throw new Error('no encryption key configured');
  const buf = Buffer.from(v.slice(PREFIX.length), 'base64');
  const salt = buf.subarray(0, 16);
  const iv = buf.subarray(16, 28);
  const tag = buf.subarray(28, 44);
  const data = buf.subarray(44);
  const decipher = crypto.createDecipheriv('aes-256-gcm', derive(salt), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
