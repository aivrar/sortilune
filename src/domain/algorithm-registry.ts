export interface VersionedAlgorithm<TInput, TOutput> {
  id: string;
  version: number;
  replay(input: TInput): Promise<TOutput> | TOutput;
}

const IDENTIFIER = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;

export class AlgorithmRegistry {
  readonly #algorithms = new Map<string, VersionedAlgorithm<unknown, unknown>>();

  register<TInput, TOutput>(algorithm: VersionedAlgorithm<TInput, TOutput>): this {
    if (!IDENTIFIER.test(algorithm.id) || algorithm.id.length > 96) {
      throw new TypeError('algorithm ID must be a bounded lowercase identifier');
    }
    if (!Number.isSafeInteger(algorithm.version) || algorithm.version < 1 || algorithm.version > 2_147_483_647) {
      throw new RangeError('algorithm version must be a positive 32-bit integer');
    }
    if (typeof algorithm.replay !== 'function') throw new TypeError('algorithm replay must be a function');
    const key = registryKey(algorithm.id, algorithm.version);
    if (this.#algorithms.has(key)) throw new Error(`algorithm already registered: ${key}`);
    this.#algorithms.set(key, Object.freeze({ ...algorithm }) as VersionedAlgorithm<unknown, unknown>);
    return this;
  }

  has(id: string, version: number): boolean {
    return this.#algorithms.has(registryKey(id, version));
  }

  get<TInput, TOutput>(id: string, version: number): VersionedAlgorithm<TInput, TOutput> {
    const algorithm = this.#algorithms.get(registryKey(id, version));
    if (!algorithm) throw new UnsupportedAlgorithmError(id, version);
    return algorithm as VersionedAlgorithm<TInput, TOutput>;
  }

  replay<TInput, TOutput>(id: string, version: number, input: TInput): Promise<TOutput> {
    return Promise.resolve().then(() => this.get<TInput, TOutput>(id, version).replay(input));
  }

  list(): ReadonlyArray<{ id: string; version: number }> {
    return [...this.#algorithms.values()]
      .map(({ id, version }) => ({ id, version }))
      .sort((left, right) => left.id.localeCompare(right.id) || left.version - right.version);
  }
}

export class UnsupportedAlgorithmError extends Error {
  readonly algorithmId: string;
  readonly version: number;

  constructor(id: string, version: number) {
    super(`unsupported algorithm: ${id}/v${version}`);
    this.name = 'UnsupportedAlgorithmError';
    this.algorithmId = id;
    this.version = version;
  }
}

function registryKey(id: string, version: number): string {
  return `${id}\0${version}`;
}
