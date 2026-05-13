import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import path from 'node:path';
import http from 'node:http';

const EXE = 'E:/Sortilune/sortilune.exe';
const OUT = 'E:/Sortilune/wiki-screenshots/14-beacon.png';

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitForDebugger(port, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const ok = await new Promise((resolve) => {
      const req = http.get(`http://127.0.0.1:${port}/json/version`, (res) => resolve(res.statusCode === 200));
      req.on('error', () => resolve(false));
      req.setTimeout(800, () => { req.destroy(); resolve(false); });
    });
    if (ok) return true;
    await sleep(300);
  }
  return false;
}

const env = { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9222' };
console.log('Launching sortilune.exe…');
const child = spawn(EXE, [], { env, detached: false, stdio: 'ignore' });
const ready = await waitForDebugger(9222);
if (!ready) { console.error('No debug port'); child.kill(); process.exit(2); }

const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9222', defaultViewport: null });
const pages = await browser.pages();
const page = pages.find((p) => /tauri\.localhost|sortilune/i.test(p.url())) || pages[0];
await page.setViewport({ width: 1600, height: 1100 });
await sleep(800);
await page.addStyleTag({ content: 'body{overflow:visible !important;} .chamber-container{overflow:visible !important;height:auto !important;}' });

try {
  // Warm up NIST by hitting Lottery coin first (which uses preferred chain = NIST first)
  console.log('Warming NIST through coin flip…');
  await page.evaluate(() => document.querySelector('.tab[data-id="lottery"]').click());
  await sleep(1500);
  // Try a few coin flips to populate cache
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => {
      const b = document.querySelector('.coin-picker .btn-primary');
      if (b && !b.disabled) b.click();
    });
    await sleep(4000);
  }

  // Navigate to Beacon
  console.log('Beacon…');
  await page.evaluate(() => document.querySelector('.tab[data-id="beacon"]').click());
  await sleep(1200);
  await page.evaluate(() => document.querySelectorAll('details.chamber-intro').forEach((d) => d.open = false));
  await sleep(300);

  // Type the entry
  await page.evaluate(() => {
    const ta = document.querySelector('.beacon-textarea');
    if (!ta) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta,
      "I predict that the migration will succeed without rollback, that the\n" +
      "memory footprint will land within 6% of the existing baseline, and that\n" +
      "the team will not need to extend Friday — though we'll come close.\n\n" +
      "If this is true, this entry was sealed before the result was known.");
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await sleep(500);

  // Click Seal
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('.beacon-panel .btn-primary.btn-big')) {
      if (b.textContent.trim().toLowerCase().includes('seal')) { b.click(); return; }
    }
  });
  console.log('Sealing (up to 90 s)…');
  const sealed = await page.waitForSelector('.sealed-badge', { timeout: 90000 }).catch((e) => { console.error('  seal wait:', e.message); return null; });
  if (sealed) {
    console.log('  sealed.');
    await sleep(2500);
  } else {
    console.log('  did not seal — capturing current state anyway.');
  }

  await page.screenshot({ path: OUT, fullPage: true });
  console.log('  →', OUT);
} catch (err) {
  console.error('FAILED:', err);
  await page.screenshot({ path: OUT, fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  try { browser.disconnect(); } catch {}
  await sleep(400);
  try { child.kill(); } catch {}
  setTimeout(() => process.exit(process.exitCode || 0), 500);
}
