import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const packageInfo = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const source = path.join(root, 'src-tauri', 'target', 'release', 'sortilune.exe');
const releaseDirectory = path.join(root, 'artifacts', 'release');
const releaseName = `Sortilune-${packageInfo.version}-windows-x64.exe`;
const destination = path.join(releaseDirectory, releaseName);

await stat(source);
await mkdir(releaseDirectory, { recursive: true });
await copyFile(source, destination);

const hash = createHash('sha256');
for await (const chunk of createReadStream(destination)) hash.update(chunk);
const sha256 = hash.digest('hex').toUpperCase();
const releaseStat = await stat(destination);
const checksumName = `${releaseName}.sha256`;
await writeFile(path.join(releaseDirectory, checksumName), `${sha256}  ${releaseName}\n`, 'utf8');
await writeFile(path.join(releaseDirectory, 'release-manifest.json'), `${JSON.stringify({
  product: 'Sortilune',
  version: packageInfo.version,
  platform: 'windows',
  architecture: 'x64',
  portable: true,
  file: releaseName,
  bytes: releaseStat.size,
  sha256,
}, null, 2)}\n`, 'utf8');

console.log(`Prepared ${destination}`);
console.log(`SHA-256 ${sha256}`);
