// 2D Crowd Bakery - zero-dependency Node server
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'changeme';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'requests.json');
const PUBLIC = path.join(__dirname, 'public');
const MAX_LEN = 60;

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, '[]');
const load = () => JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
const save = (d) => fs.writeFileSync(DB_FILE, JSON.stringify(d, null, 2));

const TRIVIA = [
  ['What is the capital of France?', 'paris'],
  ['Which planet is known as the Red Planet?', 'mars'],
  ['How many continents are there on Earth?', '7'],
  ['What gas do plants absorb from the air?', 'carbon dioxide'],
  ['Who painted the Mona Lisa?', 'leonardo da vinci'],
  ['What is the largest ocean on Earth?', 'pacific'],
  ['What is the chemical symbol for water?', 'h2o'],
  ['Which country invented croissant-style kipferl before France? (Hint: Vienna)', 'austria'],
  ['What is the main ingredient in bread dough besides water?', 'flour'],
  ['How many sides does a hexagon have?', '6'],
];

const challenges = new Map(); // id -> {answer, exp}
const passes = new Map(); // token -> exp
const rate = new Map(); // ip -> [timestamps]

function newChallenge() {
  let q, a;
  if (Math.random() < 0.5) {
    const x = 2 + Math.floor(Math.random() * 12), y = 2 + Math.floor(Math.random() * 12);
    const op = ['+', '-', '×'][Math.floor(Math.random() * 3)];
    q = `What is ${x} ${op} ${y}?`;
    a = String(op === '+' ? x + y : op === '-' ? x - y : x * y);
  } else {
    [q, a] = TRIVIA[Math.floor(Math.random() * TRIVIA.length)];
  }
  const id = crypto.randomUUID();
  challenges.set(id, { answer: a, exp: Date.now() + 5 * 60e3 });
  return { id, question: q };
}

setInterval(() => {
  const n = Date.now();
  for (const [k, v] of challenges) if (v.exp < n) challenges.delete(k);
  for (const [k, v] of passes) if (v < n) passes.delete(k);
}, 60e3).unref();

const parseCookies = (req) =>
  Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));

function send(res, code, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, {
    'Content-Type': isObj ? 'application/json' : 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let s = '';
    req.on('data', (c) => { s += c; if (s.length > 10000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch { resolve({}); } });
  });
}

const sanitize = (t) => String(t || '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
const safeEq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const adminTokens = new Set();
const isAdmin = (req) => adminTokens.has(parseCookies(req).admin);

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;

  try {
    if (p === '/health') return send(res, 200, { ok: true });

    if (p === '/api/challenge' && req.method === 'GET') return send(res, 200, newChallenge());

    if (p === '/api/answer' && req.method === 'POST') {
      const { id, answer } = await readBody(req);
      const c = challenges.get(id);
      challenges.delete(id);
      if (!c || c.exp < Date.now()) return send(res, 400, { ok: false, error: 'Question expired' });
      if (String(answer).trim().toLowerCase() !== c.answer) return send(res, 200, { ok: false });
      const token = crypto.randomUUID();
      passes.set(token, Date.now() + 10 * 60e3);
      return send(res, 200, { ok: true, token });
    }

    if (p === '/api/request' && req.method === 'POST') {
      const { token, item } = await readBody(req);
      const now = Date.now();
      const hits = (rate.get(ip) || []).filter((t) => now - t < 3600e3);
      if (hits.length >= 10) return send(res, 429, { error: 'Too many requests, try later' });
      if (!passes.has(token)) return send(res, 403, { error: 'Answer the question first' });
      const clean = sanitize(item);
      if (clean.length < 2) return send(res, 400, { error: 'Please describe your item (2-60 chars)' });
      passes.delete(token);
      hits.push(now); rate.set(ip, hits);
      let uid = parseCookies(req).uid;
      const headers = {};
      if (!uid || !/^[\w-]{36}$/.test(uid)) {
        uid = crypto.randomUUID();
        headers['Set-Cookie'] = `uid=${uid}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax`;
      }
      const db = load();
      const r = { id: crypto.randomUUID(), uid, item: clean, status: 'pending', created: new Date().toISOString() };
      db.push(r);
      save(db);
      return send(res, 200, { ok: true, request: pub(r) }, headers);
    }

    // The visitor's own past requests, recognised by cookie
    if (p === '/api/mine' && req.method === 'GET') {
      const uid = parseCookies(req).uid;
      return send(res, 200, uid ? load().filter((r) => r.uid === uid).map(pub) : []);
    }

    // Items added to the bakery (shown on shelves)
    if (p === '/api/added' && req.method === 'GET') {
      return send(res, 200, load().filter((r) => r.status === 'added').map((r) => r.item));
    }

    // ---- Admin ----
    if (p === '/api/admin/login' && req.method === 'POST') {
      const { password } = await readBody(req);
      if (!safeEq(String(password || ''), ADMIN_PASSWORD)) return send(res, 401, { error: 'Wrong password' });
      const t = crypto.randomUUID();
      adminTokens.add(t);
      return send(res, 200, { ok: true }, { 'Set-Cookie': `admin=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400` });
    }
    if (p === '/api/admin/list' && req.method === 'GET') {
      if (!isAdmin(req)) return send(res, 401, { error: 'Unauthorized' });
      return send(res, 200, load().reverse());
    }
    if (p === '/api/admin/status' && req.method === 'POST') {
      if (!isAdmin(req)) return send(res, 401, { error: 'Unauthorized' });
      const { id, status } = await readBody(req);
      if (!['pending', 'added'].includes(status)) return send(res, 400, { error: 'Bad status' });
      const db = load();
      const r = db.find((x) => x.id === id);
      if (!r) return send(res, 404, { error: 'Not found' });
      r.status = status;
      save(db);
      return send(res, 200, { ok: true });
    }

    // ---- Static ----
    let file = p === '/' ? '/index.html' : p === '/admin' ? '/admin.html' : p;
    const full = path.normalize(path.join(PUBLIC, file));
    if (!full.startsWith(PUBLIC) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(full).pipe(res);
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'Server error' });
  }
});

const pub = (r) => ({ id: r.id, item: r.item, status: r.status, created: r.created });

if (require.main === module) {
  if (ADMIN_PASSWORD === 'changeme') console.warn('WARNING: set ADMIN_PASSWORD env var!');
  server.listen(PORT, () => console.log(`Bakery open on :${PORT}`));
}
module.exports = server;
