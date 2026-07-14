import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

/** Inspect a build directory without trusting a stale or instrumented dist. */
export async function inspectBuildDirectory(directory) {
  let bytes = 0;
  const sourceMapFiles = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      const nested = await inspectBuildDirectory(fullPath);
      bytes += nested.bytes;
      sourceMapFiles.push(...nested.sourceMapFiles);
      continue;
    }
    if (!entry.isFile()) {
      throw new TypeError(`build directory contains an unsupported filesystem entry: ${fullPath}`);
    }
    bytes += (await stat(fullPath)).size;
    if (entry.name.endsWith('.map')) sourceMapFiles.push(fullPath);
  }
  return { bytes, sourceMapFiles };
}
