import { AxeBuilder } from '@axe-core/webdriverio';

describe('Sortilune renderer', () => {
  beforeEach(async () => {
    await setViewport(1480, 920);
    await browser.url('/');
    await $('.shell').waitForDisplayed();
    await $('.chamber-title-big').waitForDisplayed();
    await browser.tauri.restoreAllMocks();
    await installSystemSettings('today', 'auto');
    await browser.refresh();
    await $('.shell').waitForDisplayed();
  });

  it('renders the grouped rail, navigates, and switches themes', async () => {
    const destinations = await $$('.rail-item[data-destination]');
    expect(destinations).toBeElementsArrayOfSize(11);
    expect(await $$('.tab')).toBeElementsArrayOfSize(0);
    await $('[aria-label="Light theme"]').click();
    await expect($('html')).toHaveAttribute('data-theme', 'cosmic-light');
    await $('.rail-item[data-destination="diary"]').click();
    await expect($('.chamber-title-big')).toHaveText('The Diary');
    await expect($('.rail-item[data-destination="diary"]')).toHaveAttribute('aria-current', 'page');
  });

  it('persists compact navigation and supports the command palette keyboard model', async () => {
    await $('.rail-toggle').click();
    await expect($('.shell')).toHaveAttribute('data-rail-mode', 'compact');
    await browser.refresh();
    await expect($('.shell')).toHaveAttribute('data-rail-mode', 'compact');

    await browser.execute(() => document.querySelector('.command-trigger')?.focus());
    await browser.keys(['Control', 'k']);
    await expect($('.command-palette-input')).toBeFocused();
    await expect($('.command-palette-input')).toHaveAttribute('role', 'combobox');
    await expect($('.command-palette-results')).toHaveAttribute('role', 'listbox');
    await browser.keys(['Escape']);
    await expect($('.command-trigger')).toBeFocused();
    await browser.keys(['Control', 'k']);
    await $('.command-palette-input').setValue('decider');
    await browser.keys(['Enter']);
    await expect($('.chamber-title-big')).toHaveText('The Decider');
  });

  it('automatically compacts the rail for short windows and restores it with room', async () => {
    await browser.execute(async () => {
      const { setState } = await import('/lib/state.ts');
      setState({ railMode: 'auto' });
      window.dispatchEvent(new Event('resize'));
    });
    await expect($('.shell')).toHaveAttribute('data-rail-mode', 'auto');
    await setViewport(1024, 768);
    await browser.waitUntil(async () => {
      const width = await $('.app-rail').getSize('width');
      return width >= 71 && width <= 73;
    }, {
      timeoutMsg: 'Automatic navigation did not compact at 1024 x 768',
    });
    expect(await $('.app-rail').getSize('width')).toBeCloseTo(72, 0);
    await expect($('.rail-toggle')).toHaveAttribute('aria-expanded', 'false');

    await setViewport(1480, 920);
    await browser.waitUntil(async () => {
      const width = await $('.app-rail').getSize('width');
      return width >= 247 && width <= 249;
    }, {
      timeoutMsg: 'Automatic navigation did not expand at 1480 x 920',
    });
    expect(await $('.app-rail').getSize('width')).toBeCloseTo(248, 0);
    await expect($('.rail-toggle')).toHaveAttribute('aria-expanded', 'true');
  });

  it('supports rail arrow keys, modal focus restoration, and complete settings sections', async () => {
    await browser.execute(() => document.querySelector('.rail-item[data-destination="today"]')?.focus());
    await browser.keys(['ArrowDown']);
    await expect($('.rail-item[data-destination="oracle"]')).toBeFocused();
    await browser.keys(['End']);
    await expect($('.rail-settings')).toBeFocused();
    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    await expect($$('.settings-section-title')).toBeElementsArrayOfSize(7);
    expect(await browser.execute(() => [...document.querySelectorAll('.settings-section-title')].map((heading) => heading.textContent))).toEqual([
      'Appearance', 'Sources', 'Archive', 'Packs', 'Desktop', 'Accessibility', 'About',
    ]);
    await browser.execute(() => document.documentElement.dataset.largeText = 'true');
    await expect($('.settings-section-picker')).toBeDisplayed();
    await expect($('.settings-navigation')).not.toBeDisplayed();
    await $('.settings-section-picker select').selectByAttribute('value', 'accessibility');
    await expect($('#settings-accessibility')).toBeFocused();
    await browser.execute(() => delete document.documentElement.dataset.largeText);
    await browser.keys(['Escape']);
    await expect($('.rail-settings')).toBeFocused();

    await browser.execute(async () => {
      const { MenuButton, Toolbar } = await import('/ui/primitives.ts');
      const menu = MenuButton({
        label: 'Review menu',
        items: [{ label: 'First', action() {} }, { label: 'Second', action() {} }],
      });
      menu.id = 'phase2-review-menu';
      const first = document.createElement('button');
      first.textContent = 'One';
      const second = document.createElement('button');
      second.textContent = 'Two';
      const toolbar = Toolbar('Review toolbar', [first, second]);
      toolbar.id = 'phase2-review-toolbar';
      document.body.append(menu, toolbar);
    });
    await browser.execute(() => document.querySelector('#phase2-review-menu > button')?.focus());
    await browser.keys(['ArrowDown']);
    await expect($('#phase2-review-menu [role="menuitem"]')).toBeFocused();
    await browser.keys(['End']);
    await expect($$('#phase2-review-menu [role="menuitem"]')[1]).toBeFocused();
    await browser.keys(['Escape']);
    await expect($('#phase2-review-menu > button')).toBeFocused();
    await browser.execute(() => document.querySelector('#phase2-review-toolbar button')?.focus());
    await browser.keys(['ArrowRight']);
    await expect($$('#phase2-review-toolbar button')[1]).toBeFocused();
    await browser.execute(() => {
      document.querySelector('#phase2-review-menu')?.remove();
      document.querySelector('#phase2-review-toolbar')?.remove();
    });
  });

  it('preserves full provenance behind the result source badge', async () => {
    await installSystemSettings('oracle');
    await browser.refresh();
    await $('.oracle-draw-btn').waitForDisplayed();
    await $('.oracle-draw-btn').click();
    await $('.oracle-result').waitForDisplayed({ timeout: 15_000 });
    const illustrationButton = $('.oracle-card-art');
    await illustrationButton.click();
    await expect($('.oracle-art-dialog [role="dialog"]')).toBeDisplayed();
    await expect($('.oracle-art-focus .oracle-illustration')).toBeDisplayed();
    await browser.keys(['Control', 'k']);
    expect(await $$('.command-palette-input')).toBeElementsArrayOfSize(0);
    await expect($('.oracle-art-dialog [role="dialog"]')).toBeDisplayed();
    await browser.keys(['Escape']);
    await expect(illustrationButton).toBeFocused();
    await expect($('.source-badge')).toHaveText(expect.stringContaining('Local system randomness'));
    await $('.provenance-summary').click();
    const provenance = await browser.execute(() => Object.fromEntries(
      [...document.querySelectorAll('.provenance-row')].map((row) => [
        row.querySelector('.provenance-key')?.textContent || '',
        row.querySelector('.provenance-value')?.textContent || '',
      ]),
    ));
    expect(provenance.raw.length).toBeGreaterThan(100);
    expect(provenance['source id']).toBe('system');
    expect(provenance.verification).toBe('local source');

    const results = await new AxeBuilder({ client: browser }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    const blocking = results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));
    if (blocking.length) throw new Error(blocking.map((item) => `${item.id} (${item.nodes.length})`).join(', '));

    await illustrationButton.click();
    await browser.execute(() => document.querySelector('.rail-item[data-destination="today"]')?.click());
    await expect($('.chamber-title-big')).toHaveText('Today');
    expect(await $$('.oracle-art-dialog')).toBeElementsArrayOfSize(0);
  });

  it('routes Archive folder IPC through a mock with the expected command', async () => {
    const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await readDirectory.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
      return [];
    });
    const reveal = await browser.tauri.mock('reveal_archive');
    await reveal.mockResolvedValue('C:\\fixture\\archive');
    await $('.rail-item[data-destination="archive"]').click();
    await $('.archive-body-single').waitForDisplayed();
    await expect($('.page-context')).toHaveText('Memory / Archive');
    await expect($('.rail-item[data-destination="archive"]')).toHaveAttribute('aria-current', 'page');
    await expect($('#chamber-root')).toHaveAttribute('aria-busy', 'true');
    expect(await $$('.archive-detail-empty')).toBeElementsArrayOfSize(0);
    await expect($('.chamber-title-big')).toHaveText('Archive');
    await expect($('.archive-header .chamber-tagline')).toHaveText(expect.stringContaining('0 items'));
    await expect($('.archive-body')).toHaveElementClass('archive-body-single');
    await expect($('#chamber-root')).toHaveAttribute('aria-busy', 'false');
    expect(await $$('.archive-detail-empty')).toBeElementsArrayOfSize(0);
    await $('[data-archive-search="true"]').setValue('no match');
    await expect($('button=Clear filters')).toBeDisplayed();
    await $('button=Clear filters').click();
    await expect($('[data-archive-search="true"]')).toHaveValue('');
    await $('button=Open folder').click();
    await browser.waitUntil(async () => {
      await reveal.update();
      return reveal.mock.calls.length === 1;
    }, { timeout: 5_000, timeoutMsg: 'reveal_archive was not invoked' });
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(reveal.mock.calls[0]).toEqual([{}, null]);
    await expect($('.toast')).toHaveText(expect.stringContaining('C:\\fixture\\archive'));

    await browser.refresh();
    await expect($('.chamber-title-big')).toHaveText('Archive');
    await expect($('.rail-item[data-destination="archive"]')).toHaveAttribute('aria-current', 'page');
  });

  it('keeps shell context on the latest request when navigation changes during loading', async () => {
    await expect($('.chamber-title-big')).toHaveText('Today');
    const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await readDirectory.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 750));
      return [];
    });
    await $('.rail-item[data-destination="archive"]').click();
    await $('.archive-body-single .skeleton').waitForDisplayed();
    await expect($('.page-context')).toHaveText('Memory / Archive');

    await $('.rail-item[data-destination="today"]').click();
    await expect($('.page-context')).toHaveText('Home / Today');
    await expect($('.rail-item[data-destination="today"]')).toHaveAttribute('aria-current', 'page');
    await expect($('.chamber-title-big')).toHaveText('Today');
    await expect($('#chamber-root')).toHaveAttribute('aria-busy', 'false');
  });

  it('locks every Decider result action for the complete re-roll transaction', async () => {
    await installSystemSettings('decider');
    await browser.refresh();
    await $('.decider-input textarea').setValue('Should this result be repeated?');
    await $('.decider-input input[type="checkbox"]').click();
    await $('.decider-input .btn-primary').click();
    await $('.cert.result-stage').waitForDisplayed({ timeout: 15_000 });

    const writeArchiveBatch = await browser.tauri.mock('write_archive_batch');
    await writeArchiveBatch.mockImplementation(async (args) => {
      await new Promise((resolve) => setTimeout(resolve, 350));
      return args.files.map((file) => file.rel);
    });
    await $('.decider-input input[type="checkbox"]').click();
    await $('.decider-input textarea').setValue('A changed draft must not alter Repeat.');
    await $$('.decider-input .option-row input[type="text"]')[0].setValue('A changed option');
    await expect($('.decider-input .btn-primary')).toHaveText('Apply changes & decide');
    await $('.cert .action-bar').$('button=Repeat').click();
    await expect($('.cert .action-bar').$('button=Repeating…')).toBeDisplayed();
    const locked = await browser.execute(() => [...document.querySelectorAll('.cert .action-bar button')]
      .map((button) => ({ label: button.textContent?.trim(), disabled: button.disabled })));
    expect(locked.map((action) => action.label)).toEqual(['Save', 'Repeating…', 'Export', 'Clear']);
    expect(locked.every((action) => action.disabled)).toBe(true);

    await browser.waitUntil(async () => $('.cert .action-bar').$('button=Repeat').isDisplayed(), {
      timeout: 15_000,
      timeoutMsg: 'Decider did not unlock after the re-roll transaction',
    });
    await writeArchiveBatch.update();
    expect(writeArchiveBatch.mock.calls.length).toBe(2);
    await expect($('.cert-question')).toHaveText('Should this result be repeated?');
    await expect($('.decider-input textarea')).toHaveValue('A changed draft must not alter Repeat.');
    await $('.decider-receipt-details summary').click();
    await expect($('.decider-allocation')).toHaveText('Weighted allocation');
  });

  it('has no automatic serious or critical accessibility violations in shell states', async () => {
    const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await readDirectory.mockResolvedValue([]);
    for (const theme of ['cosmic-dark', 'cosmic-light', 'high-contrast']) {
      await $(`[data-theme-id="${theme}"]`).click();
      for (const destination of ['today', 'oracle', 'decider', 'archive']) {
        await $(`.rail-item[data-destination="${destination}"]`).click();
        await $('.chamber-title-big').waitForDisplayed();
        const results = await new AxeBuilder({ client: browser }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        const blocking = results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));
        if (blocking.length) {
          throw new Error(`${theme}/${destination}: ${blocking.map((item) => `${item.id} ${item.nodes.map((node) => `${node.target.join(' ')}: ${node.failureSummary}`).join(' | ')}`).join(', ')}`);
        }
        expect(blocking).toEqual([]);
      }
    }
  });
});

async function installSystemSettings(destination, railMode = 'expanded') {
  await browser.execute((baseline) => localStorage.setItem('sortilune.settings.v2', JSON.stringify({
    schema: 'sortilune.settings',
    schema_version: 2,
    route: { destination: baseline.destination, params: {} },
    navigation: { rail_mode: baseline.railMode },
    theme: 'cosmic-dark',
    entropy: {
      preferred_source: 'system',
      enabled_sources: {
        'nist-beacon': false,
        'anu-quantum': false,
        'random-org': false,
        'usgs-seismic': false,
        'open-meteo': false,
        system: true,
      },
    },
    visual: { starfield: false, reduce_motion: 'reduce' },
    chambers: { last_used_deck: 'cosmic' },
  })), { destination, railMode });
}

async function setViewport(width, height) {
  await browser.sendCommand('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await browser.waitUntil(async () => browser.execute(
    (expectedWidth, expectedHeight) => innerWidth === expectedWidth && innerHeight === expectedHeight,
    width,
    height,
  ), { timeoutMsg: `Viewport did not settle at ${width} x ${height}` });
}
