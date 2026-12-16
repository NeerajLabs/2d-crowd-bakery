// Runs web (3000), admin (4000) and worker together for local dev.
const { spawn } = require('child_process');
const env = { ...process.env, ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'bakery123', WORKER_INTERVAL_MS: process.env.WORKER_INTERVAL_MS || '5000' };
for (const [name, file, port] of [['web', 'apps/web/server.js', 3000], ['admin', 'apps/admin/server.js', 4000], ['worker', 'apps/worker/worker.js', 0]]) {
  const p = spawn('node', [file], { env: { ...env, PORT: port || undefined }, stdio: ['ignore', 'pipe', 'pipe'] });
  const pre = `[${name}] `;
  p.stdout.on('data', (d) => process.stdout.write(pre + d));
  p.stderr.on('data', (d) => process.stderr.write(pre + d));
}
