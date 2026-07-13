import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { bytesToHexLower, hexToBytesStrict, hkdfSha256 } from '../src/features/today/crypto.ts';
import { localDateAt, localDayBounds, parseLocalDate } from '../src/features/today/time.ts';
import {
  decodeNistPulseJson,
  MemoryNistCertificateCache,
  NistBeaconClient,
  recomputeNistOutput,
  verifyNistPulse,
} from '../src/features/today/nist.ts';
import {
  createDailyRecord,
  replayDailyRecord,
  TODAY_STREAMS,
  todayAlgorithms,
} from '../src/features/today/daily-record.ts';
import { validateDailyRecord } from '../src/schemas/validate.ts';
import { ArchiveRepository } from '../src/archive/repository.ts';
import { DailyRecordRepository } from '../src/features/today/repository.ts';
import { PersistentNistCertificateCache } from '../src/features/today/certificate-cache.ts';

const fixtureRoot = new URL('./fixtures/nist/', import.meta.url);

async function fixture(name) {
  return readFile(new URL(name, fixtureRoot), 'utf8');
}

test('HKDF-SHA-256 matches RFC 5869 test case 1', async () => {
  const output = await hkdfSha256(hexToBytesStrict('0b'.repeat(22)), {
    salt: hexToBytesStrict('000102030405060708090a0b0c'),
    info: hexToBytesStrict('f0f1f2f3f4f5f6f7f8f9'),
    length: 42,
  });
  assert.equal(bytesToHexLower(output), '3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865');
});

test('HKDF validates length and byte boundaries', async () => {
  await assert.rejects(hkdfSha256(new Uint8Array(), { length: 0 }), /length/);
  await assert.rejects(hkdfSha256(new Uint8Array(), { length: 8161 }), /8160/);
  assert.throws(() => hexToBytesStrict('abc'), /byte pairs/);
});

test('IANA local-day bounds preserve DST day lengths and exact half-open dates', () => {
  const spring = localDayBounds('2024-03-10', 'America/New_York');
  const fall = localDayBounds('2024-11-03', 'America/New_York');
  assert.equal(spring.endEpochMs - spring.startEpochMs, 23 * 60 * 60 * 1000);
  assert.equal(fall.endEpochMs - fall.startEpochMs, 25 * 60 * 60 * 1000);
  assert.equal(localDateAt(spring.startEpochMs, spring.timeZone), '2024-03-10');
  assert.equal(localDateAt(spring.endEpochMs - 1, spring.timeZone), '2024-03-10');
  assert.equal(localDateAt(spring.endEpochMs, spring.timeZone), '2024-03-11');
  assert.throws(() => parseLocalDate('2024-02-30'), /calendar/);
});

test('official NIST pulse fixture matches deployed output and signature profile', async () => {
  const pulse = decodeNistPulseJson(await fixture('chain-1-pulse-220394.json'));
  const pem = await fixture('certificate-5501e3d7.pem');
  assert.equal(await recomputeNistOutput(pulse), pulse.outputValue);
  const verification = await verifyNistPulse(pulse, pem);
  assert.equal(verification.schema.status, 'verified');
  assert.equal(verification.output_hash.status, 'verified');
  assert.equal(verification.certificate_digest.status, 'verified');
  assert.equal(verification.signature.status, 'verified');
  assert.equal(verification.live_refetch.status, 'unknown');
});

test('NIST verification facts fail independently on output, certificate, and signature mutations', async () => {
  const source = JSON.parse(await fixture('chain-1-pulse-220394.json'));
  const pem = await fixture('certificate-5501e3d7.pem');

  const badOutput = structuredClone(source);
  badOutput.pulse.outputValue = `00${badOutput.pulse.outputValue.slice(2)}`;
  assert.equal((await verifyNistPulse(decodeNistPulseJson(JSON.stringify(badOutput)), pem)).output_hash.status, 'failed');

  const badCertificate = structuredClone(source);
  badCertificate.pulse.certificateId = `00${badCertificate.pulse.certificateId.slice(2)}`;
  const certFacts = await verifyNistPulse(decodeNistPulseJson(JSON.stringify(badCertificate)), pem);
  assert.equal(certFacts.certificate_digest.status, 'failed');
  assert.equal(certFacts.signature.status, 'unknown');

  const badSignature = structuredClone(source);
  badSignature.pulse.signatureValue = `00${badSignature.pulse.signatureValue.slice(2)}`;
  const signatureFacts = await verifyNistPulse(decodeNistPulseJson(JSON.stringify(badSignature)), pem);
  assert.equal(signatureFacts.output_hash.status, 'failed');
  assert.equal(signatureFacts.certificate_digest.status, 'verified');
  assert.equal(signatureFacts.signature.status, 'failed');
});

test('NIST decoder rejects unsupported formats and oversized documents', async () => {
  const source = JSON.parse(await fixture('chain-1-pulse-220394.json'));
  source.pulse.cipherSuite = 7;
  assert.throws(() => decodeNistPulseJson(JSON.stringify(source)), /cipher suite/);
  assert.throws(() => decodeNistPulseJson(`{"pulse":"${'x'.repeat(140_000)}"}`), /exceeds/);
});

test('day adapter rejects a valid pulse outside the requested local day and does not fetch a certificate', async () => {
  const source = await fixture('chain-1-pulse-220394.json');
  let calls = 0;
  const client = new NistBeaconClient({
    cache: new MemoryNistCertificateCache(),
    readText: async () => { calls += 1; return source; },
  });
  const bounds = localDayBounds('2026-07-13', 'UTC');
  await assert.rejects(client.fetchDay(bounds), (error) => error.code === 'out-of-day');
  assert.equal(calls, 1);
});

test('DailyRecord v1 derives nine unique independent streams and replays exactly', async () => {
  const record = await createDailyRecord({
    localDate: '2024-03-10',
    timeZone: 'America/New_York',
    edition: 1,
    source: {
      kind: 'local',
      rootValue: Uint8Array.from({ length: 64 }, (_, index) => index),
      generatedAt: '2024-03-10T05:00:00.000Z',
    },
  });
  assert.equal(validateDailyRecord(record), true, JSON.stringify(validateDailyRecord.errors));
  assert.equal(record.derivation.streams.length, 9);
  assert.equal(new Set(record.derivation.streams.map((stream) => stream.id)).size, TODAY_STREAMS.length);
  assert.equal(new Set(record.derivation.streams.map((stream) => stream.info)).size, TODAY_STREAMS.length);
  assert.equal(new Set(record.derivation.streams.map((stream) => stream.bytes)).size, TODAY_STREAMS.length);
  assert.deepEqual(await replayDailyRecord(record), record.outputs);
  assert.equal(todayAlgorithms.has('sortilune.today', 1), true);
  await assert.rejects(todayAlgorithms.replay('sortilune.today', 2, {}), /unsupported algorithm/);
});

test('deterministic identity and outputs ignore presentation locale but include zone and edition', async () => {
  const common = {
    localDate: '2024-11-03',
    source: {
      kind: 'local',
      rootValue: new Uint8Array(64).fill(0xa5),
      generatedAt: '2024-11-03T04:00:00.000Z',
    },
  };
  const originalLocale = Intl.DateTimeFormat().resolvedOptions().locale;
  const first = await createDailyRecord({ ...common, timeZone: 'America/New_York', edition: 1 });
  for (const locale of [originalLocale, 'ar-EG', 'ja-JP-u-ca-japanese']) {
    new Intl.DateTimeFormat(locale).format(new Date(first.created_at));
    const replayed = await createDailyRecord({ ...common, timeZone: 'America/New_York', edition: 1 });
    assert.equal(replayed.id, first.id);
    assert.deepEqual(replayed.outputs, first.outputs);
  }
  const alternate = await createDailyRecord({ ...common, timeZone: 'America/New_York', edition: 2 });
  const otherZone = await createDailyRecord({ ...common, timeZone: 'UTC', edition: 1 });
  assert.notEqual(alternate.id, first.id);
  assert.notDeepEqual(alternate.outputs, first.outputs);
  assert.notEqual(otherZone.id, first.id);
});

test('strict day fetch verifies and caches the official pulse while offline refetch remains unknown', async () => {
  const pulseText = await fixture('chain-1-pulse-220394.json');
  const pem = await fixture('certificate-5501e3d7.pem');
  const cache = new MemoryNistCertificateCache();
  const calls = [];
  const client = new NistBeaconClient({
    cache,
    readText: async (url) => {
      calls.push(url);
      return url.includes('/certificate/') ? pem : pulseText;
    },
  });
  const day = await client.fetchDay(localDayBounds('2018-12-26', 'UTC'));
  assert.equal(day.verification.signature.status, 'verified');
  assert.equal(calls.length, 2);
  assert.equal(await cache.get(day.pulse.certificateId), pem);

  const offline = new NistBeaconClient({ cache, readText: async () => { throw new Error('offline'); } });
  const verification = await offline.verifyStored(day.pulse, pem, { liveRefetch: true });
  assert.equal(verification.output_hash.status, 'verified');
  assert.equal(verification.signature.status, 'verified');
  assert.equal(verification.live_refetch.status, 'unknown');
});

test('persistent certificate cache survives a fresh cache instance', async () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const pulse = decodeNistPulseJson(await fixture('chain-1-pulse-220394.json'));
  const pem = await fixture('certificate-5501e3d7.pem');
  await new PersistentNistCertificateCache().put(pulse.certificateId, pem);
  assert.equal(await new PersistentNistCertificateCache().get(pulse.certificateId), pem);
});

test('DailyRecord repository archives one immutable envelope and reopens without rewriting', async () => {
  const transport = new TodayMemoryTransport();
  const archive = new ArchiveRepository(transport);
  const repository = new DailyRecordRepository(archive);
  const daily = await createDailyRecord({
    localDate: '2026-07-13',
    timeZone: 'America/Chihuahua',
    source: {
      kind: 'local',
      rootValue: new Uint8Array(64).fill(7),
      generatedAt: '2026-07-13T06:00:00.000Z',
    },
  });
  const [first, concurrent] = await Promise.all([repository.saveOnce(daily), repository.saveOnce(daily)]);
  assert.equal(first.path, concurrent.path);
  assert.equal(first.record.id, daily.id);
  assert.equal(first.record.algorithm.id, 'sortilune.today');
  assert.equal(transport.batchWrites, 1);
  const reopened = await repository.find('2026-07-13', 'America/Chihuahua', 1, 'local');
  assert.equal(reopened.status, 'found');
  assert.deepEqual(reopened.daily, daily);
  const again = await repository.saveOnce(daily);
  assert.equal(again.path, first.path);
  assert.equal(transport.batchWrites, 1);
});

class TodayMemoryTransport {
  files = new Map();
  batchWrites = 0;

  async writeBatch(files) {
    if (files.some((file) => this.files.has(file.rel))) throw new Error('archive destination already exists');
    this.batchWrites += 1;
    for (const file of files) this.files.set(file.rel, Uint8Array.from(file.bytes));
    return files.map((file) => file.rel);
  }

  async writeBytes(path, bytes) { this.files.set(path, Uint8Array.from(bytes)); return path; }
  async readText(path) { const bytes = this.files.get(path); return bytes ? new TextDecoder().decode(bytes) : null; }
  async listDir(path) {
    const prefix = `${path}/`;
    return [...this.files.keys()]
      .filter((candidate) => candidate.startsWith(prefix) && !candidate.slice(prefix.length).includes('/'))
      .map((candidate) => ({ name: candidate.slice(prefix.length), isFile: true }));
  }
  async isAvailable() { return true; }
  async revealArchive() { return 'memory/archive'; }
}
