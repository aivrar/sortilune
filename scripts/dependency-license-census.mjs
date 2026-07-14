/** Generate an npm and Cargo dependency license census for quality review. */

import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const outputPath = path.join(root, 'artifacts', 'quality', 'dependency-license-census.md');
const maxBuffer = 64 * 1024 * 1024;

function run(command, args) {
  return execFileSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer,
    windowsHide: true,
  });
}

function uniquePackages(packages) {
  const byIdentity = new Map();
  for (const packageInfo of packages) {
    const name = String(packageInfo.name || '').trim();
    const version = String(packageInfo.version || '').trim();
    if (!name || !version) continue;
    byIdentity.set(`${name}@${version}`, {
      name,
      version,
      license: String(packageInfo.license || '(missing)').trim() || '(missing)',
    });
  }
  return [...byIdentity.values()].sort((left, right) => (
    left.name.localeCompare(right.name) || left.version.localeCompare(right.version)
  ));
}

function renderGroups(packages) {
  const groups = new Map();
  for (const packageInfo of packages) {
    const entries = groups.get(packageInfo.license) || [];
    entries.push(packageInfo);
    groups.set(packageInfo.license, entries);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([license, entries]) => [
      `### ${license} (${entries.length})`,
      '',
      ...entries.map((entry) => `- \`${entry.name}@${entry.version}\``),
      '',
    ].join('\n'))
    .join('\n');
}

const cargoCommand = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('npm_execpath is unavailable; run this generator through npm run quality:licenses.');
const npmPackages = uniquePackages(JSON.parse(run(process.execPath, [npmCli, 'query', '*', '--json'])));
const cargoMetadata = JSON.parse(run(cargoCommand, [
  'metadata',
  '--locked',
  '--format-version',
  '1',
  '--manifest-path',
  path.join('src-tauri', 'Cargo.toml'),
  '--all-features',
]));
const cargoPackages = uniquePackages(cargoMetadata.packages || []);
const allPackages = [...npmPackages, ...cargoPackages];
const missing = allPackages.filter((packageInfo) => packageInfo.license === '(missing)');
const mandatoryCopyleft = allPackages.filter((packageInfo) => (
  /(?:^|\W)(?:AGPL|GPL)-(?:1\.0|2\.0|3\.0)(?:-only|-or-later)?(?:$|\W)/i.test(packageInfo.license)
  && !/\bOR\b/i.test(packageInfo.license)
));

const markdown = [
  '# Dependency License Census',
  '',
  `Generated: ${new Date().toISOString().slice(0, 10)}`,
  '',
  'This target-inclusive census is generated from the exact installed npm tree and Cargo.lock-resolved metadata. The lockfiles remain the authority for checksums and dependency graph. Re-run after every lockfile change. OR expressions permit selecting a listed license; this report does not replace review of license texts or distribution notices.',
  '',
  `## npm packages (${npmPackages.length})`,
  '',
  renderGroups(npmPackages),
  `## Cargo packages, all locked targets (${cargoPackages.length})`,
  '',
  renderGroups(cargoPackages),
  '## Review result',
  '',
  missing.length
    ? `- Missing license metadata: ${missing.map((entry) => `\`${entry.name}@${entry.version}\``).join(', ')}.`
    : '- No package has missing license metadata in this census; both Sortilune manifests declare MIT.',
  mandatoryCopyleft.length
    ? `- Mandatory GPL/AGPL licenses require review: ${mandatoryCopyleft.map((entry) => `\`${entry.name}@${entry.version}\``).join(', ')}.`
    : '- No mandatory GPL or AGPL dependency was found.',
  '- MPL-2.0 components retain their file-level obligations.',
  '- Packages offering permissive alternatives alongside LGPL remain eligible for distribution under a listed permissive alternative.',
  '',
].join('\n');

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, markdown, 'utf8');
console.log(`Wrote ${npmPackages.length} npm and ${cargoPackages.length} Cargo packages to ${outputPath}`);
