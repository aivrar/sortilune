/** Build an optimized Phase 0 test binary with an isolated Tauri identifier. */

import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const targetDirectory = path.join(root, '.tmp', 'phase0-target');
const configPath = path.join(root, 'src-tauri', 'tauri.baseline.conf.json');
const tauriCli = path.join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
const command = process.execPath;
const args = [tauriCli, 'build', '--no-bundle', '--config', configPath];

const child = spawn(command, args, {
  cwd: root,
  env: { ...process.env, CARGO_TARGET_DIR: targetDirectory },
  stdio: 'inherit',
});

const exitCode = await new Promise((resolve, reject) => {
  child.once('error', reject);
  child.once('exit', (code, signal) => {
    if (signal) reject(new Error(`Baseline build terminated by ${signal}`));
    else resolve(code ?? 1);
  });
});

if (exitCode !== 0) process.exitCode = exitCode;
