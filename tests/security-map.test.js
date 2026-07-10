import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('renderer IPC calls are registered by the native application', async () => {
  const rendererFiles = [
    await readFile(new URL('../src/lib/fs.js', import.meta.url), 'utf8'),
    await readFile(new URL('../src/chambers/canvas/index.js', import.meta.url), 'utf8'),
  ];
  const native = await readFile(new URL('../src-tauri/src/lib.rs', import.meta.url), 'utf8');
  const calls = rendererFiles.flatMap((source) => [...source.matchAll(/invoke\('([a-z_]+)'/g)].map((match) => match[1]));
  assert.deepEqual([...new Set(calls)].sort(), ['reveal_archive', 'set_wallpaper', 'write_archive']);
  for (const command of calls) assert.match(native, new RegExp(`(?:archive|wallpaper)::${command}\\b`));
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
});
