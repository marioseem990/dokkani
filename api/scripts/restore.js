// Restore a Dokkani backup file into MongoDB.
//   BACKUP_KEY=... node api/scripts/restore.js /path/to/dokkani-backup-2026-12-03.json.gz.enc
// (encrypted backups need the same BACKUP_KEY as on Render; old plain .json.gz files still restore)
// Env: MONGODB_URI (or MONGO_HOST/DB_USER/DB_PASS/DB_NAME, same as the app).
// Each collection in the dump is dropped and re-inserted as it was when the dump ran.
import 'dotenv/config';
import fs from 'node:fs';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import { connectDb } from '../src/db.js';
import { decryptBackup, isEncryptedBackup } from '../src/backupcrypto.js';

const file = process.argv[2];
if (!file) {
  console.error('usage: node api/scripts/restore.js <backup.json.gz|backup.json>');
  process.exit(1);
}

let raw = fs.readFileSync(file);
if (isEncryptedBackup(raw)) {
  if (!process.env.BACKUP_KEY) {
    console.error('this backup is encrypted: set BACKUP_KEY (the same value as on Render) and run again');
    process.exit(1);
  }
  raw = decryptBackup(raw, process.env.BACKUP_KEY);
  const json0 = zlib.gunzipSync(raw).toString('utf8');
  raw = Buffer.from(json0, 'utf8');
} else if (file.endsWith('.gz')) {
  raw = Buffer.from(zlib.gunzipSync(raw));
}
const json = raw.toString('utf8');
import { EJSON } from 'bson';
const parsed = JSON.parse(json);
const dump = parsed.format === 'ejson' ? EJSON.parse(json, { relaxed: false }) : parsed;

await connectDb();
const db = mongoose.connection.db;
let total = 0;
for (const [name, docs] of Object.entries(dump.collections || {})) {
  await db.collection(name).deleteMany({});
  if (docs.length) {
    // keep the original _id values so references between collections still line up
    await db.collection(name).insertMany(docs);
  }
  total += docs.length;
  console.log(`restored ${name}: ${docs.length}`);
}
console.log(`done. dump taken at ${dump.takenAt}, ${total} documents.`);
await mongoose.disconnect();
