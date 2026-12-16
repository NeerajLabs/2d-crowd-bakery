// Shared data store used by web (Railway), admin and worker (Render).
// DATABASE_URL set -> Postgres. Otherwise a local JSON file (dev only).
const fs = require('fs');
const path = require('path');

const TOTAL_SLOTS = 30;
const DB_URL = process.env.DATABASE_URL;
let impl;

if (DB_URL) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: DB_URL, ssl: /localhost|127\.0\.0\.1/.test(DB_URL) ? false : { rejectUnauthorized: false }, max: 3 });
  const ready = pool.query(`
    CREATE TABLE IF NOT EXISTS requests (
      id text PRIMARY KEY, uid text NOT NULL, item text NOT NULL, status text NOT NULL DEFAULT 'pending',
      slot text, prompt text, pass text UNIQUE, created timestamptz NOT NULL DEFAULT now(), completed timestamptz);
    CREATE TABLE IF NOT EXISTS logs (id serial PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(), source text, msg text);`);
  const q = async (sql, args) => { await ready; return (await pool.query(sql, args)).rows; };
  impl = {
    kind: 'postgres',
    add: (r) => q('INSERT INTO requests(id,uid,item,pass,created) VALUES($1,$2,$3,$4,$5)', [r.id, r.uid, r.item, r.pass, r.created]),
    list: () => q('SELECT * FROM requests ORDER BY created DESC'),
    byUid: (uid) => q('SELECT * FROM requests WHERE uid=$1 ORDER BY created DESC', [uid]),
    countRecent: async (uid, ms) => +(await q('SELECT count(*) c FROM requests WHERE uid=$1 AND created > now() - ($2 || \' milliseconds\')::interval', [uid, String(ms)]))[0].c,
    passUsed: async (pass) => (await q('SELECT 1 FROM requests WHERE pass=$1', [pass])).length > 0,
    update: async (id, f) => {
      const keys = Object.keys(f);
      if (!keys.length) return;
      await q(`UPDATE requests SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(',')} WHERE id=$1`, [id, ...keys.map((k) => f[k])]);
    },
    log: (source, msg) => q('INSERT INTO logs(source,msg) VALUES($1,$2)', [source, msg]),
    logs: (n = 50) => q('SELECT * FROM logs ORDER BY id DESC LIMIT $1', [n]),
  };
} else {
  const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'db.json');
  const rd = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { requests: [], logs: [] });
  const wr = (d) => fs.writeFileSync(file, JSON.stringify(d, null, 2));
  impl = {
    kind: 'json-file',
    add: async (r) => { const d = rd(); d.requests.push({ status: 'pending', slot: null, prompt: null, completed: null, ...r }); wr(d); },
    list: async () => rd().requests.slice().reverse(),
    byUid: async (uid) => rd().requests.filter((r) => r.uid === uid).reverse(),
    countRecent: async (uid, ms) => rd().requests.filter((r) => r.uid === uid && Date.now() - new Date(r.created) < ms).length,
    passUsed: async (pass) => rd().requests.some((r) => r.pass === pass),
    update: async (id, f) => { const d = rd(); const r = d.requests.find((x) => x.id === id); if (r) Object.assign(r, f); wr(d); },
    log: async (source, msg) => { const d = rd(); d.logs.push({ id: d.logs.length + 1, ts: new Date().toISOString(), source, msg }); wr(d); },
    logs: async (n = 50) => rd().logs.slice(-n).reverse(),
  };
}

// Slot names: 15 wall-shelf, 8 glass-case, 7 counter/floor = 30
const SLOTS = [
  ...Array.from({ length: 15 }, (_, i) => `Shelf A${i + 1}`),
  ...Array.from({ length: 8 }, (_, i) => `Case B${i + 1}`),
  ...Array.from({ length: 7 }, (_, i) => `Counter C${i + 1}`),
];

module.exports = { ...impl, SLOTS, TOTAL_SLOTS };
