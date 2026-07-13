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
});
