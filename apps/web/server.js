// PUBLIC web app (deploy on Railway, serverless/app-sleeping friendly: no in-memory state)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('../../shared/store');
const S = require('../../shared/sign');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const VERSION = process.env.APP_VERSION || '1.0.0';

function send(res, code, body, headers = {}) {
  res.writeHead(code, { 'Content-Type': typeof body === 'object' ? 'application/json' : 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(typeof body === 'object' ? JSON.stringify(body) : body);
}
const readBody = (req) => new Promise((ok) => {
  let s = ''; req.on('data', (c) => { s += c; if (s.length > 5000) req.destroy(); });
  req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch { ok({}); } });
});
const pub = (r) => ({ id: r.id, item: r.item, status: r.status, slot: r.slot, created: r.created });
const uidCookie = (uid) => `uid=${uid}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax`;

const server = http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  try {
    if (p === '/health') return send(res, 200, { ok: true, db: store.kind });
    if (p === '/api/challenge') return send(res, 200, S.makeChallenge());

    if (p === '/api/answer' && req.method === 'POST') {
      const token = S.checkAnswer(await readBody(req));
      if (token === null) return send(res, 400, { ok: false, error: 'Question expired, here is a new one' });
      return send(res, 200, token ? { ok: true, token } : { ok: false });
    }

    if (p === '/api/request' && req.method === 'POST') {
      const { token, item } = await readBody(req);
      if (!S.checkPass(token)) return send(res, 403, { error: 'Answer the question first' });
      if (await store.passUsed(token)) return send(res, 403, { error: 'Answer a new question to suggest another item' });
      const clean = S.sanitize(item);
      if (clean.length < 2) return send(res, 400, { error: 'Describe your item (2-60 characters)' });
      let uid = S.parseCookies(req).uid;
      const headers = {};
      if (!/^[\w-]{36}$/.test(uid || '')) { uid = crypto.randomUUID(); headers['Set-Cookie'] = uidCookie(uid); }
      if ((await store.countRecent(uid, 3600e3)) >= 5) return send(res, 429, { error: 'Too many requests this hour, come back later' });
      const r = { id: crypto.randomUUID(), uid, item: clean, pass: token, created: new Date().toISOString() };
      await store.add(r);
      return send(res, 200, { ok: true, request: pub({ ...r, status: 'pending' }) }, headers);
    }

    if (p === '/api/mine') {
      const uid = S.parseCookies(req).uid;
      return send(res, 200, uid ? (await store.byUid(uid)).map(pub) : []);
    }

    // State of all 30 slots for the scene
    if (p === '/api/state') {
      const all = await store.list();
      const slots = all.filter((r) => r.slot).map((r) => ({ slot: r.slot, item: r.item, status: r.status }));
      const placed = all.filter((r) => r.status === 'added').length;
      const latest = all.find((r) => r.status === 'added');
      return send(res, 200, { version: VERSION, total: store.TOTAL_SLOTS, placed, slots, latest: latest ? { item: latest.item, slot: latest.slot } : null, slotNames: store.SLOTS });
    }

    const file = p === '/' ? '/index.html' : p;
    const full = path.normalize(path.join(PUBLIC, file));
    if (!full.startsWith(PUBLIC) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(full).pipe(res);
  } catch (e) { console.error(e); send(res, 500, { error: 'Server error' }); }
});

if (require.main === module) server.listen(PORT, () => console.log(`web on :${PORT} (db: ${store.kind})`));
module.exports = server;
