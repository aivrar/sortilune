describe('Sortilune native desktop', () => {
  it('loads the shell through the embedded desktop driver', async () => {
    await $('.shell').waitForDisplayed();
    await expect($('.brand')).toHaveText('Sortilune');
    const href = await browser.tauri.execute(() => window.location.href);
    expect(href).toContain('tauri.localhost');
  });

  it('navigates between a chamber and Archive in the native webview', async () => {
    await $('.tab[data-id="oracle"]').click();
    await expect($('.chamber-title-big')).toHaveText('The Oracle');
    await $('[aria-label="Open archive"]').click();
    await expect($('.chamber-title-big')).toHaveText('Archive');
  });
});
