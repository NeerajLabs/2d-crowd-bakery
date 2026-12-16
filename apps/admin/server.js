// ADMIN dev console (deploy on Render as a Web Service)
const http = require('http');
const fs = require('fs');
const path = require('path');
const store = require('../../shared/store');
const S = require('../../shared/sign');

const PORT = process.env.PORT || 4000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'changeme';
const send = (res, code, body, h = {}) => {
  res.writeHead(code, { 'Content-Type': typeof body === 'object' ? 'application/json' : 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex', ...h });
  res.end(typeof body === 'object' ? JSON.stringify(body) : body);
};
const readBody = (req) => new Promise((ok) => {
  let s = ''; req.on('data', (c) => { s += c; if (s.length > 5000) req.destroy(); });
  req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch { ok({}); } });
});

const server = http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  const authed = S.checkAdminSession(S.parseCookies(req).admin);
  try {
    if (p === '/health') return send(res, 200, { ok: true });
    if (p === '/' || p === '/admin') return send(res, 200, fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'));

    if (p === '/api/login' && req.method === 'POST') {
      const { password } = await readBody(req);
      if (!S.eq(String(password || ''), ADMIN_PASSWORD)) return send(res, 401, { error: 'Wrong password' });
      return send(res, 200, { ok: true }, { 'Set-Cookie': `admin=${S.makeAdminSession()}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400${process.env.RENDER ? '; Secure' : ''}` });
    }
    if (!authed) return send(res, 401, { error: 'Unauthorized' });

    if (p === '/api/queue') {
      const [requests, logs] = await Promise.all([store.list(), store.logs(30)]);
      return send(res, 200, { requests, logs, total: store.TOTAL_SLOTS, db: store.kind, env: process.env.RENDER ? 'Render' : 'Local', version: process.env.APP_VERSION || '1.0.0' });
    }
    if (p === '/api/status' && req.method === 'POST') {
      const { id, status } = await readBody(req);
      if (!['pending', 'added'].includes(status)) return send(res, 400, { error: 'Bad status' });
      await store.update(id, { status, completed: status === 'added' ? new Date().toISOString() : null });
      await store.log('admin', `Request ${String(id).slice(0, 8)} marked ${status}`);
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'Not found' });
  } catch (e) { console.error(e); send(res, 500, { error: 'Server error' }); }
});

if (ADMIN_PASSWORD === 'changeme') console.warn('WARNING: set ADMIN_PASSWORD!');
server.listen(PORT, () => console.log(`admin on :${PORT} (db: ${store.kind})`));
