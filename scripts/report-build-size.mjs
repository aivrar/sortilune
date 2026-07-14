import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { inspectBuildDirectory } from './lib/build-artifacts.mjs';

const root = process.cwd();
// Phase 0 shipped 344,748 bytes and Creative Projects closed Phase 6 at
// 743,646 bytes. Receipts, Practices, exact Symphony replay/export, and Journal
// Export plus the real-world follow-up fixes close the expansion at 845,907 bytes. ADR 0007 records the audited
// growth and bounds the complete release at 864 KiB.
const frontendBudget = 864 * 1024;
const windowsBinaryBudget = 7 * 1024 * 1024;
const frontendOnly = process.argv.includes('--frontend-only');
const binaryOnly = process.argv.includes('--binary-only');

const metrics = {
  generated_at: new Date().toISOString(),
  budgets: {
    frontend_bytes: frontendBudget,
    windows_executable_bytes: windowsBinaryBudget,
  },
};

if (!binaryOnly) {
  const frontendBuild = await inspectBuildDirectory(path.join(root, 'dist'));
  if (frontendBuild.sourceMapFiles.length) {
    throw new Error('frontend size report requires a production dist without source maps; run npm run build');
  }
  const frontendBytes = frontendBuild.bytes;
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
