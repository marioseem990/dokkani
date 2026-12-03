import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { connectDb } from './db.js';
import routes from './routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '4mb' }));

app.use('/api', routes);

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

const port = process.env.PORT || 4000;
connectDb()
  .then(() => app.listen(port, () => console.log(`dokkani api listening on ${port}`)))
  .catch((err) => {
    console.error('db connection failed', err);
    process.exit(1);
  });
