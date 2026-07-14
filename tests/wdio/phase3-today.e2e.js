import { AxeBuilder } from '@axe-core/webdriverio';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const REVIEW_OUTPUT = path.resolve('docs/phase3/review');

describe('Phase 3 Today constellation', () => {
  before(async () => mkdir(REVIEW_OUTPUT, { recursive: true }));

  beforeEach(async () => {
    await setViewport(1480, 920);
    await browser.url('/');
    await $('.shell').waitForDisplayed();
    await browser.tauri.restoreAllMocks();
    await installTodaySettings();
    await browser.refresh();
    await $('.today-frame').waitForDisplayed();
    await $('button=Compose today').waitForDisplayed();
    await installDeterministicLocalRoot();
    await freezeVisualReview();
  });

  it('creates explicitly, reopens immutably, and traces every derived chamber relation', async () => {
    const mocks = await installOfflineArchiveMocks();
    await captureToday('today-new-dark-standard');

    await $('button=Compose today').click();
    await $('button=Create clearly local fallback').waitForDisplayed({ timeout: 15_000 });
    await captureToday('today-nist-unavailable-dark-standard');
    await mocks.writeBatch.update();
    expect(mocks.writeBatch.mock.calls).toHaveLength(0);
    await expect($('.today-constellation')).not.toExist();

    await $('button=Create clearly local fallback').click();
    await $('.today-constellation').waitForDisplayed({ timeout: 15_000 });
    await waitForMockCalls(mocks.writeBatch, 1, 'DailyRecord was not archived');
    const dailyArchive = recordFromBatchCall(mocks.writeBatch.mock.calls[0]);
    const daily = dailyArchive.record.payload;
    expect(dailyArchive.record.chamber).toBe('today');
    expect(dailyArchive.record.type).toBe('daily-record');
    expect(daily.source.kind).toBe('local');
    expect(daily.derivation.streams).toHaveLength(9);
    expect(mocks.writeBatch.mock.calls).toHaveLength(1);
    await expect($('.today-source-seal')).toHaveText(expect.stringContaining('Local fallback'));
    expect((await $('.today-constellation').getCSSProperty('border-style')).value).toBe('dashed');
    await expect($$('.today-composition > section')).toBeElementsArrayOfSize(5);
    await captureTodayThemeMatrix();

    const dailyFile = dailyArchive.files.find((file) => file.rel.endsWith('.json'));
    await mocks.readDirectory.mockResolvedValue([{
      name: dailyFile.rel.split('/').at(-1),
      isFile: true,
      isDirectory: false,
      isSymlink: false,
    }]);
    await mocks.exists.mockResolvedValue(true);
    await mocks.readText.mockResolvedValue(dailyFile.bytes);

    await exerciseTodayAccessibility(daily.id);

    await $('.today-oracle').$('button=Open in Oracle').click();
    try {
      await $('.oracle-result').waitForDisplayed();
    } catch (error) {
      const snapshot = await browser.execute(() => ({
        root: document.querySelector('#chamber-root')?.innerHTML.slice(0, 5_000),
        toast: document.querySelector('.toast')?.textContent,
        route: localStorage.getItem('sortilune.settings.v2'),
      }));
      throw new Error(`Today Oracle handoff did not render: ${JSON.stringify(snapshot)}`, { cause: error });
    }
    await expect($('.oracle-card-position')).toHaveText('DAILY SIGNAL');
    await $('.oracle-result').$('button=Save').click();
    await browser.pause(300);
    const oracleToast = await $('.toast').isExisting() ? await $('.toast').getText() : '';
    if (oracleToast.includes('failed')) throw new Error(`Oracle save failed: ${oracleToast}`);
    await waitForMockCalls(mocks.writeBatch, 2, 'Today Oracle result was not archived');
    assertRelations(recordFromBatchCall(mocks.writeBatch.mock.calls[1]).record, daily.id);

    await openToday();
    await expect($('.today-source-line')).toHaveText(expect.stringContaining('Restored from Archive · no entropy consumed'));
    expect(mocks.writeBatch.mock.calls).toHaveLength(2);

    await $('.today-constraint').$('button=Carry into Constraint').click();
    await $('.constraint-result').waitForDisplayed();
    await expect($('.constraint-result .source-badge')).toHaveText(expect.stringContaining('Today derived stream'));
    await $('.constraint-result').$('button=Accept & save').click();
    await waitForMockCalls(mocks.writeBatch, 3, 'Today Constraint result was not archived');
    assertRelations(recordFromBatchCall(mocks.writeBatch.mock.calls[2]).record, daily.id);

    await openToday();
    await $('.today-diary').$('button=Evening reflection').click();
    await $('.diary-entry-area').waitForDisplayed();
    await $('.diary-textarea').setValue('A deliberate evening reflection from the daily constellation.');
    await $('.diary-entry-area').$('button=Save').click();
    await waitForMockCalls(mocks.writeRecord, 1, 'Today Diary entry was not archived');
    assertRelations(recordFromWriteCall(mocks.writeRecord.mock.calls[0]), daily.id);

    await openToday();
    await $('.today-canvas').$('button=Open in Canvas').click();
    await $('.canvas-result').waitForDisplayed();
    await expect($('.canvas-result .source-badge')).toHaveText(expect.stringContaining('Today derived stream'));
    await $('.canvas-result').$('button=Save').click();
    await waitForMockCalls(mocks.writeBatch, 4, 'Today Canvas work was not archived');
    assertRelations(recordFromBatchCall(mocks.writeBatch.mock.calls[3]).record, daily.id);

    await openToday();
    await $('.today-symphony').$('button=Open in Symphony').click();
    await $('.symphony-daily-motif').waitForDisplayed();
    await $('button=Play daily motif').click();
    await expect($('#sym-event-log')).toHaveText(expect.stringContaining('Today motif'));
    await $('.symphony-controls').$('button=Save').click();
    await waitForMockCalls(mocks.writeBatch, 5, 'Today Symphony session was not archived');
    const symphony = recordFromBatchCall(mocks.writeBatch.mock.calls[4]).record;
    assertRelations(symphony, daily.id);
    expect(symphony.payload.daily_motifs).toHaveLength(1);

    await openToday();
    await $('button=Alternate edition').click();
    await browser.waitUntil(async () => {
      await mocks.writeBatch.update();
      return mocks.writeBatch.mock.calls.length >= 6;
    }, { timeout: 15_000, timeoutMsg: 'Alternate immutable edition was not archived' });
    const alternate = recordFromBatchCall(mocks.writeBatch.mock.calls[5]).record;
    expect(alternate.chamber).toBe('today');
    expect(alternate.payload.edition).toBe(2);
    expect(alternate.id).not.toBe(daily.id);
    expect(alternate.payload.source.root_value).toBe(daily.source.root_value);
  });

  it('fails closed on a corrupted immutable day and never replaces it silently', async () => {
    const mocks = await installOfflineArchiveMocks();
    await $('button=Compose today').click();
    await $('button=Create clearly local fallback').waitForDisplayed({ timeout: 15_000 });
    await $('button=Create clearly local fallback').click();
    await $('.today-constellation').waitForDisplayed({ timeout: 15_000 });
    await waitForMockCalls(mocks.writeBatch, 1, 'DailyRecord was not archived');
    const saved = recordFromBatchCall(mocks.writeBatch.mock.calls[0]);
    const recordFile = saved.files.find((file) => file.rel.endsWith('.json'));
    const corrupted = structuredClone(saved.record);
    corrupted.payload.id = '11111111-1111-4111-8111-111111111111';
    const corruptedBytes = [...new TextEncoder().encode(JSON.stringify(corrupted))];
    await mocks.readDirectory.mockResolvedValue([{
      name: recordFile.rel.split('/').at(-1),
      isFile: true,
      isDirectory: false,
      isSymlink: false,
    }]);
    await mocks.readText.mockResolvedValue(corruptedBytes);

    await $('.rail-item[data-destination="oracle"]').click();
    await expect($('.chamber-title-big')).toHaveText('The Oracle');
    await $('.rail-item[data-destination="today"]').click();
    await $('.today-frame').waitForDisplayed();
    try {
      await expect($('.today-corrupt')).toBeDisplayed();
    } catch (error) {
      const snapshot = await browser.execute(() => ({
        root: document.querySelector('#chamber-root')?.innerHTML.slice(0, 5_000),
        route: localStorage.getItem('sortilune.settings.v2'),
      }));
      throw new Error(`Corrupt Today state did not render: ${JSON.stringify(snapshot)}`, { cause: error });
    }
    await expect($('.today-corrupt')).toHaveText(expect.stringContaining('will not replace it silently'));
    await expect($('button=Open Archive folder')).toBeDisplayed();
    await expect($('button=Compose today')).not.toExist();
    await mocks.writeBatch.update();
    expect(mocks.writeBatch.mock.calls).toHaveLength(1);
    await captureToday('today-corrupt-dark-standard');
  });
});

async function captureTodayThemeMatrix() {
  for (const theme of ['cosmic-dark', 'cosmic-light', 'high-contrast']) {
    await browser.execute((value) => { document.documentElement.dataset.theme = value; }, theme);
    for (const [label, width, height] of [['standard', 1480, 920], ['compact', 390, 844]]) {
      await setViewport(width, height);
      for (const edge of ['top', 'bottom']) {
        await browser.execute((position) => {
          const chamber = document.querySelector('.chamber-container');
          if (chamber) chamber.scrollTop = position === 'bottom' ? chamber.scrollHeight : 0;
        }, edge);
        await captureToday(`today-local-${theme}-${label}-${edge}`);
      }
    }
  }
  await browser.execute(() => { document.documentElement.dataset.theme = 'cosmic-dark'; });
  await setViewport(1480, 920);
}

async function captureToday(name) {
  await browser.executeAsync(async (done) => {
    await document.fonts.ready;
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
  });
  const layout = await browser.execute(() => ({
    viewport: innerWidth,
    document: document.documentElement.scrollWidth,
    chamber: document.querySelector('#chamber-root')?.scrollWidth ?? 0,
    client: document.querySelector('#chamber-root')?.clientWidth ?? 0,
  }));
  expect(layout.document).toBeLessThanOrEqual(layout.viewport + 1);
  expect(layout.chamber).toBeLessThanOrEqual(layout.client + 1);
  const screenshot = await browser.sendCommandAndGetResult('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: false,
  });
  await writeFile(path.join(REVIEW_OUTPUT, `${name}.png`), screenshot.data, 'base64');
}

async function freezeVisualReview() {
  await browser.execute(() => {
    const style = document.createElement('style');
    style.id = 'phase3-review-freeze';
    style.textContent = `
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
        scroll-behavior: auto !important;
        caret-color: transparent !important;
      }
    `;
    document.head.append(style);
  });
}

async function installTodaySettings() {
  await browser.execute(() => localStorage.setItem('sortilune.settings.v2', JSON.stringify({
    schema: 'sortilune.settings',
    schema_version: 2,
    route: { destination: 'today', params: {} },
    navigation: { rail_mode: 'expanded' },
    theme: 'cosmic-dark',
    entropy: { preferred_source: 'system', enabled_sources: { system: true } },
    visual: { starfield: false, reduce_motion: 'reduce' },
    chambers: { last_used_deck: 'cosmic' },
  })));
}

async function installDeterministicLocalRoot() {
  await browser.execute(() => {
    const original = crypto.getRandomValues.bind(crypto);
    Object.defineProperty(crypto, 'getRandomValues', {
      configurable: true,
      value(array) {
        if (array instanceof Uint8Array && array.byteLength === 64) {
          for (let index = 0; index < array.length; index += 1) array[index] = (17 + index * 29) & 0xff;
          return array;
        }
        return original(array);
      },
    });
  });
}

async function installOfflineArchiveMocks() {
  const readDirectory = await browser.tauri.mock('plugin:fs|read_dir');
  await readDirectory.mockResolvedValue([]);
  const readText = await browser.tauri.mock('plugin:fs|read_text_file');
  await readText.mockResolvedValue([]);
  const exists = await browser.tauri.mock('plugin:fs|exists');
  await exists.mockResolvedValue(false);
  const writeBatch = await browser.tauri.mock('write_archive_batch');
  await writeBatch.mockImplementation(async (args) => args.files.map((file) => file.rel));
  const writeRecord = await browser.tauri.mock('write_archive');
  await writeRecord.mockImplementation(async (args) => args.rel);

  const createRequest = await browser.tauri.mock('plugin:http|fetch');
  await createRequest.mockResolvedValue(401);
  const sendRequest = await browser.tauri.mock('plugin:http|fetch_send');
  await sendRequest.mockImplementation(async () => { throw new Error('intentional offline fixture'); });
  const readBody = await browser.tauri.mock('plugin:http|fetch_read_body');
  await readBody.mockResolvedValue([]);
  return { readDirectory, readText, exists, writeBatch, writeRecord };
}

async function exerciseTodayAccessibility(dailyId) {
  await browser.execute(() => document.querySelector('button')?.focus());
  const result = await new AxeBuilder({ client: browser }).include('.today-frame').analyze();
  const blocking = result.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));
  expect(blocking).toEqual([]);

  for (const [width, height] of [[820, 900], [390, 844]]) {
    await setViewport(width, height);
    expect(await browser.execute(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await expect($('button=Evening reflection')).toBeDisplayed();
  }
  await setViewport(1480, 920);

  await browser.execute(() => {
    const button = [...document.querySelectorAll('button')].find((candidate) => candidate.textContent?.trim() === 'View receipt');
    button?.focus();
  });
  await browser.keys(['Enter']);
  await $('.today-receipt-dialog').waitForDisplayed();
  await expect($('.today-receipt')).toHaveText(expect.stringContaining(dailyId));
  await browser.keys(['Escape']);
}

async function openToday() {
  await browser.execute(async () => {
    const navigation = await import('/lib/nav.ts');
    await navigation.go('today');
  });
  try {
    await $('.today-constellation').waitForDisplayed({ timeout: 15_000 });
  } catch (error) {
    await browser.execute(() => {
      const button = [...document.querySelectorAll('button')]
        .find((candidate) => candidate.textContent?.trim() === 'Inspect details');
      button?.click();
    });
    await browser.pause(100);
    const snapshot = await browser.execute(() => ({
      route: localStorage.getItem('sortilune.settings.v2'),
      title: document.querySelector('.chamber-title-big')?.textContent,
      content: document.querySelector('#chamber-root')?.textContent?.slice(0, 3_000),
      html: document.querySelector('#chamber-root')?.innerHTML.slice(0, 3_000),
      details: document.querySelector('.dialog-panel')?.textContent?.slice(0, 3_000),
    }));
    throw new Error(`Today did not reopen: ${JSON.stringify(snapshot)}`, { cause: error });
  }
}

function assertRelations(record, dailyId) {
  expect(record.relations).toEqual([
    expect.objectContaining({ kind: 'daily-record', target_id: dailyId }),
  ]);
}

async function waitForMockCalls(mock, count, message) {
  try {
    await browser.waitUntil(async () => {
      await mock.update();
      return mock.mock.calls.length >= count;
    }, { timeout: 15_000, timeoutMsg: message });
  } catch (error) {
    const state = await browser.execute(() => ({
      toast: document.querySelector('.toast')?.textContent,
      root: document.querySelector('#chamber-root')?.textContent?.slice(0, 2_000),
    }));
    throw new Error(`${message}: ${JSON.stringify(state)}`, { cause: error });
  }
}

function recordFromBatchCall(call) {
  const files = call?.[0]?.files || [];
  const recordFile = files.find((file) => file.rel.endsWith('.json'));
  if (!recordFile) throw new Error(`archive batch has no JSON record: ${JSON.stringify(files.map((file) => file.rel))}`);
  return { files, record: JSON.parse(new TextDecoder().decode(Uint8Array.from(recordFile.bytes))) };
}

function recordFromWriteCall(call) {
  const args = call?.[0];
  if (!args?.bytes) throw new Error('archive write has no record bytes');
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(args.bytes)));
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
