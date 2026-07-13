import AxeBuilder from '@axe-core/webdriverio';

const ORACLE_ID = '22222222-2222-4222-8222-222222222222';

describe('Phase 4 Archive v2', () => {
  let archiveMocks = null;

  beforeEach(async () => {
    await browser.url('/');
    await $('.shell').waitForDisplayed();
    await browser.tauri.restoreAllMocks();
    await browser.execute(() => {
      localStorage.setItem('sortilune.settings.v2', JSON.stringify({
        schema: 'sortilune.settings', schema_version: 2,
        route: { destination: 'today', params: {} }, navigation: { rail_mode: 'auto' }, theme: 'cosmic-dark',
        entropy: { preferred_source: 'system', enabled_sources: { system: true } },
        visual: { starfield: false, reduce_motion: 'reduce' },
        archive: { search_diary_body: false, on_this_day: true },
        chambers: { last_used_deck: 'cosmic' },
      }));
    });
    await browser.refresh();
    archiveMocks = await installArchiveMocks();
  });

  it('searches privately, renders every view, annotates, resolves links, and stays accessible', async () => {
    await browser.setWindowSize(1480, 920);
    await $('.rail-item[data-destination="archive"]').click();
    await browser.waitUntil(async () => (await $('.archive-header .chamber-tagline').getText()).includes('3 records'), {
      timeout: 15_000,
      timeoutMsg: 'Archive fixtures did not load',
    });
    await expect($('.archive-health-notice')).toHaveText(expect.stringContaining('Automatic refresh is unavailable'));
    const loadErrors = await browser.execute(async () => (await import('/archive/workspace.ts')).archiveWorkspace.items
      .filter((item) => item.status === 'error').map((item) => ({ path: item.path, error: item.error })));
    if (loadErrors.length === 3) {
      await archiveMocks.exists.update();
      await archiveMocks.readText.update();
      throw new Error(`All Archive fixtures failed to load: ${JSON.stringify({ loadErrors, exists: archiveMocks.exists.mock.calls, readText: archiveMocks.readText.mock.calls })}`);
    }
    await expect($('.archive-list')).toHaveText(expect.stringContaining('The Moon'));
    await expect($('.archive-list')).toHaveText(expect.stringContaining('Daily reflection'));
    await expect($('.archive-list')).toHaveText(expect.stringContaining('Could not read broken.json'));

    await $('[data-archive-search="true"]').setValue('ultrasecret');
    await expect($('.empty-state')).toHaveText(expect.stringContaining('No matching records'));
    await archiveMocks.writeCache.update();
    const cachePayload = new TextDecoder().decode(Uint8Array.from(archiveMocks.writeCache.mock.calls.at(-1)[0].bytes));
    expect(cachePayload).not.toContain('ultrasecret');
    await $('button=Clear all').click();

    await $('[aria-label="Filter by type"]').selectByAttribute('value', 'oracle-draw');
    await expect($('.archive-list')).not.toHaveText(expect.stringContaining('Could not read broken.json'));
    await $('button=Clear all').click();

    await $('button=Gallery').click();
    await expect($$('.archive-gallery-card')).toBeElementsArrayOfSize(3);
    await expect($('.archive-thumbnail')).toHaveAttribute('aria-label', expect.stringContaining('deterministic preview'));
    await browser.waitUntil(async () => (await $('.archive-gallery').getText()).includes('missing asset'), {
      timeout: 5_000,
      timeoutMsg: 'Missing asset state was not exposed',
    });
    await browser.saveScreenshot('docs/phase4/screenshots/archive-v2-wide-dark.png');

    const moonCard = await $('.archive-gallery-main*=The Moon');
    await moonCard.click();
    await expect($('.archive-detail')).toHaveText(expect.stringContaining('Linked history'));
    await expect($('.archive-detail')).toHaveText(expect.stringContaining('Daily reflection'));
    await expect($('.archive-detail')).toHaveText(expect.stringContaining('Missing'));
    await $('.archive-raw summary').click();
    await expect($('.archive-raw pre')).toHaveText(expect.stringContaining(ORACLE_ID));

    await $('button=Annotate').click();
    await $$('.archive-dialog-field input')[0].setValue('Night compass');
    await $$('.archive-dialog-field input')[1].setValue('moon, reflection');
    await $('.archive-collection-check input').click();
    await $('button=Save annotation').click();
    await $('.archive-annotation-dialog').waitForExist({ reverse: true });
    await expect($('.archive-detail h2')).toHaveText('Night compass');
    await archiveMocks.writeAnnotations.update();
    const annotationPayload = new TextDecoder().decode(Uint8Array.from(archiveMocks.writeAnnotations.mock.calls.at(-1)[0].bytes));
    expect(annotationPayload).toContain('Night compass');
    expect(annotationPayload).toContain('Night signals');

    await $('button=Collections').click();
    await expect($('.archive-collection-card')).toHaveText(expect.stringContaining('Night signals'));
    await browser.saveScreenshot('docs/phase4/screenshots/archive-v2-collections-wide-dark.png');
    await $('button=Calendar').click();
    await expect($('.archive-calendar-grid')).toHaveAttribute('role', 'grid');
    await browser.execute(() => document.querySelector('.archive-calendar-day[tabindex="0"]')?.focus());
    await browser.keys(['ArrowRight']);
    await expect($('.archive-calendar-day[tabindex="0"]')).toBeFocused();
    await browser.saveScreenshot('docs/phase4/screenshots/archive-v2-calendar-wide-dark.png');

    await $('button=Gallery').click();
    const renamedCard = await $('.archive-gallery-main*=Night compass');
    await renamedCard.click();
    await $('button=Daily reflection').click();
    await expect($('.archive-detail h2')).toHaveText('Daily reflection');
    await expect($('.archive-diary-text')).toHaveText('ultrasecret body text');
    await $('.toast').waitForExist({ reverse: true, timeout: 8_000 });

    await $('[aria-label="Light theme"]').click();
    await browser.saveScreenshot('docs/phase4/screenshots/archive-v2-wide-light.png');
    await browser.setWindowSize(390, 844);
    await browser.saveScreenshot('docs/phase4/screenshots/archive-v2-compact-light.png');
    expect(await browser.execute(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    await browser.setWindowSize(1480, 920);
    await $('[aria-label="Contrast theme"]').click();
    await browser.saveScreenshot('docs/phase4/screenshots/archive-v2-wide-high-contrast.png');
    await $('[aria-label="Light theme"]').click();
    const results = await new AxeBuilder({ client: browser }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    const blocking = results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));
    expect(blocking).toEqual([]);

    await archiveMocks.exists.mockImplementation(async ({ path }) => {
      const normalized = String(path).replaceAll('\\', '/');
      if (normalized.endsWith('archive/diary/2025-07-13__diary.json')) return false;
      if (normalized.endsWith('archive/_sortilune/cache/archive-index-v1.json')) return false;
      if (normalized.endsWith('archive/oracle/missing.svg')) return false;
      return true;
    });
    await browser.execute(async () => {
      const { archiveWorkspace } = await import('/archive/workspace.ts');
      await archiveWorkspace.applyPaths(['archive/diary/2025-07-13__diary.json']);
    });
    await expect($('.archive-detail')).toHaveText(expect.stringContaining('Record no longer available'));
    await expect($('.archive-detail')).toHaveText(expect.stringContaining('selection was preserved'));
    await browser.saveScreenshot('docs/phase4/screenshots/archive-v2-unavailable-wide-light.png');
  });
});

async function installArchiveMocks() {
  const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
  await readDirectory.mockImplementation(async ({ path }) => {
    const normalized = String(path).replaceAll('\\', '/');
    if (normalized.endsWith('archive/oracle')) return [
      { name: '2026-07-12__oracle.json', isFile: true, isDirectory: false },
      { name: 'broken.json', isFile: true, isDirectory: false },
    ];
    if (normalized.endsWith('archive/diary')) return [{ name: '2025-07-13__diary.json', isFile: true, isDirectory: false }];
    return [];
  });

  const exists = await browser.tauri.mock('plugin:fs|exists');
  await exists.mockImplementation(async ({ path }) => {
    const normalized = String(path).replaceAll('\\', '/');
    if (normalized.endsWith('archive/_sortilune/annotations.json')) return true;
    if (normalized.endsWith('archive/_sortilune/cache/archive-index-v1.json')) return false;
    if (normalized.endsWith('archive/oracle/missing.svg')) return false;
    return true;
  });

  const readText = await browser.tauri.mock('plugin:fs|read_text_file');
  await readText.mockImplementation(async ({ path }) => {
    const normalized = String(path).replaceAll('\\', '/');
    const bytes = (value) => Array.from(new TextEncoder().encode(value));
    if (normalized.endsWith('archive/_sortilune/annotations.json')) return bytes(JSON.stringify({
      schema: 'sortilune.archive-annotations', schema_version: 1, updated_at: '2026-07-13T12:00:00.000Z', records: {},
      collections: {
        '44444444-4444-4444-8444-444444444444': {
          id: '44444444-4444-4444-8444-444444444444', name: 'Night signals',
          created_at: '2026-07-13T12:00:00.000Z', updated_at: '2026-07-13T12:00:00.000Z',
        },
      },
    }));
    if (normalized.endsWith('archive/oracle/broken.json')) return bytes('{broken');
    if (normalized.endsWith('archive/diary/2025-07-13__diary.json')) return bytes(JSON.stringify({
      schema: 'sortilune.archive-record', schema_version: 1, id: '11111111-1111-4111-8111-111111111111',
      chamber: 'diary', type: 'diary-entry', created_at: '2025-07-13T12:00:00.000Z', summary: 'Daily reflection',
      payload: { prompt: { question: 'What felt luminous?', word: 'moon', number: 7 }, body: 'ultrasecret body text' },
      provenance: [], relations: [], assets: [],
    }));
    return bytes(JSON.stringify({
      schema: 'sortilune.archive-record', schema_version: 1, id: '22222222-2222-4222-8222-222222222222',
      chamber: 'oracle', type: 'oracle-draw', created_at: '2026-07-12T12:00:00.000Z', summary: 'The Moon',
      payload: { card: { title: 'The Moon' } }, provenance: [],
      relations: [{ kind: 'derived-from', target_id: '11111111-1111-4111-8111-111111111111' }],
      assets: [{
        id: '33333333-3333-4333-8333-333333333333', role: 'illustration', media_type: 'image/svg+xml',
        path: 'archive/oracle/missing.svg', sha256: 'abababababababababababababababababababababababababababababababab',
        bytes: 120, width: 800, height: 500,
      }],
    }));
  });

  const watch = await browser.tauri.mock('plugin:fs|watch');
  await watch.mockRejectedValue(new Error('watch unavailable in renderer fixture'));
  const writeCache = await browser.tauri.mock('write_archive_cache');
  await writeCache.mockResolvedValue('archive/_sortilune/cache/archive-index-v1.json');
  const clearCache = await browser.tauri.mock('clear_archive_cache');
  await clearCache.mockResolvedValue(1);
  const writeAnnotations = await browser.tauri.mock('write_archive_annotations');
  await writeAnnotations.mockResolvedValue('archive/_sortilune/annotations.json');
  const reveal = await browser.tauri.mock('reveal_archive');
  await reveal.mockResolvedValue('C:\\fixture\\archive');
  return { exists, readText, writeCache, writeAnnotations };
}
