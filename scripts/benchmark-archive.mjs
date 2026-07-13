import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { performance } from 'node:perf_hooks';
import { ArchiveRepository } from '../src/archive/repository.ts';
import { CompactArchiveIndex } from '../src/archive/compact-index.ts';
import { generateArchive } from './archive-fixtures.mjs';

const root = resolve('.tmp', 'archive-fixtures', 'benchmark-10000');
const archiveRoot = join(root, 'archive');
const output = resolve('docs', 'benchmarks', 'phase1-archive-index.json');
const gates = { cold_ms: 2_000, warm_ms: 300, search_p95_ms: 100, incremental_ms: 100 };

class DiskTransport {
  async writeBatch() { throw new Error('benchmark transport is read-only'); }
  async isAvailable() { return true; }
  async revealArchive() { return archiveRoot; }
  async listDir(path) {
    const directory = join(root, ...path.split('/'));
    try {
      return (await readdir(directory, { withFileTypes: true })).map((entry) => ({
        name: entry.name,
        isFile: entry.isFile(),
        isDirectory: entry.isDirectory(),
      }));
    } catch (error) {
      if (error?.code === 'ENOENT') return [];
      throw error;
    }
  }
  async readText(path) {
    return readFile(join(root, ...path.split('/')), 'utf8');
  }
}

await generateArchive(root, 10_000);
const digestBefore = await treeDigest(archiveRoot);
const repository = new ArchiveRepository(new DiskTransport());

const coldSamples = [];
let items = [];
let index = null;
for (let sample = 0; sample < 5; sample++) {
  const started = performance.now();
  items = await repository.list();
  index = CompactArchiveIndex.fromItems(items);
  coldSamples.push(performance.now() - started);
  if (items.length !== 10_000 || index.size !== 10_000) throw new Error('benchmark index lost records');
}
coldSamples.sort((left, right) => left - right);
const coldMs = percentile(coldSamples, 0.5);

const serialized = JSON.stringify(index.snapshot());
const warmStart = performance.now();
const warmIndex = new CompactArchiveIndex(JSON.parse(serialized));
const warmMs = performance.now() - warmStart;

const searchSamples = [];
for (let iteration = 0; iteration < 200; iteration++) {
  const started = performance.now();
  const result = warmIndex.search(iteration % 2 ? 'synthetic oracle' : `fixture ${iteration}`);
  if (result.length === 0) throw new Error('benchmark query unexpectedly returned no records');
  searchSamples.push(performance.now() - started);
}
searchSamples.sort((left, right) => left - right);
const searchP95Ms = searchSamples[Math.floor(searchSamples.length * 0.95)] ?? Infinity;

const changed = { ...warmIndex.snapshot()[0], summary: 'Incrementally changed fixture' };
const incrementalStart = performance.now();
warmIndex.upsert(changed);
const incrementalMs = performance.now() - incrementalStart;

const cacheDirectory = join(archiveRoot, '_sortilune', 'cache');
await mkdir(cacheDirectory, { recursive: true });
await writeFile(join(cacheDirectory, 'archive-index.json'), '{corrupt', 'utf8');
await rm(cacheDirectory, { recursive: true, force: true });
const digestAfter = await treeDigest(archiveRoot);

const measurements = {
  schema: 'sortilune.archive-benchmark',
  schema_version: 1,
  generated_at: new Date().toISOString(),
  environment: { platform: process.platform, arch: process.arch, node: process.version },
  fixture_records: items.length,
  compact_snapshot_bytes: Buffer.byteLength(serialized),
  measurements_ms: {
    cold_indexed_view: round(coldMs),
    cold_indexed_view_p95: round(percentile(coldSamples, 0.95)),
    cold_indexed_view_maximum: round(coldSamples.at(-1) ?? Infinity),
    cold_indexed_view_samples: coldSamples.map(round),
    warm_open: round(warmMs),
    search_p95: round(searchP95Ms),
    incremental_update: round(incrementalMs),
  },
  gates_ms: gates,
  source_digest_before: digestBefore,
  source_digest_after: digestAfter,
  source_unchanged_after_cache_deletion: digestBefore === digestAfter,
  decision: 'compact-json-and-in-memory-token-index',
};
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(measurements, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(measurements, null, 2));

if (items.length !== 10_000 || index.size !== 10_000 || warmIndex.size !== 10_000) throw new Error('benchmark index lost records');
if (!measurements.source_unchanged_after_cache_deletion) throw new Error('deleting the cache altered source records');
if (coldMs > gates.cold_ms || warmMs > gates.warm_ms || searchP95Ms > gates.search_p95_ms || incrementalMs > gates.incremental_ms) {
  throw new Error('compact index missed a Phase 1 performance gate; evaluate Rust-owned SQLite FTS5');
}

async function treeDigest(directory) {
  const hash = createHash('sha256');
  async function visit(current) {
    const entries = (await readdir(current, { withFileTypes: true })).sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      if (entry.name === '_sortilune') continue;
      const fullPath = join(current, entry.name);
      if (entry.isDirectory()) await visit(fullPath);
      else {
        hash.update(relative(directory, fullPath).replaceAll('\\', '/')).update('\0');
        hash.update(await readFile(fullPath));
      }
    }
  }
  await visit(directory);
  return hash.digest('hex');
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function percentile(sortedValues, fraction) {
  const index = Math.min(sortedValues.length - 1, Math.ceil(sortedValues.length * fraction) - 1);
  return sortedValues[index] ?? Infinity;
}
