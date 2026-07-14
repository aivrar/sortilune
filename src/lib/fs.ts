/**
 * Archive read/write helpers. Wraps the Tauri fs plugin.
 * All paths are relative to the app data directory; the plugin resolves to:
 * The exact application-data root is resolved by Tauri from the configured
 * com.sortilune.desktop identifier; callers never construct that root.
 *
 * Read probes degrade safely outside Tauri; writes report an explicit error.
 */

import {
  BaseDirectory,
  exists as fsExists,
  readDir,
  readTextFile,
  watch,
  type DirEntry,
  type WatchEvent,
} from '@tauri-apps/plugin-fs';
import { invoke } from '@tauri-apps/api/core';

type ArchiveBatchFile = { rel: string; bytes: Uint8Array };

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

function fsAvailable(): boolean {
  return Boolean(window.__TAURI_INTERNALS__);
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
  return invoke<string>('write_archive', { rel, bytes: Array.from(bytes) });
}

export async function writeBatch(files: ArchiveBatchFile[]): Promise<string[]> {
  if (!window.__TAURI_INTERNALS__) {
    throw new Error('Archive storage is available only in the desktop build');
  }
  if (!Array.isArray(files) || files.length === 0) throw new TypeError('archive batch must contain files');
  return invoke<string[]>('write_archive_batch', {
    files: files.map(({ rel, bytes }) => ({ rel, bytes: Array.from(bytes) })),
  });
}

export async function writeArchiveAnnotations(bytes: Uint8Array): Promise<string> {
  if (!window.__TAURI_INTERNALS__) {
    throw new Error('Archive annotations are available only in the desktop build');
  }
  return invoke<string>('write_archive_annotations', { bytes: Array.from(bytes) });
}

export async function writeArchiveCache(name: string, bytes: Uint8Array): Promise<string> {
  if (!window.__TAURI_INTERNALS__) {
    throw new Error('Archive cache is available only in the desktop build');
  }
  return invoke<string>('write_archive_cache', { name, bytes: Array.from(bytes) });
}

export async function clearArchiveCache(): Promise<number> {
  if (!window.__TAURI_INTERNALS__) return 0;
  return invoke<number>('clear_archive_cache');
}

export type ArchiveWatchListener = (paths: string[], event: WatchEvent) => void | Promise<void>;

export async function watchArchive(listener: ArchiveWatchListener): Promise<() => void> {
  if (!fsAvailable()) return () => undefined;
  return watch('archive', (event) => {
    const paths = event.paths.map(normalizeArchiveWatchPath).filter((path): path is string => Boolean(path));
    if (paths.length > 0) {
      void Promise.resolve(listener(paths, event)).catch((error) => {
        console.error('Archive watcher refresh failed', error);
      });
    }
  }, {
    baseDir: BaseDirectory.AppData,
    recursive: true,
    delayMs: 250,
  });
}

export function normalizeArchiveWatchPath(input: string): string | null {
  const normalized = input.replaceAll('\\', '/').replace(/\/+$/u, '');
  const relative = normalized.startsWith('archive/')
    ? normalized
    : normalized === 'archive'
      ? normalized
      : (() => {
          const marker = '/archive/';
          const offset = normalized.lastIndexOf(marker);
          if (offset >= 0) return `archive/${normalized.slice(offset + marker.length)}`;
          return normalized.endsWith('/archive') ? 'archive' : null;
        })();
  if (!relative || relative.includes('/../') || relative.includes('/./')) return null;
  return relative;
}

export async function readText(rel: string): Promise<string | null> {
  if (!fsAvailable()) return null;
  if (!(await exists(rel))) return null;
  try {
    return await readTextFile(rel, { baseDir: BaseDirectory.AppData });
  } catch (error) {
    if (!(await exists(rel))) return null;
    throw error;
  }
}

export async function readJSON(rel: string): Promise<unknown | null> {
  const txt = await readText(rel);
  if (txt == null) return null;
  return JSON.parse(txt);
}

export async function listDir(rel: string): Promise<DirEntry[]> {
  if (!fsAvailable()) return [];
  try {
    return await readDir(rel, { baseDir: BaseDirectory.AppData });
  } catch {
    return [];
  }
}

export async function exists(rel: string): Promise<boolean> {
  if (!fsAvailable()) return false;
  try {
    return await fsExists(rel, { baseDir: BaseDirectory.AppData });
  } catch {
    return false;
  }
}

export async function archiveRoot(): Promise<'archive'> {
  return 'archive';
}

export async function isAvailable(): Promise<boolean> {
  return fsAvailable();
}

export async function revealArchive(): Promise<string> {
  if (!window.__TAURI_INTERNALS__) {
    throw new Error('The archive folder can be opened only in the desktop build');
  }
  return invoke<string>('reveal_archive');
}
