import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

const CUSTOM_COMMANDS = [
  'clear_archive_cache',
  'delete_pack_content',
  'delete_project',
  'export_pack_file',
  'list_projects',
  'read_pack_content',
  'read_pack_registry',
  'read_practice_store',
  'read_project',
  'reveal_archive',
  'select_pack_file',
  'set_wallpaper',
  'write_archive',
  'write_archive_annotations',
  'write_archive_batch',
  'write_archive_cache',
  'write_pack_content',
  'write_pack_registry',
  'write_practice_store',
  'write_project',
];

test('renderer IPC calls are registered by the native application', async () => {
  const rendererFiles = [
    await readFile(new URL('../src/lib/fs.ts', import.meta.url), 'utf8'),
    await readFile(new URL('../src/chambers/canvas/index.js', import.meta.url), 'utf8'),
    await readFile(new URL('../src/packs/repository.ts', import.meta.url), 'utf8'),
    await readFile(new URL('../src/practices/repository.ts', import.meta.url), 'utf8'),
    await readFile(new URL('../src/projects/repository.ts', import.meta.url), 'utf8'),
  ];
  const native = await readFile(new URL('../src-tauri/src/lib.rs', import.meta.url), 'utf8');
  const calls = rendererFiles.flatMap((source) => [...source.matchAll(/invoke(?:<[^>]+>)?\('([a-z_]+)'/g)].map((match) => match[1]));
  assert.deepEqual([...new Set(calls)].sort(), CUSTOM_COMMANDS);
  for (const command of calls) assert.match(native, new RegExp(`(?:archive|packs|practices|projects|wallpaper)::${command}\\b`));
});

test('Tauri APIs remain behind the approved renderer boundary modules', async () => {
  const root = new URL('../src/', import.meta.url);
  const allowed = new Set([
    'chambers/canvas/index.js',
    'lib/fs.ts',
    'lib/http.js',
    'packs/repository.ts',
    'practices/repository.ts',
    'projects/repository.ts',
  ]);
  const files = (await readdir(root, { recursive: true }))
    .filter((path) => /\.(?:js|ts)$/u.test(path));
  for (const relative of files) {
    const normalized = relative.replaceAll('\\', '/');
    const source = await readFile(new URL(normalized, root), 'utf8');
    if (/@tauri-apps\//u.test(source)) {
      assert.equal(allowed.has(normalized), true, `${normalized} imports a Tauri API outside the approved boundary`);
    }
    assert.doesNotMatch(source, /src-tauri/u, `${normalized} couples renderer code to a native source path`);
  }
});

test('custom commands use generated allow and deny permissions and only required allows reach main', async () => {
  const buildScript = await readFile(new URL('../src-tauri/build.rs', import.meta.url), 'utf8');
  const capability = JSON.parse(await readFile(new URL('../src-tauri/capabilities/default.json', import.meta.url), 'utf8'));
  const commands = [...buildScript.matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
  const permissions = capability.permissions.filter((permission) => typeof permission === 'string');
  assert.deepEqual(commands.sort(), CUSTOM_COMMANDS);
  assert.deepEqual(
    permissions.filter((permission) => permission.startsWith('allow-')).sort(),
    commands.map((command) => `allow-${command.replaceAll('_', '-')}`).sort(),
  );
  assert.doesNotMatch(buildScript, /tauri_build::build\s*\(/);
  assert.match(buildScript, /AppManifest::new\(\)\.commands\(COMMANDS\)/);
});

test('chamber UI code cannot construct archive paths or call storage writes', async () => {
  const root = new URL('../src/chambers/', import.meta.url);
  const files = (await readdir(root, { recursive: true }))
    .filter((path) => path.endsWith('.js'));
  for (const relative of files) {
    const source = await readFile(new URL(relative.replaceAll('\\', '/'), root), 'utf8');
    assert.doesNotMatch(source, /["'`]archive\//, `${relative} constructs an archive path`);
    assert.doesNotMatch(source, /\.write(?:JSON|Text|Bytes|Batch)\s*\(/, `${relative} calls storage directly`);
  }
});

test('native HTTP capability hosts match the renderer network surface', async () => {
  const capability = JSON.parse(await readFile(new URL('../src-tauri/capabilities/default.json', import.meta.url), 'utf8'));
  const httpPermission = capability.permissions.find((permission) => permission?.identifier === 'http:default');
  const allowedHosts = httpPermission.allow.map(({ url }) => new URL(url.replace('*', 'path')).host).sort();
  assert.deepEqual(allowedHosts, [
    'api.open-meteo.com',
    'beacon.nist.gov',
    'earthquake.usgs.gov',
    'qrng.anu.edu.au',
    'www.random.org',
  ]);
});

test('archive capability is read-only and confined to the archive tree', async () => {
  const capability = JSON.parse(await readFile(new URL('../src-tauri/capabilities/default.json', import.meta.url), 'utf8'));
  const identifiers = capability.permissions.map((permission) => typeof permission === 'string' ? permission : permission.identifier);
  assert.equal(identifiers.some((identifier) => /^fs:allow-(write|remove|create|mkdir)/.test(identifier)), false);
  const scope = capability.permissions.find((permission) => permission?.identifier === 'fs:scope');
  assert.deepEqual(scope.allow, ['$APPDATA/archive', '$APPDATA/archive/**/*']);
  assert.equal(identifiers.includes('fs:allow-watch'), true);
  assert.equal(identifiers.includes('fs:allow-unwatch'), true);
});
