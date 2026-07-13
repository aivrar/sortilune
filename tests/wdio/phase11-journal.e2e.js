import { AxeBuilder } from '@axe-core/webdriverio';

describe('Phase 11 printable journal', () => {
  it('loads a prepared selection, protects private writing, previews, and downloads offline HTML', async () => {
    await browser.url('/');
    await $('.shell').waitForDisplayed();
    await browser.tauri.restoreAllMocks();
    const fixtureMocks = await installArchiveFixtures();
    await browser.execute(() => {
      sessionStorage.setItem('sortilune.export-selection.v1', JSON.stringify({
        schema: 'sortilune.export-selection-handoff', schema_version: 1, created_at: new Date().toISOString(),
        records: [{ path: 'archive/diary/diary.json', id: '11111111-1111-4111-8111-111111111111' }],
      }));
    });
    await browser.execute(async () => (await import('/lib/nav.ts')).go('journal'));
    await browser.waitUntil(async () => (await $('.journal-layout').isExisting())
      || (await $('.journal-frame').getText()).includes('could not load'), { timeoutMsg: 'Journal workspace did not settle' });
    if (!(await $('.journal-layout').isExisting())) {
      await fixtureMocks.readDirectory.update();
      await fixtureMocks.exists.update();
      await fixtureMocks.readText.update();
      const snapshot = await browser.execute(() => document.querySelector('#chamber-root')?.innerHTML.slice(0, 5000));
      throw new Error(`Journal load failed: ${JSON.stringify({ text: await $('.journal-frame').getText(), snapshot, calls: {
        readDirectory: fixtureMocks.readDirectory.mock.calls.length,
        exists: fixtureMocks.exists.mock.calls.length,
        readText: fixtureMocks.readText.mock.calls.length,
      } })}`);
    }
    await expect($('.journal-selection-count')).toHaveText('1 selected');
    await expect($('.page-context')).toHaveText('Memory / Journal Export');
    await expect($('.rail-item[data-destination="journal"]')).toHaveAttribute('aria-current', 'page');

    let source = await $('#journal-preview-frame').getAttribute('srcdoc');
    expect(source).toContain('Private diary writing excluded.');
    expect(source).not.toContain('A private moonlit paragraph.');

    const todayChoice = $('.journal-record-choice*=Today constellation');
    await todayChoice.$('input[type="checkbox"]').click();
    await expect($('.journal-selection-count')).toHaveText('2 selected');
    await $('.journal-check-option*=Include private writing').$('input').click();
    source = await $('#journal-preview-frame').getAttribute('srcdoc');
    expect(source).toContain('A private moonlit paragraph.');
    await $('.journal-options select').selectByAttribute('value', 'midnight');
    await expect($('.journal-options select')).toHaveValue('midnight');
    await expect($('#journal-preview-frame')).toHaveAttribute('srcdoc', expect.stringContaining('data-theme="midnight"'));

    await browser.execute(() => {
      window.__journalDownload = { name: '', blob: null };
      URL.createObjectURL = (blob) => { window.__journalDownload.blob = blob; return 'blob:journal-test'; };
      HTMLAnchorElement.prototype.click = function click() { window.__journalDownload.name = this.download; };
    });
    await $('button=Download HTML').click();
    const download = await browser.execute(async () => ({
      name: window.__journalDownload.name,
      html: await window.__journalDownload.blob.text(),
    }));
    expect(download.name).toBe('sortilune-journal.html');
    expect(download.html).toContain('sortilune.journal-export-manifest');
    expect(download.html).toContain('@media print');
    expect(download.html).not.toMatch(/<script/u);
    await expect($('button=Print / Save as PDF')).toBeDisplayed();
    await expect($('#journal-preview-frame')).toHaveAttribute('sandbox', expect.stringContaining('allow-modals'));

    const result = await new AxeBuilder({ client: browser }).include('.journal-frame').analyze();
    expect(result.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact))).toEqual([]);
    await browser.saveScreenshot('docs/phase11/screenshots/journal-preview-dark.png');
  });
});

async function installArchiveFixtures() {
  await browser.execute((fixtures) => { window.__sortilunePhase11Fixtures = fixtures; }, {
    diary: diaryRecord(),
    today: todayRecord(),
  });
  const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
  await readDirectory.mockImplementation(async ({ path }) => {
    const normalized = String(path).replaceAll('\\', '/');
    if (normalized.endsWith('archive/diary')) return [{ name: 'diary.json', isFile: true, isDirectory: false }];
    if (normalized.endsWith('archive/today')) return [{ name: 'today.json', isFile: true, isDirectory: false }];
    return [];
  });
  const exists = await browser.tauri.mock('plugin:fs|exists');
  await exists.mockImplementation(async ({ path }) => /archive\/(?:diary|today)\/(?:diary|today)\.json$/u.test(String(path).replaceAll('\\', '/')));
  const readText = await browser.tauri.mock('plugin:fs|read_text_file');
  await readText.mockImplementation(async ({ path }) => {
    const normalized = String(path).replaceAll('\\', '/');
    const record = normalized.endsWith('archive/diary/diary.json') ? window.__sortilunePhase11Fixtures.diary
      : normalized.endsWith('archive/today/today.json') ? window.__sortilunePhase11Fixtures.today : null;
    return record ? Array.from(new TextEncoder().encode(JSON.stringify(record))) : [];
  });
  return { readDirectory, exists, readText };
}

function diaryRecord() {
  return {
    schema: 'sortilune.archive-record', schema_version: 1,
    id: '11111111-1111-4111-8111-111111111111', chamber: 'diary', type: 'diary-entry',
    created_at: '2026-07-12T12:00:00.000Z', summary: 'Private reflection',
    payload: { prompt: { question: 'What stayed luminous?', word: 'moon', number: 7, direction: 'east' }, body: 'A private moonlit paragraph.' },
    provenance: [], relations: [], assets: [],
  };
}

function todayRecord() {
  return {
    schema: 'sortilune.archive-record', schema_version: 1,
    id: '22222222-2222-4222-8222-222222222222', chamber: 'today', type: 'daily-record',
    created_at: '2026-07-13T12:00:00.000Z', summary: 'Today constellation',
    payload: {
      local_date: '2026-07-13', edition: 1,
      outputs: {
        oracle: { card: { name: 'The Moon' } }, constraint: { text: 'Use two colors.' },
        diary: { question: 'What changed?', word: 'tide', number: 3, direction: 'north' }, symphony: { tempo_bpm: 64 },
      },
    },
    provenance: [], relations: [], assets: [],
  };
}
