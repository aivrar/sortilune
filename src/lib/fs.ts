/**
 * Archive read/write helpers. Wraps the Tauri fs plugin.
 * All paths are relative to the app data directory; the plugin resolves to:
 * The exact application-data root is resolved by Tauri from the configured
 * com.sortilune.desktop identifier; callers never construct that root.
 *
 * Read probes degrade safely outside Tauri; writes report an explicit error.
 */

type FileSystemModule = typeof import('@tauri-apps/plugin-fs');
type ArchiveBatchFile = { rel: string; bytes: Uint8Array };

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

let _fs: FileSystemModule | false | null = null;
let _baseDir: FileSystemModule['BaseDirectory'][keyof FileSystemModule['BaseDirectory']] | null = null;

async function getFS(): Promise<FileSystemModule | false> {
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

export async function writeText(rel: string, text: string): Promise<string> {
  return writeBytes(rel, new TextEncoder().encode(text));
}

export async function writeJSON(rel: string, obj: unknown): Promise<string> {
  return writeText(rel, JSON.stringify(obj, null, 2));
}

export async function writeBytes(rel: string, bytes: Uint8Array): Promise<string> {
  if (!window.__TAURI_INTERNALS__) {
    throw new Error('Archive storage is available only in the desktop build');
  }
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('write_archive', { rel, bytes: Array.from(bytes) });
}

export async function writeBatch(files: ArchiveBatchFile[]): Promise<string[]> {
  if (!window.__TAURI_INTERNALS__) {
    throw new Error('Archive storage is available only in the desktop build');
  }
  if (!Array.isArray(files) || files.length === 0) throw new TypeError('archive batch must contain files');
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string[]>('write_archive_batch', {
    files: files.map(({ rel, bytes }) => ({ rel, bytes: Array.from(bytes) })),
  });
}

export async function readText(rel: string): Promise<string | null> {
  const fs = await getFS();
  if (!fs) return null;
  return await fs.readTextFile(rel, { baseDir: _baseDir! });
}

export async function readJSON(rel: string): Promise<unknown | null> {
  const txt = await readText(rel);
  if (txt == null) return null;
  return JSON.parse(txt);
}

export async function listDir(rel: string): Promise<Awaited<ReturnType<FileSystemModule['readDir']>>> {
  const fs = await getFS();
  if (!fs) return [];
  try {
    return await fs.readDir(rel, { baseDir: _baseDir! });
  } catch {
    return [];
  }
}

export async function exists(rel: string): Promise<boolean> {
  const fs = await getFS();
  if (!fs) return false;
  try {
    return await fs.exists(rel, { baseDir: _baseDir! });
  } catch {
    return false;
  }
}

export async function archiveRoot(): Promise<'archive'> {
  return 'archive';
}

export async function isAvailable(): Promise<boolean> {
  return !!(await getFS());
}

export async function revealArchive(): Promise<string> {
  if (!window.__TAURI_INTERNALS__) {
    throw new Error('The archive folder can be opened only in the desktop build');
  }
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('reveal_archive');
}
