import { AxeBuilder } from '@axe-core/webdriverio';

describe('Sortilune renderer', () => {
  beforeEach(async () => {
    await browser.url('/');
    await browser.execute(() => localStorage.clear());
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
  });

  it('routes Archive folder IPC through a mock with the expected command', async () => {
    const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await readDirectory.mockResolvedValue([]);
    const reveal = await browser.tauri.mock('reveal_archive');
    await reveal.mockResolvedValue('C:\\fixture\\archive');
    await $('.rail-item[data-destination="archive"]').click();
    await expect($('.chamber-title-big')).toHaveText('Archive');
    await expect($('.archive-header .chamber-tagline')).toHaveText(expect.stringContaining('0 items'));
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

async function installSystemSettings(destination) {
  await browser.execute((route) => localStorage.setItem('sortilune.settings.v2', JSON.stringify({
    schema: 'sortilune.settings',
    schema_version: 2,
    route: { destination: route, params: {} },
    navigation: { rail_mode: 'expanded' },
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
  })), destination);
}
