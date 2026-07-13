import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/webdriverio';

const oracleFixture = example('small-oracles.sortilune-pack.json', '5');
const constraintFixture = example('gentle-constraints.sortilune-pack.json', '6');
const diaryFixture = example('evening-pages.sortilune-pack.json', '7');
const lotteryFixture = example('everyday-picks.sortilune-pack.json', '8');
const canvasFixture = example('observatory-palettes.sortilune-pack.json', '9');
const { pack, digest } = oracleFixture;

describe('Phase 5 local content packs', () => {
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
      localStorage.removeItem('sortilune.diary.prompts.v1');
      localStorage.removeItem('sortilune.diary.entries.v1');
    });
    await browser.refresh();
    await $('.shell').waitForDisplayed();
  });

  it('shows an installed pack, uses its Oracle deck, pins the result, and disables it live', async () => {
    const installed = await installPackMocks();
    await browser.execute(async () => (await import('/packs/repository.ts')).packRepository.load());

    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    await expect($('#settings-packs')).toHaveText(expect.stringContaining(pack.name));
    await expect($('#settings-packs')).toHaveText(expect.stringContaining(`${pack.pack_id} · ${pack.version}`));
    await $('.settings-navigation').$('button=Packs').click();
    await browser.saveScreenshot('docs/phase5/screenshots/pack-manager-installed-wide-dark.png');

    const accessibility = await new AxeBuilder({ client: browser })
      .include('#settings-packs')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(accessibility.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact))).toEqual([]);
    await browser.keys(['Escape']);

    await $('.rail-item[data-destination="oracle"]').click();
    await $(`button*=${pack.name}`).click();
    await expect($('.oracle-deck-blurb')).toHaveText(expect.stringContaining(pack.description));
    await $('.oracle-draw-btn').click();
    await $('.oracle-result').waitForDisplayed();
    await expect($('.oracle-card-name')).toHaveText(expect.stringMatching(/Threshold|Tide|Lantern/u));
    await $('button=Save').click();
    await browser.waitUntil(async () => {
      await installed.writeArchiveBatch.update();
      return installed.writeArchiveBatch.mock.calls.length > 0;
    }, {
      timeout: 10_000,
      timeoutMsg: 'Oracle pack result was not archived',
    });
    const calls = installed.writeArchiveBatch.mock.calls;
    const recordFile = calls.at(-1)[0].files.find((file) => file.rel.endsWith('.json'));
    const record = JSON.parse(new TextDecoder().decode(Uint8Array.from(recordFile.bytes)));
    expect(record.pack).toMatchObject({
      id: pack.pack_id,
      version: pack.version,
      digest,
    });
    expect(record.pack.item_id).toBeTruthy();
    expect(record.pack.content_snapshot.cards).toHaveLength(1);

    await installed.readDirectory.mockImplementation(async ({ path }) => (
      String(path).replaceAll('\\', '/').endsWith('archive/oracle')
        ? [{ name: 'pack-result.json', isFile: true, isDirectory: false }]
        : []
    ));
    await installed.exists.mockImplementation(async ({ path }) => !String(path).includes('_sortilune'));
    await installed.readText.mockResolvedValue(Array.from(new TextEncoder().encode(JSON.stringify(record))));
    await $('.rail-item[data-destination="archive"]').click();
    await browser.waitUntil(async () => (await $('.archive-list').getText()).includes(record.summary), {
      timeout: 10_000,
      timeoutMsg: 'Archived pack result did not appear',
    });
    await $(`button*=${record.summary}`).click();
    await expect($('.archive-pack-reference')).toHaveText(expect.stringContaining(pack.pack_id));
    await expect($('.archive-pack-reference .badge')).toHaveText('SNAPSHOT PRESERVED');
    await $('.archive-pack-snapshot summary').click();
    await expect($('.archive-pack-snapshot pre')).toHaveText(expect.stringContaining(record.pack.item_id));

    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    await installed.readRegistry.mockResolvedValue(JSON.stringify(registryDocument(false, oracleFixture)));
    await $('#settings-packs').$('button=Disable').click();
    await expect($('#settings-packs')).toHaveText(expect.stringContaining('disabled'));
    await browser.keys(['Escape']);
    await expect($(`button*=${pack.name}`)).not.toExist();

    await $('.rail-settings').click();
    await $('.settings-dialog').waitForDisplayed();
    await expect($('#settings-packs')).toHaveText(expect.stringContaining('Used by 1 archived result'));
    await installed.readRegistry.mockResolvedValue(JSON.stringify(emptyRegistryDocument()));
    await browser.execute(() => {
      window.confirm = () => true;
    });
    await $('#settings-packs').$('button=Uninstall').click();
    await expect($('#settings-packs')).toHaveText(expect.stringContaining('Used by archived results'));
    await expect($('#settings-packs')).toHaveText(expect.stringContaining(`${pack.pack_id}`));
    await expect($('#settings-packs')).toHaveText(expect.stringContaining('1 archived result'));
    await expect($('#settings-packs')).toHaveText(expect.stringContaining('HISTORICAL'));
  });

  it('connects Constraint, Diary, Lottery, and Canvas pack content to their chamber controls', async () => {
    const installed = await installPackMocks(constraintFixture);
    await loadFixture(installed, constraintFixture);

    await $('.rail-item[data-destination="constraint"]').click();
    await $(`button*=${constraintFixture.pack.name}`).click();
    await $('button=Draw a constraint').click();
    await $('.constraint-result').waitForDisplayed();
    await expect($('.constraint-text')).toHaveText(expect.stringMatching(/three shapes|quietest element|unnecessary step/u));

    await loadFixture(installed, diaryFixture);
    await $('.rail-item[data-destination="diary"]').click();
    await $('.diary-no-prompt select').selectByVisibleText(`${diaryFixture.pack.name} ${diaryFixture.pack.version}`);
    await expect($('.diary-no-prompt select')).toHaveValue(expect.stringContaining(diaryFixture.pack.pack_id));

    await loadFixture(installed, lotteryFixture);
    await $('.rail-item[data-destination="lottery"]').click();
    await $('.lottery-subtab[data-id="wheel"]').click();
    await $('.lottery-preset select').waitForDisplayed();
    await $('.lottery-preset select').selectByVisibleText(`Walk direction · ${lotteryFixture.pack.name} ${lotteryFixture.pack.version}`);
    await expect($('.wheel-picker textarea')).toHaveValue('North\nEast\nSouth\nWest');

    await loadFixture(installed, canvasFixture);
    await $('.rail-item[data-destination="canvas"]').click();
    await browser.waitUntil(async () => (await $$('.canvas-config select')).length === 2, {
      timeout: 10_000,
      timeoutMsg: 'Canvas palette controls did not become ready',
    });
    const canvasSelects = await $$('.canvas-config select');
    await canvasSelects[0].selectByAttribute('value', 'system');
    await canvasSelects[1].selectByVisibleText(`Dawn Instrument · ${canvasFixture.pack.name} ${canvasFixture.pack.version}`);
    await $('.canvas-config').$('button=Generate').click();
    await $('.canvas-art').waitForDisplayed();
    const generated = await $('.canvas-art').getHTML();
    expect(generated.toUpperCase()).toMatch(/#152238|#D4A574|#E8D5A8|#7FB3D5/u);
  });
});

async function installPackMocks(fixture = oracleFixture) {
  const readRegistry = await browser.tauri.mock('read_pack_registry');
  await readRegistry.mockResolvedValue(JSON.stringify(registryDocument(true, fixture)));
  const writeRegistry = await browser.tauri.mock('write_pack_registry');
  await writeRegistry.mockResolvedValue('packs/registry.json');
  const readContent = await browser.tauri.mock('read_pack_content');
  await readContent.mockResolvedValue(fixture.source);
  const deleteContent = await browser.tauri.mock('delete_pack_content');
  await deleteContent.mockResolvedValue(true);
  const writeArchiveBatch = await browser.tauri.mock('write_archive_batch');
  await writeArchiveBatch.mockResolvedValue(['archive/oracle/pack-card.svg', 'archive/oracle/pack-result.json']);

  const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
  await readDirectory.mockResolvedValue([]);
  const exists = await browser.tauri.mock('plugin:fs|exists');
  await exists.mockResolvedValue(false);
  const readText = await browser.tauri.mock('plugin:fs|read_text_file');
  await readText.mockResolvedValue([]);

  return { readRegistry, readContent, writeArchiveBatch, readDirectory, exists, readText };
}

function registryDocument(enabled, fixture) {
  return {
    schema: 'sortilune.pack-registry', schema_version: 1, updated_at: '2026-07-13T12:00:00.000Z',
    entries: [{
      pack_id: fixture.pack.pack_id,
      version: fixture.pack.version,
      kind: fixture.pack.kind,
      name: fixture.pack.name,
      digest: fixture.digest,
      storage_key: fixture.storageKey,
      enabled,
      installed_at: '2026-07-13T12:00:00.000Z',
      source_name: fixture.name,
      dependencies: fixture.pack.dependencies || [],
    }],
  };
}

function emptyRegistryDocument() {
  return {
    schema: 'sortilune.pack-registry', schema_version: 1, updated_at: '2026-07-13T12:00:00.000Z', entries: [],
  };
}

async function loadFixture(installed, fixture) {
  await installed.readRegistry.mockResolvedValue(JSON.stringify(registryDocument(true, fixture)));
  await installed.readContent.mockResolvedValue(fixture.source);
  await browser.execute(async () => (await import('/packs/repository.ts')).packRepository.load());
}

function example(name, storageCharacter) {
  const packValue = JSON.parse(readFileSync(new URL(`../../docs/packs/examples/${name}`, import.meta.url), 'utf8'));
  const source = JSON.stringify(packValue);
  return {
    name,
    pack: packValue,
    source,
    digest: createHash('sha256').update(source).digest('hex'),
    storageKey: storageCharacter.repeat(64),
  };
}
