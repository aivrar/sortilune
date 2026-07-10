/**
 * Archive read/write helpers. Wraps the Tauri fs plugin.
 * All paths are relative to the app data directory; the plugin resolves to:
 * The exact application-data root is resolved by Tauri from the configured
 * com.sortilune.desktop identifier; callers never construct that root.
 *
 * Read probes degrade safely outside Tauri; writes report an explicit error.
 */

let _fs = null;
let _baseDir = null;

async function getFS() {
  if (_fs !== null) return _fs;
  try {
    if (window.__TAURI_INTERNALS__) {
      const mod = await import('@tauri-apps/plugin-fs');
      _fs = mod;
      _baseDir = mod.BaseDirectory.AppData;
    } else {
      _fs = false; // mark "no fs"
    }
  } catch {
    _fs = false;
  }
  return _fs;
}

export async function writeText(rel, text) {
  return writeBytes(rel, new TextEncoder().encode(text));
}

export async function writeJSON(rel, obj) {
  return writeText(rel, JSON.stringify(obj, null, 2));
}

export async function writeBytes(rel, bytes) {
  if (!window.__TAURI_INTERNALS__) {
    throw new Error('Archive storage is available only in the desktop build');
  }
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('write_archive', { rel, bytes: Array.from(bytes) });
}

export async function readText(rel) {
  const fs = await getFS();
  if (!fs) return null;
  return await fs.readTextFile(rel, { baseDir: _baseDir });
}

export async function readJSON(rel) {
  const txt = await readText(rel);
  if (txt == null) return null;
  return JSON.parse(txt);
}

export async function listDir(rel) {
  const fs = await getFS();
  if (!fs) return [];
  try {
    return await fs.readDir(rel, { baseDir: _baseDir });
  } catch {
    return [];
  }
}

export async function exists(rel) {
  const fs = await getFS();
  if (!fs) return false;
  try {
    return await fs.exists(rel, { baseDir: _baseDir });
  } catch {
    return false;
  }
}

export async function archiveRoot() {
  return 'archive';
}

export async function isAvailable() {
  return !!(await getFS());
}

export async function revealArchive() {
  if (!window.__TAURI_INTERNALS__) {
    throw new Error('The archive folder can be opened only in the desktop build');
  }
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('reveal_archive');
}
