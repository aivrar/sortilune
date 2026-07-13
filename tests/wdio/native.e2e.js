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
    await browser.waitUntil(async () => browser.tauri.execute(() => (
      document.querySelector('.chamber-title-big')?.textContent === 'Archive'
    )), { timeout: 15_000, timeoutMsg: 'Archive did not finish mounting' });
  });

  it('writes a real chamber record and restores it from Archive', async () => {
    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    await $('#settings-sources select').selectByAttribute('value', 'system');
    await browser.keys(['Escape']);
    await $('.rail-item[data-destination="constraint"]').click();
    await browser.waitUntil(async () => browser.tauri.execute(() => (
      document.querySelector('.chamber-title-big')?.textContent === 'The Constraint'
    )), { timeout: 15_000, timeoutMsg: 'Constraint did not finish mounting' });
    await $('button=Draw a constraint').click();
    await $('.constraint-result.result-stage').waitForDisplayed({ timeout: 15_000 });
    const constraintText = await browser.tauri.execute(() => document.querySelector('.constraint-text')?.textContent?.trim());
    if (!constraintText) throw new Error('native Constraint result had no text payload');
    await $('.constraint-result').$('button=Accept & save').click();
    await browser.waitUntil(async () => browser.tauri.execute(() => (
      [...document.querySelectorAll('.constraint-result button')]
        .some((button) => button.textContent?.trim() === 'Saved') ||
      [...document.querySelectorAll('.toast')]
        .some((toast) => toast.textContent?.includes('Save failed'))
    )), { timeout: 15_000, timeoutMsg: 'the native Constraint save did not settle' });
    const saveState = await browser.tauri.execute(() => ({
      actions: [...document.querySelectorAll('.constraint-result button')].map((button) => button.textContent?.trim()),
      toasts: [...document.querySelectorAll('.toast')].map((toast) => toast.textContent?.trim()),
    }));
    if (!saveState.actions.includes('Saved')) {
      throw new Error(`native Constraint save failed: ${JSON.stringify(saveState)}`);
    }

    await $('.rail-item[data-destination="archive"]').click();
    await expect($('.chamber-title-big')).toHaveText('Archive');
    await $('button=Reload').click();
    try {
      await browser.waitUntil(async () => {
        const summaries = await browser.tauri.execute(() => (
          [...document.querySelectorAll('.archive-summary')].map((summary) => summary.textContent || '')
        ));
        return summaries.some((summary) => summary.includes(constraintText));
      }, { timeout: 15_000, timeoutMsg: 'the saved Constraint did not appear in Archive' });
    } catch (error) {
      const archiveState = await browser.tauri.execute(() => ({
        subtitle: document.querySelector('.chamber-tagline')?.textContent,
        summaries: [...document.querySelectorAll('.archive-summary')].map((summary) => summary.textContent),
        warnings: [...document.querySelectorAll('.archive-warning, .empty-state')].map((item) => item.textContent),
      }));
      throw new Error(`native Archive restoration failed for ${JSON.stringify(constraintText)}: ${JSON.stringify(archiveState)}`, { cause: error });
    }
    const summaries = await browser.tauri.execute(() => (
      [...document.querySelectorAll('.archive-summary')].map((summary) => summary.textContent || '')
    ));
    expect(summaries[0]).toContain(constraintText);
    await browser.tauri.execute(() => document.querySelector('.archive-row')?.click());
    await expect($('.archive-detail')).toHaveText(expect.stringContaining(constraintText));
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
