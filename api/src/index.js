import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { connectDb } from './db.js';
import routes from './routes.js';
import adminRoutes from './admin.js';
import { securityHeaders } from './security.js';
import { startBackupScheduler } from './backup.js';
import { Seller } from './models.js';
import { encryptSecret, isEncryptedSecret } from './secrets.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeaders);
// same-origin by default; add extra origins with APP_ORIGINS (comma separated)
const allowedOrigins = (process.env.APP_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors({ origin: allowedOrigins.length ? allowedOrigins : false }));
app.use(express.json({ limit: '2mb', verify: (req, res, buf) => { req.rawBody = buf; } }));

app.use('/api/admin', adminRoutes);
app.use('/api', routes);

app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));

const webDir = process.env.WEB_DIR || path.resolve(__dirname, '../../web/dist');
if (fs.existsSync(path.join(webDir, 'index.html'))) {
  // app screens (React) — declared before static so /demo is not redirected to /demo/
  const spaRe = /^\/(demo|login|signup|app(\/.*)?)$/;
  app.get(spaRe, (req, res) => res.sendFile(path.join(webDir, 'index.html')));
  app.use(express.static(webDir, { index: false, maxAge: '1h' }));
  const homeHtml = path.join(webDir, 'home', 'index.html');
  if (fs.existsSync(homeHtml)) app.get('/', (req, res) => res.sendFile(homeHtml));
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(webDir, 'index.html')));
} else {
  app.get('/', (req, res) => res.send('Dokkani API is running. Frontend build not found.'));
}

// last resort: never leak stack traces or internal messages
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status === 413 ? 413 : err.type === 'entity.parse.failed' ? 400 : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 413 ? 'payload too large' : status === 400 ? 'bad request' : 'server error' });
});

const port = process.env.PORT || 4000;

// One-time tidy-up: any secret still stored in plaintext gets encrypted in place.
// Safe to run on every boot; rows already encrypted are skipped.
async function encryptStoredSecrets() {
  try {
    const rows = await Seller.find({ $or: [{ metaToken: { $nin: ['', null] } }, { totpSecret: { $nin: ['', null] } }] }).select('metaToken totpSecret');
    let n = 0;
    for (const row of rows) {
      const set = {};
      if (row.metaToken && !isEncryptedSecret(row.metaToken)) set.metaToken = encryptSecret(row.metaToken);
      if (row.totpSecret && !isEncryptedSecret(row.totpSecret)) set.totpSecret = encryptSecret(row.totpSecret);
      if (Object.keys(set).length === 0) continue;
      await Seller.updateOne({ _id: row._id }, { $set: set });
      n += 1;
    }
    if (n) console.log(`secrets: encrypted ${n} stored secret(s)`);
  } catch (err) {
    console.error('secrets migration failed', String(err.message || err).slice(0, 160));
  }
}

connectDb()
  .then(() => {
    app.listen(port, () => console.log(`dokkani api listening on ${port}`));
    startBackupScheduler();
    encryptStoredSecrets();
  })
  .catch((err) => {
    console.error('db connection failed', err);
    process.exit(1);
  });
