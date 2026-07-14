import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const fixtureArchive = join(workspaceRoot, 'tests', 'fixtures', 'archive', 'source', 'archive');

async function treeEntries(root, current = root) {
  const entries = [];
  for (const entry of await readdir(current, { withFileTypes: true })) {
    const full = join(current, entry.name);
    if (entry.isDirectory()) entries.push(...await treeEntries(root, full));
    else if (entry.isFile()) entries.push(relative(root, full).replaceAll('\\', '/'));
  }
  return entries.sort();
}

export async function hashTree(root) {
  const digest = createHash('sha256');
  const entries = await treeEntries(root);
  for (const entry of entries) {
    digest.update(entry).update('\0').update(await readFile(join(root, entry)));
  }
  return { entries, digest: digest.digest('hex') };
}

export async function inspectCommittedFixtures() {
  const tree = await hashTree(fixtureArchive);
  const expected = [
    'beacon/2024-01-07T00-00-00-000Z__entry_fixture.json',
    'canvas/2024-01-05T00-00-00-000Z__orphan_fixture.json',
    'canvas/2024-01-05T00-00-00-000Z__work_fixture.json',
    'canvas/2024-01-05T00-00-00-000Z__work_fixture.svg',
    'constraint/2024-01-03T00-00-00-000Z__constraint_fixture.json',
    'decider/2024-01-02T00-00-00-000Z__decision_duplicate-a.json',
    'decider/2024-01-02T00-01-00-000Z__decision_duplicate-b.json',
    'diary/2024-01-04.md',
    'lottery/2024-01-08T00-00-00-000Z__dice_fixture.json',
    'oracle/2024-01-01T00-00-00-000Z__draw_fixture.json',
    'oracle/corrupted.json',
    'oracle/truncated.json',
    'symphony/2024-01-06T00-00-00-000Z__session_fixture.json',
  ];
  for (const path of expected) {
    if (!tree.entries.includes(path)) throw new Error(`missing committed fixture: ${path}`);
  }

  const duplicateA = JSON.parse(await readFile(join(fixtureArchive, expected[5]), 'utf8'));
  const duplicateB = JSON.parse(await readFile(join(fixtureArchive, expected[6]), 'utf8'));
  if (!duplicateA.id || duplicateA.id !== duplicateB.id) throw new Error('duplicate-ID fixtures do not share an ID');

  const canvas = JSON.parse(await readFile(join(fixtureArchive, expected[2]), 'utf8'));
  const canvasSvg = join(fixtureArchive, 'canvas', basename(canvas.svg_path));
  if (!(await stat(canvasSvg)).isFile()) throw new Error('paired Canvas SVG is missing');

  const diary = await readFile(join(fixtureArchive, expected[7]), 'utf8');
  if (!diary.startsWith('---\n') || !diary.includes('\nprovenance:\n')) throw new Error('Diary frontmatter fixture is invalid');

  for (const path of [expected[10], expected[11]]) {
    let rejected = false;
    try { JSON.parse(await readFile(join(fixtureArchive, path), 'utf8')); } catch { rejected = true; }
    if (!rejected) throw new Error(`${path} unexpectedly parsed as JSON`);
  }
  return tree;
}

export async function verifyBackupRestore(verifyRestored) {
  const tempRoot = await mkdtemp(join(tmpdir(), 'sortilune-fixture-restore-'));
  if (!resolve(tempRoot).startsWith(resolve(tmpdir()))) throw new Error('temporary restore root escaped the OS temp directory');
  const working = join(tempRoot, 'working');
  const backup = join(tempRoot, 'backup');
  const restored = join(tempRoot, 'restored');
  try {
    await cp(fixtureArchive, working, { recursive: true, errorOnExist: true });
    const original = await hashTree(working);
    await cp(working, backup, { recursive: true, errorOnExist: true });
    await cp(backup, restored, { recursive: true, errorOnExist: true });
    const roundTrip = await hashTree(restored);
    if (original.digest !== roundTrip.digest) throw new Error('backup/restore changed fixture bytes');
    if (original.entries.join('\n') !== roundTrip.entries.join('\n')) throw new Error('backup/restore changed fixture paths');
    if (verifyRestored) await verifyRestored(restored);
    return original;
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}
