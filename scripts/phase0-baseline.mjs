/**
 * Reproducible Phase 0 renderer baseline for the optimized Windows build.
 *
 * The harness launches the checked-in portable executable with an isolated
 * application-data directory, connects to its WebView2 renderer over the
 * local DevTools endpoint, captures the required initial surfaces in all
 * themes, and records layout/navigation measurements as JSON.
 *
 * Run after `npm run tauri:build:portable`:
 *   npm run baseline:capture
 */

import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const ROOT = process.cwd();
const EXE = path.resolve(
  process.env.SORTILUNE_EXE || path.join(ROOT, '.tmp', 'phase0-target', 'release', 'sortilune.exe'),
);
const OUTPUT_DIR = path.resolve(
  process.env.SORTILUNE_BASELINE_OUTPUT || path.join(ROOT, 'docs', 'baseline', 'screenshots', 'phase-0'),
);
const BASELINE_IDENTIFIER = 'com.sortilune.desktop.baseline';
const BASELINE_APP_DATA_DIR = process.platform === 'win32' && process.env.APPDATA
  ? path.resolve(process.env.APPDATA, BASELINE_IDENTIFIER)
  : null;
const BASELINE_LOCAL_DATA_DIR = process.platform === 'win32' && process.env.LOCALAPPDATA
  ? path.resolve(process.env.LOCALAPPDATA, BASELINE_IDENTIFIER)
  : null;
const DEBUG_PORT = Number(process.env.SORTILUNE_DEBUG_PORT || 9222);
const BASELINE_MODE = process.env.SORTILUNE_BASELINE_MODE || 'full';
const APPEND_TO_BASELINE = process.env.SORTILUNE_BASELINE_APPEND === '1';
// The reproducible baseline is offline by default so native HTTP failure and
// system-entropy fallback states do not depend on public-service availability.
// Set the variable to an empty string explicitly to record a live-network run.
const PROXY_SETTING = process.env.SORTILUNE_BASELINE_OFFLINE_PROXY;
const OFFLINE_PROXY = PROXY_SETTING === 'none'
  ? ''
  : PROXY_SETTING ?? 'http://127.0.0.1:9';
const VIEWPORT = Object.freeze({ width: 1480, height: 920, deviceScaleFactor: 1 });
const THEMES = Object.freeze([
  { id: 'cosmic-dark', slug: 'dark' },
  { id: 'cosmic-light', slug: 'light' },
  { id: 'high-contrast', slug: 'contrast' },
]);
const ROUTES = Object.freeze([
  'oracle',
  'decider',
  'diary',
  'constraint',
  'canvas',
  'symphony',
  'beacon',
  'lottery',
]);
const EXPECTED_CONSOLE_ERROR_PATTERNS = Object.freeze([
  /Failed to navigate to chamber beacon/i,
  /oracle draw failed.*no requested sources are enabled/i,
  /constraint draw failed.*no requested sources are enabled/i,
  /decide failed/i,
]);
const EXPECTED_REQUEST_FAILURE_PATTERNS = Object.freeze([
  /\/assets\/beacon-[^/]+\.js$/i,
]);

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function assertWorkspacePath(candidate, label) {
  const relative = path.relative(ROOT, candidate);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`${label} must remain inside the workspace: ${candidate}`);
  }
}

function assertBaselineDataPath(candidate, parentDirectory, label) {
  if (!candidate || !parentDirectory) {
    throw new Error(`The Phase 0 native capture currently requires Windows ${label}.`);
  }
  const expectedParent = path.resolve(parentDirectory).toLowerCase();
  if (path.dirname(candidate).toLowerCase() !== expectedParent || path.basename(candidate) !== BASELINE_IDENTIFIER) {
    throw new Error(`Refusing to clean unexpected baseline ${label} path: ${candidate}`);
  }
}

function percentile(sortedValues, fraction) {
  if (!sortedValues.length) return null;
  const index = Math.min(sortedValues.length - 1, Math.ceil(sortedValues.length * fraction) - 1);
  return sortedValues[index];
}

function summarize(values) {
  const sorted = [...values].sort((left, right) => left - right);
  return {
    count: sorted.length,
    median_ms: percentile(sorted, 0.5),
    p95_ms: percentile(sorted, 0.95),
    maximum_ms: sorted.at(-1) ?? null,
    samples_ms: values,
  };
}

function requestJson(url) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => {
        if (response.statusCode !== 200) {
          reject(new Error(`GET ${url} returned ${response.statusCode}`));
          return;
        }
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(new Error(`GET ${url} returned invalid JSON: ${error.message}`));
        }
      });
    });
    request.on('error', reject);
    request.setTimeout(800, () => request.destroy(new Error(`GET ${url} timed out`)));
  });
}

async function waitForDebugger(timeoutMilliseconds = 20_000) {
  const deadline = Date.now() + timeoutMilliseconds;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      await requestJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
      return;
    } catch (error) {
      lastError = error;
      await sleep(250);
    }
  }
  throw new Error(`WebView2 debugger did not become ready: ${lastError?.message || 'unknown error'}`);
}

async function waitForRoute(page, route, trigger) {
  const changed = page.evaluate((expectedRoute) => new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      document.removeEventListener('chamber-changed', onChanged);
      reject(new Error(`Timed out waiting for ${expectedRoute}`));
    }, 10_000);
    function onChanged(event) {
      if (event.detail?.id !== expectedRoute) return;
      clearTimeout(timeout);
      document.removeEventListener('chamber-changed', onChanged);
      resolve(performance.now());
    }
    document.addEventListener('chamber-changed', onChanged);
  }), route);
  const startedAt = await page.evaluate(() => performance.now());
  await trigger();
  const interactiveAt = await changed;
  await waitForVisualReady(page);
  const readyAt = await page.evaluate(() => performance.now());
  return {
    interactive_ms: Number((interactiveAt - startedAt).toFixed(2)),
    visual_ready_ms: Number((readyAt - startedAt).toFixed(2)),
  };
}

async function navigate(page, route) {
  const current = await page.$eval('.tab[aria-selected="true"]', (element) => element.dataset.id).catch(() => null);
  if (current === route) return { interactive_ms: 0, visual_ready_ms: 0 };
  return waitForRoute(page, route, () => page.$eval(
    `.tab[data-id="${route}"]`,
    (element) => element.click(),
  ));
}

async function setTheme(page, theme) {
  const settingsOpen = Boolean(await page.$('.settings-panel'));
  if (settingsOpen) {
    const labels = {
      'cosmic-dark': 'Dark',
      'cosmic-light': 'Light',
      'high-contrast': 'High contrast',
    };
    await page.$eval('.settings-panel', (panel, expected) => {
      const button = [...panel.querySelectorAll('.segmented-opt')]
        .find((candidate) => candidate.textContent?.trim() === expected);
      if (!button) throw new Error(`Theme button not found: ${expected}`);
      button.click();
    }, labels[theme]);
  } else {
    await page.$eval(`[data-theme-id="${theme}"]`, (element) => element.click());
  }
  await page.waitForFunction((expected) => document.documentElement.dataset.theme === expected, {}, theme);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function waitForVisualReady(page) {
  await page.waitForFunction(() => {
    const root = document.getElementById('chamber-root');
    if (!root?.firstElementChild || !root.textContent?.trim()) return false;
    return [...root.querySelectorAll('.reveal')]
      .every((element) => Number.parseFloat(getComputedStyle(element).opacity) >= 0.99);
  }, { timeout: 3_000 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function layoutSnapshot(page, label, theme) {
  return page.evaluate(({ stateLabel, themeId }) => {
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = document.documentElement.clientHeight;
    const interactiveSelector = 'button, input, select, textarea, [role="tab"], [tabindex]:not([tabindex="-1"])';
    const visible = (element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };
    const clippedControls = [...document.querySelectorAll(interactiveSelector)]
      .filter(visible)
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          label: element.getAttribute('aria-label') || element.title || element.textContent?.trim().slice(0, 80) || '',
          left: Number(rect.left.toFixed(2)),
          right: Number(rect.right.toFixed(2)),
          top: Number(rect.top.toFixed(2)),
          bottom: Number(rect.bottom.toFixed(2)),
        };
      })
      .filter((item) => item.left < 0 || item.right > viewportWidth || item.top < 0 || item.bottom > viewportHeight);
    return {
      label: stateLabel,
      theme: themeId,
      viewport: { width: viewportWidth, height: viewportHeight },
      document: {
        scroll_width: document.documentElement.scrollWidth,
        scroll_height: document.documentElement.scrollHeight,
        horizontal_overflow: document.documentElement.scrollWidth > viewportWidth,
      },
      chamber_root: (() => {
        const element = document.getElementById('chamber-root');
        return element ? {
          client_width: element.clientWidth,
          scroll_width: element.scrollWidth,
          client_height: element.clientHeight,
          scroll_height: element.scrollHeight,
          horizontal_overflow: element.scrollWidth > element.clientWidth,
        } : null;
      })(),
      clipped_controls: clippedControls,
      selected_tab_count: document.querySelectorAll('.tab[aria-selected="true"]').length,
      tabbable_tab_count: [...document.querySelectorAll('.tab')].filter((element) => element.tabIndex === 0).length,
      focused_element: document.activeElement ? {
        tag: document.activeElement.tagName.toLowerCase(),
        label: document.activeElement.getAttribute('aria-label') || document.activeElement.title || document.activeElement.textContent?.trim().slice(0, 80) || '',
      } : null,
      theme_indicators: {
        document_theme: document.documentElement.dataset.theme || null,
        topbar_pressed: [...document.querySelectorAll('[data-theme-id][aria-pressed="true"]')]
          .map((element) => element.getAttribute('data-theme-id')),
        settings_pressed: [...document.querySelectorAll('.settings-panel .segmented-opt[aria-pressed="true"]')]
          .map((element) => element.textContent?.trim() || ''),
      },
    };
  }, { stateLabel: label, themeId: theme });
}

async function capture(page, report, { theme, route, state = 'initial' }) {
  await waitForVisualReady(page);
  const viewport = page.viewport() || VIEWPORT;
  const scale = Math.round((viewport.deviceScaleFactor || 1) * 100);
  const filename = `p0-${theme}-${route}-${state}-${viewport.width}x${viewport.height}-${scale}.png`;
  const outputPath = path.join(OUTPUT_DIR, filename);
  await page.screenshot({ path: outputPath, type: 'png', fullPage: false });
  const layout = await layoutSnapshot(page, `${route}:${state}`, theme);
  report.captures.push({
    filename,
    route,
    state,
    theme,
    viewport: { width: viewport.width, height: viewport.height },
    scale_percent: scale,
    focused_element: layout.focused_element,
    evidence_source: route === 'diary' && state !== 'initial'
      ? 'isolated optimized native WebView2 renderer with labeled deterministic Diary prompt fixture'
      : 'isolated optimized native WebView2 renderer',
    automated_review: (
      !layout.document.horizontal_overflow
      && !layout.chamber_root?.horizontal_overflow
      && layout.selected_tab_count <= 1
    ) ? 'pass' : 'review',
  });
  report.layouts.push(layout);
}

async function captureRouteLoadFailure(page, report, client) {
  await client.send('Network.enable');
  await client.send('Network.setBlockedURLs', { urls: ['*beacon-*.js'] });
  await page.$eval('.tab[data-id="beacon"]', (button) => button.click());
  await page.waitForFunction(() => /Could not open beacon/i.test(
    document.querySelector('#chamber-root')?.textContent || ''
  ), { timeout: 15_000 });
  await captureAcrossThemes(page, report, 'shell', 'route-load-error');
  await client.send('Network.setBlockedURLs', { urls: [] });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.tab[data-id="oracle"]', { timeout: 15_000 });
  await page.addStyleTag({ content: '#starfield { display: none !important; }' });
  await navigate(page, 'oracle');
}

async function captureAcrossThemes(page, report, route, state) {
  for (const theme of THEMES) {
    await setTheme(page, theme.id);
    await capture(page, report, { theme: theme.slug, route, state });
  }
  await setTheme(page, 'cosmic-dark');
}

async function setValue(page, selector, value, index = 0) {
  await page.$$eval(selector, (elements, input) => {
    const element = elements[input.index];
    if (!element) throw new Error(`No element at index ${input.index}`);
    const prototype = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    if (!setter) throw new Error('The selected element has no value setter');
    setter.call(element, input.value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }, { index, value });
}

async function clickButtonByText(page, scope, text) {
  const clicked = await page.$eval(scope, (root, expected) => {
    const button = [...root.querySelectorAll('button')]
      .find((candidate) => candidate.textContent?.trim().toLowerCase().includes(expected.toLowerCase()));
    if (!button) return false;
    button.click();
    return true;
  }, text);
  if (!clicked) throw new Error(`Could not find button containing "${text}" in ${scope}`);
}

async function waitForChangedText(page, selector, previousText, timeout = 45_000) {
  await page.waitForFunction((target, previous) => {
    const current = document.querySelector(target)?.textContent?.trim() || '';
    return current && current !== previous;
  }, { timeout }, selector, previousText);
  await waitForVisualReady(page);
}

async function captureTransientFailureAcrossThemes(page, report, route, state, pattern, trigger) {
  for (const theme of THEMES) {
    await setTheme(page, theme.id);
    await page.$$eval('.toast-danger', (toasts, source) => {
      const matcher = new RegExp(source, 'i');
      for (const toast of toasts) {
        if (matcher.test(toast.textContent || '')) toast.dataset.phase0Existing = 'true';
      }
    }, pattern);
    await trigger(theme);
    await page.waitForFunction((source) => {
      const matcher = new RegExp(source, 'i');
      return [...document.querySelectorAll('.toast-danger')]
        .some((toast) => matcher.test(toast.textContent || '') && toast.dataset.phase0Existing !== 'true');
    }, { timeout: 20_000 }, pattern);
    await capture(page, report, { theme: theme.slug, route, state });
  }
  await setTheme(page, 'cosmic-dark');
}

async function setAllEntropySources(page, enabled) {
  await page.$eval('.topbar-right button[title="Settings"]', (button) => button.click());
  await page.waitForSelector('.settings-panel');
  await page.$$eval('.settings-panel .sources-list input[type="checkbox"]', (inputs, checked) => {
    for (const input of inputs) {
      if (input.checked !== checked) input.click();
    }
  }, enabled);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.settings-panel', { hidden: true });
}

async function setEntropySource(page, sourceId, enabled) {
  await page.$eval('.topbar-right button[title="Settings"]', (button) => button.click());
  await page.waitForSelector('.settings-panel');
  await page.$$eval('.settings-panel .source-row', (rows, input) => {
    const row = rows.find((candidate) => candidate.textContent?.includes(input.source));
    const checkbox = row?.querySelector('input[type="checkbox"]');
    if (!checkbox) throw new Error(`Source checkbox not found: ${input.source}`);
    if (checkbox.checked !== input.enabled) checkbox.click();
  }, { source: sourceId, enabled });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.settings-panel', { hidden: true });
}

async function readLatestBeaconEntry() {
  const directory = path.join(BASELINE_APP_DATA_DIR, 'archive', 'beacon');
  const names = (await readdir(directory)).filter((name) => name.endsWith('.json')).sort();
  if (!names.length) throw new Error('No isolated Beacon entry was saved');
  return readFile(path.join(directory, names.at(-1)), 'utf8');
}

async function ensureSyntheticDiaryPrompt(page) {
  await navigate(page, 'diary');
  if (await page.$('.diary-prompt-card')) return;
  const date = await page.$eval('.diary-header input[type="date"]', (input) => input.value);
  await page.evaluate((fixtureDate) => {
    const key = 'sortilune.diary.prompts.v1';
    const prompts = JSON.parse(localStorage.getItem(key) || '{}');
    const timestamp = new Date().toISOString();
    prompts[fixtureDate] = {
      date: fixtureDate,
      question: 'What did an old room teach you about how rooms should feel?',
      word: 'skein',
      number: 12,
      color: '#7a8fa8',
      direction: 'NW',
      drawn_at: timestamp,
      added_late: false,
      provenance: {
        source_id: 'system',
        source_name: 'Synthetic Phase 0 fixture',
        flavor: 'system',
        description: 'Deterministic offline screenshot fixture; no external source was contacted.',
        fetched_at: timestamp,
        raw: '00'.repeat(64),
        signature: null,
        extra: { fixture: 'phase-0-diary' },
      },
    };
    localStorage.setItem(key, JSON.stringify(prompts));
  }, date);
  await navigate(page, 'oracle');
  await navigate(page, 'diary');
  await page.waitForSelector('.diary-prompt-card');
}

async function captureInitialMatrix(page, report) {
  for (const theme of THEMES) {
    await setTheme(page, theme.id);
    for (const route of ROUTES) {
      await navigate(page, route);
      await capture(page, report, { theme: theme.slug, route });
    }

    await page.$eval('.topbar-right button[title="Archive"]', (element) => element.click());
    await page.waitForFunction(() => /Archive/i.test(document.querySelector('#chamber-root')?.textContent || ''));
    await capture(page, report, { theme: theme.slug, route: 'archive' });

    await page.$eval('.topbar-right button[title="Settings"]', (element) => element.click());
    await page.waitForSelector('.settings-panel');
    await capture(page, report, { theme: theme.slug, route: 'settings' });
    await page.keyboard.press('Escape');
    await page.waitForSelector('.settings-panel', { hidden: true });
  }
}

async function captureResultMatrix(page, report) {
  await setTheme(page, 'cosmic-dark');

  await navigate(page, 'oracle');
  const oracleStates = [
    { deck: 'cosmic', spread: 'one card', state: 'cosmic-one-result', count: 1 },
    { deck: 'tarot', spread: 'three cards', state: 'tarot-three-result', count: 3 },
    { deck: 'i-ching', spread: 'one card', state: 'i-ching-result', count: 1 },
    { deck: 'runes', spread: 'one card', state: 'runes-result', count: 1 },
  ];
  for (const oracleState of oracleStates) {
    if (await page.$('.oracle-result')) await clickButtonByText(page, '.oracle-result', 'Back');
    await page.$$eval('.oracle-deck-pill', (buttons, expected) => {
      buttons.find((button) => button.textContent?.toLowerCase().includes(expected))?.click();
    }, oracleState.deck);
    await page.$$eval('.oracle-row .segmented-opt', (buttons, expected) => {
      buttons.find((button) => button.textContent?.trim().toLowerCase() === expected)?.click();
    }, oracleState.spread);
    await page.$eval('.oracle-draw-btn', (button) => button.click());
    await page.waitForFunction((expectedCount) => (
      document.querySelectorAll('.oracle-result .oracle-card').length === expectedCount
    ), { timeout: 45_000 }, oracleState.count);
    await captureAcrossThemes(page, report, 'oracle', oracleState.state);
  }

  await navigate(page, 'decider');
  await setValue(page, '.decider-input textarea', 'Should the team ship the migration today or wait one more sprint?');
  await setValue(page, '.option-row input[type="text"]', 'Ship today', 0);
  await setValue(page, '.option-row input[type="text"]', 'Wait one sprint', 1);
  await page.select('.decider-input select', 'system');
  await page.$eval('.decider-input .btn-primary', (button) => button.click());
  await page.waitForSelector('.cert', { timeout: 45_000 });
  await captureAcrossThemes(page, report, 'decider', 'casual-result');

  await page.$eval('.decider-input input[type="checkbox"]', (input) => input.click());
  await setValue(page, '.option-row input[type="number"]', '3', 0);
  await setValue(page, '.option-row input[type="number"]', '1', 1);
  let receiptText = await page.$eval('.cert', (element) => element.textContent || '');
  await page.$eval('.decider-input .btn-primary', (button) => button.click());
  await waitForChangedText(page, '.cert', receiptText);
  await captureAcrossThemes(page, report, 'decider', 'weighted-result');
  receiptText = await page.$eval('.cert', (element) => element.textContent || '');
  await page.$eval('.decider-input .btn-primary', (button) => button.click());
  await waitForChangedText(page, '.cert', receiptText);
  await captureAcrossThemes(page, report, 'decider', 'reroll-relation');
  await page.$eval('.cert .row.center', (element) => element.scrollIntoView({ block: 'end' }));
  await captureAcrossThemes(page, report, 'decider', 'receipt-actions-visible');

  await ensureSyntheticDiaryPrompt(page);
  await captureAcrossThemes(page, report, 'diary', 'generated-prompt');
  await setValue(page, '.diary-textarea', 'Synthetic Phase 0 entry. The quiet detail was the changing angle of light.');
  await sleep(700);
  await captureAcrossThemes(page, report, 'diary', 'edited-entry');
  await setValue(page, '.diary-header input[type="date"]', '2026-07-09');
  await sleep(500);
  await captureAcrossThemes(page, report, 'diary', 'historical-date');
  const diaryCurrentDate = await page.$eval('.diary-header input[type="date"]', (input) => input.max);
  await setValue(page, '.diary-header input[type="date"]', diaryCurrentDate);
  await page.waitForSelector('.diary-textarea');

  await navigate(page, 'constraint');
  await page.$eval('.btn-primary.btn-big', (button) => button.click());
  await page.waitForSelector('.constraint-result', { timeout: 45_000 });
  await captureAcrossThemes(page, report, 'constraint', 'drawn-result');
  const constraintText = await page.$eval('.constraint-result', (element) => element.textContent || '');
  await clickButtonByText(page, '.constraint-result', 'Pass');
  await waitForChangedText(page, '.constraint-result', constraintText);
  await captureAcrossThemes(page, report, 'constraint', 'passed-result');
  await clickButtonByText(page, '.constraint-result', 'Accept and archive');
  await page.waitForFunction(() => [...document.querySelectorAll('.toast-success')]
    .some((toast) => /saved/i.test(toast.textContent || '')), { timeout: 15_000 });
  await captureAcrossThemes(page, report, 'constraint', 'accepted-result');

  await navigate(page, 'canvas');
  for (const canvasState of [
    { label: 'Constellation', state: 'constellation-result' },
    { label: 'Voronoi', state: 'voronoi-result' },
    { label: 'Particle', state: 'particles-result' },
  ]) {
    await page.$$eval('.canvas-type-pill', (buttons, expected) => {
      buttons.find((button) => button.textContent?.toLowerCase().includes(expected.toLowerCase()))?.click();
    }, canvasState.label);
    await page.$eval('.canvas-config .btn-primary', (button) => button.click());
    await page.waitForSelector('.canvas-art .canvas-svg', { timeout: 45_000 });
    await sleep(500);
    await captureAcrossThemes(page, report, 'canvas', canvasState.state);
  }

  await navigate(page, 'symphony');
  await clickButtonByText(page, '.symphony-controls', 'Play');
  await page.waitForFunction(() => [...document.querySelectorAll('.symphony-controls button')]
    .some((button) => /stop/i.test(button.textContent || '')), { timeout: 45_000 });
  await sleep(16_000);
  await captureAcrossThemes(page, report, 'symphony', 'running');
  await clickButtonByText(page, '.symphony-controls', 'Stop');
  await page.waitForFunction(() => [...document.querySelectorAll('.symphony-controls button')]
    .some((button) => /^play$/i.test(button.textContent?.trim() || '')), { timeout: 15_000 });
  await captureAcrossThemes(page, report, 'symphony', 'stopped-session');

  await navigate(page, 'beacon');
  await setValue(page, '.beacon-textarea', 'Synthetic Phase 0 checksum entry for renderer verification.');
  await page.waitForFunction(() => !document.querySelector('[data-action="create-checksum"]')?.disabled);
  await clickButtonByText(page, '.beacon-panel', 'Create checksum');
  await page.waitForFunction(() => (
    Boolean(document.querySelector('.sealed-badge'))
    || /checksum failed/i.test(document.querySelector('.toast-danger')?.textContent || '')
  ), { timeout: 45_000 });
  const beaconSealed = Boolean(await page.$('.sealed-badge'));
  await captureAcrossThemes(page, report, 'beacon', beaconSealed ? 'checksum-created' : 'source-failure');
  let beaconEntryJson = null;
  if (beaconSealed) {
    await clickButtonByText(page, '.sealed-view', 'Save checksum entry');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast-success')]
      .some((toast) => /saved/i.test(toast.textContent || '')), { timeout: 15_000 });
    beaconEntryJson = await readLatestBeaconEntry();
  }

  await page.$$eval('.chamber-header .segmented-opt', (buttons) => {
    buttons.find((button) => /verify an entry/i.test(button.textContent || ''))?.click();
  });
  await page.waitForSelector('.beacon-panel textarea');
  if (beaconEntryJson) {
    await setValue(page, '.beacon-panel textarea', beaconEntryJson);
    await clickButtonByText(page, '.beacon-panel', 'Verify');
    await page.waitForFunction(() => {
      const text = document.querySelector('.verify-result')?.textContent || '';
      return text && !/verifying/i.test(text);
    }, { timeout: 30_000 });
    const success = /checksum matches/i.test(await page.$eval('.verify-result', (element) => element.textContent || ''));
    await captureAcrossThemes(page, report, 'beacon', success ? 'verification-success' : 'verification-source-failure');

    const mismatch = JSON.parse(beaconEntryJson);
    mismatch.entry_hash = `${mismatch.entry_hash.startsWith('0') ? '1' : '0'}${mismatch.entry_hash.slice(1)}`;
    await setValue(page, '.beacon-panel textarea', JSON.stringify(mismatch));
    await clickButtonByText(page, '.beacon-panel', 'Verify');
    await page.waitForFunction(() => {
      const text = document.querySelector('.verify-result')?.textContent || '';
      return text && !/verifying/i.test(text);
    }, { timeout: 30_000 });
    await captureAcrossThemes(page, report, 'beacon', 'verification-mismatch');
  }

  await setValue(page, '.beacon-panel textarea', '{ invalid json');
  await clickButtonByText(page, '.beacon-panel', 'Verify');
  await page.waitForFunction(() => /not valid json/i.test(document.querySelector('.verify-result')?.textContent || ''));
  await captureAcrossThemes(page, report, 'beacon', 'malformed-input');

  await setValue(page, '.beacon-panel textarea', 'x'.repeat(1_000_001));
  await clickButtonByText(page, '.beacon-panel', 'Verify');
  await page.waitForFunction(() => /exceeds the 1,000,000/i.test(document.querySelector('.verify-result')?.textContent || ''));
  await captureAcrossThemes(page, report, 'beacon', 'oversized-input');

  await navigate(page, 'lottery');
  await page.$$eval('.ceremony-opt', (buttons) => {
    buttons.find((button) => /^quick$/i.test(button.textContent?.trim() || ''))?.click();
  });
  const lotteryStates = [
    { id: 'coin', picker: '.coin-picker', result: '.coin-result-big', state: 'coin-result' },
    { id: 'dice', picker: '.dice-picker', result: '.dice-result-row', state: 'dice-result' },
    { id: 'wheel', picker: '.wheel-picker', result: '.wheel-winner-big', state: 'wheel-result', value: 'North\nSouth\nEast\nWest' },
    { id: 'name-picker', picker: '.name-picker', result: '.name-winners', state: 'names-result', value: 'Ada\nGrace\nKatherine\nMargaret' },
    { id: 'number', picker: '.number-picker', result: '.number-result', state: 'number-result' },
    { id: 'shuffle', picker: '.shuffle-picker', result: '.shuffle-result', state: 'shuffle-result', value: 'Alpha\nBeta\nGamma\nDelta' },
  ];
  for (const lotteryState of lotteryStates) {
    await page.$eval(`.lottery-subtab[data-id="${lotteryState.id}"]`, (button) => button.click());
    await page.waitForSelector(lotteryState.picker, { timeout: 15_000 });
    if (lotteryState.value) await setValue(page, `${lotteryState.picker} textarea`, lotteryState.value);
    await page.$eval(`${lotteryState.picker} .btn-primary`, (button) => button.click());
    await page.waitForSelector(lotteryState.result, { timeout: 45_000 });
    await captureAcrossThemes(page, report, 'lottery', lotteryState.state);
  }

  await clickButtonByText(page, '.shuffle-picker .lottery-result', 'Save to archive');
  await page.waitForFunction(() => /saved/i.test(document.querySelector('.recent-root')?.textContent || ''), { timeout: 15_000 });
  await captureAcrossThemes(page, report, 'lottery', 'saved-recent-item');

  await page.$$eval('.ceremony-opt', (buttons) => {
    buttons.find((button) => /^receipt$/i.test(button.textContent?.trim() || ''))?.click();
  });
  await captureAcrossThemes(page, report, 'lottery', 'receipt-controls');

  await page.$eval('.lottery-subtab[data-id="name-picker"]', (button) => button.click());
  await page.waitForSelector('.name-picker');
  await setValue(page, '.name-picker textarea', '');
  await page.$eval('.name-picker .btn-primary', (button) => button.click());
  await page.waitForFunction(() => /could not pick/i.test(document.querySelector('.name-picker')?.textContent || ''));
  await captureAcrossThemes(page, report, 'lottery', 'invalid-list');

  await page.$eval('.lottery-subtab[data-id="number"]', (button) => button.click());
  await page.waitForSelector('.number-picker');
  await setValue(page, '.number-picker input[type="number"]', '10', 0);
  await setValue(page, '.number-picker input[type="number"]', '1', 1);
  await page.$eval('.number-picker .btn-primary', (button) => button.click());
  await page.waitForFunction(() => /max must be/i.test(document.querySelector('.number-picker')?.textContent || ''));
  await captureAcrossThemes(page, report, 'lottery', 'invalid-range');

  await page.$eval('.topbar-right button[title="Archive"]', (button) => button.click());
  await page.waitForFunction(() => /Archive/i.test(document.querySelector('#chamber-root')?.textContent || ''));
  await captureAcrossThemes(page, report, 'archive', 'mixed-session');

  await page.$eval('.topbar-right button[title="Settings"]', (button) => button.click());
  await page.waitForSelector('.settings-panel');
  await clickButtonByText(page, '.settings-panel', 'Test all sources');
  await page.waitForFunction(() => !/testing/i.test(
    [...document.querySelectorAll('.settings-panel button')]
      .find((button) => /test|testing/i.test(button.textContent || ''))?.textContent || ''
  ), { timeout: 90_000 });
  await captureAcrossThemes(page, report, 'settings', 'source-health');
  await page.keyboard.press('Escape');
}

async function captureLiveBeaconMatrix(page, report) {
  await setTheme(page, 'cosmic-dark');
  await navigate(page, 'beacon');
  await setValue(page, '.beacon-textarea', 'Synthetic Phase 0 checksum entry for live NIST verification.');
  await page.waitForFunction(() => !document.querySelector('[data-action="create-checksum"]')?.disabled);
  let checksumFailure = '';
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await clickButtonByText(page, '.beacon-panel', 'Create checksum');
    await page.waitForFunction(() => (
      Boolean(document.querySelector('.sealed-badge'))
      || [...document.querySelectorAll('.toast-danger')]
        .some((toast) => /checksum failed/i.test(toast.textContent || ''))
    ), { timeout: 45_000 });
    if (await page.$('.sealed-badge')) break;
    checksumFailure = await page.$eval('.toast-danger', (toast) => toast.textContent || 'Checksum failed');
    if (attempt < 3) await sleep(5_000);
  }
  if (!await page.$('.sealed-badge')) {
    throw new Error(`Live Beacon checksum failed after three attempts: ${checksumFailure}`);
  }
  await page.$eval('.sealed-badge', (element) => element.scrollIntoView({ block: 'center' }));
  await captureAcrossThemes(page, report, 'beacon', 'checksum-created');

  await clickButtonByText(page, '.sealed-view', 'Save checksum entry');
  await page.waitForFunction(() => [...document.querySelectorAll('.toast-success')]
    .some((toast) => /saved/i.test(toast.textContent || '')), { timeout: 15_000 });
  const beaconEntryJson = await readLatestBeaconEntry();

  await page.$$eval('.chamber-header .segmented-opt', (buttons) => {
    buttons.find((button) => /verify an entry/i.test(button.textContent || ''))?.click();
  });
  await page.waitForSelector('.beacon-panel textarea');
  await setValue(page, '.beacon-panel textarea', beaconEntryJson);
  await verifyLiveBeaconWithRetries(page, /checksum matches/i, 'verification success');
  await page.$eval('.verify-result', (element) => element.scrollIntoView({ block: 'center' }));
  await captureAcrossThemes(page, report, 'beacon', 'verification-success');

  const mismatch = JSON.parse(beaconEntryJson);
  mismatch.entry_hash = `${mismatch.entry_hash.startsWith('0') ? '1' : '0'}${mismatch.entry_hash.slice(1)}`;
  await setValue(page, '.beacon-panel textarea', JSON.stringify(mismatch));
  await verifyLiveBeaconWithRetries(page, /mismatch|does not match/i, 'verification mismatch');
  await page.$eval('.verify-result', (element) => element.scrollIntoView({ block: 'center' }));
  await captureAcrossThemes(page, report, 'beacon', 'verification-mismatch');
}

async function verifyLiveBeaconWithRetries(page, expectedPattern, label) {
  let lastResult = '';
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await clickButtonByText(page, '.beacon-panel', 'Verify');
    await page.waitForFunction(() => {
      const text = document.querySelector('.verify-result')?.textContent || '';
      return text && !/verifying/i.test(text);
    }, { timeout: 45_000 });
    lastResult = await page.$eval('.verify-result', (element) => element.textContent || '');
    if (expectedPattern.test(lastResult)) return;
    if (!/could not fetch|failed safely|unreachable|request/i.test(lastResult)) break;
    if (attempt < 3) await sleep(5_000);
  }
  throw new Error(`Live Beacon ${label} failed after bounded retries: ${lastResult}`);
}

async function captureExtendedMatrix(page, report) {
  const malformedPath = path.join(BASELINE_APP_DATA_DIR, 'archive', 'oracle', 'malformed-phase0.json');
  await mkdir(path.dirname(malformedPath), { recursive: true });
  await writeFile(malformedPath, '{ malformed baseline fixture', 'utf8');

  await clickButtonByText(page, '#chamber-root', 'Reload');
  await page.waitForFunction(() => /could not be read/i.test(document.querySelector('#chamber-root')?.textContent || ''));
  await captureAcrossThemes(page, report, 'archive', 'malformed-file-warning');

  await setValue(page, '[data-archive-search="true"]', 'Should the team ship');
  await page.waitForFunction(() => document.querySelectorAll('.archive-row').length >= 1);
  await captureAcrossThemes(page, report, 'archive', 'search-filter');
  await page.focus('.archive-row');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.archive-detail');
  await captureAcrossThemes(page, report, 'archive', 'selected-json-detail');

  await setValue(page, '[data-archive-search="true"]', '');
  await page.$$eval('.archive-filter .segmented-opt', (buttons) => {
    buttons.find((button) => /^diary$/i.test(button.textContent?.trim() || ''))?.click();
  });
  await page.waitForSelector('.archive-row');
  await page.focus('.archive-row');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.archive-diary-body');
  await captureAcrossThemes(page, report, 'archive', 'diary-detail');

  await page.setViewport({ width: 960, height: 620, deviceScaleFactor: 1 });
  await sleep(200);
  await captureAcrossThemes(page, report, 'archive', 'narrow-stacked-detail');
  await page.setViewport(VIEWPORT);
  await sleep(200);

  await page.$eval('.topbar-right button[title="Settings"]', (button) => button.click());
  await page.waitForSelector('.settings-panel');
  for (const theme of THEMES) {
    await setTheme(page, theme.id);
    await page.focus('.settings-panel');
    await page.keyboard.press('Tab');
    await capture(page, report, { theme: theme.slug, route: 'settings', state: 'focus-first' });
    await page.focus('.settings-panel');
    await page.keyboard.down('Shift');
    await page.keyboard.press('Tab');
    await page.keyboard.up('Shift');
    await capture(page, report, { theme: theme.slug, route: 'settings', state: 'focus-last' });
  }
  await setTheme(page, 'cosmic-dark');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.settings-panel', { hidden: true });

  const archivePath = path.join(BASELINE_APP_DATA_DIR, 'archive');
  const archiveBackupPath = path.join(BASELINE_APP_DATA_DIR, 'archive-phase0-backup');
  await rm(archiveBackupPath, { recursive: true, force: true });
  await page.$eval('.topbar-right button[title="Settings"]', (button) => button.click());
  await page.waitForSelector('.settings-panel');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Escape');
  await page.waitForSelector('.settings-panel', { hidden: true });
  await rename(archivePath, archiveBackupPath);
  await writeFile(archivePath, 'Phase 0 deliberate reveal_archive failure fixture', 'utf8');
  try {
    await page.$eval('.topbar-right button[title="Settings"]', (button) => button.click());
    await page.waitForSelector('.settings-panel');
    await captureTransientFailureAcrossThemes(
      page,
      report,
      'settings',
      'archive-open-error',
      'Could not open archive',
      () => clickButtonByText(page, '.settings-panel', 'Open archive folder'),
    );
    await page.keyboard.press('Escape');
    await page.waitForSelector('.settings-panel', { hidden: true });
  } finally {
    await rm(archivePath, { force: true });
    await rename(archiveBackupPath, archivePath);
  }

  await setAllEntropySources(page, false);
  await navigate(page, 'oracle');
  if (await page.$('.oracle-result')) await clickButtonByText(page, '.oracle-result', 'Back');
  await captureTransientFailureAcrossThemes(
    page,
    report,
    'oracle',
    'source-failure',
    'Draw failed',
    () => page.$eval('.oracle-draw-btn', (button) => button.click()),
  );

  await navigate(page, 'constraint');
  await page.$eval('.btn-primary.btn-big', (button) => button.click());
  await page.waitForFunction(() => /no requested sources are enabled/i.test(
    document.querySelector('#chamber-root')?.textContent || ''
  ), { timeout: 15_000 });
  await page.$eval('.constraint-error', (element) => element.scrollIntoView({ block: 'center' }));
  await captureAcrossThemes(page, report, 'constraint', 'source-failure');
  await setAllEntropySources(page, true);

  await setEntropySource(page, 'nist-beacon', false);
  await navigate(page, 'decider');
  await page.$$eval('.decider-input .segmented-opt', (buttons) => {
    buttons.find((button) => /high stakes/i.test(button.textContent || ''))?.click();
  });
  await captureTransientFailureAcrossThemes(
    page,
    report,
    'decider',
    'strict-nist-failure',
    'Decide failed',
    () => page.$eval('.decider-input .btn-primary', (button) => button.click()),
  );
  await setEntropySource(page, 'nist-beacon', true);

  await navigate(page, 'diary');
  const diaryDirectory = path.join(BASELINE_APP_DATA_DIR, 'archive', 'diary');
  const diaryBackup = path.join(BASELINE_APP_DATA_DIR, 'archive', '.phase0-diary-backup');
  await rm(diaryBackup, { recursive: true, force: true });
  const diaryDirectoryExists = await stat(diaryDirectory).then(() => true).catch(() => false);
  if (diaryDirectoryExists) await rename(diaryDirectory, diaryBackup);
  await writeFile(diaryDirectory, 'Phase 1 deliberate ArchiveRepository parent failure fixture', 'utf8');
  try {
    await captureTransientFailureAcrossThemes(
      page,
      report,
      'diary',
      'autosave-failure',
      'Autosave failed',
      (theme) => setValue(page, '.diary-textarea', `Synthetic Phase 1 autosave failure entry (${theme.slug}).`),
    );
  } finally {
    await rm(diaryDirectory, { force: true });
    if (diaryDirectoryExists) await rename(diaryBackup, diaryDirectory);
  }

  await navigate(page, 'canvas');
  const wallpaperPath = path.join(BASELINE_APP_DATA_DIR, 'wallpaper');
  await rm(wallpaperPath, { recursive: true, force: true });
  await writeFile(wallpaperPath, 'Phase 0 deliberate set_wallpaper failure fixture', 'utf8');
  try {
    await captureTransientFailureAcrossThemes(
      page,
      report,
      'canvas',
      'wallpaper-failure',
      'Could not set wallpaper',
      () => clickButtonByText(page, '#chamber-root', 'Set as wallpaper'),
    );
  } finally {
    await rm(wallpaperPath, { force: true });
  }

  await captureSymphonyNetworkFailure(page, report);

  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await navigate(page, 'oracle');
  for (const theme of THEMES) {
    await setTheme(page, theme.id);
    await page.focus('.tab[aria-selected="true"]');
    await page.keyboard.press('Home');
    await capture(page, report, { theme: theme.slug, route: 'shell', state: 'reduced-motion-focus' });
  }
  await page.emulateMediaFeatures([]);
  await setTheme(page, 'cosmic-dark');
}

async function captureSymphonyNetworkFailure(page, report) {
  await navigate(page, 'symphony');
  await clickButtonByText(page, '.symphony-controls', 'Play');
  try {
    await page.waitForFunction(() => /unreachable/i.test(
      document.querySelector('#sym-event-log')?.textContent || ''
    ), { timeout: 20_000 });
    await captureAcrossThemes(page, report, 'symphony', 'network-unavailable');
  } finally {
    const stopButton = await page.$eval('.symphony-controls', (root) => (
      [...root.querySelectorAll('button')].some((button) => /^stop$/i.test(button.textContent?.trim() || ''))
    ));
    if (stopButton) await clickButtonByText(page, '.symphony-controls', 'Stop');
  }
}

async function captureResponsiveMatrix(page, report) {
  const profiles = [
    { width: 960, height: 620, deviceScaleFactor: 1, routes: ['oracle', 'decider', 'diary', 'canvas', 'archive', 'settings'] },
    { width: 1024, height: 768, deviceScaleFactor: 1.25, routes: ['lottery', 'symphony', 'beacon', 'archive', 'settings'] },
    { width: 1480, height: 920, deviceScaleFactor: 1.5, routes: ['oracle', 'decider', 'diary', 'canvas', 'archive'] },
    { width: 1920, height: 1080, deviceScaleFactor: 1, routes: [...ROUTES, 'archive', 'settings'] },
    { width: 1480, height: 920, deviceScaleFactor: 2, routes: ['oracle', 'decider', 'diary', 'lottery', 'beacon', 'archive', 'settings'] },
  ];

  await setTheme(page, 'cosmic-dark');
  for (const profile of profiles) {
    await page.setViewport(profile);
    await sleep(200);
    for (const route of profile.routes) {
      if (route === 'settings') {
        await page.$eval('.topbar-right button[title="Settings"]', (button) => button.click());
        await page.waitForSelector('.settings-panel');
        await capture(page, report, { theme: 'dark', route, state: 'responsive-stress' });
        await page.keyboard.press('Escape');
        await page.waitForSelector('.settings-panel', { hidden: true });
      } else if (route === 'archive') {
        await page.$eval('.topbar-right button[title="Archive"]', (button) => button.click());
        await page.waitForFunction(() => /Archive/i.test(document.querySelector('#chamber-root')?.textContent || ''));
        const row = await page.$('.archive-row');
        if (row) {
          await row.focus();
          await page.keyboard.press('Enter');
          await page.waitForSelector('.archive-detail');
        }
        await capture(page, report, { theme: 'dark', route, state: 'responsive-stress' });
      } else {
        await navigate(page, route);
        await capture(page, report, { theme: 'dark', route, state: 'responsive-stress' });
      }
    }
    await navigate(page, 'oracle');
    await page.focus('.tab[aria-selected="true"]');
    await capture(page, report, { theme: 'dark', route: 'shell', state: 'responsive-stress' });
  }
  await page.setViewport(VIEWPORT);
  await sleep(200);
}

async function measureNavigation(page, report) {
  await setTheme(page, 'cosmic-dark');
  await navigate(page, 'oracle');
  for (const route of ROUTES) {
    const coldFrom = route === 'oracle' ? 'decider' : 'oracle';
    await navigate(page, coldFrom);
    const cold = await navigate(page, route);
    const warmInteractive = [];
    const warmVisualReady = [];
    for (let sample = 0; sample < 5; sample += 1) {
      await navigate(page, coldFrom);
      const timing = await navigate(page, route);
      warmInteractive.push(timing.interactive_ms);
      warmVisualReady.push(timing.visual_ready_ms);
    }
    report.navigation[route] = {
      cold,
      warm: {
        interactive: summarize(warmInteractive),
        visual_ready: summarize(warmVisualReady),
      },
    };
  }
}

async function main() {
  if (process.platform !== 'win32') {
    throw new Error('Phase 0 native capture is defined for the Windows reference machine.');
  }
  assertWorkspacePath(OUTPUT_DIR, 'Baseline output directory');
  assertBaselineDataPath(BASELINE_APP_DATA_DIR, process.env.APPDATA, 'APPDATA');
  assertBaselineDataPath(BASELINE_LOCAL_DATA_DIR, process.env.LOCALAPPDATA, 'LOCALAPPDATA');
  await stat(EXE).catch(() => {
    throw new Error(`Baseline executable not found at ${EXE}. Run npm run baseline:build first.`);
  });
  if (!APPEND_TO_BASELINE) await rm(OUTPUT_DIR, { recursive: true, force: true });
  await rm(BASELINE_APP_DATA_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await rm(BASELINE_LOCAL_DATA_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await mkdir(OUTPUT_DIR, { recursive: true });

  const reportPath = path.join(OUTPUT_DIR, 'phase0-renderer-baseline.json');
  const report = APPEND_TO_BASELINE
    ? JSON.parse(await readFile(reportPath, 'utf8'))
    : {
    schema_version: 1,
    recorded_at: new Date().toISOString(),
    executable: path.relative(ROOT, EXE).replaceAll('\\', '/'),
    viewport: VIEWPORT,
    captures: [],
    layouts: [],
    navigation: {},
    console_errors: [],
    page_errors: [],
    request_failures: [],
    synthetic_fixtures: [
      'Diary prompt: deterministic offline visual fixture with system provenance; no live-source claim.',
    ],
    };
  if (APPEND_TO_BASELINE && BASELINE_MODE === 'beacon-live') {
    const liveStates = new Set(['checksum-created', 'verification-success', 'verification-mismatch']);
    report.captures = report.captures.filter((captureEntry) => (
      captureEntry.route !== 'beacon' || !liveStates.has(captureEntry.state)
    ));
    report.layouts = report.layouts.filter((layout) => (
      ![...liveStates].some((state) => layout.label === `beacon:${state}`)
    ));
  }
  report.capture_runs = (report.capture_runs || []).filter((run) => run.mode !== BASELINE_MODE);
  report.capture_runs.push({
    mode: BASELINE_MODE,
    network: OFFLINE_PROXY ? 'offline via loopback refusal proxy' : 'live public network',
    started_at: new Date().toISOString(),
  });

  const child = spawn(EXE, [], {
    cwd: ROOT,
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${DEBUG_PORT}`,
      ...(OFFLINE_PROXY ? {
        HTTP_PROXY: OFFLINE_PROXY,
        HTTPS_PROXY: OFFLINE_PROXY,
        ALL_PROXY: OFFLINE_PROXY,
        NO_PROXY: '127.0.0.1,localhost',
      } : {}),
    },
    stdio: 'ignore',
  });

  let browser = null;
  try {
    await waitForDebugger();
    browser = await puppeteer.connect({
      browserURL: `http://127.0.0.1:${DEBUG_PORT}`,
      defaultViewport: null,
    });
    const pages = await browser.pages();
    const page = pages.find((candidate) => /tauri\.localhost|sortilune/i.test(candidate.url())) || pages[0];
    if (!page) throw new Error('The WebView2 renderer did not expose a page target.');

    page.on('console', (message) => {
      if (message.type() === 'error') report.console_errors.push(message.text());
    });
    page.on('pageerror', (error) => report.page_errors.push(error.message));
    page.on('requestfailed', (request) => report.request_failures.push({
      url: request.url(),
      reason: request.failure()?.errorText || 'unknown',
    }));

    await page.setViewport(VIEWPORT);
    await page.waitForSelector('.tab[data-id="oracle"]', { timeout: 15_000 });
    report.renderer_bootstrap = await page.evaluate(() => ({
      url: location.href,
      ready_state: document.readyState,
      tabs: [...document.querySelectorAll('.tab[data-id]')].map((element) => ({
        id: element.dataset.id,
        selected: element.getAttribute('aria-selected'),
        tab_index: element.tabIndex,
      })),
      chamber_text: document.querySelector('#chamber-root')?.textContent?.trim().slice(0, 500) || '',
    }));
    await page.waitForSelector('.tab[aria-selected="true"]', { timeout: 15_000 });
    await page.addStyleTag({ content: '#starfield { display: none !important; }' });
    await navigate(page, 'oracle');

    if (BASELINE_MODE === 'network-probe') {
      await captureSymphonyNetworkFailure(page, report);
    } else if (BASELINE_MODE === 'beacon-live') {
      await captureLiveBeaconMatrix(page, report);
    } else {
      const protocolClient = await page.createCDPSession();
      await captureRouteLoadFailure(page, report, protocolClient);
      await protocolClient.detach();

      await captureInitialMatrix(page, report);
      await captureResultMatrix(page, report);
      await captureExtendedMatrix(page, report);
      await captureResponsiveMatrix(page, report);
      await measureNavigation(page, report);
    }
  } finally {
    if (browser) browser.disconnect();
    if (!child.killed) child.kill();
    await sleep(1_000);
    try {
      await rm(BASELINE_APP_DATA_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      report.baseline_app_data_cleanup = 'complete';
    } catch (error) {
      report.baseline_app_data_cleanup = `failed: ${error.message}`;
    }
    try {
      await rm(BASELINE_LOCAL_DATA_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      report.baseline_local_data_cleanup = 'complete';
    } catch (error) {
      report.baseline_local_data_cleanup = `failed: ${error.message}`;
    }
    await writeFile(
      path.join(OUTPUT_DIR, 'phase0-renderer-baseline.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      'utf8',
    );
  }

  report.expected_console_errors = report.console_errors.filter((message) => (
    EXPECTED_CONSOLE_ERROR_PATTERNS.some((pattern) => pattern.test(message))
  ));
  report.unexpected_console_errors = report.console_errors.filter((message) => (
    !EXPECTED_CONSOLE_ERROR_PATTERNS.some((pattern) => pattern.test(message))
  ));
  report.expected_request_failures = report.request_failures.filter((failure) => (
    EXPECTED_REQUEST_FAILURE_PATTERNS.some((pattern) => pattern.test(failure.url))
  ));
  report.unexpected_request_failures = report.request_failures.filter((failure) => (
    !EXPECTED_REQUEST_FAILURE_PATTERNS.some((pattern) => pattern.test(failure.url))
  ));
  await writeFile(
    path.join(OUTPUT_DIR, 'phase0-renderer-baseline.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8',
  );

  const failingLayouts = report.layouts.filter((entry) => (
    entry.document.horizontal_overflow
    || entry.chamber_root?.horizontal_overflow
    || entry.selected_tab_count > 1
    || (
      !entry.label.startsWith('archive:')
      && !entry.label.startsWith('settings:')
      && entry.tabbable_tab_count !== 1
    )
  ));
  const belowFoldControls = report.layouts.reduce((count, entry) => (
    count + entry.clipped_controls.filter((control) => control.bottom > entry.viewport.height).length
  ), 0);
  console.log(`Captured ${report.captures.length} renderer states in ${OUTPUT_DIR}`);
  console.log(`Recorded navigation timing for ${Object.keys(report.navigation).length} routes.`);
  console.log(`Layout findings requiring review: ${failingLayouts.length}`);
  console.log(`Below-fold controls recorded for scroll review: ${belowFoldControls}`);
  console.log(`Expected exercised console errors: ${report.expected_console_errors.length}`);
  console.log(`Expected exercised request failures: ${report.expected_request_failures.length}`);
  console.log(`Unexpected console/page/request errors: ${
    report.unexpected_console_errors.length
    + report.page_errors.length
    + report.unexpected_request_failures.length
  }`);
}

await main();

if (BASELINE_MODE === 'full' && process.env.SORTILUNE_BASELINE_SKIP_LIVE_BEACON !== '1') {
  await new Promise((resolve, reject) => {
    const adjunct = spawn(process.execPath, [process.argv[1]], {
      cwd: ROOT,
      env: {
        ...process.env,
        SORTILUNE_BASELINE_MODE: 'beacon-live',
        SORTILUNE_BASELINE_APPEND: '1',
        SORTILUNE_BASELINE_OFFLINE_PROXY: 'none',
      },
      stdio: 'inherit',
    });
    adjunct.on('error', reject);
    adjunct.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Live Beacon baseline adjunct exited with code ${code}`));
    });
  });
}
