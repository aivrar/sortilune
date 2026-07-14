import { AxeBuilder } from '@axe-core/webdriverio';

describe('Sortilune renderer', () => {
  beforeEach(async () => {
    await setViewport(1480, 920);
    await browser.url('/');
    await $('.shell').waitForDisplayed();
    await $('.chamber-title-big').waitForDisplayed();
    await browser.tauri.restoreAllMocks();
    await installSystemSettings('today', 'auto');
    await browser.refresh();
    await $('.shell').waitForDisplayed();
  });

  it('renders the grouped rail, navigates, and switches themes', async () => {
    expect(await browser.execute(() => [...document.querySelectorAll('.rail-item[data-destination]')]
      .map((item) => item.getAttribute('data-destination')))).toEqual([
      'today', 'oracle', 'constraint', 'decider', 'lottery', 'diary', 'canvas',
      'symphony', 'beacon', 'projects', 'practices', 'archive', 'journal',
    ]);
    expect(await $$('.tab')).toBeElementsArrayOfSize(0);
    await $('[aria-label="Light theme"]').click();
    await expect($('html')).toHaveAttribute('data-theme', 'cosmic-light');
    await $('.rail-item[data-destination="diary"]').click();
    await expect($('.chamber-title-big')).toHaveText('The Diary');
    await expect($('.rail-item[data-destination="diary"]')).toHaveAttribute('aria-current', 'page');
  });

  it('persists compact navigation and supports the command palette keyboard model', async () => {
    await $('.rail-toggle').click();
    await expect($('.shell')).toHaveAttribute('data-rail-mode', 'compact');
    await browser.refresh();
    await expect($('.shell')).toHaveAttribute('data-rail-mode', 'compact');

    await browser.execute(() => document.querySelector('.command-trigger')?.focus());
    await browser.keys(['Control', 'k']);
    await expect($('.command-palette-input')).toBeFocused();
    await expect($('.command-palette-input')).toHaveAttribute('role', 'combobox');
    await expect($('.command-palette-results')).toHaveAttribute('role', 'listbox');
    await browser.keys(['Escape']);
    await expect($('.command-trigger')).toBeFocused();
    await browser.keys(['Control', 'k']);
    await $('.command-palette-input').setValue('decider');
    await browser.keys(['Enter']);
    await expect($('.chamber-title-big')).toHaveText('The Decider');
  });

  it('automatically compacts the rail for short windows and restores it with room', async () => {
    await browser.execute(async () => {
      const { setState } = await import('/lib/state.ts');
      setState({ railMode: 'auto' });
      window.dispatchEvent(new Event('resize'));
    });
    await expect($('.shell')).toHaveAttribute('data-rail-mode', 'auto');
    await setViewport(1024, 768);
    await browser.waitUntil(async () => {
      const width = await $('.app-rail').getSize('width');
      return width >= 71 && width <= 73;
    }, {
      timeoutMsg: 'Automatic navigation did not compact at 1024 x 768',
    });
    expect(await $('.app-rail').getSize('width')).toBeCloseTo(72, 0);
    await expect($('.rail-toggle')).toHaveAttribute('aria-expanded', 'false');

    await setViewport(1480, 920);
    await browser.waitUntil(async () => {
      const width = await $('.app-rail').getSize('width');
      return width >= 247 && width <= 249;
    }, {
      timeoutMsg: 'Automatic navigation did not expand at 1480 x 920',
    });
    expect(await $('.app-rail').getSize('width')).toBeCloseTo(248, 0);
    await expect($('.rail-toggle')).toHaveAttribute('aria-expanded', 'true');
  });

  it('forces a compact rail in narrow windows without losing an expanded preference', async () => {
    await browser.execute(async () => {
      const { setState } = await import('/lib/state.ts');
      setState({ railMode: 'expanded' });
      window.dispatchEvent(new Event('resize'));
    });
    await setViewport(390, 844);
    await browser.waitUntil(async () => await $('.app-rail').getSize('width') <= 73, {
      timeoutMsg: 'Narrow navigation did not force the compact rail',
    });
    await expect($('.shell')).toHaveAttribute('data-rail-mode', 'compact');
    await expect($('.rail-toggle')).toHaveAttribute('aria-label', 'Navigation remains compact in this narrow window');
    expect(await browser.execute(async () => (await import('/lib/state.ts')).getState().railMode)).toBe('expanded');

    await setViewport(1480, 920);
    await browser.waitUntil(async () => await $('.app-rail').getSize('width') >= 247, {
      timeoutMsg: 'Expanded navigation preference did not return with available width',
    });
    await expect($('.shell')).toHaveAttribute('data-rail-mode', 'expanded');
  });

  it('supports rail arrow keys, modal focus restoration, and complete settings sections', async () => {
    await browser.execute(() => document.querySelector('.rail-item[data-destination="today"]')?.focus());
    await browser.keys(['ArrowDown']);
    await expect($('.rail-item[data-destination="oracle"]')).toBeFocused();
    await browser.keys(['End']);
    await expect($('.rail-settings')).toBeFocused();
    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    await expect($$('.settings-section-title')).toBeElementsArrayOfSize(7);
    expect(await browser.execute(() => [...document.querySelectorAll('.settings-section-title')].map((heading) => heading.textContent))).toEqual([
      'Appearance', 'Sources', 'Archive', 'Packs', 'Desktop', 'Accessibility', 'About',
    ]);
    await browser.execute(() => document.documentElement.dataset.largeText = 'true');
    await expect($('.settings-section-picker')).toBeDisplayed();
    await expect($('.settings-navigation')).not.toBeDisplayed();
    await $('.settings-section-picker select').selectByAttribute('value', 'accessibility');
    await expect($('#settings-accessibility')).toBeFocused();
    await browser.execute(() => delete document.documentElement.dataset.largeText);
    await browser.keys(['Escape']);
    await expect($('.rail-settings')).toBeFocused();

    await browser.execute(async () => {
      const { MenuButton, Toolbar } = await import('/ui/primitives.ts');
      const menu = MenuButton({
        label: 'Review menu',
        items: [{ label: 'First', action() {} }, { label: 'Second', action() {} }],
      });
      menu.id = 'phase2-review-menu';
      const first = document.createElement('button');
      first.textContent = 'One';
      const second = document.createElement('button');
      second.textContent = 'Two';
      const toolbar = Toolbar('Review toolbar', [first, second]);
      toolbar.id = 'phase2-review-toolbar';
      document.body.append(menu, toolbar);
    });
    await browser.execute(() => document.querySelector('#phase2-review-menu > button')?.focus());
    await browser.keys(['ArrowDown']);
    await expect($('#phase2-review-menu [role="menuitem"]')).toBeFocused();
    await browser.keys(['End']);
    await expect($$('#phase2-review-menu [role="menuitem"]')[1]).toBeFocused();
    await browser.keys(['Escape']);
    await expect($('#phase2-review-menu > button')).toBeFocused();
    await browser.execute(() => document.querySelector('#phase2-review-toolbar button')?.focus());
    await browser.keys(['ArrowRight']);
    await expect($$('#phase2-review-toolbar button')[1]).toBeFocused();
    await browser.execute(() => {
      document.querySelector('#phase2-review-menu')?.remove();
      document.querySelector('#phase2-review-toolbar')?.remove();
    });
  });

  it('preserves full provenance behind the result source badge', async () => {
    await installSystemSettings('oracle');
    await browser.refresh();
    await $('.oracle-draw-btn').waitForDisplayed();
    await $('.oracle-draw-btn').click();
    await $('.oracle-result').waitForDisplayed({ timeout: 15_000 });
    const illustrationButton = $('.oracle-card-art');
    await illustrationButton.click();
    await expect($('.oracle-art-dialog [role="dialog"]')).toBeDisplayed();
    await expect($('.oracle-art-focus .oracle-illustration')).toBeDisplayed();
    await browser.keys(['Control', 'k']);
    expect(await $$('.command-palette-input')).toBeElementsArrayOfSize(0);
    await expect($('.oracle-art-dialog [role="dialog"]')).toBeDisplayed();
    await browser.keys(['Escape']);
    await expect(illustrationButton).toBeFocused();
    await expect($('.source-badge')).toHaveText(expect.stringContaining('On-device randomness'));
    await $('.provenance-summary').click();
    const provenance = await browser.execute(() => Object.fromEntries(
      [...document.querySelectorAll('.provenance-row')].map((row) => [
        row.querySelector('.provenance-key')?.textContent || '',
        row.querySelector('.provenance-value')?.textContent || '',
      ]),
    ));
    expect(provenance.raw.length).toBeGreaterThan(100);
    expect(provenance['source id']).toBe('system');
    expect(provenance.verification).toBe('local source');

    const results = await new AxeBuilder({ client: browser }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    const blocking = results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));
    if (blocking.length) throw new Error(blocking.map((item) => `${item.id} (${item.nodes.length})`).join(', '));

    await illustrationButton.click();
    await browser.execute(() => document.querySelector('.rail-item[data-destination="today"]')?.click());
    await expect($('.chamber-title-big')).toHaveText('Today');
    expect(await $$('.oracle-art-dialog')).toBeElementsArrayOfSize(0);
  });

  it('routes Archive folder IPC through a mock with the expected command', async () => {
    const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await readDirectory.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
      return [];
    });
    const reveal = await browser.tauri.mock('reveal_archive');
    await reveal.mockResolvedValue('C:\\fixture\\archive');
    await $('.rail-item[data-destination="archive"]').click();
    await $('.archive-v2').waitForDisplayed();
    await expect($('.page-context')).toHaveText('Memory / Archive');
    await expect($('.rail-item[data-destination="archive"]')).toHaveAttribute('aria-current', 'page');
    await expect($('#chamber-root')).toHaveAttribute('aria-busy', 'true');
    await expect($('.chamber-title-big')).toHaveText('Archive');
    await expect($('.archive-header .chamber-tagline')).toHaveText(expect.stringContaining('0 records'));
    await expect($('#chamber-root')).toHaveAttribute('aria-busy', 'false');
    await expect($('.empty-state')).toHaveText(expect.stringContaining('Nothing archived yet'));
    await $('[data-archive-search="true"]').setValue('no match');
    await expect($('button=Clear filters')).toBeDisplayed();
    await $('button=Clear filters').click();
    await expect($('[data-archive-search="true"]')).toHaveValue('');
    await $('button=Open folder').click();
    await browser.waitUntil(async () => {
      await reveal.update();
      return reveal.mock.calls.length === 1;
    }, { timeout: 5_000, timeoutMsg: 'reveal_archive was not invoked' });
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(reveal.mock.calls[0]).toEqual([{}, null]);
    await expect($('.toast')).toHaveText(expect.stringContaining('C:\\fixture\\archive'));

    await browser.refresh();
    await expect($('.chamber-title-big')).toHaveText('Archive');
    await expect($('.rail-item[data-destination="archive"]')).toHaveAttribute('aria-current', 'page');
  });

  it('keeps shell context on the latest request when navigation changes during loading', async () => {
    await expect($('.chamber-title-big')).toHaveText('Today');
    const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await readDirectory.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 750));
      return [];
    });
    await $('.rail-item[data-destination="archive"]').click();
    await $('.archive-state .skeleton').waitForDisplayed();
    await expect($('.page-context')).toHaveText('Memory / Archive');

    await $('.rail-item[data-destination="today"]').click();
    await expect($('.page-context')).toHaveText('Home / Today');
    await expect($('.rail-item[data-destination="today"]')).toHaveAttribute('aria-current', 'page');
    await expect($('.chamber-title-big')).toHaveText('Today');
    await expect($('#chamber-root')).toHaveAttribute('aria-busy', 'false');
  });

  it('locks every Decider result action for the complete re-roll transaction', async () => {
    await installSystemSettings('decider');
    await browser.refresh();
    await $('.decider-input textarea').setValue('Should this result be repeated?');
    await $('.decider-input input[type="checkbox"]').click();
    await $('.decider-input .btn-primary').click();
    await $('.cert.result-stage').waitForDisplayed({ timeout: 15_000 });
    await expect($('.cert > .provenance-disclosure .source-badge')).toBeDisplayed();
    await expect($('.cert > .provenance-disclosure .source-badge')).toHaveText(expect.stringContaining('On-device randomness'));

    const writeArchiveBatch = await browser.tauri.mock('write_archive_batch');
    await writeArchiveBatch.mockImplementation(async (args) => {
      await new Promise((resolve) => setTimeout(resolve, 350));
      return args.files.map((file) => file.rel);
    });
    await $('.decider-input input[type="checkbox"]').click();
    await $('.decider-input textarea').setValue('A changed draft must not alter Repeat.');
    await $$('.decider-input .option-row input[type="text"]')[0].setValue('A changed option');
    await expect($('.decider-input .btn-primary')).toHaveText('Decide');
    await $('.cert .action-bar').$('button=Repeat').click();
    await expect($('.cert .action-bar').$('button=Repeating…')).toBeDisplayed();
    const locked = await browser.execute(() => [...document.querySelectorAll('.cert .action-bar button')]
      .map((button) => ({ label: button.textContent?.trim(), disabled: button.disabled })));
    expect(locked.map((action) => action.label)).toEqual(['Save', 'Repeating…', 'Export', 'Clear']);
    expect(locked.every((action) => action.disabled)).toBe(true);

    await browser.waitUntil(async () => $('.cert .action-bar').$('button=Repeat').isDisplayed(), {
      timeout: 15_000,
      timeoutMsg: 'Decider did not unlock after the re-roll transaction',
    });
    await writeArchiveBatch.update();
    expect(writeArchiveBatch.mock.calls.length).toBe(2);
    await expect($('.cert-question')).toHaveText('Should this result be repeated?');
    await expect($('.decider-input textarea')).toHaveValue('A changed draft must not alter Repeat.');
    await $('.decider-receipt-details summary').click();
    await expect($('.decider-allocation')).toHaveText('Weighted allocation');
  });

  it('keeps Diary prompt randomness visible without opening prompt details', async () => {
    await browser.execute(() => {
      const now = new Date();
      const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      localStorage.setItem('sortilune.diary.prompts.v1', JSON.stringify({
        [date]: {
          question: 'What became visible?', word: 'lattice', number: 37, color: '#7b6fa8', direction: 'NE',
          drawn_at: now.toISOString(),
          provenance: {
            source_id: 'system', source_name: 'On-device randomness', fetched_at: now.toISOString(),
            raw: '0123456789abcdef'.repeat(8), extra: { verification_state: 'local source' },
          },
        },
      }));
    });
    await $('.rail-item[data-destination="diary"]').click();
    await expect($('.chamber-title-big')).toHaveText('The Diary');
    await expect($('.diary-prompt-result > .provenance-disclosure .source-badge')).toBeDisplayed();
    await expect($('.diary-prompt-result > .provenance-disclosure .source-badge'))
      .toHaveText(expect.stringContaining('On-device randomness'));
    await expect($('.diary-prompt-details')).not.toHaveAttribute('open');
  });

  it('uses result-first shared actions in Constraint and Canvas without losing committed inputs', async () => {
    await installSystemSettings('constraint');
    await browser.refresh();
    const writeArchiveBatch = await browser.tauri.mock('write_archive_batch');
    await writeArchiveBatch.mockImplementation(async (args) => {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      return args.files.map((file) => file.rel);
    });

    await $('button=Draw a constraint').click();
    try {
      await $('.constraint-result.result-stage').waitForExist({ timeout: 15_000 });
      await $('.constraint-result.result-stage').scrollIntoView({ block: 'center' });
      await $('.constraint-result.result-stage').waitForDisplayed({ timeout: 5_000 });
    } catch (error) {
      const snapshot = await browser.execute(() => ({
        chamber: document.querySelector('#chamber-root')?.innerHTML.slice(0, 4_000),
        toast: document.querySelector('.toast')?.textContent,
        busy: document.querySelector('#chamber-root')?.getAttribute('aria-busy'),
      }));
      throw new Error(`Constraint result did not render: ${JSON.stringify(snapshot)}`, { cause: error });
    }
    await expect($('.constraint-result .source-badge')).toHaveText(expect.stringContaining('On-device randomness'));
    expect(await actionLabels('.constraint-result')).toEqual(['Accept & save', 'Pass & repeat', 'Clear']);
    await browser.execute(() => {
      const creative = [...document.querySelectorAll('.category-pill')]
        .find((button) => button.querySelector('.cat-label')?.textContent === 'Creative');
      creative?.click();
    });
    await $('.constraint-result').$('button=Pass & repeat').click();
    await expect($('.constraint-result').$('button=Saving…')).toBeDisplayed();
    expect(await allActionButtonsDisabled('.constraint-result')).toBe(true);
    await $('.constraint-result.result-stage').waitForDisplayed({ timeout: 15_000 });
    await browser.waitUntil(async () => {
      await writeArchiveBatch.update();
      return writeArchiveBatch.mock.calls.length === 1;
    }, { timeoutMsg: 'Constraint pass was not archived before Repeat completed' });
    await expect($('.constraint-result').$('button=Accept & save')).toBeEnabled();
    const passedConstraint = recordFromBatchCall(writeArchiveBatch.mock.calls[0]);
    expect(passedConstraint.record.payload.passed).toBe(true);
    expect(passedConstraint.record.payload.request).toEqual(expect.objectContaining({ pickedCategory: 'any' }));

    await $('.constraint-result').$('button=Accept & save').click();
    await expect($('.constraint-result').$('button=Saving…')).toBeDisplayed();
    expect(await allActionButtonsDisabled('.constraint-result')).toBe(true);
    await expect($('.constraint-result').$('button=Saved')).toBeDisplayed();
    await expect($('.constraint-result').$('button=Clear')).toBeEnabled();
    await writeArchiveBatch.update();
    const constraintArchive = recordFromBatchCall(writeArchiveBatch.mock.calls[1]);
    expect(constraintArchive.record.chamber).toBe('constraint');
    expect(constraintArchive.record.payload.accepted).toBe(true);
    expect(constraintArchive.record.payload.passed).toBe(false);
    expect(constraintArchive.record.payload.request).toEqual(expect.objectContaining({ pickedCategory: 'any' }));

    await $('.rail-item[data-destination="canvas"]').click();
    await expect($('.chamber-title-big')).toHaveText('The Canvas');
    await browser.execute(() => {
      const button = [...document.querySelectorAll('.canvas-type-pill')]
        .find((candidate) => candidate.querySelector('.canvas-type-label')?.textContent === 'Constellation');
      button?.click();
    });
    await $('.canvas-config select').selectByAttribute('value', 'system');
    await $('button=Generate').click();
    await $('.canvas-result.result-stage').waitForDisplayed({ timeout: 15_000 });
    await expect($('.canvas-result .source-badge')).toHaveText(expect.stringContaining('On-device randomness'));
    expect(await actionLabels('.canvas-result')).toEqual(['Save', 'Export', 'Set as wallpaper', 'Repeat', 'Clear']);
    await browser.saveScreenshot('docs/phase12/screenshots/canvas-constellation-dark.png');

    await browser.execute(() => {
      const button = [...document.querySelectorAll('.canvas-type-pill')]
        .find((candidate) => candidate.querySelector('.canvas-type-label')?.textContent === 'Spectrum');
      button?.click();
    });
    await browser.waitUntil(async () => (
      await $('.canvas-title').isDisplayed() && (await $('.canvas-title').getText()).startsWith('Spectrum')
    ), { timeout: 15_000, timeoutMsg: 'Canvas visualization change did not regenerate automatically' });
    await expect($('.canvas-auto-status')).toHaveText('Changes regenerate automatically.');
    await expect($('.canvas-config').$('button=Apply changes & generate')).not.toExist();
    await expect($('.canvas-result .source-badge')).toHaveText(expect.stringContaining('On-device randomness'));
    await browser.saveScreenshot('docs/phase12/screenshots/canvas-spectrum-dark.png');
    await browser.execute(() => {
      const button = [...document.querySelectorAll('.canvas-type-pill')]
        .find((candidate) => candidate.querySelector('.canvas-type-label')?.textContent === 'Wave interference');
      button?.click();
    });
    await browser.waitUntil(async () => (
      await $('.canvas-title').isDisplayed() && (await $('.canvas-title').getText()).startsWith('Wave interference')
    ), { timeout: 15_000, timeoutMsg: 'Canvas interference change did not regenerate automatically' });
    await browser.saveScreenshot('docs/phase12/screenshots/canvas-interference-dark.png');
    await $('.canvas-result').$('button=Export').click();
    await browser.waitUntil(async () => (await $('.toast').getText()).includes('PNG export ready.'), {
      timeout: 30_000,
      timeoutMsg: 'Strengthened Canvas SVG did not complete its PNG export path',
    });
    const automaticCanvasTitle = await $('.canvas-title').getText();
    await $('.canvas-result').$('button=Repeat').click();
    await browser.waitUntil(async () => (
      await $('.canvas-title').isDisplayed() && await $('.canvas-title').getText() !== automaticCanvasTitle
    ), { timeout: 15_000, timeoutMsg: 'Canvas Repeat did not produce a new committed result' });
    await expect($('.canvas-result .source-badge')).toHaveText(expect.stringContaining('On-device randomness'));
    await $('.canvas-result').$('button=Save').click();
    await browser.waitUntil(async () => {
      const label = await $('.canvas-result .action-bar-primary button').getText();
      return label === 'Saving…' || label === 'Saved';
    }, { timeoutMsg: 'Canvas save did not enter or complete its transaction' });
    if (await $('.canvas-result').$('button=Saving…').isDisplayed()) {
      expect(await allActionButtonsDisabled('.canvas-result')).toBe(true);
    }
    await expect($('.canvas-result').$('button=Saved')).toBeDisplayed();
    await writeArchiveBatch.update();
    expect(writeArchiveBatch.mock.calls.length).toBe(3);
    const canvasArchive = recordFromBatchCall(writeArchiveBatch.mock.calls[2]);
    expect(canvasArchive.files).toHaveLength(2);
    expect(canvasArchive.record.chamber).toBe('canvas');
    expect(canvasArchive.record.payload.request).toEqual({
      type: 'interference',
      source: 'system',
      palette_id: 'sortilune',
      palette_name: 'Sortilune',
      palette_colors: ['#D4A574', '#7FB3D5', '#E08552', '#5FB3A5', '#C98A4A', '#9D8FC0', '#8DB58A', '#C97171'],
      palette_source: { type: 'builtin', id: 'builtin.sortilune', label: 'Built into Sortilune', version: '1.0.0' },
    });
    expect(canvasArchive.record.provenance[0].source.id).toBe('system');
    expect(canvasArchive.record.assets).toEqual([
      expect.objectContaining({ role: 'artwork', media_type: 'image/svg+xml', width: 1600, height: 1000 }),
    ]);
    expect(canvasArchive.files.some((file) => file.rel.endsWith('.svg'))).toBe(true);

    await browser.execute(async () => {
      const entropy = await import('/lib/entropy/index.ts');
      entropy.setEnabled({ system: false });
      [...document.querySelectorAll('.canvas-result button')]
        .find((button) => button.textContent?.trim() === 'Repeat')?.click();
    });
    await $('.canvas-error').waitForDisplayed();
    const failedLayout = await browser.execute(() => {
      const frame = document.querySelector('.canvas-frame');
      const config = document.querySelector('.canvas-config');
      const error = document.querySelector('.canvas-error');
      return {
        compact: frame?.classList.contains('has-result'),
        configBeforeError: Boolean(config && error && (config.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING)),
        clippedControls: [...document.querySelectorAll('.canvas-type-pill')].filter((button) => {
          const rect = button.getBoundingClientRect();
          return rect.left < 0 || rect.right > innerWidth;
        }).length,
      };
    });
    expect(failedLayout).toEqual({ compact: false, configBeforeError: true, clippedControls: 0 });
    await browser.execute(async () => {
      const entropy = await import('/lib/entropy/index.ts');
      entropy.setEnabled({ system: true });
    });

    const results = await new AxeBuilder({ client: browser }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact))).toEqual([]);
  });

  it('renders Beacon creation and verification as locked truthful result states', async () => {
    await installSystemSettings('beacon');
    await browser.refresh();
    await browser.execute(() => {
      const pulse = {
        chainIndex: 7,
        pulseIndex: 42,
        uri: 'https://beacon.nist.gov/beacon/2.0/chain/7/pulse/42',
        timeStamp: '2026-07-13T12:00:00.000Z',
        outputValue: 'ab'.repeat(64),
        signatureValue: 'cd'.repeat(64),
      };
      window.__phase2TauriInternals = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__ = undefined;
      window.fetch = async () => new Response(JSON.stringify({ pulse }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    await $('.beacon-compose textarea').setValue('A deterministic renderer checkpoint.');
    await $('button=Create checksum').click();
    await browser.waitUntil(async () => browser.execute(() => Boolean(
      document.querySelector('.sealed-view.result-stage, .beacon-error, .toast'),
    )), { timeout: 15_000, timeoutMsg: 'Beacon produced no result or visible error state' });
    if (!await $('.sealed-view.result-stage').isDisplayed()) {
      throw new Error(`Beacon creation failed: ${await browser.execute(() => document.querySelector('.beacon-error, .toast')?.textContent || 'unknown error')}`);
    }
    await expect($('.sealed-pulse-id')).toHaveText('#42');
    await expect($('.sealed-view .source-badge')).toHaveText(expect.stringContaining('NIST Randomness Beacon'));
    expect(await actionLabels('.sealed-view')).toEqual(['Save', 'Clear']);
    await browser.execute(() => { window.__TAURI_INTERNALS__ = window.__phase2TauriInternals; });

    const writeArchiveBatch = await browser.tauri.mock('write_archive_batch');
    await writeArchiveBatch.mockImplementation(async (args) => {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      return args.files.map((file) => file.rel);
    });
    await $('.sealed-view').$('button=Save').click();
    await expect($('.sealed-view').$('button=Saving…')).toBeDisplayed();
    expect(await allActionButtonsDisabled('.sealed-view')).toBe(true);
    await expect($('.sealed-view').$('button=Saved')).toBeDisplayed();
    await writeArchiveBatch.update();
    const beaconArchive = recordFromBatchCall(writeArchiveBatch.mock.calls[0]);
    expect(beaconArchive.record.payload.entry_text).toBe('A deterministic renderer checkpoint.');
    expect(beaconArchive.record.payload.pulse).toEqual(expect.objectContaining({ chainIndex: 7, pulseIndex: 42 }));
    expect(beaconArchive.record.provenance[0].source.id).toBe('nist-beacon');

    await $('button=Verify an entry').click();
    expect(await browser.execute(() => document.querySelector('.beacon-frame')?.classList.contains('has-result'))).toBe(false);
    const sealedJson = await browser.execute(async () => {
      const { computeEntryHash } = await import('/chambers/beacon/verify.js');
      const outputValue = 'ab'.repeat(64);
      return JSON.stringify({
        type: 'beacon-entry',
        entry_text: 'A deterministic renderer checkpoint.',
        entry_hash: await computeEntryHash('A deterministic renderer checkpoint.', [], outputValue),
        file_hashes: [],
        pulse: {
          chainIndex: 7,
          pulseIndex: 42,
          outputValue,
          signatureValue: 'cd'.repeat(64),
        },
      });
    });
    await $('.beacon-verify textarea').setValue(sealedJson);
    await expect($('.beacon-verify .btn-primary')).toBeEnabled();
    await $('.beacon-verify .btn-primary').click();
    await browser.waitUntil(async () => browser.execute(() => Boolean(
      document.querySelector('.verify-result.success, .verify-result.fail'),
    )), { timeout: 15_000, timeoutMsg: 'Beacon verification produced no result state' });
    if (!await $('.verify-result.success').isDisplayed()) {
      throw new Error(`Beacon verification failed: ${await $('.verify-result.fail').getText()}`);
    }
    await expect($('.verify-result.success')).toHaveText(expect.stringContaining('does not establish when'));
    expect(await actionLabels('.verify-result')).toEqual(['Clear']);
    await $('.beacon-verify textarea').addValue(' ');
    expect(await browser.execute(() => document.querySelector('.beacon-frame')?.classList.contains('has-result'))).toBe(false);
    expect(await $$('.verify-result')).toBeElementsArrayOfSize(0);

    const results = await new AxeBuilder({ client: browser }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact))).toEqual([]);
  });

  it('uses one async-safe result shell across every Lottery tool', async () => {
    await installSystemSettings('lottery');
    await browser.refresh();
    await $('button=Quick').click();
    const writeArchiveBatch = await browser.tauri.mock('write_archive_batch');
    await writeArchiveBatch.mockImplementation(async (args) => {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      return args.files.map((file) => file.rel);
    });

    const tools = [
      ['Coin', 'Flip', 'lottery-coin'],
      ['Dice', 'Roll', 'lottery-dice'],
      ['Wheel', 'Spin', 'lottery-wheel'],
      ['Names', 'Pick', 'lottery-name-picker'],
      ['Number', 'Draw', 'lottery-number'],
      ['Shuffle', 'Shuffle', 'lottery-shuffle'],
    ];
    for (const [tab, action, archiveType] of tools) {
      await $(`button=${tab}`).click();
      const drawButton = tab === 'Shuffle'
        ? $('.shuffle-picker .btn-primary')
        : $(`button=${action}`);
      await drawButton.waitForDisplayed();
      await drawButton.click();
      try {
        await $('.lottery-result.result-stage').waitForDisplayed({ timeout: 15_000 });
      } catch (error) {
        const diagnostics = await browser.execute(() => ({
          chamber: document.querySelector('.picker-root')?.textContent || '',
          toasts: [...document.querySelectorAll('.toast')].map((toast) => toast.textContent || ''),
        }));
        throw new Error(`${tab} result did not render: ${JSON.stringify(diagnostics)}`, { cause: error });
      }
      await expect($('.lottery-result .source-badge')).toHaveText(expect.stringContaining('On-device randomness'));
      expect(await actionLabels('.lottery-result')).toEqual(['Save', 'Repeat', 'Clear']);
      await $('.lottery-result').$('button=Save').click();
      await expect($('.lottery-result').$('button=Saving…')).toBeDisplayed();
      expect(await allActionButtonsDisabled('.lottery-result')).toBe(true);
      await expect($('.lottery-result').$('button=Saved')).toBeDisplayed();
      await writeArchiveBatch.update();
      expect(recordFromBatchCall(writeArchiveBatch.mock.calls.at(-1)).record.type).toBe(archiveType);
    }
    expect(writeArchiveBatch.mock.calls.length).toBe(6);

    await $('button=Dice').click();
    await $('button=Roll').click();
    await $('.lottery-result.result-stage').waitForDisplayed({ timeout: 15_000 });
    await $('.dice-controls input').setValue('1');
    await $('.dice-controls select').selectByAttribute('value', '4');
    await $('.lottery-result').$('button=Repeat').click();
    await $('.lottery-result.result-stage').waitForDisplayed({ timeout: 15_000 });
    await expect($$('.recent-row')[0]).toHaveText(expect.stringContaining('2d6'));

    await $('.lottery-result').$('button=Save').click();
    await expect($('.lottery-result').$('button=Saving…')).toBeDisplayed();
    expect(await allActionButtonsDisabled('.lottery-result')).toBe(true);
    await expect($('.lottery-result').$('button=Saved')).toBeDisplayed();
    await writeArchiveBatch.update();
    expect(writeArchiveBatch.mock.calls.length).toBe(7);
    const lotteryArchive = recordFromBatchCall(writeArchiveBatch.mock.calls[6]);
    expect(lotteryArchive.record.type).toBe('lottery-dice');
    expect(lotteryArchive.record.payload).toEqual(expect.objectContaining({ count: 2, sides: 6 }));
    expect(lotteryArchive.record.provenance[0].source.id).toBe('system');

    await $('button=Wheel').click();
    await $('button=Spin').click();
    await $('button=Coin').click();
    await browser.pause(500);
    await expect($('.coin-picker')).toBeDisplayed();
    expect(await $$('.wheel-picker')).toBeElementsArrayOfSize(0);

    await $('button=Receipt').click();
    await $('button=Flip').click();
    await $('.lottery-result.result-stage').waitForDisplayed({ timeout: 15_000 });
    expect(await actionLabels('.lottery-result')).toEqual(['Save', 'Export', 'Repeat', 'Clear']);
    await $('.lottery-result').$('button=Export').click();
    await browser.waitUntil(async () => browser.execute(() => (
      [...document.querySelectorAll('.toast')].some((toast) => toast.textContent?.includes('Receipt export ready'))
    )), { timeoutMsg: 'Lottery receipt export did not complete' });

    const results = await new AxeBuilder({ client: browser }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact))).toEqual([]);
  });

  it('has no automatic serious or critical accessibility violations in shell states', async () => {
    const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
    await readDirectory.mockResolvedValue([]);
    for (const theme of ['cosmic-dark', 'cosmic-light', 'high-contrast']) {
      await $(`[data-theme-id="${theme}"]`).click();
      for (const destination of ['today', 'oracle', 'decider', 'archive']) {
        await $(`.rail-item[data-destination="${destination}"]`).click();
        await $('.chamber-title-big').waitForDisplayed();
        const results = await new AxeBuilder({ client: browser }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        const blocking = results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));
        if (blocking.length) {
          throw new Error(`${theme}/${destination}: ${blocking.map((item) => `${item.id} ${item.nodes.map((node) => `${node.target.join(' ')}: ${node.failureSummary}`).join(' | ')}`).join(', ')}`);
        }
        expect(blocking).toEqual([]);
      }
    }
  });
});

async function installSystemSettings(destination, railMode = 'expanded') {
  await browser.execute((baseline) => localStorage.setItem('sortilune.settings.v2', JSON.stringify({
    schema: 'sortilune.settings',
    schema_version: 2,
    route: { destination: baseline.destination, params: {} },
    navigation: { rail_mode: baseline.railMode },
    theme: 'cosmic-dark',
    entropy: {
      preferred_source: 'system',
      enabled_sources: {
        'nist-beacon': false,
        'anu-quantum': false,
        'random-org': false,
        'usgs-seismic': false,
        'open-meteo': false,
        system: true,
      },
    },
    visual: { starfield: false, reduce_motion: 'reduce' },
    chambers: { last_used_deck: 'cosmic' },
  })), { destination, railMode });
}

async function setViewport(width, height) {
  await browser.sendCommand('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await browser.waitUntil(async () => browser.execute(
    (expectedWidth, expectedHeight) => innerWidth === expectedWidth && innerHeight === expectedHeight,
    width,
    height,
  ), { timeoutMsg: `Viewport did not settle at ${width} x ${height}` });
}

async function actionLabels(rootSelector) {
  return browser.execute((selector) => [...document.querySelectorAll(`${selector} .action-bar button`)]
    .map((button) => button.textContent?.trim() || ''), rootSelector);
}

async function allActionButtonsDisabled(rootSelector) {
  return browser.execute((selector) => {
    const buttons = [...document.querySelectorAll(`${selector} .action-bar button`)];
    return buttons.length > 0 && buttons.every((button) => button.disabled);
  }, rootSelector);
}

function recordFromBatchCall(call) {
  const args = call?.[0];
  const files = args?.files || [];
  const recordFile = files.find((file) => file.rel.endsWith('.json'));
  if (!recordFile) {
    throw new Error(`archive batch has no JSON record: ${JSON.stringify(files.map((file) => file.rel))}`);
  }
  const record = JSON.parse(new TextDecoder().decode(Uint8Array.from(recordFile.bytes)));
  return { files, record };
}
