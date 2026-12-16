const $ = (id) => document.getElementById(id);
const esc = (s) => { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; };
let ch = null, token = null;

const EMOJI = [[/croissant/i,'🥐'],[/cat|kitten/i,'🐱'],[/coffee|espresso|latte/i,'☕'],[/cake/i,'🍰'],[/cookie/i,'🍪'],[/donut|doughnut/i,'🍩'],[/baguette/i,'🥖'],[/bread|loaf/i,'🍞'],[/pretzel/i,'🥨'],[/pie|tart/i,'🥧'],[/cupcake|muffin/i,'🧁'],[/dog|puppy/i,'🐶'],[/chocolate/i,'🍫'],[/pancake/i,'🥞'],[/bagel/i,'🥯'],[/cheese/i,'🧀'],[/milk/i,'🥛'],[/tea/i,'🍵'],[/ice ?cream/i,'🍨'],[/pizza/i,'🍕'],[/flower|plant/i,'🌸'],[/jam|jar/i,'🍯'],[/book/i,'📚'],[/music|radio/i,'📻']];
const emojiFor = (t) => (EMOJI.find(([r]) => r.test(t)) || [0, '🧁'])[1];

async function api(url, body) {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  return r.json();
}

// zone element ids per slot index (A1-5, A6-10, A11-15, B1-8, C1-4 right shelf, C5-7 counter)
function zoneFor(i) {
  if (i < 5) return '.z-shelf1'; if (i < 10) return '.z-shelf2'; if (i < 15) return '.z-shelf3';
  if (i < 23) return '.z-case'; if (i < 27) return '.z-right'; return '.z-counter';
}

async function loadState() {
  const s = await api('/api/state');
  $('ver').textContent = `(v${s.version}${s.placed === 0 ? ' - Starting Empty' : ''})`;
  $('placed').textContent = s.placed; $('total').textContent = s.total;
  document.querySelectorAll('.zone').forEach((z) => (z.innerHTML = ''));
  const by = Object.fromEntries(s.slots.map((x) => [x.slot, x]));
  s.slotNames.forEach((name, i) => {
    const d = by[name], el = document.createElement('div');
    el.className = 'slot';
    if (d && d.status === 'added') {
      el.classList.add('filled'); el.dataset.tip = `${d.item} · ${name}`;
      el.innerHTML = `<span class="em">${emojiFor(d.item)}</span><span>${esc(d.item.length > 14 ? d.item.slice(0, 13) + '…' : d.item)}</span>`;
    } else if (d) {
      el.classList.add('reserved'); el.innerHTML = '⏳<br>Baking…';
    } else {
      el.innerHTML = 'Empty -<br>Unlock to Suggest'; el.onclick = openModal;
    }
    document.querySelector(zoneFor(i)).appendChild(el);
  });
  if (s.placed > 0) $('chalkTxt').textContent = `${s.placed} of ${s.total} filled!`;
  $('cat').style.display = s.placed >= 10 ? 'block' : 'none';
  if (s.latest) { $('latest').hidden = false; $('latest').innerHTML = `${emojiFor(s.latest.item)} Latest Addition: <b>${esc(s.latest.item)}</b> on ${esc(s.latest.slot)}`; }
}

async function loadMine() {
  const mine = await api('/api/mine');
  $('mine').hidden = mine.length === 0;
  $('mineList').innerHTML = mine.map((r) =>
    `<li><span>${esc(r.item)}</span><span class="tag ${r.status}">${r.status === 'added' ? '✅ Added!' : '⏳ Baking… check back later'}</span></li>`).join('');
}

async function newQuestion() {
  $('question').textContent = 'Loading…';
  ch = await api('/api/challenge');
  $('question').textContent = 'Question: ' + ch.question;
  $('answer').value = ''; $('answer').focus();
}
const show = (step) => ['stepQ', 'stepItem', 'stepDone'].forEach((s) => ($(s).hidden = s !== step));
function openModal(e) { e && e.preventDefault(); $('modal').hidden = false; $('qMsg').textContent = ''; show('stepQ'); newQuestion(); }
const close = () => ($('modal').hidden = true);
$('topCta').onclick = openModal;
$('closeBtn').onclick = close; $('doneBtn').onclick = close;
$('modal').onclick = (e) => { if (e.target === $('modal')) close(); };

$('qForm').onsubmit = async (e) => {
  e.preventDefault();
  const r = await api('/api/answer', { id: ch.id, sig: ch.sig, answer: $('answer').value });
  if (r.ok) { token = r.token; show('stepItem'); $('item').focus(); confetti(); return; }
  $('qMsg').textContent = r.error || 'Not quite! Here is a new question.';
  const c = document.querySelector('.card'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
  newQuestion();
};
$('iForm').onsubmit = async (e) => {
  e.preventDefault();
  const r = await api('/api/request', { token, item: $('item').value });
  if (r.ok) { $('item').value = ''; $('iMsg').textContent = ''; show('stepDone'); confetti(); loadMine(); }
  else $('iMsg').textContent = r.error || 'Something went wrong';
};

function confetti() {
  const c = $('confetti'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
  const ps = Array.from({ length: 120 }, () => ({ x: innerWidth / 2, y: innerHeight / 2, vx: (Math.random() - .5) * 16, vy: Math.random() * -14 - 2, s: 4 + Math.random() * 6, c: `hsl(${Math.random() * 360},90%,60%)` }));
  let f = 0;
  (function tick() {
    x.clearRect(0, 0, c.width, c.height);
    ps.forEach((p) => { p.x += p.vx; p.y += p.vy; p.vy += .35; x.fillStyle = p.c; x.fillRect(p.x, p.y, p.s, p.s); });
    if (++f < 110) requestAnimationFrame(tick); else x.clearRect(0, 0, c.width, c.height);
  })();
}

loadState(); loadMine();
setInterval(loadState, 20000);
