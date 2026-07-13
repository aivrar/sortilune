import { AxeBuilder } from '@axe-core/webdriverio';

describe('Sortilune renderer', () => {
  beforeEach(async () => {
    await browser.url('/');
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

    await browser.keys(['Control', 'k']);
    await expect($('.command-palette-input')).toBeFocused();
    await expect($('.command-palette-input')).toHaveAttribute('role', 'combobox');
    await expect($('.command-palette-results')).toHaveAttribute('role', 'listbox');
    await $('.command-palette-input').setValue('decider');
    await browser.keys(['Enter']);
    await expect($('.chamber-title-big')).toHaveText('The Decider');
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
    for (const destination of ['today', 'oracle', 'decider', 'archive']) {
      if (destination === 'archive') {
        const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
        await readDirectory.mockResolvedValue([]);
      }
      await $(`.rail-item[data-destination="${destination}"]`).click();
      await $('.chamber-title-big').waitForDisplayed();
      const results = await new AxeBuilder({ client: browser }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      const blocking = results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));
      if (blocking.length) {
        throw new Error(`${destination}: ${blocking.map((item) => `${item.id} (${item.nodes.length})`).join(', ')}`);
      }
      expect(blocking).toEqual([]);
    }
  });
});
