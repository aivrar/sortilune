import type { ArchiveRepository, NormalizedArchiveItem, SavedArchiveRecord } from '../../archive/repository.js';
import type { JsonValue, Provenance } from '../../domain/archive-record.js';
import { stableIdFromText } from '../../domain/identifiers.js';
import { validateDailyRecord } from '../../schemas/validate.js';
import {
  dailyArchiveLogicalKey,
  NIST_VERIFIER_PROFILE,
  replayDailyRecord,
  TODAY_ALGORITHM_ID,
  TODAY_ALGORITHM_VERSION,
  type DailyRecord,
} from './daily-record.js';
import { verifyNistPulse } from './nist.js';

export type DailyLookup =
  | { status: 'missing' }
  | { status: 'found'; daily: DailyRecord; archive: NormalizedArchiveItem }
  | { status: 'corrupt'; errors: Array<{ path: string; detail: string }> };

export class DailyRecordRepository {
  readonly #archive: ArchiveRepository;
  readonly #writes = new Map<string, Promise<SavedArchiveRecord>>();

  constructor(archive: ArchiveRepository) {
    this.#archive = archive;
  }

  async find(localDate: string, timeZone: string, edition: number, sourceKind: 'nist' | 'local'): Promise<DailyLookup> {
    const items = await this.#archive.listChamber('today');
    const logicalKey = dailyArchiveLogicalKey({ localDate, timeZone, edition, sourceKind });
    const expectedId = await stableIdFromText(`today\0daily-record\0${logicalKey}`);
    const corrupt: Array<{ path: string; detail: string }> = [];
    let found: { daily: DailyRecord; archive: NormalizedArchiveItem } | null = null;
    for (const item of items) {
      if (item.chamber !== 'today') continue;
      if (item.status === 'error') {
        if (item.filename.includes(expectedId) || item.filename.includes(localDate)) {
          corrupt.push({ path: item.path, detail: item.error });
        }
        continue;
      }
      if (item.type !== 'daily-record') continue;
      const payload = item.payload;
      if (!validateDailyRecord(payload)) {
        const candidate = payload && typeof payload === 'object' && !Array.isArray(payload)
          ? payload as Record<string, unknown>
          : {};
        const source = candidate.source && typeof candidate.source === 'object' && !Array.isArray(candidate.source)
          ? candidate.source as Record<string, unknown>
          : {};
        if (item.id === expectedId || (candidate.local_date === localDate && candidate.time_zone === timeZone
          && candidate.edition === edition && source.kind === sourceKind)) {
          corrupt.push({ path: item.path, detail: 'DailyRecord payload failed schema validation' });
        }
        continue;
      }
      const daily = payload as DailyRecord;
      if (daily.local_date === localDate && daily.time_zone === timeZone
        && daily.edition === edition && daily.source.kind === sourceKind) {
        if (daily.id !== item.id || daily.id !== expectedId) {
          corrupt.push({ path: item.path, detail: 'DailyRecord ID does not match its deterministic archive identity' });
        }
        else {
          try {
            await replayDailyRecord(daily);
            if (daily.source.kind === 'nist') {
              const facts = await verifyNistPulse(daily.source.nist.pulse, daily.source.nist.certificate_pem);
              const failedFact = [facts.schema, facts.output_hash, facts.certificate_digest, facts.signature]
                .find((fact) => fact.status !== 'verified');
              if (failedFact) throw new Error(`${failedFact.code}: ${failedFact.detail}`);
            }
            if (found) {
              corrupt.push({ path: item.path, detail: `duplicate DailyRecord logical identity also appears at ${found.archive.path}` });
            } else found = { daily, archive: item };
          } catch (error) {
            corrupt.push({
              path: item.path,
              detail: `DailyRecord integrity check failed: ${error instanceof Error ? error.message : String(error)}`,
            });
          }
        }
      }
    }
    if (corrupt.length) return { status: 'corrupt', errors: corrupt };
    return found ? { status: 'found', ...found } : { status: 'missing' };
  }

  async saveOnce(daily: DailyRecord): Promise<SavedArchiveRecord> {
    if (!validateDailyRecord(daily)) throw new TypeError('cannot archive an invalid DailyRecord');
    const key = dailyArchiveLogicalKey({
      localDate: daily.local_date,
      timeZone: daily.time_zone,
      edition: daily.edition,
      sourceKind: daily.source.kind,
    });
    const running = this.#writes.get(key);
    if (running) return running;
    const operation = this.#saveOnce(daily, key).finally(() => this.#writes.delete(key));
    this.#writes.set(key, operation);
    return operation;
  }

  async #saveOnce(daily: DailyRecord, logicalKey: string): Promise<SavedArchiveRecord> {
    const existing = await this.find(daily.local_date, daily.time_zone, daily.edition, daily.source.kind);
    if (existing.status === 'found') return { path: existing.archive.path, record: existing.archive.record };
    if (existing.status === 'corrupt') throw new Error('a corrupt DailyRecord occupies this day and must be inspected before creating another');
    try {
      const saved = await this.#archive.save({
        chamber: 'today',
        type: 'daily-record',
        createdAt: daily.created_at,
        summary: `${daily.local_date} · ${daily.source.kind === 'nist' ? 'shared sky' : 'local fallback'} · edition ${daily.edition}`,
        payload: daily,
        provenance: provenanceFor(daily),
        logicalKey,
        immutableLogicalKey: true,
        algorithm: { id: TODAY_ALGORITHM_ID, version: TODAY_ALGORITHM_VERSION },
      });
      if (saved.record.id !== daily.id) throw new Error('DailyRecord ID did not match its archive identity');
      return saved;
    } catch (error) {
      // A concurrent immutable writer may have won. Return it only if it is the
      // exact deterministic record requested; never accept an arbitrary collision.
      const concurrent = await this.find(daily.local_date, daily.time_zone, daily.edition, daily.source.kind);
      if (concurrent.status === 'found' && JSON.stringify(concurrent.daily) === JSON.stringify(daily)) {
        return { path: concurrent.archive.path, record: concurrent.archive.record };
      }
      throw error;
    }
  }
}

function provenanceFor(daily: DailyRecord): Provenance {
  if (daily.source.kind === 'nist') {
    return {
      source: {
        id: 'nist-beacon',
        label: 'NIST Randomness Beacon',
        kind: 'public-randomness',
        url: daily.source.nist.request_url,
      },
      fetched_at: daily.source.nist.requested_at,
      raw: JSON.stringify({ pulse: daily.source.nist.pulse }),
      signature: daily.source.nist.pulse.signatureValue,
      details: {
        verifier_profile: NIST_VERIFIER_PROFILE,
        verification: daily.verification,
      } as unknown as JsonValue,
    };
  }
  return {
    source: { id: 'system', label: 'Local Web Crypto', kind: 'system' },
    fetched_at: daily.source.local.generated_at,
    raw: daily.source.root_value,
    signature: null,
    details: { local_fallback: true },
  };
}
