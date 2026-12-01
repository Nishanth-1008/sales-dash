import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { handleApi } from './api.mjs';
import { DB_PATH } from './db.mjs';

const DIST = path.resolve('dist'); const PORT = +process.env.PORT || 8787;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.xlsx': 'application/octet-stream', '.xlsb': 'application/octet-stream', '.png': 'image/png', '.ico': 'image/x-icon' };
http.createServer(async (req, res) => {
  if (await handleApi(req, res)) return;
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); let file = path.join(DIST, rel);
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end('Run "npm run build" first.'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
}).listen(PORT, () => {
  console.log(`Dashboard on http://localhost:${PORT}  ·  views database: ${DB_PATH}`);
  if (!process.env.ADMIN_PASSWORD) console.warn('ADMIN_PASSWORD is not set: anyone who can reach this server can open the admin side. Set it before sharing the link.');
});
