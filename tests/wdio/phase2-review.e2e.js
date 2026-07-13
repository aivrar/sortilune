import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AxeBuilder } from '@axe-core/webdriverio';

const OUTPUT = path.resolve('docs/phase2/review');
const THEMES = [
  ['cosmic-dark', 'dark'],
  ['cosmic-light', 'light'],
  ['high-contrast', 'contrast'],
];
const report = { recorded_at: new Date().toISOString(), captures: [] };

describe('Phase 2 visual approval states', () => {
  before(async () => {
    await mkdir(OUTPUT, { recursive: true });
    await browser.setWindowSize(1480, 920);
    await browser.url('/');
    await $('.shell').waitForDisplayed();
    await browser.execute((settings) => localStorage.setItem('sortilune.settings.v2', JSON.stringify(settings)), {
      schema: 'sortilune.settings', schema_version: 2,
      route: { destination: 'today', params: {} },
      navigation: { rail_mode: 'expanded' },
      theme: 'cosmic-dark',
      entropy: {
        preferred_source: 'system',
        enabled_sources: {
          'nist-beacon': false, 'anu-quantum': false, 'random-org': false,
          'usgs-seismic': false, 'open-meteo': false, system: true,
        },
      },
      visual: { starfield: false, reduce_motion: 'reduce' },
      chambers: { last_used_deck: 'cosmic' },
    });
    await browser.refresh();
    await $('.shell').waitForDisplayed();
    await browser.execute(() => {
      let cursor = 0;
      Object.defineProperty(globalThis.crypto, 'getRandomValues', {
        configurable: true,
        value(array) {
          for (let index = 0; index < array.length; index += 1) {
            array[index] = (17 + (cursor * 73) + (index * 41)) & 0xff;
          }
          cursor += array.length;
          return array;
        },
      });
      const stabilityStyle = document.createElement('style');
      stabilityStyle.textContent = '* { caret-color: transparent !important; }';
      document.head.append(stabilityStyle);
    });
  });

  after(async () => {
    if (report.captures.length !== 34) return;
    await writeFile(path.join(OUTPUT, 'phase2-review.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  });

  it('captures the required coded review states', async () => {
    await navigate('today');
    await captureThemes('shell', 'today-expanded');

    await $('.rail-toggle').click();
    await expect($('.shell')).toHaveAttribute('data-rail-mode', 'compact');
    await captureThemes('shell', 'today-compact');
    await $('.rail-toggle').click();

    await navigate('oracle');
    await $('.oracle-draw-btn').click();
    await $('.oracle-result').waitForDisplayed({ timeout: 15_000 });
    await captureThemes('oracle', 'result');

    await navigate('decider');
    await $('.decider-input textarea').setValue('Which direction should the prototype take?');
    await $('.decider-input .btn-primary').click();
    await $('.cert.result-stage').waitForDisplayed({ timeout: 15_000 });
    await captureThemes('decider', 'receipt');

    await seedDiary();
    const writeArchiveBatch = await browser.tauri.mock('write_archive_batch');
    await writeArchiveBatch.mockResolvedValue(['diary/review-fixture.json']);
    await navigate('diary');
    await $('.diary-textarea').setValue('Notice the threshold, then describe what changed on either side.');
    await captureThemes('diary', 'editing');

    await navigate('symphony');
    await $('.symphony-controls .btn-primary').click();
    await browser.waitUntil(async () => (await $('#sym-status-dot').getAttribute('class')).includes('running'));
    await browser.execute(() => {
      document.querySelectorAll('.sym-log-row').forEach((row) => {
        if (/unreachable/i.test(row.textContent || '')) row.remove();
      });
      document.querySelectorAll('.toast').forEach((toast) => toast.remove());
    });
    await captureThemes('symphony', 'live');
    await $('.symphony-controls .btn-primary').click();

    const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await readDirectory.mockResolvedValue([]);
    await navigate('archive');
    await $('.empty-state').waitForDisplayed();
    await captureThemes('archive', 'empty');

    await browser.keys(['Control', 'k']);
    await $('.command-palette-input').waitForDisplayed();
    await captureThemes('shell', 'command-palette');
    await browser.keys(['Escape']);

    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    await captureThemes('settings', 'sections');
    await browser.keys(['Escape']);

    for (const [width, height, label] of [[960, 620, 'compact'], [1480, 920, 'standard'], [1920, 1080, 'wide']]) {
      await browser.setWindowSize(width, height);
      await navigate('today');
      await setTheme('cosmic-dark');
      await capture('shell', `responsive-${label}`, 'dark');
    }

    await browser.setWindowSize(960, 620);
    await navigate('today');
    await browser.execute(() => {
      document.documentElement.style.fontSize = '32px';
      window.dispatchEvent(new Event('resize'));
    });
    await capture('shell', 'text-scaling-200', 'dark');
    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    await capture('settings', 'text-scaling-200', 'dark');
    await browser.keys(['Escape']);
    await browser.execute(() => {
      document.documentElement.style.fontSize = '';
      window.dispatchEvent(new Event('resize'));
    });

    await browser.setWindowSize(1480, 920);
    await browser.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'forced-colors', value: 'active' }],
    });
    expect(await browser.execute(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
    await capture('shell', 'forced-colors', 'forced-colors');
    const forcedResults = await new AxeBuilder({ client: browser }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(forcedResults.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact))).toEqual([]);

    await browser.sendCommand('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-reduced-motion', value: 'reduce' },
        { name: 'prefers-reduced-transparency', value: 'reduce' },
        { name: 'prefers-contrast', value: 'more' },
      ],
    });
    await browser.execute(() => { document.documentElement.dataset.motion = 'system'; });
    expect(await browser.execute(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    expect(await browser.execute(() => matchMedia('(prefers-contrast: more)').matches)).toBe(true);
    await browser.execute(() => document.querySelector('.rail-item[data-destination="today"]')?.focus());
    await capture('shell', 'reduced-motion-transparency-focus', 'dark');
    await browser.sendCommand('Emulation.setEmulatedMedia', { features: [] });
  });
});

async function navigate(destination) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await browser.execute((target) => document.querySelector(`.rail-item[data-destination="${target}"]`)?.click(), destination);
    try {
      await browser.waitUntil(
        async () => (await $('.shell').getAttribute('data-chamber')) === destination,
        { timeout: 20_000, interval: 100 },
      );
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function setTheme(theme) {
  await browser.execute((themeId) => {
    const dialog = document.querySelector('.settings-dialog');
    if (dialog) {
      const label = themeId === 'cosmic-dark' ? 'Dark' : themeId === 'cosmic-light' ? 'Light' : 'High contrast';
      [...dialog.querySelectorAll('button')].find((button) => button.textContent?.trim() === label)?.click();
    } else {
      document.querySelector(`[data-theme-id="${themeId}"]`)?.click();
    }
  }, theme);
  await expect($('html')).toHaveAttribute('data-theme', theme);
}

async function captureThemes(route, state) {
  for (const [theme, slug] of THEMES) {
    await setTheme(theme);
    await capture(route, state, slug);
  }
}

async function capture(route, state, theme) {
  await browser.pause(150);
  await browser.execute(() => {
    const chamber = document.querySelector('.chamber-container');
    if (chamber) chamber.scrollTop = 0;
    document.querySelectorAll('.dialog-content, .command-palette-results').forEach((element) => { element.scrollTop = 0; });
    document.querySelectorAll('.sym-log-row').forEach((row) => {
      if (!/session opened/i.test(row.textContent || '')) row.remove();
    });
    document.querySelectorAll('.sym-log-row .mono').forEach((time) => { time.textContent = '06:00:00 PM'; });
    const receiptMeta = document.querySelectorAll('.cert > .spread .mono');
    if (receiptMeta[0]) receiptMeta[0].textContent = '2026-07-12T18:00:00.000Z';
    if (receiptMeta[1]) receiptMeta[1].textContent = 'id review-fixture';
    const diaryDate = document.querySelector('.diary-date input');
    if (diaryDate instanceof HTMLInputElement) diaryDate.value = '2026-07-12';
    document.querySelectorAll('.timeline-row .mono').forEach((date) => { date.textContent = '2026-07-12'; });
  });
  await browser.pause(16);
  const size = await browser.getWindowSize();
  const filename = `p2-${theme}-${route}-${state}-${size.width}x${size.height}.png`;
  await browser.saveScreenshot(path.join(OUTPUT, filename));
  const layout = await browser.execute(() => ({
    viewport: { width: innerWidth, height: innerHeight },
    document_width: document.documentElement.scrollWidth,
    chamber_width: document.querySelector('#chamber-root')?.scrollWidth ?? 0,
    chamber_client_width: document.querySelector('#chamber-root')?.clientWidth ?? 0,
    active: document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim().slice(0, 80) || '',
    horizontal_clips: [...document.querySelectorAll('button, input, select, textarea, summary')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1);
      })
      .map((element) => element.getAttribute('aria-label') || element.textContent?.trim().slice(0, 80) || element.tagName),
  }));
  report.captures.push({ filename, route, state, theme, ...layout });
  expect(layout.document_width).toBeLessThanOrEqual(layout.viewport.width);
  expect(layout.chamber_width).toBeLessThanOrEqual(layout.chamber_client_width + 1);
  expect(layout.horizontal_clips).toEqual([]);
}

async function seedDiary() {
  await browser.execute(() => {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const provenance = {
      source_id: 'system', source_name: 'System randomness', description: 'Offline visual review fixture',
      fetched_at: new Date().toISOString(), raw: '0123456789abcdef'.repeat(8), signature: null,
      extra: { verification_state: 'local source' },
    };
    localStorage.setItem('sortilune.diary.prompts.v1', JSON.stringify({
      [date]: {
        question: 'What threshold became visible today?', word: 'lattice', number: 37,
        color: '#7b6fa8', direction: 'NE', provenance, drawn_at: new Date().toISOString(),
      },
    }));
    localStorage.setItem('sortilune.diary.entries.v1', JSON.stringify({ [date]: 'A deliberately synthetic review entry.' }));
  });
}
