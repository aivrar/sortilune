import type { JsonValue } from '../../domain/archive-record.js';
import { AlgorithmRegistry } from '../../domain/algorithm-registry.js';
import {
  parseRfc3339Timestamp,
  stableIdFromText,
  type Rfc3339Timestamp,
  type StableId,
} from '../../domain/identifiers.js';
import { validateDailyRecord } from '../../schemas/validate.js';
import { bytesToHexLower, digest, hexToBytesStrict, hkdfSha256, utf8 } from './crypto.js';
import type { DailyVerification, NistPulse, VerifiedNistDay, VerificationFact } from './nist.js';
import { localDayBounds, parseLocalDate, validateTimeZone, type LocalDayBounds } from './time.js';

export const TODAY_ALGORITHM_ID = 'sortilune.today';
export const TODAY_ALGORITHM_VERSION = 1;
export const NIST_VERIFIER_PROFILE = 'nist-beacon-v2-api-2019';

const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const CANVAS_GENERATORS = ['constellation', 'spectral', 'particles', 'lissajous', 'voronoi', 'interference'] as const;
const CONSTRAINT_CATEGORIES = ['creative', 'behavioral', 'perceptual', 'linguistic', 'whimsical'] as const;
const D_DORIAN = [0, 2, 3, 5, 7, 9, 10] as const;

export const TODAY_STREAMS = [
  { id: 'oracle', info: 'sortilune/today/v1/oracle' },
  { id: 'constraint', info: 'sortilune/today/v1/constraint' },
  { id: 'diary-prompt', info: 'sortilune/today/v1/diary/prompt' },
  { id: 'diary-word', info: 'sortilune/today/v1/diary/word' },
  { id: 'diary-number', info: 'sortilune/today/v1/diary/number' },
  { id: 'diary-color', info: 'sortilune/today/v1/diary/color' },
  { id: 'diary-direction', info: 'sortilune/today/v1/diary/direction' },
  { id: 'canvas', info: 'sortilune/today/v1/canvas' },
  { id: 'symphony', info: 'sortilune/today/v1/symphony' },
] as const;

type StreamId = typeof TODAY_STREAMS[number]['id'];
type DailySourceKind = 'nist' | 'local';

export interface DailyStream {
  id: StreamId;
  info: string;
  bytes: string;
}

export interface DailyOutputs {
  oracle: JsonValue;
  constraint: JsonValue;
  diary: JsonValue;
  canvas: JsonValue;
  symphony: JsonValue;
}

interface DailySourceBase {
  kind: DailySourceKind;
  root_value: string;
  public: true;
  day_start: Rfc3339Timestamp;
  day_end: Rfc3339Timestamp;
}

export interface NistDailySource extends DailySourceBase {
  kind: 'nist';
  nist: {
    request_url: string;
    requested_at: Rfc3339Timestamp;
    requested_epoch_ms: number;
    verifier_profile: typeof NIST_VERIFIER_PROFILE;
    pulse: NistPulse;
    certificate_pem: string;
  };
}

export interface LocalDailySource extends DailySourceBase {
  kind: 'local';
  local: {
    generated_at: Rfc3339Timestamp;
    generator: 'webcrypto.getrandomvalues';
  };
}

export type DailySource = NistDailySource | LocalDailySource;

export interface DailyRecord {
  schema: 'sortilune.daily-record';
  schema_version: 1;
  id: StableId;
  local_date: string;
  time_zone: string;
  utc_offset_minutes: number;
  edition: number;
  created_at: Rfc3339Timestamp;
  source: DailySource;
  algorithm: {
    id: typeof TODAY_ALGORITHM_ID;
    version: typeof TODAY_ALGORITHM_VERSION;
    hkdf: 'hkdf-sha-256';
    context: string;
  };
  derivation: {
    salt: string;
    streams: DailyStream[];
  };
  outputs: DailyOutputs;
  verification: DailyVerification;
}

export interface DailyReplayInput {
  rootValue: string;
  localDate: string;
  timeZone: string;
  edition: number;
  sourceKind: DailySourceKind;
}

export type DailyRecordSourceInput =
  | { kind: 'nist'; value: VerifiedNistDay }
  | { kind: 'local'; rootValue?: Uint8Array; generatedAt?: string };

export const todayAlgorithms = new AlgorithmRegistry().register<DailyReplayInput, {
  context: string;
  salt: string;
  streams: DailyStream[];
  outputs: DailyOutputs;
}>({
  id: TODAY_ALGORITHM_ID,
  version: TODAY_ALGORITHM_VERSION,
  replay: deriveDailyV1,
});

export async function createDailyRecord(options: {
  localDate: string;
  timeZone: string;
  edition?: number;
  source: DailyRecordSourceInput;
}): Promise<DailyRecord> {
  const localDate = parseLocalDate(options.localDate);
  const timeZone = validateTimeZone(options.timeZone);
  const edition = options.edition ?? 1;
  if (!Number.isSafeInteger(edition) || edition < 1 || edition > 9999) {
    throw new RangeError('Today edition must be an integer from 1 through 9999');
  }
  const bounds = localDayBounds(localDate, timeZone);
  const source = normalizeSource(options.source, bounds);
  const logicalKey = dailyArchiveLogicalKey({ localDate, timeZone, edition, sourceKind: source.kind });
  const id = await stableIdFromText(`today\0daily-record\0${logicalKey}`);
  const replay = await todayAlgorithms.replay<DailyReplayInput, Awaited<ReturnType<typeof deriveDailyV1>>>(
    TODAY_ALGORITHM_ID,
    TODAY_ALGORITHM_VERSION,
    { rootValue: source.root_value, localDate, timeZone, edition, sourceKind: source.kind },
  );
  const createdAt = source.kind === 'nist' ? source.nist.requested_at : source.local.generated_at;
  const record: DailyRecord = {
    schema: 'sortilune.daily-record',
    schema_version: 1,
    id,
    local_date: localDate,
    time_zone: timeZone,
    utc_offset_minutes: bounds.utcOffsetMinutes,
    edition,
    created_at: createdAt,
    source,
    algorithm: {
      id: TODAY_ALGORITHM_ID,
      version: TODAY_ALGORITHM_VERSION,
      hkdf: 'hkdf-sha-256',
      context: replay.context,
    },
    derivation: { salt: replay.salt, streams: replay.streams },
    outputs: replay.outputs,
    verification: options.source.kind === 'nist' ? options.source.value.verification : localVerification(),
  };
  if (!validateDailyRecord(record)) {
    throw new TypeError(`generated DailyRecord is invalid: ${formatValidationErrors(validateDailyRecord.errors)}`);
  }
  return record;
}

export async function replayDailyRecord(record: DailyRecord): Promise<DailyOutputs> {
  if (!validateDailyRecord(record)) throw new TypeError('DailyRecord does not match its declared schema');
  const bounds = localDayBounds(record.local_date, record.time_zone);
  if (record.source.day_start !== bounds.startIso || record.source.day_end !== bounds.endIso
    || record.utc_offset_minutes !== bounds.utcOffsetMinutes) {
    throw new Error('DailyRecord local-day bounds do not replay');
  }
  if (record.source.kind === 'nist') {
    const pulseEpoch = Date.parse(record.source.nist.pulse.timeStamp);
    if (record.source.root_value !== record.source.nist.pulse.outputValue) {
      throw new Error('DailyRecord NIST root does not match its pulse output');
    }
    if (pulseEpoch < bounds.startEpochMs || pulseEpoch >= bounds.endEpochMs) {
      throw new Error('DailyRecord NIST pulse is outside its local day');
    }
    if (record.source.nist.requested_epoch_ms !== bounds.startEpochMs) {
      throw new Error('DailyRecord NIST request epoch does not match its local day');
    }
  }
  const replay = await todayAlgorithms.replay<DailyReplayInput, Awaited<ReturnType<typeof deriveDailyV1>>>(
    record.algorithm.id,
    record.algorithm.version,
    {
      rootValue: record.source.root_value,
      localDate: record.local_date,
      timeZone: record.time_zone,
      edition: record.edition,
      sourceKind: record.source.kind,
    },
  );
  if (replay.context !== record.algorithm.context || replay.salt !== record.derivation.salt) {
    throw new Error('DailyRecord derivation context does not replay');
  }
  const storedStreams = new Map(record.derivation.streams.map((stream) => [stream.id, stream]));
  if (storedStreams.size !== TODAY_STREAMS.length) throw new Error('DailyRecord stream identities do not replay');
  for (const stream of replay.streams) {
    const stored = storedStreams.get(stream.id);
    if (!stored || stored.info !== stream.info || stored.bytes !== stream.bytes) {
      throw new Error(`DailyRecord stream does not replay: ${stream.id}`);
    }
  }
  if (JSON.stringify(record.outputs) !== JSON.stringify(replay.outputs)) {
    throw new Error('DailyRecord outputs do not replay');
  }
  return replay.outputs;
}

export function dailyArchiveLogicalKey(value: {
  localDate: string;
  timeZone: string;
  edition: number;
  sourceKind: DailySourceKind;
}): string {
  return `${TODAY_ALGORITHM_ID}/v${TODAY_ALGORITHM_VERSION}|${value.sourceKind}|${value.localDate}|${value.timeZone}|${value.edition}`;
}

async function deriveDailyV1(input: DailyReplayInput): Promise<{
  context: string;
  salt: string;
  streams: DailyStream[];
  outputs: DailyOutputs;
}> {
  const root = hexToBytesStrict(input.rootValue, 64);
  parseLocalDate(input.localDate);
  validateTimeZone(input.timeZone);
  if (!Number.isSafeInteger(input.edition) || input.edition < 1 || input.edition > 9999) {
    throw new RangeError('replay edition is outside the v1 range');
  }
  if (input.sourceKind !== 'nist' && input.sourceKind !== 'local') throw new TypeError('replay source kind is unsupported');
  const context = `${TODAY_ALGORITHM_ID}/v1|date=${input.localDate}|timezone=${input.timeZone}|edition=${input.edition}|source=${input.sourceKind}`;
  const saltBytes = await digest('SHA-256', utf8(context));
  const streams = await Promise.all(TODAY_STREAMS.map(async ({ id, info }): Promise<DailyStream> => ({
    id,
    info,
    bytes: bytesToHexLower(await hkdfSha256(root, { salt: saltBytes, info: utf8(info), length: 64 })),
  })));
  const bytesById = new Map(streams.map((stream) => [stream.id, hexToBytesStrict(stream.bytes, 64)]));
  return {
    context,
    salt: bytesToHexLower(saltBytes),
    streams,
    outputs: await composeOutputs(bytesById),
  };
}

async function composeOutputs(streams: ReadonlyMap<StreamId, Uint8Array>): Promise<DailyOutputs> {
  const [deckModule, promptModule, wordModule, ...constraintModules] = await Promise.all([
    import('../../chambers/oracle/decks/generated/cosmic.generated.js'),
    import('../../chambers/diary/prompts.json'),
    import('../../chambers/diary/words.json'),
    import('../../chambers/constraint/libraries/creative.json'),
    import('../../chambers/constraint/libraries/behavioral.json'),
    import('../../chambers/constraint/libraries/perceptual.json'),
    import('../../chambers/constraint/libraries/linguistic.json'),
    import('../../chambers/constraint/libraries/whimsical.json'),
  ]);
  const deck = deckModule.default as Array<{ id: number; name: string; category: string; keywords: string[]; description: string }>;
  const prompts = promptModule.default as string[];
  const words = wordModule.default as string[];
  const libraries = constraintModules.map((module) => module.default as string[]);
  if (!deck.length || !prompts.length || !words.length || libraries.some((library) => !library.length)) {
    throw new Error('Today v1 built-in content is incomplete');
  }

  const oracleBytes = requireStream(streams, 'oracle');
  const oracleIndex = uniformIndex(oracleBytes, deck.length);
  const card = deck[oracleIndex]!;
  const constraintBytes = requireStream(streams, 'constraint');
  const categoryIndex = uniformIndex(constraintBytes, CONSTRAINT_CATEGORIES.length);
  const constraintLibrary = libraries[categoryIndex]!;
  const constraintIndex = uniformIndex(constraintBytes.subarray(4), constraintLibrary.length);

  const promptIndex = uniformIndex(requireStream(streams, 'diary-prompt'), prompts.length);
  const wordIndex = uniformIndex(requireStream(streams, 'diary-word'), words.length);
  const number = uniformIndex(requireStream(streams, 'diary-number'), 100) + 1;
  const colorBytes = requireStream(streams, 'diary-color');
  const directionIndex = uniformIndex(requireStream(streams, 'diary-direction'), DIRECTIONS.length);
  const canvasBytes = requireStream(streams, 'canvas');
  const canvasIndex = uniformIndex(canvasBytes, CANVAS_GENERATORS.length);
  const symphonyBytes = requireStream(streams, 'symphony');
  const notes = Array.from({ length: 8 }, (_, index) => D_DORIAN[symphonyBytes[index]! % D_DORIAN.length]! + 50);
  const durations = Array.from({ length: 8 }, (_, index) => [1, 2, 3, 4][symphonyBytes[index + 8]! % 4]!);

  return {
    oracle: {
      stream_id: 'oracle',
      deck_id: 'cosmic',
      deck_version: 1,
      card_index: oracleIndex,
      card: { id: card.id, name: card.name, category: card.category, keywords: [...card.keywords], description: card.description },
      illustration_seed: bytesToHexLower(oracleBytes),
    },
    constraint: {
      stream_id: 'constraint',
      category: CONSTRAINT_CATEGORIES[categoryIndex],
      item_index: constraintIndex,
      text: constraintLibrary[constraintIndex]!,
    },
    diary: {
      stream_ids: ['diary-prompt', 'diary-word', 'diary-number', 'diary-color', 'diary-direction'],
      prompt_index: promptIndex,
      question: prompts[promptIndex]!,
      word_index: wordIndex,
      word: words[wordIndex]!,
      number,
      color: `#${bytesToHexLower(colorBytes.subarray(0, 3))}`,
      direction: DIRECTIONS[directionIndex],
    },
    canvas: {
      stream_id: 'canvas',
      generator: CANVAS_GENERATORS[canvasIndex],
      seed: bytesToHexLower(canvasBytes),
      width: 640,
      height: 400,
    },
    symphony: {
      stream_id: 'symphony',
      scale: 'd-dorian',
      tempo_bpm: 54 + uniformIndex(symphonyBytes.subarray(16), 31),
      midi_notes: notes,
      beat_durations: durations,
    },
  } as DailyOutputs;
}

function normalizeSource(input: DailyRecordSourceInput, bounds: LocalDayBounds): DailySource {
  if (input.kind === 'nist') {
    const value = input.value;
    const pulseEpoch = Date.parse(value.pulse.timeStamp);
    if (pulseEpoch < bounds.startEpochMs || pulseEpoch >= bounds.endEpochMs) {
      throw new RangeError('NIST pulse is outside the requested local day');
    }
    if (value.requestedEpochMs !== bounds.startEpochMs) {
      throw new RangeError('NIST request epoch does not match the requested local day');
    }
    const expectedRequestUrl = `https://beacon.nist.gov/beacon/2.0/pulse/time/next/${bounds.startEpochMs}`;
    if (value.requestUrl !== expectedRequestUrl) throw new TypeError('NIST request URL does not match the requested local day');
    const failedFact = [
      value.verification.schema,
      value.verification.output_hash,
      value.verification.certificate_digest,
      value.verification.signature,
    ].find((fact) => fact.status !== 'verified');
    if (failedFact) throw new TypeError(`NIST source was not strictly verified: ${failedFact.code}`);
    return {
      kind: 'nist',
      root_value: value.pulse.outputValue,
      public: true,
      day_start: parseRfc3339Timestamp(bounds.startIso),
      day_end: parseRfc3339Timestamp(bounds.endIso),
      nist: {
        request_url: value.requestUrl,
        requested_at: parseRfc3339Timestamp(value.requestedAt),
        requested_epoch_ms: value.requestedEpochMs,
        verifier_profile: NIST_VERIFIER_PROFILE,
        pulse: value.pulse,
        certificate_pem: value.certificatePem,
      },
    };
  }
  const generatedAt = parseRfc3339Timestamp(input.generatedAt ?? new Date().toISOString());
  const root = input.rootValue ? Uint8Array.from(input.rootValue) : crypto.getRandomValues(new Uint8Array(64));
  if (root.byteLength !== 64) throw new RangeError('local Today root must contain exactly 64 bytes');
  return {
    kind: 'local',
    root_value: bytesToHexLower(root),
    public: true,
    day_start: parseRfc3339Timestamp(bounds.startIso),
    day_end: parseRfc3339Timestamp(bounds.endIso),
    local: { generated_at: generatedAt, generator: 'webcrypto.getrandomvalues' },
  };
}

function localVerification(): DailyVerification {
  return {
    schema: fact('verified', 'schema-valid', 'DailyRecord matches the versioned schema.'),
    output_hash: fact('unsupported', 'local-source', 'Local fallback has no NIST pulse output hash.'),
    certificate_digest: fact('unsupported', 'local-source', 'Local fallback has no NIST certificate.'),
    signature: fact('unsupported', 'local-source', 'Local fallback has no NIST signature.'),
    live_refetch: fact('unsupported', 'local-source', 'Local fallback has no live NIST reference.'),
    adjacent_links: fact('unsupported', 'local-source', 'Local fallback has no NIST chain links.'),
  };
}

function fact(status: VerificationFact['status'], code: string, detail: string): VerificationFact {
  return { status, code, detail };
}

function requireStream(streams: ReadonlyMap<StreamId, Uint8Array>, id: StreamId): Uint8Array {
  const value = streams.get(id);
  if (!value) throw new Error(`missing Today stream: ${id}`);
  return value;
}

function uniformIndex(bytes: Uint8Array, size: number): number {
  if (!Number.isSafeInteger(size) || size < 1 || size > 0xffff_ffff) throw new RangeError('selection size is unsupported');
  const maximum = 0x1_0000_0000;
  const limit = Math.floor(maximum / size) * size;
  for (let offset = 0; offset + 4 <= bytes.byteLength; offset += 4) {
    const value = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, false);
    if (value < limit) return value % size;
  }
  throw new Error('Today stream exhausted during unbiased selection');
}

function formatValidationErrors(errors: unknown): string {
  if (!Array.isArray(errors)) return 'unknown schema error';
  return errors.slice(0, 4).map((error) => {
    const item = error as { instancePath?: string; message?: string };
    return `${item.instancePath || '/'} ${item.message || 'is invalid'}`;
  }).join('; ');
}
