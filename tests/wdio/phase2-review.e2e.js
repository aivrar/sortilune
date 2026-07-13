import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AxeBuilder } from '@axe-core/webdriverio';

const OUTPUT = path.resolve('docs/phase2/review');
const THEMES = [
  ['cosmic-dark', 'dark'],
  ['cosmic-light', 'light'],
  ['high-contrast', 'contrast'],
];
const EXPECTED_CAPTURE_COUNT = 89;
const report = {
  schema: 'sortilune.phase2-visual-review',
  schema_version: 1,
  expected_capture_count: EXPECTED_CAPTURE_COUNT,
  recorded_at: new Date().toISOString(),
  captures: [],
};

describe('Phase 2 visual approval states', () => {
  before(async () => {
    await mkdir(OUTPUT, { recursive: true });
    await browser.url('/');
    await $('.shell').waitForDisplayed();
    await setViewport(1480, 920);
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
      stabilityStyle.textContent = `
        * { caret-color: transparent !important; transition: none !important; }
        *, *::before, *::after { animation: none !important; scroll-behavior: auto !important; }
      `;
      stabilityStyle.dataset.visualReview = 'true';
      document.head.append(stabilityStyle);
    });
  });

  after(async () => {
    if (report.captures.length !== EXPECTED_CAPTURE_COUNT) return;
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
    await $('.oracle-card-art').click();
    await $('.oracle-art-dialog [role="dialog"]').waitForDisplayed();
    await captureThemes('oracle', 'art-focus', { modalCount: 1 });
    await browser.keys(['Escape']);
    await captureThemes('oracle', 'result-actions', { scrollPosition: 'bottom' });

    await navigate('decider');
    await $('.decider-input textarea').setValue('Which direction should the prototype take?');
    await $('.decider-input .btn-primary').click();
    await $('.cert.result-stage').waitForDisplayed({ timeout: 15_000 });
    await captureThemes('decider', 'receipt');
    await $('.decider-receipt-details summary').click();
    await captureThemes('decider', 'receipt-details', { scrollPosition: 'bottom' });

    await navigate('constraint');
    await $('button=Draw a constraint').click();
    await browser.waitUntil(async () => browser.execute(() => Boolean(
      document.querySelector('.constraint-result[data-status="result"], .constraint-error, .toast'),
    )), { timeout: 15_000, timeoutMsg: 'Constraint produced no result or visible error state' });
    if (!await $('.constraint-result[data-status="result"]').isDisplayed()) {
      throw new Error(`Constraint review fixture failed: ${await browser.execute(() => document.querySelector('.constraint-error, .toast')?.textContent || 'unknown error')}`);
    }
    await captureThemes('constraint', 'result', { requiredVisible: ['.constraint-result .action-bar'] });

    await navigate('canvas');
    await $('button=Generate').click();
    await $('.canvas-result.result-stage').waitForDisplayed({ timeout: 15_000 });
    await captureThemes('canvas', 'result', { requiredVisible: ['.canvas-result .action-bar'] });

    await installDeterministicHttpFixture();
    await navigate('beacon');
    await $('.beacon-compose textarea').setValue('A deterministic visual review checkpoint.');
    await expect($('.beacon-compose .btn-primary')).toBeEnabled();
    await $('.beacon-compose .btn-primary').click();
    await $('.sealed-view[data-status="result"]').waitForDisplayed({ timeout: 15_000 });
    await captureThemes('beacon', 'result', { requiredVisible: ['.sealed-view .action-bar'] });
    await browser.tauri.restoreAllMocks('plugin:http');

    await navigate('lottery');
    await $('button=Quick').click();
    const lotteryTools = [
      ['Coin', 'coin', 'Flip'],
      ['Dice', 'dice', 'Roll'],
      ['Wheel', 'wheel', 'Spin'],
      ['Names', 'name-picker', 'Pick'],
      ['Number', 'number', 'Draw'],
      ['Shuffle', 'shuffle', 'Shuffle'],
    ];
    for (const [tab, slug, action] of lotteryTools) {
      await $(`button=${tab}`).click();
      const picker = $(slug === 'name-picker' ? '.name-picker' : `.${slug}-picker`);
      await picker.waitForDisplayed();
      const drawButton = slug === 'shuffle' ? picker.$('.btn-primary') : picker.$(`button=${action}`);
      await drawButton.click();
      await $('.lottery-result.result-stage').waitForDisplayed({ timeout: 15_000 });
      await captureThemes('lottery', `result-${slug}`, { requiredVisible: ['.lottery-result .action-bar'] });
    }

    await seedDiary();
    const writeArchive = await browser.tauri.mock('write_archive');
    await writeArchive.mockResolvedValue('archive/diary/review-fixture.json');
    await navigate('diary');
    await $('.diary-textarea').setValue('Notice the threshold, then describe what changed on either side.');
    await captureThemes('diary', 'editing');
    await $('.diary-prompt-details summary').click();
    await captureThemes('diary', 'prompt-details', { scrollPosition: 'bottom' });

    const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await readDirectory.mockResolvedValue([]);
    await navigate('archive');
    await $('.empty-state').waitForDisplayed();
    await captureThemes('archive', 'empty');

    const errorReadDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await errorReadDirectory.mockImplementation(({ path: archivePath }) => (
      archivePath === 'archive/oracle'
        ? [{ name: 'broken-review-fixture.json', isFile: true, isDirectory: false }]
        : []
    ));
    const errorReadText = await browser.tauri.mock('plugin:fs|read_text_file');
    await errorReadText.mockResolvedValue([123]);
    await $('button=Reload').click();
    await $('.archive-warning').waitForDisplayed();
    await captureThemes('archive', 'error-list');
    await $('.archive-row').click();
    await $('.archive-detail [role="alert"]').waitForDisplayed();
    await captureThemes('archive', 'error-detail');

    await browser.keys(['Control', 'k']);
    await $('.command-palette-input').waitForDisplayed();
    await captureThemes('shell', 'command-palette', { modalCount: 1 });
    await captureThemes('shell', 'command-palette-bottom', { scrollPosition: 'bottom', modalCount: 1 });
    await browser.keys(['Escape']);

    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    await captureThemes('settings', 'sections', { modalCount: 1 });
    await captureThemes('settings', 'sections-bottom', { scrollPosition: 'bottom', modalCount: 1 });
    await browser.keys(['Escape']);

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

    const loadingReadDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await loadingReadDirectory.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 750));
      return [];
    });
    await $('.rail-item[data-destination="archive"]').click();
    await $('.archive-body-single .skeleton').waitForDisplayed();
    await captureThemes('archive', 'loading');
    await $('.empty-state').waitForDisplayed({ timeout: 15_000 });

    await setRailMode('Automatic');

    for (const [width, height, label] of [
      [960, 620, 'minimum'], [1024, 768, 'compact'], [1480, 920, 'standard'], [1920, 1080, 'wide'],
    ]) {
      await setViewport(width, height);
      await navigate('today');
      await setTheme('cosmic-dark');
      await capture('shell', `responsive-${label}`, 'dark');
    }

    await setViewport(960, 620);
    await navigate('today');
    await browser.execute(() => {
      document.documentElement.style.fontSize = '32px';
      window.dispatchEvent(new Event('resize'));
    });
    await capture('shell', 'text-scaling-200', 'dark');
    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    await capture('settings', 'text-scaling-200', 'dark', { modalCount: 1 });
    await browser.keys(['Escape']);
    await browser.execute(() => {
      document.documentElement.style.fontSize = '';
      window.dispatchEvent(new Event('resize'));
    });

    await setViewport(1480, 920);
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

async function captureThemes(route, state, options = {}) {
  for (const [theme, slug] of THEMES) {
    await setTheme(theme);
    await capture(route, state, slug, options);
  }
}

async function capture(route, state, theme, {
  scrollPosition = 'top', modalCount = 0, requiredVisible = [],
} = {}) {
  await browser.execute((position) => {
    document.getAnimations().forEach((animation) => {
      try { animation.finish(); } catch { /* Infinite effects are disabled by the review style. */ }
    });
    const chamber = document.querySelector('.chamber-container');
    if (chamber) chamber.scrollTop = position === 'bottom' ? chamber.scrollHeight : 0;
    document.querySelectorAll('.dialog-content, .command-palette-results').forEach((element) => {
      element.scrollTop = position === 'bottom' ? element.scrollHeight : 0;
    });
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
    const constraintTime = document.querySelector('.constraint-result > .small.muted span:last-child');
    if (constraintTime) constraintTime.textContent = ' · drawn at July 12, 2026 at 06:00 PM';
    document.querySelectorAll('.lottery-result > .muted.center-x').forEach((meta) => {
      meta.textContent = (meta.textContent || '').replace(
        /(?:drawn at )?.*?(?:at )?\d{1,2}:\d{2}\s(?:AM|PM)$/u,
        (match) => match.replace(/(?:January|February|March|April|May|June|July|August|September|October|November|December).*$/u, 'July 12, 2026 at 06:00 PM'),
      );
    });
  }, scrollPosition);
  await browser.waitUntil(async () => browser.execute(() => [...document.querySelectorAll('.reveal')]
    .every((element) => Number.parseFloat(getComputedStyle(element).opacity) >= 0.99)), {
    timeout: 2_000,
    interval: 20,
    timeoutMsg: `Reveal content did not settle before ${theme}/${route}/${state}`,
  });
  await browser.pause(32);
  // Layout, focus, and details expansion can apply scroll anchoring after the
  // first position request. Pin the requested review edge immediately before
  // the screenshot so top/bottom evidence is deterministic.
  await browser.pause(16);
  await browser.execute((position) => {
    const chamber = document.querySelector('.chamber-container');
    if (chamber) chamber.scrollTop = position === 'bottom' ? chamber.scrollHeight : 0;
    document.querySelectorAll('.dialog-content, .command-palette-results').forEach((element) => {
      element.scrollTop = position === 'bottom' ? element.scrollHeight : 0;
    });
  }, scrollPosition);
  const viewport = await browser.execute(() => ({ width: innerWidth, height: innerHeight }));
  const filename = `p2-${theme}-${route}-${state}-${viewport.width}x${viewport.height}.png`;
  const screenshot = await browser.sendCommandAndGetResult('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: false,
  });
  await writeFile(path.join(OUTPUT, filename), screenshot.data, 'base64');
  const layout = await browser.execute((selectors) => ({
    viewport: { width: innerWidth, height: innerHeight },
    document_width: document.documentElement.scrollWidth,
    chamber_width: document.querySelector('#chamber-root')?.scrollWidth ?? 0,
    chamber_client_width: document.querySelector('#chamber-root')?.clientWidth ?? 0,
    chamber_scroll_top: document.querySelector('#chamber-root')?.scrollTop ?? 0,
    chamber_scroll_height: document.querySelector('#chamber-root')?.scrollHeight ?? 0,
    chamber_client_height: document.querySelector('#chamber-root')?.clientHeight ?? 0,
    rail_mode: document.querySelector('.shell')?.getAttribute('data-rail-mode') ?? '',
    rail_width: document.querySelector('.app-rail')?.getBoundingClientRect().width ?? 0,
    rail_navigation_scroll_height: document.querySelector('.rail-navigation')?.scrollHeight ?? 0,
    rail_navigation_client_height: document.querySelector('.rail-navigation')?.clientHeight ?? 0,
    reveal_opacities: [...document.querySelectorAll('.reveal')].map((element) => Number.parseFloat(getComputedStyle(element).opacity)),
    fixture_pollution: [...document.querySelectorAll('.toast, .source-status')]
      .map((element) => element.textContent || '')
      .filter((text) => /unmocked tauri|cannot destructure|intermediate value/iu.test(text)),
    active: document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim().slice(0, 80) || '',
    selected_rail_items: [...document.querySelectorAll('.rail-item[data-destination]')]
      .filter((element) => element.getAttribute('aria-current') === 'page').length,
    modal_count: document.querySelectorAll('[role="dialog"][aria-modal="true"]').length,
    horizontal_clips: [...document.querySelectorAll('button, input, select, textarea, summary')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1);
      })
      .map((element) => element.getAttribute('aria-label') || element.textContent?.trim().slice(0, 80) || element.tagName),
    required_visibility: selectors.map((selector) => {
      const element = document.querySelector(selector);
      const rect = element?.getBoundingClientRect();
      return {
        selector,
        visible: Boolean(rect && rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight),
      };
    }),
  }), requiredVisible);
  report.captures.push({ filename, route, state, theme, ...layout });
  expect(layout.document_width).toBeLessThanOrEqual(layout.viewport.width);
  expect(layout.chamber_width).toBeLessThanOrEqual(layout.chamber_client_width + 1);
  expect(layout.horizontal_clips).toEqual([]);
  expect(layout.selected_rail_items).toBe(1);
  expect(layout.modal_count).toBe(modalCount);
  expect(layout.reveal_opacities.every((opacity) => opacity >= 0.99)).toBe(true);
  expect(layout.fixture_pollution).toEqual([]);
  const hiddenRequired = layout.required_visibility.filter((item) => !item.visible);
  if (hiddenRequired.length) {
    throw new Error(`Required controls are outside the viewport in ${theme}/${route}/${state}: ${JSON.stringify(hiddenRequired)}`);
  }
  if (scrollPosition === 'top') expect(layout.chamber_scroll_top).toBeLessThanOrEqual(1);
}

async function setViewport(width, height) {
  // Windows may quantize an outer window request by one CSS pixel at the
  // active display scale. Device metrics make the review viewport exact and
  // keep filenames, breakpoints, and recorded measurements truthful.
  await browser.sendCommand('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await browser.pause(60);
  const actual = await browser.execute(() => ({ width: innerWidth, height: innerHeight }));
  expect(actual).toEqual({ width, height });
}

async function setRailMode(label) {
  await $('.rail-settings').click();
  await $('.settings-dialog').waitForDisplayed();
  await browser.execute((wanted) => {
    const group = document.querySelector('[role="group"][aria-label="Navigation rail width"]');
    [...(group?.querySelectorAll('button') || [])]
      .find((button) => button.textContent?.trim() === wanted)?.click();
  }, label);
  await expect($('.shell')).toHaveAttribute('data-rail-mode', label === 'Automatic' ? 'auto' : label.toLowerCase());
  await browser.keys(['Escape']);
  await $('.settings-dialog').waitForExist({ reverse: true });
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

async function installDeterministicHttpFixture() {
  const url = 'https://beacon.nist.gov/beacon/2.0/pulse/last';
  const payload = JSON.stringify({
    pulse: {
      chainIndex: 7,
      pulseIndex: 42,
      uri: 'https://beacon.nist.gov/beacon/2.0/chain/7/pulse/42',
      timeStamp: '2026-07-12T18:00:00.000Z',
      outputValue: 'ab'.repeat(64),
      signatureValue: 'cd'.repeat(64),
    },
  });
  const bytes = [...new TextEncoder().encode(payload)];
  const createRequest = await browser.tauri.mock('plugin:http|fetch');
  await createRequest.mockResolvedValue(101);
  const sendRequest = await browser.tauri.mock('plugin:http|fetch_send');
  await sendRequest.mockResolvedValue({
    status: 200,
    statusText: 'OK',
    url,
    headers: [['content-type', 'application/json']],
    rid: 102,
  });
  const readBody = await browser.tauri.mock('plugin:http|fetch_read_body');
  await readBody.mockResolvedValueOnce([...bytes, 0]);
  await readBody.mockResolvedValue([1]);
}
