import AxeBuilder from '@axe-core/webdriverio';

describe('Creative Projects', () => {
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
        archive: { search_diary_body: false, on_this_day: false },
        chambers: { last_used_deck: 'cosmic' },
      }));
      localStorage.removeItem('sortilune.diary.prompts.v1');
      localStorage.removeItem('sortilune.diary.entries.v1');
    });
    await browser.refresh();
    await $('.shell').waitForDisplayed();
    await installHarness();
    await browser.execute(async () => {
      const [{ projectRepository }, { packRepository }] = await Promise.all([
        import('/projects/repository.ts'), import('/packs/repository.ts'),
      ]);
      await Promise.all([projectRepository.load(), packRepository.load()]);
    });
    await setViewport(1480, 920);
  });

  it('creates, advances, restarts, and lays out a Creative session', async () => {
    await $('.rail-item[data-destination="projects"]').click();
    await expect($('.chamber-title-big')).toHaveText('Projects');
    await $('.projects-landing').waitForDisplayed();
    if ((await $$('.project-template-card')).length === 0) {
      throw new Error(`Projects landing did not render templates:\n${await $('.projects-frame').getText()}`);
    }
    await expect($$('.project-template-card')).toBeElementsArrayOfSize(3);
    await browser.saveScreenshot('artifacts/screenshots/projects-landing-wide-dark.png');
    await expectNoSeriousAxe('.projects-frame');

    await browser.execute(() => document.querySelector('.project-template-creative-session button')?.focus());
    await browser.keys(['Enter']);
    await expect($('.dialog-panel input')).toBeFocused();
    await $('.dialog-panel input').setValue('Moonlit field study');
    await browser.keys(['Enter']);
    await expect($('.chamber-title-big')).toHaveText('Moonlit field study');
    await expect($$('.project-step-item')).toBeElementsArrayOfSize(4);
    await expect($('.project-current-stage')).toHaveText(expect.stringContaining('Find a spark'));

    // Regression: creating a project must release the mutation lock before the
    // newly rendered detail view accepts its first edit.
    await $('.project-notes-field').setValue('Immediate post-create edit');
    await browser.execute(() => {
      document.querySelector('.project-notes-field')?.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await browser.waitUntil(async () => firstProject((await harnessSnapshot()).projectFiles)?.notes === 'Immediate post-create edit', {
      timeout: 5_000,
      timeoutMsg: 'The first project edit remained blocked after creation',
    });
    await $('.project-notes-field').setValue('');
    await browser.execute(() => {
      document.querySelector('.project-notes-field')?.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await browser.waitUntil(async () => firstProject((await harnessSnapshot()).projectFiles)?.notes === '', {
      timeout: 5_000,
      timeoutMsg: 'The project note cleanup did not persist',
    });
    await waitForToastsToClear();
    await browser.saveScreenshot('artifacts/screenshots/project-creative-detail-wide-dark.png');
    await expectNoSeriousAxe('.projects-frame');

    await browser.execute(() => document.querySelector('.project-current-stage .btn-primary')?.focus());
    await browser.keys(['Enter']);
    await expect($('.project-context-strip')).toHaveText(expect.stringContaining('Moonlit field study'));
    await expect($('.project-context-strip')).toHaveText(expect.stringContaining('Find a spark'));
    await $('.oracle-draw-btn').click();
    await $('.oracle-result').waitForDisplayed();
    await $('.oracle-result').$('button=Save').click();
    await browser.waitUntil(async () => {
      const project = firstProject((await harnessSnapshot()).projectFiles);
      return project?.steps?.[0]?.status === 'completed' && project?.current_step_id === 'constraint';
    }, { timeout: 15_000, timeoutMsg: 'Oracle save did not advance the project' });
    await expect($('.project-context-status')).toHaveText(expect.stringContaining('Saved'));
    await waitForToastsToClear();
    await browser.execute(() => document.querySelector('.project-context-strip')?.scrollIntoView({ block: 'start' }));
    await browser.saveScreenshot('artifacts/screenshots/project-context-oracle-wide-dark.png');

    await $('.project-context-return').click();
    await expect($('.project-current-stage')).toHaveText(expect.stringContaining('Choose a constraint'));
    const persistedFiles = await harnessSnapshot();
    await browser.refresh();
    await $('.shell').waitForDisplayed();
    await browser.tauri.restoreAllMocks();
    await installHarness(persistedFiles);
    await browser.execute(async () => {
      const { projectRepository } = await import('/projects/repository.ts');
      await projectRepository.load();
    });
    await expect($('.chamber-title-big')).toHaveText('Moonlit field study');
    await expect($('.project-current-stage')).toHaveText(expect.stringContaining('Choose a constraint'));

    await setViewport(390, 844);
    await browser.execute(() => document.querySelector('.project-current-stage')?.scrollIntoView());
    await browser.saveScreenshot('artifacts/screenshots/project-creative-detail-compact-dark.png');
    const overflow = await browser.execute(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await browser.execute(() => document.querySelector('.project-current-stage .btn-primary')?.focus());
    await browser.keys(['Tab']);
    await expect($('.project-current-stage .action-bar-secondary .btn:not([disabled])')).toBeFocused();

    await setViewport(1480, 920);
    await $('[data-theme-id="cosmic-light"]').click();
    await browser.execute(() => document.documentElement.scrollTop = 0);
    await browser.saveScreenshot('artifacts/screenshots/project-creative-detail-wide-light.png');
    await expectNoSeriousAxe('.projects-frame');
    await $('[data-theme-id="high-contrast"]').click();
    await browser.saveScreenshot('artifacts/screenshots/project-creative-detail-wide-high-contrast.png');
    await expectNoSeriousAxe('.projects-frame');

    await browser.execute(() => {
      document.documentElement.style.fontSize = '32px';
      window.dispatchEvent(new Event('resize'));
      document.querySelector('.project-current-stage')?.scrollIntoView();
    });
    await browser.saveScreenshot('artifacts/screenshots/project-creative-detail-200pct-high-contrast.png');
    const largeTextOverflow = await browser.execute(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(largeTextOverflow).toBeLessThanOrEqual(1);
    await expectNoSeriousAxe('.projects-frame');
    await browser.execute(() => {
      document.documentElement.style.fontSize = '';
      window.dispatchEvent(new Event('resize'));
    });
  });

  it('recovers a saved Decision result and retains its Archive timeline after deletion', async () => {
    await $('.rail-item[data-destination="projects"]').click();
    await $('button=Start Decision reflection').click();
    await $('.dialog-panel input').setValue('Studio decision');
    await $('.dialog-panel').$('button=Create project').click();
    await $('.project-current-stage').$('button=Open Decider').click();
    await $('.decider-input textarea').setValue('Which study should I continue?');
    await $('.decider-input select').selectByAttribute('value', 'system');
    await $('.decider-input').$('button=Decide').click();
    await $('.cert').waitForDisplayed();

    await setProjectWriteFailure(true);
    await $('.cert').$('button=Save').click();
    await expect($('.project-context-strip')).toHaveAttribute('data-state', 'warning');
    await expect($('.project-context-status')).toHaveText(expect.stringContaining('Result saved to Archive'));
    const incomplete = firstProject((await harnessSnapshot()).projectFiles);
    expect(incomplete.steps[0].status).toBe('current');

    await setProjectWriteFailure(false);
    const reconciliation = await browser.execute(async () => {
      const [{ projectRepository }, { archiveRepository }, { ProjectService }] = await Promise.all([
        import('/projects/repository.ts'), import('/archive/repository.ts'), import('/projects/service.ts'),
      ]);
      const items = await archiveRepository.list();
      const recovered = await new ProjectService(projectRepository, archiveRepository).reconcile();
      return {
        recovered,
        repository: projectRepository.snapshot,
        archive: items.map((item) => item.status === 'ok'
          ? { status: item.status, path: item.path, relations: item.relations }
          : { status: item.status, path: item.path, error: item.error }),
      };
    });
    if (reconciliation.recovered !== 1) {
      throw new Error(`Decision recovery evidence: ${JSON.stringify(reconciliation)}`);
    }
    await browser.waitUntil(async () => firstProject((await harnessSnapshot()).projectFiles)?.steps?.[0]?.status === 'completed', {
      timeout: 10_000,
      timeoutMsg: 'Saved Decision result was not reconciled into the project',
    });
    await $('.project-context-return').click();
    await expect($('.project-current-stage')).toHaveText(expect.stringContaining('Reflect'));

    const project = firstProject((await harnessSnapshot()).projectFiles);
    const projectId = project.id;
    await $('button=Delete project…').click();
    await $('.dialog-panel').waitForDisplayed();
    await expect($('.project-delete-retained')).toHaveText(expect.stringContaining('1 related Archive record will remain'));
    await $('.dialog-panel').$('button=Delete project only').click();
    await expect($('.chamber-title-big')).toHaveText('Projects');
    const deletedState = await harnessSnapshot();
    expect(Object.keys(deletedState.projectFiles)).toHaveLength(0);
    expect(Object.keys(deletedState.archiveFiles).some((path) => path.includes('/decider/'))).toBe(true);

    await browser.execute(async (id) => (await import('/lib/nav.ts')).go('archive', { project_id: id }), projectId);
    await expect($('.archive-project-timeline')).toHaveText(expect.stringContaining('Studio decision'));
    await expect($('.archive-project-timeline .badge')).toHaveText('PROJECT REMOVED');
    await expect($('.archive-project-timeline')).toHaveText(expect.stringContaining('1 Archive record remains'));
    await waitForToastsToClear();
    await browser.saveScreenshot('artifacts/screenshots/archive-retained-project-wide-dark.png');
    await expectNoSeriousAxe('.archive-v2');
  });
});

async function installHarness(initialState = null) {
  await browser.execute((seed) => {
    window.__sortiluneProjectsHarness = structuredClone(seed ?? {
      projectFiles: {}, archiveFiles: {}, failNextProjectWrite: false,
    });
    window.__sortiluneProjectsArchiveRelative = (path) => {
      const normalized = String(path).replaceAll('\\', '/');
      if (normalized.startsWith('archive/')) return normalized;
      const marker = normalized.lastIndexOf('/archive/');
      return marker >= 0 ? `archive/${normalized.slice(marker + '/archive/'.length)}` : normalized;
    };
  }, initialState);
  const listProjects = await browser.tauri.mock('list_projects');
  await listProjects.mockImplementation(async () => Object.keys(window.__sortiluneProjectsHarness.projectFiles));
  const readProject = await browser.tauri.mock('read_project');
  await readProject.mockImplementation(async ({ projectId }) => window.__sortiluneProjectsHarness.projectFiles[projectId] ?? null);
  const writeProject = await browser.tauri.mock('write_project');
  await writeProject.mockImplementation(async ({ projectId, jsonText }) => {
    if (window.__sortiluneProjectsHarness.failNextProjectWrite) {
      window.__sortiluneProjectsHarness.failNextProjectWrite = false;
      throw new Error('injected project write failure');
    }
    window.__sortiluneProjectsHarness.projectFiles[projectId] = jsonText;
    return `projects/${projectId}.json`;
  });
  const deleteProject = await browser.tauri.mock('delete_project');
  await deleteProject.mockImplementation(async ({ projectId }) => {
    const existed = Object.hasOwn(window.__sortiluneProjectsHarness.projectFiles, projectId);
    delete window.__sortiluneProjectsHarness.projectFiles[projectId];
    return existed;
  });

  const readRegistry = await browser.tauri.mock('read_pack_registry');
  await readRegistry.mockResolvedValue(null);
  const writeArchiveBatch = await browser.tauri.mock('write_archive_batch');
  await writeArchiveBatch.mockImplementation(async ({ files }) => {
    for (const file of files) window.__sortiluneProjectsHarness.archiveFiles[file.rel] = Array.from(file.bytes);
    return files.map((file) => file.rel);
  });
  const writeArchive = await browser.tauri.mock('write_archive');
  await writeArchive.mockImplementation(async ({ rel, bytes }) => {
    window.__sortiluneProjectsHarness.archiveFiles[rel] = Array.from(bytes);
    return rel;
  });
  const writeCache = await browser.tauri.mock('write_archive_cache');
  await writeCache.mockResolvedValue('archive/_sortilune/cache/index.json');
  const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
  await readDirectory.mockImplementation(async ({ path }) => {
    const relative = window.__sortiluneProjectsArchiveRelative(path);
    const prefix = `${relative}/`;
    return Object.keys(window.__sortiluneProjectsHarness.archiveFiles)
      .filter((candidate) => candidate.startsWith(prefix) && !candidate.slice(prefix.length).includes('/'))
      .map((candidate) => ({ name: candidate.slice(prefix.length), isFile: true, isDirectory: false }));
  });
  const exists = await browser.tauri.mock('plugin:fs|exists');
  await exists.mockImplementation(async ({ path }) => Object.hasOwn(
    window.__sortiluneProjectsHarness.archiveFiles,
    window.__sortiluneProjectsArchiveRelative(path),
  ));
  const readText = await browser.tauri.mock('plugin:fs|read_text_file');
  await readText.mockImplementation(async ({ path }) => {
    return window.__sortiluneProjectsHarness.archiveFiles[window.__sortiluneProjectsArchiveRelative(path)] ?? null;
  });
  const watch = await browser.tauri.mock('plugin:fs|watch');
  await watch.mockResolvedValue(1);
  const unwatch = await browser.tauri.mock('plugin:fs|unwatch');
  await unwatch.mockResolvedValue(undefined);
}

function firstProject(files) {
  const text = Object.values(files)[0];
  return text ? JSON.parse(text) : null;
}

async function harnessSnapshot() {
  return browser.execute(() => structuredClone(window.__sortiluneProjectsHarness));
}

async function setProjectWriteFailure(value) {
  await browser.execute((next) => { window.__sortiluneProjectsHarness.failNextProjectWrite = next; }, value);
}

async function expectNoSeriousAxe(selector) {
  const result = await new AxeBuilder({ client: browser })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(result.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact))).toEqual([]);
}

async function setViewport(width, height) {
  await browser.sendCommand('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: false,
  });
  await browser.execute(() => window.dispatchEvent(new Event('resize')));
}

async function waitForToastsToClear() {
  await browser.waitUntil(async () => browser.execute(() => document.querySelectorAll('.toast').length === 0), {
    timeout: 10_000,
    timeoutMsg: 'transient toast notifications did not clear before visual capture',
  });
}
