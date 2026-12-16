// WORKER (deploy on Render as a Background Worker): the "bakery ops" executor.
// Every few seconds: reserve a free slot for each new request and generate its vibe-code prompt.
const store = require('../../shared/store');
const INTERVAL = Number(process.env.WORKER_INTERVAL_MS || 15000);

const promptFor = (item, slot) =>
  `Generate a cute 2D SVG/CSS illustration of "${item}" (viewBox 0 0 100 100, flat pastel style, no external assets) and place it in slot "${slot}" of the bakery scene.`;

async function tick() {
  const all = (await store.list()).reverse(); // oldest first
  const taken = new Set(all.filter((r) => r.slot).map((r) => r.slot));
  for (const r of all) {
    if (r.slot) continue;
    const slot = store.SLOTS.find((s) => !taken.has(s));
    if (!slot) { await store.log('worker', 'Bakery is full (30/30). Request waiting.'); break; }
    taken.add(slot);
    await store.update(r.id, { slot, prompt: promptFor(r.item, slot) });
    await store.log('worker', `Reserved ${slot} for "${r.item}" and generated vibe-code prompt`);
    console.log(`reserved ${slot} -> ${r.item}`);
  }
}

async function loop() {
  try { await tick(); } catch (e) { console.error('tick failed', e.message); }
  setTimeout(loop, INTERVAL);
}
console.log(`worker started (db: ${store.kind}, every ${INTERVAL}ms)`);
store.log('worker', 'Worker started').then(loop, loop);
