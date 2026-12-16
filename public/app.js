const $ = (id) => document.getElementById(id);
let challengeId = null, token = null;

const EMOJI = [[/croissant/i,'🥐'],[/cat/i,'🐱'],[/coffee|espresso/i,'☕'],[/cake/i,'🍰'],[/cookie/i,'🍪'],[/donut|doughnut/i,'🍩'],[/bread|baguette/i,'🥖'],[/pie/i,'🥧'],[/cupcake|muffin/i,'🧁'],[/dog/i,'🐶'],[/chocolate/i,'🍫']];
const emojiFor = (t) => (EMOJI.find(([r]) => r.test(t)) || [0,'🧺'])[1];

function esc(s){const d=document.createElement('div');d.textContent=s;return d.innerHTML}

async function api(url, body) {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  return r.json();
}

async function loadShelves() {
  const added = await api('/api/added');
  ['shelf1','shelf2','shelf3','caseItems'].forEach((id) => ($(id).innerHTML = ''));
  const targets = ['shelf1','shelf2','shelf3','caseItems'];
  added.forEach((t, i) => {
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML = `<span>${emojiFor(t)}</span>${esc(t)}`;
    $(targets[i % 4]).appendChild(el);
  });
  $('emptyNote').hidden = added.length > 0;
}

async function loadMine() {
  const mine = await api('/api/mine');
  $('mine').hidden = mine.length === 0;
  $('mineList').innerHTML = mine.reverse().map((r) =>
    `<li><span>${esc(r.item)}</span><span class="tag ${r.status}">${r.status === 'added' ? '✅ Added!' : '⏳ Baking…'}</span></li>`).join('');
}

async function newQuestion() {
  $('question').textContent = 'Loading…';
  const c = await api('/api/challenge');
  challengeId = c.id;
  $('question').textContent = c.question;
  $('answer').value = '';
  $('answer').focus();
}

function show(step) {
  ['stepQ','stepItem','stepDone'].forEach((s) => ($(s).hidden = s !== step));
}

$('stockBtn').onclick = () => { $('modal').hidden = false; $('qMsg').textContent = ''; show('stepQ'); newQuestion(); };
const close = () => ($('modal').hidden = true);
$('closeBtn').onclick = close; $('doneBtn').onclick = close;

$('qForm').onsubmit = async (e) => {
  e.preventDefault();
  const r = await api('/api/answer', { id: challengeId, answer: $('answer').value });
  if (r.ok) { token = r.token; show('stepItem'); $('item').focus(); confetti(); }
  else {
    $('qMsg').textContent = r.error || 'Not quite! Here is a new question.';
    $('qMsg').parentElement.classList.remove('shake'); void $('qMsg').offsetWidth; $('qMsg').parentElement.classList.add('shake');
    newQuestion();
  }
};

$('iForm').onsubmit = async (e) => {
  e.preventDefault();
  const r = await api('/api/request', { token, item: $('item').value });
  if (r.ok) { $('item').value = ''; show('stepDone'); confetti(); loadMine(); }
  else $('iMsg').textContent = r.error || 'Something went wrong';
};

// tiny confetti
function confetti() {
  const c = $('confetti'), x = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const ps = Array.from({ length: 120 }, () => ({ x: innerWidth / 2, y: innerHeight / 2, vx: (Math.random() - .5) * 16, vy: Math.random() * -14 - 2, s: 4 + Math.random() * 6, c: `hsl(${Math.random() * 360},90%,60%)` }));
  let f = 0;
  (function tick() {
    x.clearRect(0, 0, c.width, c.height);
    ps.forEach((p) => { p.x += p.vx; p.y += p.vy; p.vy += .35; x.fillStyle = p.c; x.fillRect(p.x, p.y, p.s, p.s); });
    if (++f < 110) requestAnimationFrame(tick); else x.clearRect(0, 0, c.width, c.height);
  })();
}

loadShelves(); loadMine();
