/**
 * Drives the running Sortilune .exe via CDP and captures wiki-quality
 * screenshots of every chamber with realistic populated state.
 *
 * Run with: $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9222'
 *           node scripts/screenshot-wiki.mjs
 */

import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const ROOT = 'E:/Sortilune';
const EXE = path.join(ROOT, 'sortilune.exe');
const OUT = path.join(ROOT, 'wiki-screenshots');
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORT = { width: 1600, height: 1100 };

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitForDebugger(port, timeoutMs = 20_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const ok = await new Promise((resolve) => {
      const req = http.get(`http://127.0.0.1:${port}/json/version`, (res) => {
        let d = '';
        res.on('data', (c) => d += c);
        res.on('end', () => resolve(res.statusCode === 200));
      });
      req.on('error', () => resolve(false));
      req.setTimeout(800, () => { req.destroy(); resolve(false); });
    });
    if (ok) return true;
    await sleep(300);
  }
  return false;
}

const env = {
  ...process.env,
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9222',
};

console.log('Launching sortilune.exe with remote debugging…');
const child = spawn(EXE, [], { env, detached: false, stdio: 'ignore' });

const ready = await waitForDebugger(9222);
if (!ready) {
  console.error('Could not reach debug port. WebView2 may not be honoring the env var.');
  try { child.kill(); } catch {}
  process.exit(2);
}
console.log('Debug port live.');

const browser = await puppeteer.connect({
  browserURL: 'http://127.0.0.1:9222',
  defaultViewport: null,
});

const pages = await browser.pages();
const page = pages.find((p) => /tauri\.localhost|sortilune/i.test(p.url())) || pages[0];
await page.setViewport(VIEWPORT);
console.log('Connected to:', page.url());
await sleep(600);

// Inject a stylesheet that lets the page itself grow vertically so full-page
// screenshots capture the entire chamber instead of getting clipped by the
// chamber-container's own scroll.
await page.addStyleTag({
  content: `
    body { overflow: visible !important; }
    .chamber-container { overflow: visible !important; height: auto !important; }
  `,
});

async function shoot(name, opts = {}) {
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: !!opts.fullPage });
  console.log('  →', name);
}

async function click(sel, delay = 250) {
  await page.waitForSelector(sel, { timeout: 8000 });
  await page.click(sel);
  await sleep(delay);
}

async function tab(id) {
  // Click the tab and wait for the chamber-changed CustomEvent.
  await page.evaluate((targetId) => {
    return new Promise((resolve) => {
      const handler = (e) => {
        if (e.detail?.id === targetId) {
          document.removeEventListener('chamber-changed', handler);
          resolve();
        }
      };
      document.addEventListener('chamber-changed', handler);
      const btn = document.querySelector(`.tab[data-id="${targetId}"]`);
      if (btn) btn.click();
      // safety timeout
      setTimeout(() => resolve(), 4000);
    });
  }, id);
  await sleep(700);
}

async function collapseIntros() {
  await page.evaluate(() => {
    document.querySelectorAll('details.chamber-intro').forEach((d) => { d.open = false; });
  });
  await sleep(150);
}

async function setText(sel, text) {
  await page.waitForSelector(sel);
  await page.evaluate((s, t) => {
    const el = document.querySelector(s);
    if (!el) return;
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, t);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, sel, text);
}

async function clickByText(rootSel, text) {
  await page.evaluate((r, t) => {
    const root = document.querySelector(r) || document;
    const candidates = root.querySelectorAll('button');
    for (const b of candidates) {
      if (b.textContent.trim().toLowerCase().includes(t.toLowerCase())) {
        b.click();
        return true;
      }
    }
    return false;
  }, rootSel, text);
  await sleep(300);
}

// Warm-up: hit NIST once at startup so the cache is primed and downstream
// chambers don't see a cold-start delay.
async function warmNist() {
  console.log('Warming NIST cache…');
  await tab('lottery');
  await sleep(400);
  // Click coin → flip with preferred chain (NIST first)
  await click('.coin-picker .btn-primary');
  await page.waitForSelector('.coin-result-big', { timeout: 30000 }).catch(() => null);
  await sleep(700);
}

try {
  await warmNist();

  // === 1. ORACLE — Cosmic single draw =================================
  console.log('Oracle (Cosmic single)…');
  await tab('oracle');
  await collapseIntros();
  await page.evaluate(() => {
    for (const p of document.querySelectorAll('.oracle-deck-pill'))
      if (p.textContent.toLowerCase().includes('cosmic') && p.getAttribute('aria-current') !== 'true') p.click();
    for (const b of document.querySelectorAll('.oracle-row .segmented-opt'))
      if (b.textContent.trim().toLowerCase() === 'one card' && b.getAttribute('aria-pressed') !== 'true') b.click();
  });
  await sleep(400);
  await click('.oracle-draw-btn');
  await page.waitForSelector('.oracle-result .oracle-card', { timeout: 25000 });
  await sleep(2000);
  await shoot('01-oracle-cosmic', { fullPage: true });

  // === 2. ORACLE — Tarot single draw (different motif/palette) ========
  console.log('Oracle (Tarot single)…');
  await clickByText('.oracle-result', 'Back');
  await sleep(400);
  await page.evaluate(() => {
    for (const p of document.querySelectorAll('.oracle-deck-pill'))
      if (p.textContent.toLowerCase().includes('tarot') && p.getAttribute('aria-current') !== 'true') p.click();
  });
  await sleep(400);
  await click('.oracle-draw-btn');
  await page.waitForSelector('.oracle-result .oracle-card', { timeout: 25000 });
  await sleep(2000);
  await shoot('02-oracle-tarot', { fullPage: true });

  // === 3. ORACLE — I-Ching single draw ================================
  console.log('Oracle (I-Ching single)…');
  await clickByText('.oracle-result', 'Back');
  await sleep(400);
  await page.evaluate(() => {
    for (const p of document.querySelectorAll('.oracle-deck-pill'))
      if (p.textContent.toLowerCase().includes('i-ching') && p.getAttribute('aria-current') !== 'true') p.click();
  });
  await sleep(400);
  await click('.oracle-draw-btn');
  await page.waitForSelector('.oracle-result .oracle-card', { timeout: 25000 });
  await sleep(2000);
  await shoot('03-oracle-iching', { fullPage: true });

  // === 4. LOTTERY — coin flip =========================================
  console.log('Lottery (coin)…');
  await tab('lottery');
  await click('.lottery-subtab[data-id="coin"]');
  await sleep(500);
  await click('.coin-picker .btn-primary');
  await page.waitForSelector('.coin-result-big', { timeout: 15000 });
  await sleep(2000);
  await shoot('04-lottery-coin', { fullPage: true });

  // === 5. LOTTERY — dice 4d6 ==========================================
  console.log('Lottery (dice)…');
  await click('.lottery-subtab[data-id="dice"]');
  await sleep(500);
  await page.evaluate(() => {
    const inp = document.querySelector('.dice-controls input[type="number"]');
    if (inp) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(inp, '4');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await sleep(500);
  await click('.dice-picker .btn-primary');
  await page.waitForSelector('.dice-result-row', { timeout: 15000 });
  await sleep(2000);
  await shoot('05-lottery-dice', { fullPage: true });

  // === 6. LOTTERY — wheel =============================================
  console.log('Lottery (wheel)…');
  await click('.lottery-subtab[data-id="wheel"]');
  await sleep(500);
  await page.evaluate(() => {
    const ta = document.querySelector('.wheel-picker textarea');
    if (ta) {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, 'Yes\nNo\nAsk again later\nGo for a walk first');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await sleep(400);
  await click('.wheel-picker .btn-primary');
  await page.waitForSelector('.wheel-winner-big', { timeout: 15000 });
  await sleep(2500);
  await shoot('06-lottery-wheel', { fullPage: true });

  // === 7. DECIDER — high-stakes ========================================
  console.log('Decider…');
  await tab('decider');
  await setText('.decider-input textarea.textarea', 'Should the team ship the migration today, or wait one more sprint?');
  await page.evaluate(() => {
    const opts = document.querySelectorAll('.option-row input[type="text"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    if (opts[0]) { setter.call(opts[0], 'Ship today — momentum carries.'); opts[0].dispatchEvent(new Event('input', { bubbles: true })); }
    if (opts[1]) { setter.call(opts[1], 'Wait one sprint — close the loose ends.'); opts[1].dispatchEvent(new Event('input', { bubbles: true })); }
    for (const b of document.querySelectorAll('.decider-input .segmented .segmented-opt'))
      if (b.textContent.trim().toLowerCase() === 'high stakes' && b.getAttribute('aria-pressed') !== 'true') b.click();
  });
  await sleep(500);
  await click('.decider-input .btn-primary');
  await page.waitForSelector('.cert', { timeout: 25000 });
  await sleep(2000);
  await shoot('07-decider', { fullPage: true });

  // === 8. DIARY =======================================================
  console.log('Diary…');
  await tab('diary');
  await collapseIntros();
  const hasPrompt = await page.evaluate(() => !!document.querySelector('.diary-prompt-card'));
  if (!hasPrompt) {
    await click('.diary-no-prompt .btn-primary');
    await page.waitForSelector('.diary-prompt-card', { timeout: 25000 });
    await sleep(1500);
  }
  await page.waitForSelector('.diary-textarea', { timeout: 8000 });
  await setText('.diary-textarea',
    'The light through the kitchen window today was that early-November color — \n' +
    'soft amber, no shadow with crisp edges. I noticed the wood floorboards have\n' +
    'a grain that runs perpendicular to the way I always assumed.\n\n' +
    'Three things I almost overlooked:\n' +
    '- the dust on the highest shelf, suspended in that one beam of light\n' +
    '- a tiny crack along the doorway lintel\n' +
    '- how quiet the dishwasher actually is in its last cycle\n');
  await sleep(500);
  await shoot('08-diary', { fullPage: true });

  // === 9. CONSTRAINT ==================================================
  console.log('Constraint…');
  await tab('constraint');
  await collapseIntros();
  await sleep(300);
  // Find the "Draw a constraint" big button anywhere in the chamber frame.
  const drewConstraint = await page.evaluate(() => {
    for (const b of document.querySelectorAll('.chamber-frame .btn-primary.btn-big')) {
      if (b.textContent.toLowerCase().includes('draw a constraint')) { b.click(); return true; }
    }
    return false;
  });
  console.log('  draw button clicked:', drewConstraint);
  await page.waitForSelector('.constraint-result', { timeout: 20000 });
  await sleep(2000);
  await shoot('09-constraint', { fullPage: true });

  // === 10. CANVAS — Constellation ====================================
  console.log('Canvas (constellation)…');
  await tab('canvas');
  await sleep(400);
  await page.evaluate(() => {
    for (const pill of document.querySelectorAll('.canvas-type-pill'))
      if (pill.textContent.toLowerCase().includes('constellation')) pill.click();
  });
  await sleep(400);
  await click('.canvas-config .btn-primary');
  await page.waitForSelector('.canvas-art .canvas-svg', { timeout: 25000 });
  await sleep(2500);
  await shoot('10-canvas-constellation', { fullPage: true });

  // === 11. CANVAS — Voronoi ==========================================
  console.log('Canvas (voronoi)…');
  await page.evaluate(() => {
    for (const pill of document.querySelectorAll('.canvas-type-pill'))
      if (pill.textContent.toLowerCase().includes('voronoi')) pill.click();
  });
  await sleep(400);
  await click('.canvas-config .btn-primary');
  // Wait for SVG to update (the canvas-art innerHTML is replaced)
  await sleep(3500);
  await shoot('11-canvas-voronoi', { fullPage: true });

  // === 12. CANVAS — Particle traces ==================================
  console.log('Canvas (particles)…');
  await page.evaluate(() => {
    for (const pill of document.querySelectorAll('.canvas-type-pill'))
      if (pill.textContent.toLowerCase().includes('particle')) pill.click();
  });
  await sleep(400);
  await click('.canvas-config .btn-primary');
  await sleep(3500);
  await shoot('12-canvas-particles', { fullPage: true });

  // === 13. SYMPHONY ===================================================
  console.log('Symphony (playing)…');
  await tab('symphony');
  await collapseIntros();
  await sleep(500);
  // Click the big primary button in the controls panel
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('.symphony-controls .btn-primary')) {
      if (b.textContent.trim().toLowerCase() === 'play') { b.click(); return; }
    }
  });
  console.log('  waiting for opening invocation + planet to populate (~16s)…');
  await sleep(16000);
  await shoot('13-symphony', { fullPage: true });
  // Stop it so audio doesn't keep going
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('.symphony-controls .btn-primary')) {
      if (b.textContent.trim().toLowerCase() === 'stop') b.click();
    }
  });
  await sleep(800);

  // === 14. BEACON ====================================================
  console.log('Beacon (sealing)…');
  await tab('beacon');
  await collapseIntros();
  await sleep(300);
  await setText('.beacon-textarea',
    "I predict that the migration will succeed without rollback, that the\n" +
    "memory footprint will land within 6% of the existing baseline, and that\n" +
    "the team will not need to extend Friday — though we'll come close.\n\n" +
    "If this is true, this entry was sealed before the result was known.");
  await sleep(500);
  // Click Seal button (big primary inside beacon-panel)
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('.beacon-panel .btn-primary.btn-big')) {
      if (b.textContent.trim().toLowerCase().includes('seal')) { b.click(); return; }
    }
  });
  // Longer wait — NIST can be slow
  const sealed = await page.waitForSelector('.sealed-badge', { timeout: 45000 }).catch(() => null);
  if (!sealed) {
    console.warn('  WARNING: Beacon seal did not complete in 45s — screenshotting current state');
  } else {
    await sleep(2000);
  }
  await shoot('14-beacon', { fullPage: true });

  // === 15. ARCHIVE ===================================================
  console.log('Archive…');
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('.topbar-right button')) if (b.title === 'Archive') b.click();
  });
  await sleep(2500);
  await shoot('15-archive', { fullPage: true });

  // === 16. SETTINGS — Test sources ===================================
  console.log('Settings…');
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('.topbar-right button')) if (b.title === 'Settings') b.click();
  });
  await sleep(900);
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('.settings-panel button'))
      if (b.textContent.trim().toLowerCase().includes('test all sources')) b.click();
  });
  console.log('  waiting for source tests (~22s)…');
  await sleep(22000);
  await shoot('16-settings', { fullPage: false }); // fullPage on overlay would capture huge backdrop

  // === 17. HERO — Oracle with intro panel open (good landing card) ===
  console.log('Hero (Oracle landing with intro)…');
  await page.evaluate(() => { document.querySelector('.settings-overlay')?.remove(); });
  await sleep(300);
  await tab('oracle');
  // Make sure the back button is clicked if there's a result panel
  await page.evaluate(() => {
    const back = [...document.querySelectorAll('.oracle-result button')].find(b => /back/i.test(b.textContent));
    if (back) back.click();
  });
  await sleep(500);
  await page.evaluate(() => {
    document.querySelectorAll('details.chamber-intro').forEach((d) => { d.open = true; });
  });
  await sleep(400);
  await shoot('00-hero-oracle-intro', { fullPage: true });

  console.log('\nAll screenshots written to:', OUT);
} catch (err) {
  console.error('FAILED:', err);
  try { await page.screenshot({ path: path.join(OUT, '_failure.png'), fullPage: false }); } catch {}
  process.exitCode = 1;
} finally {
  try { browser.disconnect(); } catch {}
  await sleep(400);
  try { child.kill(); } catch {}
  setTimeout(() => process.exit(process.exitCode || 0), 500);
}
