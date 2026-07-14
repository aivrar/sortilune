describe('Phase 9 deterministic Symphony', () => {
  it('captures, saves, replays, seeks, and pauses one exact score', async () => {
    await browser.url('/');
    await $('.shell').waitForDisplayed();
    await browser.tauri.restoreAllMocks();

    const createRequest = await browser.tauri.mock('plugin:http|fetch');
    await createRequest.mockResolvedValue(901);
    const sendRequest = await browser.tauri.mock('plugin:http|fetch_send');
    await sendRequest.mockImplementation(async () => { throw new Error('offline Symphony fixture'); });
    const readBody = await browser.tauri.mock('plugin:http|fetch_read_body');
    await readBody.mockResolvedValue([]);
    const writeBatch = await browser.tauri.mock('write_archive_batch');
    await writeBatch.mockImplementation(async ({ files }) => files.map((file) => file.rel));

    await browser.execute(async () => {
      const navigation = await import('/lib/nav.ts');
      await navigation.go({
        destination: 'symphony',
        params: {
          daily_record_id: '22222222-2222-4222-8222-222222222222',
          daily_stream: 'symphony',
          daily_motif: JSON.stringify({
            tempo: 60,
            notes: [62, 64, 65, 67, 69, 71, 72, 74],
            durations: [1, 1, 1, 1, 1, 1, 1, 1],
          }),
        },
      });
    });
    await $('.symphony-daily-motif').waitForDisplayed();
    await $('button=Play daily motif').click();
    await expect($('#sym-event-log')).toHaveText(expect.stringContaining('opening phrase'));
    await expect($('#sym-event-log')).toHaveText(expect.stringContaining('On device'));
    await expect($('#sym-event-log')).toHaveText(expect.stringContaining('Today motif'));
    await $('.symphony-controls').$('button=Stop').click();
    await expect($('.sym-replay')).toHaveText(expect.stringContaining('Exact v1 score'));
    await expect($('.sym-export-buttons')).toHaveText(expect.stringContaining('Download WAV'));
    await expect($('.sym-export-buttons')).toHaveText(expect.stringContaining('Download MIDI'));

    await $('.symphony-controls').$('button=Save').click();
    await browser.waitUntil(async () => {
      await writeBatch.update();
      return writeBatch.mock.calls.length === 1;
    }, { timeoutMsg: 'Symphony score was not saved to Archive' });
    const record = archiveRecord(writeBatch.mock.calls[0]);
    expect(record.payload.score.schema).toBe('sortilune.symphony-score');
    expect(record.payload.score.exact).toBe(true);
    expect(record.payload.score.events.some((event) => event.kind === 'motif')).toBe(true);
    expect(record.payload.score.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'motif', source: 'session', label: 'opening phrase · D Dorian.' }),
    ]));

    await $('.sym-replay').$('button=Replay').click();
    await expect($('.sym-replay')).toHaveText(expect.stringContaining('Pause replay'));
    await browser.waitUntil(async () => (await $$('.sym-log-row[aria-current="true"]')).length === 1, {
      timeoutMsg: 'Replay did not focus its current text event',
    });
    await $('.sym-speed select').selectByAttribute('value', '2');
    await $('.sym-replay').$('button=Pause replay').click();
    await expect($('.sym-replay')).toHaveText(expect.stringContaining('Resume replay'));
    await browser.execute(() => {
      const range = document.querySelector('#sym-replay-range');
      range.value = '600';
      range.dispatchEvent(new Event('input', { bubbles: true }));
      range.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect($('#sym-replay-time')).toHaveText(expect.stringContaining('00:00'));
    await browser.saveScreenshot('docs/phase9/screenshots/symphony-replay-dark.png');
    await $('.sym-replay').$('button=Stop replay').click();
    await expect($('.sym-replay')).toHaveText(expect.stringContaining('Replay'));
  });
});

function archiveRecord(call) {
  const files = call?.[0]?.files || [];
  const file = files.find((candidate) => candidate.rel.endsWith('.json'));
  if (!file) throw new Error('Symphony archive batch has no JSON record');
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(file.bytes)));
}
