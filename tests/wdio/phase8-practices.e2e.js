describe('Phase 8 gentle practices', () => {
  it('creates, records, pauses, restarts, and resumes a local practice plan', async () => {
    await browser.url('/');
    await $('.shell').waitForDisplayed();
    await installHarness();
    await browser.execute(async () => (await import('/practices/repository.ts')).practiceRepository.load());
    await $('.rail-item[data-destination="practices"]').click();
    await expect($('.chamber-title-big')).toHaveText('Practices');
    await expect($('.page-context')).toHaveText('Workspace / Practices');
    await expect($('.rail-item[data-destination="practices"]')).toHaveAttribute('aria-current', 'page');

    await $('button=Use Creative spark').click();
    await expect($$('.practice-plan-card')).toBeElementsArrayOfSize(1);
    await expect($('.practice-assignment')).toHaveText(expect.stringContaining('TODAY'));
    await $('.practice-assignment').$('button=Mark complete').click();
    await $('.dialog-panel textarea').setValue('A small useful pause.');
    await $('.dialog-panel').$('button=Save completion').click();
    await browser.waitUntil(async () => Object.keys((await harnessSnapshot()).archiveFiles).length === 1, {
      timeout: 5_000,
      timeoutMsg: 'Practice completion was not written to the Archive harness',
    });
    const archiveEvidence = await browser.execute(async () => {
      const items = await (await import('/archive/repository.ts')).archiveRepository.listChamber('practice');
      return items.map((item) => item.status === 'ok'
        ? { status: item.status, type: item.type, payload: item.payload }
        : { status: item.status, error: item.error, path: item.path });
    });
    if (!archiveEvidence.some((item) => item.status === 'ok' && item.type === 'practice-completion')) {
      throw new Error(`Practice Archive readback failed: ${JSON.stringify(archiveEvidence)}`);
    }
    await expect($('.practice-assignment')).toHaveText(expect.stringContaining('COMPLETED TODAY'));
    await expect($('.practice-assignment')).toHaveText(expect.stringContaining('A small useful pause.'));
    await browser.pause(500);
    await browser.saveScreenshot('docs/phase8/screenshots/practices-completed-dark.png');

    await $('.practice-plan-card').$('button=Pause').click();
    await expect($('.practice-plan-card')).toHaveText(expect.stringContaining('PAUSED'));
    const persisted = await harnessSnapshot();

    await browser.refresh();
    await $('.shell').waitForDisplayed();
    await browser.tauri.restoreAllMocks();
    await installHarness(persisted);
    await browser.execute(async () => (await import('/practices/repository.ts')).practiceRepository.load());
    await browser.execute(async () => (await import('/lib/nav.ts')).go('practices'));
    await expect($('.practice-plan-card')).toHaveText(expect.stringContaining('Creative spark'));
    await expect($('.practice-plan-card')).toHaveText(expect.stringContaining('PAUSED'));
    expect(Object.keys((await harnessSnapshot()).archiveFiles).some((path) => path.includes('/practice/'))).toBe(true);
  });
});

async function installHarness(seed = null) {
  await browser.execute((value) => {
    window.__sortilunePhase8Harness = structuredClone(value ?? { practiceStore: null, archiveFiles: {} });
    window.__sortilunePhase8ArchiveRelative = (path) => {
      const normalized = String(path).replaceAll('\\', '/');
      if (normalized.startsWith('archive/')) return normalized;
      const marker = normalized.lastIndexOf('/archive/');
      return marker >= 0 ? `archive/${normalized.slice(marker + 9)}` : normalized;
    };
  }, seed);
  const readStore = await browser.tauri.mock('read_practice_store');
  await readStore.mockImplementation(async () => window.__sortilunePhase8Harness.practiceStore);
  const writeStore = await browser.tauri.mock('write_practice_store');
  await writeStore.mockImplementation(async ({ jsonText }) => {
    window.__sortilunePhase8Harness.practiceStore = jsonText;
    return 'practices/plans.json';
  });
  const writeBatch = await browser.tauri.mock('write_archive_batch');
  await writeBatch.mockImplementation(async ({ files }) => {
    for (const file of files) {
      window.__sortilunePhase8Harness.archiveFiles[file.rel] = Array.from(file.bytes);
    }
    return files.map((file) => file.rel);
  });
  const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
  await readDirectory.mockImplementation(async ({ path }) => {
    const relative = window.__sortilunePhase8ArchiveRelative(path);
    const prefix = `${relative}/`;
    return Object.keys(window.__sortilunePhase8Harness.archiveFiles)
      .filter((candidate) => candidate.startsWith(prefix) && !candidate.slice(prefix.length).includes('/'))
      .map((candidate) => ({ name: candidate.slice(prefix.length), isFile: true, isDirectory: false }));
  });
  const readText = await browser.tauri.mock('plugin:fs|read_text_file');
  await readText.mockImplementation(async ({ path }) => window.__sortilunePhase8Harness.archiveFiles[
    window.__sortilunePhase8ArchiveRelative(path)
  ] ?? null);
  const exists = await browser.tauri.mock('plugin:fs|exists');
  await exists.mockImplementation(async ({ path }) => Object.hasOwn(
    window.__sortilunePhase8Harness.archiveFiles,
    window.__sortilunePhase8ArchiveRelative(path),
  ));
}

async function harnessSnapshot() {
  return browser.execute(() => structuredClone(window.__sortilunePhase8Harness));
}
