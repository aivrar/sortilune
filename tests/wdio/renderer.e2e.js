describe('Sortilune renderer', () => {
  beforeEach(async () => {
    await browser.url('/');
    await $('.shell').waitForDisplayed();
  });

  it('renders every chamber tab and switches themes', async () => {
    const tabs = await $$('.tab[data-id]');
    expect(tabs).toBeElementsArrayOfSize(8);
    await $('[aria-label="Light theme"]').click();
    await expect($('html')).toHaveAttribute('data-theme', 'cosmic-light');
    await $('.tab[data-id="diary"]').click();
    await expect($('.chamber-title-big')).toHaveText('The Diary');
  });

  it('routes Archive folder IPC through a mock with the expected command', async () => {
    const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await readDirectory.mockResolvedValue([]);
    const reveal = await browser.tauri.mock('reveal_archive');
    await reveal.mockResolvedValue('C:\\fixture\\archive');
    await $('[aria-label="Open archive"]').click();
    await expect($('.chamber-title-big')).toHaveText('Archive');
    await expect($('.archive-header .chamber-tagline')).toHaveText(expect.stringContaining('0 items'));
    await $('button=Open folder').click();
    await reveal.update();
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(reveal.mock.calls[0]).toEqual([{}, null]);
    await expect($('.toast')).toHaveText(expect.stringContaining('C:\\fixture\\archive'));

    await browser.refresh();
    await expect($('.chamber-title-big')).toHaveText('Archive');
    expect(await $$('.tab[aria-selected="true"]')).toBeElementsArrayOfSize(0);
  });
});
