import { readFile } from 'node:fs/promises';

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

  it('auto-saves source settings across a real WebView reload', async () => {
    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    const changed = await browser.tauri.execute(() => {
      const select = document.querySelector('#settings-sources select');
      select.value = 'nist-beacon';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return {
        stored: JSON.parse(localStorage.getItem('sortilune.settings.v2'))?.entropy?.preferred_source,
        status: document.querySelector('.settings-save-status')?.textContent,
      };
    });
    expect(changed).toEqual({ stored: 'nist-beacon', status: 'Saved automatically.' });
    await browser.keys(['Escape']);
    await browser.refresh();
    await $('.shell').waitForDisplayed({ timeout: 30_000 });
    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    await expect($('#settings-sources select')).toHaveValue('nist-beacon');
    await $('#settings-sources select').selectByAttribute('value', 'system');
    await browser.keys(['Escape']);
  });

  it('persists the full NIST certificate through the native cache path', async () => {
    const pem = await readFile('tests/fixtures/nist/certificate-5501e3d7.pem', 'utf8');
    const certificateId = '5501e3d72bc42f3b96e16de4dcadcb16768e109662bd16d667d5fd9aee585af31bbdc5dd4f53592276064b53dddd76c8f3604b2a41db6e09f78f82bb5d6569e7';
    const path = `archive/today/certificates/sha512-${certificateId.slice(0, 64)}.json`;
    const result = await browser.executeAsync(async (id, source, rel, done) => {
      try {
        const envelope = `${JSON.stringify({
          schema: 'sortilune.nist-certificate-cache', schema_version: 1,
          certificate_id: id, pem: source, cached_at: new Date().toISOString(),
        }, null, 2)}\n`;
        await window.__TAURI_INTERNALS__.invoke('write_archive', {
          rel, bytes: Array.from(new TextEncoder().encode(envelope)),
        });
        const bytes = await window.__TAURI_INTERNALS__.invoke('plugin:fs|read_text_file', {
          path: rel, options: { baseDir: 14 },
        });
        const restored = new TextDecoder().decode(bytes instanceof ArrayBuffer ? bytes : Uint8Array.from(bytes));
        done({ restored });
      } catch (error) {
        done({ error: error?.message || String(error) });
      }
    }, certificateId, pem, path);
    if (result.error) throw new Error(`native NIST certificate cache failed: ${result.error}`);
    expect(JSON.parse(result.restored).pem).toBe(pem);
  });

  it('reaches NIST through the production native HTTP capability', async () => {
    const result = await browser.executeAsync(async (done) => {
      try {
        const invoke = window.__TAURI_INTERNALS__.invoke;
        const rid = await invoke('plugin:http|fetch', { clientConfig: {
          method: 'GET', url: 'https://beacon.nist.gov/beacon/2.0/pulse/last',
          headers: [['accept', 'application/json']], data: null,
        } });
        const response = await invoke('plugin:http|fetch_send', { rid });
        await invoke('plugin:http|fetch_cancel_body', { rid: response.rid });
        done({ status: response.status, statusText: response.statusText });
      } catch (error) {
        done({ error: error?.message || String(error) });
      }
    });
    if (result.error) throw new Error(`native NIST HTTP failed: ${result.error}`);
    expect(result.status).toBe(200);
  });

  it('composes Today through the live native NIST and Archive path', async () => {
    await browser.tauri.execute(() => document.querySelector('.rail-item[data-destination="today"]')?.click());
    await browser.waitUntil(async () => browser.tauri.execute(() => (
      document.querySelector('.chamber-title-big')?.textContent === 'Today'
    )), { timeout: 30_000, timeoutMsg: 'Today route did not mount in the native shell' });
    const compose = await $('button=Compose today');
    if (await compose.isExisting()) await compose.click();
    await browser.waitUntil(async () => browser.tauri.execute(() => (
      Boolean(document.querySelector('.today-daily')) || Boolean(document.querySelector('.today-error'))
    )), { timeout: 60_000, timeoutMsg: 'Today did not finish its live native composition' });
    if (await $('.today-error').isExisting()) {
      await $('button=Try NIST again').click();
      await browser.waitUntil(async () => browser.tauri.execute(() => (
        Boolean(document.querySelector('.today-daily')) || Boolean(document.querySelector('.today-error'))
      )), { timeout: 60_000, timeoutMsg: 'Today did not finish its native retry' });
    }
    const outcome = await browser.tauri.execute(() => ({
      daily: Boolean(document.querySelector('.today-daily')),
      text: document.querySelector('.today-frame')?.textContent?.slice(0, 2_000),
    }));
    if (!outcome.daily) throw new Error(`Today native composition failed: ${outcome.text}`);
    await expect($('.today-source-line')).toHaveText(expect.stringContaining('NIST'));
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
    await browser.waitUntil(async () => browser.tauri.execute(() => (
      document.querySelector('.chamber-title-big')?.textContent === 'Archive'
    )), { timeout: 15_000, timeoutMsg: 'Archive did not finish mounting after save' });
    await $('button=Rebuild').click();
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
    await browser.tauri.execute(() => document.querySelector('.archive-row-main')?.click());
    await expect($('.archive-detail')).toHaveText(expect.stringContaining(constraintText));
  });

  it('persists annotations outside source/cache and refreshes watcher changes incrementally', async () => {
    await $('.rail-item[data-destination="archive"]').click();
    await expect($('.chamber-title-big')).toHaveText('Archive');
    await browser.tauri.execute(async () => {
      const id = crypto.randomUUID();
      const path = `archive/beacon/2026-07-13T18-00-00-000Z__phase4-watcher-fixture_${id}.json`;
      window.__phase4NativeFixture = { id, path };
      const record = {
        schema: 'sortilune.archive-record', schema_version: 1,
        id, chamber: 'beacon', type: 'phase4-watcher-fixture',
        created_at: '2026-07-13T18:00:00.000Z', summary: 'Native watcher original',
        payload: { title: 'Watcher fixture', result: 'original' }, provenance: [], relations: [], assets: [],
      };
      const bytes = Array.from(new TextEncoder().encode(`${JSON.stringify(record, null, 2)}\n`));
      await window.__TAURI_INTERNALS__.invoke('write_archive', { rel: path, bytes });
    });
    await browser.waitUntil(async () => browser.tauri.execute(() => (
      [...document.querySelectorAll('.archive-summary')].some((node) => node.textContent?.includes('Native watcher original'))
    )), { timeout: 15_000, timeoutMsg: 'native archive watcher did not add the record' });

    await browser.tauri.execute(async () => {
      const { id, path } = window.__phase4NativeFixture;
      const record = {
        schema: 'sortilune.archive-record', schema_version: 1,
        id, chamber: 'beacon', type: 'phase4-watcher-fixture',
        created_at: '2026-07-13T18:00:00.000Z', summary: 'Native watcher changed',
        payload: { title: 'Watcher fixture', result: 'changed' }, provenance: [], relations: [], assets: [],
      };
      const bytes = Array.from(new TextEncoder().encode(`${JSON.stringify(record, null, 2)}\n`));
      await window.__TAURI_INTERNALS__.invoke('write_archive', { rel: path, bytes });
    });
    await browser.waitUntil(async () => browser.tauri.execute(() => (
      [...document.querySelectorAll('.archive-summary')].some((node) => node.textContent?.includes('Native watcher changed'))
    )), { timeout: 15_000, timeoutMsg: 'native archive watcher did not update the changed record' });

    await browser.tauri.execute(() => {
      [...document.querySelectorAll('.archive-row-main')]
        .find((button) => button.textContent?.includes('Native watcher changed'))?.click();
    });
    await expect($('.archive-detail h2')).toHaveText('Native watcher changed');
    await $('button=Annotate').click();
    await $$('.archive-dialog-field input')[0].setValue('Native annotated title');
    await $$('.archive-dialog-field input')[1].setValue('native, watcher');
    await $('button=Save annotation').click();
    await $('.archive-annotation-dialog').waitForExist({ reverse: true });
    await expect($('.archive-detail h2')).toHaveText('Native annotated title');

    const sourceText = await browser.tauri.execute(async () => {
      const { path } = window.__phase4NativeFixture;
      const value = await window.__TAURI_INTERNALS__.invoke('plugin:fs|read_text_file', {
        path, options: { baseDir: 14 },
      });
      return new TextDecoder().decode(value instanceof ArrayBuffer ? value : Uint8Array.from(value));
    });
    expect(sourceText).toContain('Native watcher changed');
    expect(sourceText).not.toContain('Native annotated title');

    await browser.tauri.execute(() => window.__TAURI_INTERNALS__.invoke('clear_archive_cache'));
    const annotationTextAfterCacheClear = await browser.tauri.execute(async () => {
      const value = await window.__TAURI_INTERNALS__.invoke('plugin:fs|read_text_file', {
        path: 'archive/_sortilune/annotations.json', options: { baseDir: 14 },
      });
      return new TextDecoder().decode(value instanceof ArrayBuffer ? value : Uint8Array.from(value));
    });
    expect(annotationTextAfterCacheClear).toContain('Native annotated title');
    await $('button=Rebuild').click();
    await browser.waitUntil(async () => browser.tauri.execute(() => (
      [...document.querySelectorAll('.archive-row-main')]
        .some((button) => button.textContent?.includes('Native annotated title'))
    )), { timeout: 15_000, timeoutMsg: 'annotation did not survive cache clear and rebuild' });
  });

  it('persists and resumes a Project through a native desktop restart', async () => {
    const name = `Native resume ${Date.now()}`;
    await browser.tauri.execute(async () => {
      const ids = await window.__TAURI_INTERNALS__.invoke('list_projects');
      for (const projectId of ids) {
        const source = await window.__TAURI_INTERNALS__.invoke('read_project', { projectId });
        const project = source ? JSON.parse(source) : null;
        if (project?.name?.startsWith('Native resume ')) {
          await window.__TAURI_INTERNALS__.invoke('delete_project', { projectId });
        }
      }
    });
    await $('.rail-item[data-destination="projects"]').click();
    await expect($('.chamber-title-big')).toHaveText('Projects');
    await $('button=Start Decision reflection').click();
    await $('.dialog-panel input').setValue(name);
    await $('.dialog-panel').$('button=Create project').click();
    await $('.project-current-stage').waitForDisplayed({ timeout: 30_000 });
    await expect($('.chamber-title-big')).toHaveText(name);
    const projectId = await browser.tauri.execute(async () => {
      const expected = document.querySelector('.chamber-title-big')?.textContent;
      const ids = await window.__TAURI_INTERNALS__.invoke('list_projects');
      for (const id of ids) {
        const source = await window.__TAURI_INTERNALS__.invoke('read_project', { projectId: id });
        if (source && JSON.parse(source).name === expected) return id;
      }
      return null;
    });
    if (!projectId) throw new Error('native Project repository did not expose the created project');

    await browser.reloadSession();
    await $('.shell').waitForDisplayed({ timeout: 30_000 });
    await $('.project-current-stage').waitForDisplayed({ timeout: 30_000 });
    await expect($('.chamber-title-big')).toHaveText(name);
    const resumed = await browser.tauri.execute(async () => {
      const expected = document.querySelector('.chamber-title-big')?.textContent;
      const ids = await window.__TAURI_INTERNALS__.invoke('list_projects');
      for (const id of ids) {
        const source = await window.__TAURI_INTERNALS__.invoke('read_project', { projectId: id });
        const project = source ? JSON.parse(source) : null;
        if (project?.name === expected) {
          return { id: project.id, name: project.name, notes: project.notes, step: project.current_step_id };
        }
      }
      return null;
    });
    expect(resumed).toEqual({
      id: projectId,
      name,
      notes: '',
      step: 'decider',
    });

    await $('.project-management-actions .btn-danger').click();
    await $('.dialog-panel').waitForDisplayed();
    await $('.dialog-panel').$('button=Delete project only').click();
    await expect($('.chamber-title-big')).toHaveText('Projects');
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
