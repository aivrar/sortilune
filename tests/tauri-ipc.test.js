import assert from 'node:assert/strict';
import test from 'node:test';
import { clearMocks, mockIPC, mockWindows } from '@tauri-apps/api/mocks';

test('renderer archive bridge serializes batch IPC and receives native responses', async () => {
  const previousWindow = globalThis.window;
  globalThis.window = globalThis;
  const calls = [];
  try {
    mockWindows('main');
    mockIPC((command, payload) => {
      calls.push({ command, payload });
      if (command === 'write_archive_batch') return payload.files.map((file) => file.rel);
      if (command === 'reveal_archive') return 'C:\\fixture\\archive';
      throw new Error(`unexpected command: ${command}`);
    });
    const fs = await import(`../src/lib/fs.ts?ipc=${Date.now()}`);
    const paths = await fs.writeBatch([
      { rel: 'archive/canvas/fixture.svg', bytes: Uint8Array.of(60, 115, 118, 103, 47, 62) },
      { rel: 'archive/canvas/fixture.json', bytes: Uint8Array.of(123, 125) },
    ]);
    assert.deepEqual(paths, ['archive/canvas/fixture.svg', 'archive/canvas/fixture.json']);
    assert.deepEqual(calls[0], {
      command: 'write_archive_batch',
      payload: {
        files: [
          { rel: 'archive/canvas/fixture.svg', bytes: [60, 115, 118, 103, 47, 62] },
          { rel: 'archive/canvas/fixture.json', bytes: [123, 125] },
        ],
      },
    });
    assert.equal(await fs.revealArchive(), 'C:\\fixture\\archive');
    assert.equal(calls[1].command, 'reveal_archive');
  } finally {
    clearMocks();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('renderer archive bridge rejects writes outside a Tauri context', async () => {
  const previousWindow = globalThis.window;
  globalThis.window = {};
  try {
    const fs = await import(`../src/lib/fs.ts?browser=${Date.now()}`);
    await assert.rejects(
      () => fs.writeBatch([{ rel: 'archive/oracle/a.json', bytes: Uint8Array.of(123, 125) }]),
      /desktop build/,
    );
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
