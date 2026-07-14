import * as storage from '../../lib/fs.js';
import { decodeCertificate, type NistCertificateCache } from './nist.js';

const CERTIFICATE_ID = /^[0-9a-f]{128}$/u;
const STORAGE_PREFIX = 'sortilune.today.certificate.v1.';

interface CachedCertificate {
  schema: 'sortilune.nist-certificate-cache';
  schema_version: 1;
  certificate_id: string;
  pem: string;
  cached_at: string;
}

export class PersistentNistCertificateCache implements NistCertificateCache {
  readonly #memory = new Map<string, string>();

  async get(certificateId: string): Promise<string | null> {
    const id = normalizeId(certificateId);
    const memory = this.#memory.get(id);
    if (memory) return memory;

    const desktopText = typeof window !== 'undefined'
      ? await storage.readText(certificateStoragePath(id)).catch(() => null)
      : null;
    const localText = desktopText ?? readLocal(`${STORAGE_PREFIX}${id}`);
    if (!localText) return null;
    try {
      const candidate = JSON.parse(localText) as Partial<CachedCertificate>;
      if (candidate.schema !== 'sortilune.nist-certificate-cache' || candidate.schema_version !== 1
        || candidate.certificate_id !== id || typeof candidate.pem !== 'string') return null;
      decodeCertificate(candidate.pem);
      this.#memory.set(id, candidate.pem);
      return candidate.pem;
    } catch {
      return null;
    }
  }

  async put(certificateId: string, pem: string): Promise<void> {
    const id = normalizeId(certificateId);
    decodeCertificate(pem);
    const value: CachedCertificate = {
      schema: 'sortilune.nist-certificate-cache',
      schema_version: 1,
      certificate_id: id,
      pem,
      cached_at: new Date().toISOString(),
    };
    const text = `${JSON.stringify(value, null, 2)}\n`;
    this.#memory.set(id, pem);
    if (typeof window !== 'undefined' && await storage.isAvailable().catch(() => false)) {
      try {
        await storage.writeText(certificateStoragePath(id), text);
        return;
      } catch {
        // A verified certificate remains usable even when the optional disk
        // cache cannot be written. Keep the browser fallback for later loads.
      }
    }
    writeLocal(`${STORAGE_PREFIX}${id}`, text);
  }
}

export function certificateStoragePath(certificateId: string): string {
  const id = normalizeId(certificateId);
  // The full SHA-512 value plus `.json` exceeds the native portable-component
  // limit. A 256-bit prefix is ample for the filename; the stored envelope
  // still verifies the complete certificate ID before it is accepted.
  return `archive/today/certificates/sha512-${id.slice(0, 64)}.json`;
}

function normalizeId(value: string): string {
  const id = value.toLowerCase();
  if (!CERTIFICATE_ID.test(id)) throw new TypeError('certificate cache ID must be a SHA-512 value');
  return id;
}

function readLocal(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // The in-memory copy still supports the current session.
  }
}
