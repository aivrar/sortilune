/**
 * Archive read/write helpers. Wraps the Tauri fs plugin.
 * All paths are relative to the app data directory; the plugin resolves to:
 *  - Windows: %APPDATA%/Sortilune/
 *  - macOS:   ~/Library/Application Support/Sortilune/
 *  - Linux:   ~/.local/share/Sortilune/
 *
 * In dev or when running outside Tauri, these methods no-op safely.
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

export async function ensureDir(rel) {
  const fs = await getFS();
  if (!fs) return;
  try {
    await fs.mkdir(rel, { baseDir: _baseDir, recursive: true });
  } catch (e) {
    // If it already exists, that's fine.
    if (!/exists/i.test(String(e))) throw e;
  }
}

export async function writeText(rel, text) {
  const fs = await getFS();
  if (!fs) return null;
  const dir = rel.replace(/[^/]+$/, '').replace(/\/$/, '');
  if (dir) await ensureDir(dir);
  await fs.writeTextFile(rel, text, { baseDir: _baseDir });
  return rel;
}

export async function writeJSON(rel, obj) {
  return writeText(rel, JSON.stringify(obj, null, 2));
}

export async function writeBytes(rel, bytes) {
  const fs = await getFS();
  if (!fs) return null;
  const dir = rel.replace(/[^/]+$/, '').replace(/\/$/, '');
  if (dir) await ensureDir(dir);
  await fs.writeFile(rel, bytes, { baseDir: _baseDir });
  return rel;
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
