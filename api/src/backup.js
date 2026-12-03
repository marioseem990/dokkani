// Daily database backup.
// A gzipped JSON dump of every collection is sent as an email attachment to the
// project's own Gmail address through the existing Apps Script relay (HTTPS only,
// no SMTP, no third-party storage, no card). The copy lives in that private inbox.
import mongoose from 'mongoose';
import { EJSON } from 'bson';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { encryptBackup } from './backupcrypto.js';

const gzip = promisify(zlib.gzip);

const SCRIPT_URL = () => (process.env.APPS_SCRIPT_URL || '').trim();
const SCRIPT_KEY = () => (process.env.APPS_SCRIPT_KEY || '').trim();
const OWNER_INBOX = () => (process.env.BACKUP_EMAIL || process.env.NOTIFY_EMAIL || process.env.MAIL_FROM || '').trim();
const KEEP_DAYS = Number(process.env.BACKUP_KEEP_DAYS || 14);

export async function buildDump() {
  const db = mongoose.connection.db;
  const cols = await db.listCollections().toArray();
  const data = { takenAt: new Date().toISOString(), app: 'dokkani', format: 'ejson', collections: {} };
  for (const c of cols) {
    if (c.name.startsWith('system.')) continue;
    data.collections[c.name] = await db.collection(c.name).find({}).toArray();
  }
  // EJSON keeps ObjectIds and Dates as real types so a restore matches references
  const json = EJSON.stringify(data, { relaxed: false });
  const gzPlain = await gzip(Buffer.from(json, 'utf8'));
  // never produce a readable dump: without BACKUP_KEY there is no backup (fail closed)
  const gz = encryptBackup(gzPlain, process.env.BACKUP_KEY);
  return {
    gz,
    takenAt: data.takenAt,
    rawBytes: Buffer.byteLength(json),
    bytes: gz.length,
    collections: Object.keys(data.collections).map((k) => `${k}:${data.collections[k].length}`),
  };
}

async function sendDumpByMail(dump) {
  const url = SCRIPT_URL();
  const key = SCRIPT_KEY();
  const to = OWNER_INBOX();
  if (!url || !key || !to) return { ok: false, error: 'relay_not_configured' };
  if (dump.bytes > 20 * 1024 * 1024) return { ok: false, error: 'dump_too_large_for_mail' };
  const stamp = dump.takenAt.replace(/[:.]/g, '-');
  const filename = `dokkani-backup-${stamp}.json.gz.enc`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key,
      action: 'backup',
      to,
      subject: `نسخة احتياطية — دكاني ${stamp.slice(0, 10)}`,
      text: [
        'نسخة احتياطية لقاعدة بيانات دكاني.',
        '',
        `الحجم بعد الضغط: ${Math.round(dump.bytes / 1024)} كيلوبايت`,
        `المجموعات: ${dump.collections.join(', ')}`,
        '',
        'الملف مرفق ومشفّر (AES-256) بمفتاح BACKUP_KEY. من غير المفتاح مش هيتفتح. طريقة الاسترجاع في README (قسم النسخ الاحتياطي).',
      ].join('\n'),
      filename,
      mime: 'application/octet-stream',
      data: dump.gz.toString('base64'),
    }),
    redirect: 'follow',
  });
  const body = (await res.text()).trim();
  if (!res.ok || !body.startsWith('ok')) {
    return { ok: false, error: `relay_${res.status}_${body.slice(0, 60)}` };
  }
  return { ok: true, filename };
}

export async function runBackup(reason = 'manual') {
  const started = Date.now();
  const db = mongoose.connection.db;
  const record = { takenAt: new Date(), reason, ok: false };
  try {
    const dump = await buildDump();
    const sent = await sendDumpByMail(dump);
    Object.assign(record, {
      ok: Boolean(sent.ok),
      bytes: dump.bytes,
      rawBytes: dump.rawBytes,
      collections: dump.collections,
      filename: sent.filename || '',
      error: sent.error || '',
      ms: Date.now() - started,
    });
    await db.collection('backups').insertOne({ ...record });
    // keep the bookkeeping collection small; the dumps themselves live in the inbox
    const cutoff = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000);
    await db.collection('backups').deleteMany({ takenAt: { $lt: cutoff } });
    console.log(`backup ${record.ok ? 'ok' : 'failed'} reason=${reason} bytes=${record.bytes || 0} ${record.error || ''}`);
    return record;
  } catch (err) {
    record.error = String(err.message || err).slice(0, 160);
    record.ms = Date.now() - started;
    try {
      await db.collection('backups').insertOne({ ...record });
    } catch {}
    console.error('backup failed', record.error);
    return record;
  }
}

export async function lastBackup() {
  try {
    return await mongoose.connection.db.collection('backups').find({ ok: true }).sort({ takenAt: -1 }).limit(1).next();
  } catch {
    return null;
  }
}

// The free Render instance sleeps when idle, so a timer alone is not a schedule.
// This checks hourly and dumps once the newest copy is more than ~23h old, which
// means the first request of the day produces that day's backup.
export function startBackupScheduler() {
  const everyMs = 60 * 60 * 1000;
  const due = async () => {
    const last = await lastBackup();
    const age = last ? Date.now() - new Date(last.takenAt).getTime() : Infinity;
    if (age >= 23 * 60 * 60 * 1000) await runBackup('scheduled');
  };
  setTimeout(() => { due().catch(() => {}); }, 60 * 1000);
  setInterval(() => { due().catch(() => {}); }, everyMs);
}
