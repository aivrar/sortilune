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
  type DirEntry,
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

export async function readText(rel: string): Promise<string | null> {
  if (!fsAvailable()) return null;
  return readTextFile(rel, { baseDir: BaseDirectory.AppData });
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
