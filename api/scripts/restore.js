// Restore a Dokkani backup file into MongoDB.
//   node api/scripts/restore.js /path/to/dokkani-backup-2026-12-03.json.gz
// Env: MONGODB_URI (or MONGO_HOST/DB_USER/DB_PASS/DB_NAME, same as the app).
// Each collection in the dump is dropped and re-inserted as it was when the dump ran.
import 'dotenv/config';
import fs from 'node:fs';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import { connectDb } from '../src/db.js';

const file = process.argv[2];
if (!file) {
  console.error('usage: node api/scripts/restore.js <backup.json.gz|backup.json>');
  process.exit(1);
}

const raw = fs.readFileSync(file);
const json = file.endsWith('.gz') ? zlib.gunzipSync(raw).toString('utf8') : raw.toString('utf8');
const dump = JSON.parse(json);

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
