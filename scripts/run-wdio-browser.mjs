import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = process.cwd();
const viteEntry = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const wdioEntry = fileURLToPath(new URL('../node_modules/@wdio/cli/bin/wdio.js', import.meta.url));
const children = new Set();
mkdirSync('artifacts/screenshots', { recursive: true });

function launch(args) {
  const child = spawn(process.execPath, args, {
    cwd: root,
    env: { ...process.env, TAURI_DEV_HOST: '127.0.0.1' },
    stdio: 'inherit',
    windowsHide: true,
    detached: process.platform !== 'win32',
  });
  children.add(child);
  child.once('exit', () => children.delete(child));
  return child;
}

async function stop(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
  } else {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already stopped */ }
  }
}

async function waitForServer(url, child, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Vite exited before becoming ready (${child.exitCode})`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) return;
    } catch {
      // Keep polling within the bounded readiness window.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Vite did not become ready within ${timeoutMs} ms`);
}

let interrupted = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    interrupted = true;
    await Promise.all([...children].map(stop));
    process.exitCode = 130;
  });
}

const vite = launch([viteEntry, '--host', '127.0.0.1']);
try {
  await waitForServer('http://127.0.0.1:1420', vite);
  const configPath = process.argv[2] || process.env.SORTILUNE_WDIO_CONFIG || 'wdio.browser.conf.mjs';
  const wdio = launch([wdioEntry, 'run', configPath]);
  const exitCode = await new Promise((resolve, reject) => {
    wdio.once('error', reject);
    wdio.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
  if (!interrupted) process.exitCode = exitCode;
} finally {
  await stop(vite);
}
