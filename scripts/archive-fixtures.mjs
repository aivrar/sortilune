import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const defaultRoot = join(workspaceRoot, '.tmp', 'archive-fixtures');
const chamberTypes = [
  ['oracle', 'oracle-draw'],
  ['decider', 'decider-decision'],
  ['diary', 'diary-entry'],
  ['constraint', 'constraint'],
  ['canvas', 'canvas-work'],
  ['symphony', 'symphony-session'],
  ['beacon', 'beacon-entry'],
  ['lottery', 'lottery-dice'],
];

function assertSafeOutputRoot(outputRoot) {
  const absolute = resolve(outputRoot);
  const allowedRoot = resolve(workspaceRoot, '.tmp', 'archive-fixtures');
  const inside = relative(allowedRoot, absolute);
  if (isAbsolute(inside) || inside === '..' || inside.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`)) {
    throw new Error(`fixture output must remain inside ${allowedRoot}`);
  }
  return absolute;
}

function stableId(index) {
  return createHash('sha256').update(`sortilune-fixture-v1:${index}`).digest('hex').slice(0, 20);
}

function timestampFor(index) {
  const base = Date.UTC(2024, 0, 1, 0, 0, 0);
  return new Date(base + index * 60_000).toISOString();
}

export function syntheticRecord(index) {
  const [chamber, type] = chamberTypes[index % chamberTypes.length];
  const id = stableId(index);
  const drawnAt = timestampFor(index);
  return {
    chamber,
    filename: `${drawnAt.replaceAll(':', '-')}__fixture_${id}.json`,
    value: {
      human_summary: `Synthetic ${chamber} fixture ${index}`,
      type,
      id,
      drawn_at: drawnAt,
      synthetic_fixture: true,
      fixture_index: index,
      provenance: {
        source_id: 'fixture-v1',
        source_name: 'Deterministic archive fixture generator',
        fetched_at: drawnAt,
        raw: stableId(index + 100_000),
      },
    },
  };
}

export async function generateArchive(outputRoot, count) {
  if (!Number.isSafeInteger(count) || count < 1 || count > 10_000) {
    throw new RangeError('count must be an integer from 1 through 10000');
  }
  const root = assertSafeOutputRoot(outputRoot);
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });
  const digest = createHash('sha256');
  for (let index = 0; index < count; index += 1) {
    const record = syntheticRecord(index);
    const bytes = `${JSON.stringify(record.value, null, 2)}\n`;
    const destination = join(root, 'archive', record.chamber, record.filename);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, bytes, 'utf8');
    digest.update(record.chamber).update('\0').update(record.filename).update('\0').update(bytes);
  }
  const manifest = {
    schema: 'sortilune.synthetic-archive-manifest',
    schema_version: 1,
    generator: 'sortilune-fixture-v1',
    count,
    tree_digest_sha256: digest.digest('hex'),
  };
  await writeFile(join(root, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return manifest;
}

export async function generateStandardArchives(outputRoot = defaultRoot) {
  const root = assertSafeOutputRoot(outputRoot);
  const results = [];
  for (const count of [100, 1_000, 10_000]) {
    results.push(await generateArchive(join(root, String(count)), count));
  }
  return results;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const results = await generateStandardArchives();
  for (const manifest of results) {
    console.log(`${manifest.count} records: ${manifest.tree_digest_sha256}`);
  }
}
