// Stateless HMAC tokens so services can sleep / scale to zero (serverless friendly).
const crypto = require('crypto');
const SECRET = process.env.SESSION_SECRET || 'dev-secret-change-me';

const sign = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('hex');
const eq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

const TRIVIA = [
  ['What is the capital of France?', 'paris'], ['Which planet is known as the Red Planet?', 'mars'],
  ['How many continents are there on Earth?', '7'], ['What gas do plants absorb from the air?', 'carbon dioxide'],
  ['Who painted the Mona Lisa?', 'leonardo da vinci'], ['What is the largest ocean on Earth?', 'pacific'],
  ['What is the chemical symbol for water?', 'h2o'], ['What is the main ingredient in bread besides water?', 'flour'],
  ['How many sides does a hexagon have?', '6'], ['Which fungus makes bread dough rise?', 'yeast'],
];

function makeChallenge() {
  let q, a;
  if (Math.random() < 0.6) {
    const x = 2 + Math.floor(Math.random() * 12), y = 2 + Math.floor(Math.random() * 12);
    const op = ['+', '-', '×'][Math.floor(Math.random() * 3)];
    q = `What is ${x} ${op} ${y}?`;
    a = String(op === '+' ? x + y : op === '-' ? x - y : x * y);
  } else [q, a] = TRIVIA[Math.floor(Math.random() * TRIVIA.length)];
  const id = `${Date.now() + 5 * 60e3}.${crypto.randomBytes(6).toString('hex')}`;
  return { id, question: q, sig: sign(`c|${id}|${a}`) };
}
function checkAnswer({ id, sig, answer }) {
  if (!id || !sig || Number(String(id).split('.')[0]) < Date.now()) return null;
  if (!eq(sig, sign(`c|${id}|${String(answer).trim().toLowerCase()}`))) return false;
  const exp = Date.now() + 10 * 60e3;
  return `${exp}.${sign(`p|${exp}|${id}`)}.${id}`; // pass token (single-use enforced via DB)
}
function checkPass(tok) {
  const [exp, sig, ...id] = String(tok || '').split('.');
  return Number(exp) > Date.now() && eq(sig, sign(`p|${exp}|${id.join('.')}`));
}

const makeAdminSession = () => { const exp = Date.now() + 86400e3; return `${exp}.${sign('a|' + exp)}`; };
const checkAdminSession = (t) => { const [exp, sig] = String(t || '').split('.'); return Number(exp) > Date.now() && eq(sig, sign('a|' + exp)); };

const parseCookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
const sanitize = (t) => String(t || '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);

module.exports = { sign, eq, makeChallenge, checkAnswer, checkPass, makeAdminSession, checkAdminSession, parseCookies, sanitize };
