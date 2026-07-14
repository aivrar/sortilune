import type { RouteReference } from '../domain/settings.js';
import type { AppContext } from '../domain/contracts.js';

export type RouteKind = 'chamber' | 'workspace' | 'system';

export interface RouteModule {
  id: string;
  mount(root: HTMLElement, context: AppContext, route?: RouteReference): void | Promise<void>;
  unmount?(): void | Promise<void>;
}

export interface RouteDefinition {
  id: string;
  kind: RouteKind;
  parent?: string;
  load(): Promise<RouteModule>;
}

const DESTINATION_PATTERN = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;

export class RouteRegistry {
  readonly #routes = new Map<string, RouteDefinition>();

  register(definition: RouteDefinition): this {
    if (!DESTINATION_PATTERN.test(definition.id)) throw new TypeError(`invalid route destination: ${definition.id}`);
    if (this.#routes.has(definition.id)) throw new Error(`duplicate route destination: ${definition.id}`);
    if (definition.parent === definition.id) throw new Error('a route cannot parent itself');
    if (definition.parent && !this.#routes.has(definition.parent)) {
      throw new Error(`route parent must be registered first: ${definition.parent}`);
    }
    this.#routes.set(definition.id, Object.freeze({ ...definition }));
    return this;
  }

  has(destination: string): boolean {
    return this.#routes.has(destination);
  }

  get(destination: string): RouteDefinition {
    const route = this.#routes.get(destination);
    if (!route) throw new Error(`Unknown destination: ${destination}`);
    return route;
  }

  resolve(destination: string | RouteReference, params: Record<string, string> = {}): RouteReference {
    const reference = typeof destination === 'string' ? { destination, params } : destination;
    this.get(reference.destination);
    const normalized: Record<string, string> = {};
    const entries = Object.entries(reference.params ?? {});
    if (entries.length > 16) throw new TypeError('route accepts at most 16 parameters');
    for (const [key, value] of entries) {
      if (key.length > 64 || typeof value !== 'string' || value.length > 256) {
        throw new TypeError(`invalid route parameter: ${key}`);
      }
      normalized[key] = value;
    }
    return { destination: reference.destination, params: normalized };
  }

  lineage(destination: string): RouteDefinition[] {
    const lineage: RouteDefinition[] = [];
    let current: RouteDefinition | undefined = this.get(destination);
    while (current) {
      lineage.unshift(current);
      current = current.parent ? this.get(current.parent) : undefined;
    }
    return lineage;
  }

  list(): RouteDefinition[] {
    return [...this.#routes.values()];
  }
}
