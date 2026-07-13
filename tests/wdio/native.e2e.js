describe('Sortilune native desktop', () => {
  it('loads the shell through the embedded desktop driver', async () => {
    await $('.shell').waitForDisplayed();
    await expect($('.rail-brand')).toHaveText('Sortilune');
    const href = await browser.tauri.execute(() => window.location.href);
    expect(href).toContain('tauri.localhost');
  });

  it('navigates between a chamber and Archive in the native webview', async () => {
    await $('.rail-item[data-destination="oracle"]').click();
    await expect($('.chamber-title-big')).toHaveText('The Oracle');
    await $('.rail-item[data-destination="archive"]').click();
    await expect($('.chamber-title-big')).toHaveText('Archive');
  });

  it('keeps keyboard dialogs and large-text reflow functional in WebView2', async () => {
    await browser.tauri.execute(() => document.querySelector('.command-trigger')?.focus());
    await browser.keys(['Control', 'k']);
    await expect($('.command-palette-input')).toBeFocused();
    await browser.keys(['Escape']);
    await expect($('.command-trigger')).toBeFocused();
    await browser.tauri.execute(() => document.querySelector('.rail-settings')?.focus());
    await browser.tauri.execute(() => document.querySelector('.rail-settings')?.click());
    await $('.settings-dialog').waitForDisplayed();
    await expect($$('.settings-section-title')).toBeElementsArrayOfSize(7);
    await browser.keys(['Escape']);
    await expect($('.rail-settings')).toBeFocused();

    await browser.tauri.execute(() => {
      document.documentElement.style.fontSize = '32px';
      window.dispatchEvent(new Event('resize'));
    });
    await browser.waitUntil(async () => (await browser.tauri.execute(
      () => document.querySelector('.app-rail')?.getBoundingClientRect().width ?? 999,
    )) <= 73);
    const largeText = await browser.tauri.execute(() => {
      const result = {
        mode: document.documentElement.dataset.largeText,
        railWidth: document.querySelector('.app-rail')?.getBoundingClientRect().width ?? 0,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
      document.documentElement.style.fontSize = '';
      window.dispatchEvent(new Event('resize'));
      return result;
    });
    expect(largeText.mode).toBe('true');
    expect(largeText.railWidth).toBeLessThanOrEqual(73);
    expect(largeText.overflow).toBe(false);
  });
});
