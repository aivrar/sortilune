import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
// Phase 0 shipped 344,748 bytes. Phase 1's versioned standalone validators
// bring the audited bundle to ~400 KiB; 420 KiB preserves a blocking budget
// with enough headroom that harmless copy changes do not make CI unstable.
const frontendBudget = 420 * 1024;
const windowsBinaryBudget = 7 * 1024 * 1024;
const frontendOnly = process.argv.includes('--frontend-only');
const binaryOnly = process.argv.includes('--binary-only');

async function directoryBytes(directory) {
  let total = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    total += entry.isDirectory() ? await directoryBytes(fullPath) : (await stat(fullPath)).size;
  }
  return total;
}

const metrics = {
  generated_at: new Date().toISOString(),
  budgets: {
    frontend_bytes: frontendBudget,
    windows_executable_bytes: windowsBinaryBudget,
  },
};

if (!binaryOnly) {
  const frontendBytes = await directoryBytes(path.join(root, 'dist'));
  metrics.frontend = {
    path: 'dist',
    bytes: frontendBytes,
    within_budget: frontendBytes <= frontendBudget,
  };
}

if (!frontendOnly) {
  const executable = path.join(root, 'src-tauri', 'target', 'release', 'sortilune.exe');
  const executableBytes = (await stat(executable)).size;
  metrics.windows_executable = {
    path: path.relative(root, executable).replaceAll('\\', '/'),
    bytes: executableBytes,
    within_budget: executableBytes <= windowsBinaryBudget,
  };
}

const outputDirectory = path.join(root, 'artifacts', 'quality');
await mkdir(outputDirectory, { recursive: true });
const suffix = frontendOnly ? 'frontend' : binaryOnly ? 'windows-binary' : 'complete';
const outputPath = path.join(outputDirectory, `size-report-${suffix}.json`);
await writeFile(outputPath, `${JSON.stringify(metrics, null, 2)}\n`, 'utf8');

const lines = ['## Sortilune size report', ''];
if (metrics.frontend) lines.push(`- Frontend: ${metrics.frontend.bytes.toLocaleString('en-US')} / ${frontendBudget.toLocaleString('en-US')} bytes`);
if (metrics.windows_executable) lines.push(`- Windows executable: ${metrics.windows_executable.bytes.toLocaleString('en-US')} / ${windowsBinaryBudget.toLocaleString('en-US')} bytes`);
lines.push('');
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFile } = await import('node:fs/promises');
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`, 'utf8');
}
console.log(lines.join('\n'));

if (metrics.frontend && !metrics.frontend.within_budget) throw new Error('frontend size budget exceeded');
if (metrics.windows_executable && !metrics.windows_executable.within_budget) throw new Error('Windows executable size budget exceeded');
