import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { inspectBuildDirectory } from '../scripts/lib/build-artifacts.mjs';

test('build inspection totals nested artifacts and identifies instrumented source maps', async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'sortilune-build-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(path.join(directory, 'assets'));
  await writeFile(path.join(directory, 'index.html'), '1234');
  await writeFile(path.join(directory, 'assets', 'app.js'), '123456');
  await writeFile(path.join(directory, 'assets', 'app.js.map'), '12');

  const result = await inspectBuildDirectory(directory);
  assert.equal(result.bytes, 12);
  assert.deepEqual(result.sourceMapFiles, [path.join(directory, 'assets', 'app.js.map')]);
});
