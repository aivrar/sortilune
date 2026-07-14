import { AxeBuilder } from '@axe-core/webdriverio';

const ROUTES = [
  ['today', 'Today'],
  ['oracle', 'The Oracle'],
  ['constraint', 'The Constraint'],
  ['decider', 'The Decider'],
  ['lottery', 'The Lottery'],
  ['diary', 'The Diary'],
  ['canvas', 'The Canvas'],
  ['symphony', 'The Symphony'],
  ['beacon', 'The Beacon'],
  ['projects', 'Projects'],
  ['practices', 'Practices'],
  ['archive', 'Archive'],
  ['journal', 'Journal Export'],
];

describe('Phase 12 Windows release matrix', () => {
  beforeEach(async () => {
    await browser.url('/');
    await $('.shell').waitForDisplayed();
    await browser.tauri.restoreAllMocks();
    await browser.execute(() => localStorage.setItem('sortilune.settings.v2', JSON.stringify({
      schema: 'sortilune.settings', schema_version: 2,
      route: { destination: 'today', params: {} }, navigation: { rail_mode: 'auto' }, theme: 'cosmic-dark',
      entropy: { preferred_source: 'system', enabled_sources: { system: true } },
      visual: { starfield: false, reduce_motion: 'reduce' },
      archive: { search_diary_body: false, on_this_day: false },
      chambers: { last_used_deck: 'cosmic' },
    })));
    await browser.refresh();
    await $('.shell').waitForDisplayed();
    await setViewport(1480, 920);
  });

  it('loads every release destination and preserves the three-theme shell contract', async () => {
    expect(await browser.execute(() => [...document.querySelectorAll('.rail-item[data-destination]')]
      .map((item) => item.getAttribute('data-destination'))))
      .toEqual(ROUTES.map(([id]) => id));

    for (const [id, heading] of ROUTES) {
      await browser.execute((destination) => document.querySelector(`.rail-item[data-destination="${destination}"]`)?.click(), id);
      await browser.waitUntil(async () => (await $('.chamber-title-big').getText()) === heading, {
        timeout: 15_000,
        timeoutMsg: `${id} did not expose its release heading`,
      });
      await expect($(`.rail-item[data-destination="${id}"]`)).toHaveAttribute('aria-current', 'page');
    }

    await $('.rail-item[data-destination="today"]').click();
    await expect($('.chamber-title-big')).toHaveText('Today');
    await browser.saveScreenshot('docs/phase12/screenshots/release-today-wide-dark.png');
    await expectNoBlockingAxe();

    for (const [label, theme] of [['Light theme', 'cosmic-light'], ['Contrast theme', 'high-contrast'], ['Dark theme', 'cosmic-dark']]) {
      await $(`[aria-label="${label}"]`).click();
      await expect($('html')).toHaveAttribute('data-theme', theme);
      await expectNoBlockingAxe();
    }
  });

  it('keeps navigation, Journal, and the command palette usable at the minimum window and large text', async () => {
    const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await readDirectory.mockResolvedValue([]);
    await setViewport(960, 620);
    await $('.rail-item[data-destination="journal"]').scrollIntoView();
    await $('.rail-item[data-destination="journal"]').click();
    await expect($('.chamber-title-big')).toHaveText('Journal Export');
    await expect($('.rail-item[data-destination="journal"]')).toHaveAttribute('aria-current', 'page');
    expect(await horizontalOverflow()).toBeLessThanOrEqual(1);
    await $('[aria-label="Light theme"]').click();
    await browser.saveScreenshot('docs/phase12/screenshots/release-journal-minimum-light.png');
    await expectNoBlockingAxe();

    await browser.execute(() => {
      document.documentElement.style.fontSize = '32px';
      window.dispatchEvent(new Event('resize'));
    });
    expect(await horizontalOverflow()).toBeLessThanOrEqual(1);
    await expect($('.rail-toggle')).toHaveAttribute('aria-label', 'Navigation remains compact at large text sizes');
    await browser.execute(() => document.querySelector('.command-trigger')?.focus());
    await browser.keys(['Control', 'k']);
    await expect($('.command-palette-input')).toBeFocused();
    await $('.command-palette-input').setValue('practices');
    await browser.keys(['Enter']);
    await expect($('.chamber-title-big')).toHaveText('Practices');
    await expectNoBlockingAxe();
    await browser.execute(() => {
      document.documentElement.style.fontSize = '';
      window.dispatchEvent(new Event('resize'));
    });
  });
});

async function expectNoBlockingAxe() {
  const results = await new AxeBuilder({ client: browser })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  const blocking = results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));
  if (blocking.length) throw new Error(blocking.map((item) => `${item.id} (${item.nodes.length})`).join(', '));
}

async function setViewport(width, height) {
  await browser.sendCommand('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: false,
  });
  await browser.waitUntil(async () => browser.execute(
    (expectedWidth, expectedHeight) => innerWidth === expectedWidth && innerHeight === expectedHeight,
    width,
    height,
  ));
}

async function horizontalOverflow() {
  return browser.execute(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}
