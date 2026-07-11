/**
 * HTTP wrapper. Uses the Tauri http plugin when available (CORS-bypassed,
 * native fetch via Rust), otherwise falls back to window.fetch for dev/web.
 * Public API: fetchText(url, opts), fetchJSON(url, opts), fetchBytes(url, opts).
 */

let _tauriFetch = null;
let _initPromise = null;

async function getFetch() {
  if (!_initPromise) {
    _initPromise = (async () => {
      try {
        if (window.__TAURI_INTERNALS__) {
          const mod = await import('@tauri-apps/plugin-http');
          _tauriFetch = mod.fetch;
        }
      } catch {
        _tauriFetch = null;
      }
      return _tauriFetch || window.fetch.bind(window);
    })();
  }
  try {
    return await _initPromise;
  } catch {
    // The initializer is deliberately non-throwing, but retain a safe web
    // fallback if a future edit changes that contract.
    _initPromise = null;
    return window.fetch.bind(window);
  }
}

const DEFAULT_HEADERS = {
  'User-Agent': 'Sortilune/1.0',
  Accept: 'application/json, text/plain;q=0.9, */*;q=0.5',
};

function makeOptions(opts = {}) {
  return {
    method: opts.method || 'GET',
    headers: { ...DEFAULT_HEADERS, ...(opts.headers || {}) },
    body: opts.body,
    signal: opts.signal,
  };
}

export async function fetchText(url, opts = {}) {
  const f = await getFetch();
  return timedFetch(opts, async (signal) => {
    const res = await f(url, makeOptions({ ...opts, signal }));
    if (!res.ok) throw httpError(res, url);
    return await res.text();
  });
}

export async function fetchJSON(url, opts = {}) {
  const text = await fetchText(url, opts);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`Bad JSON from ${url}: ${e.message}`, { cause: e });
  }
}

export async function fetchBytes(url, opts = {}) {
  const f = await getFetch();
  return timedFetch(opts, async (signal) => {
    const res = await f(url, makeOptions({ ...opts, signal }));
    if (!res.ok) throw httpError(res, url);
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  });
}

async function timedFetch(opts, operation) {
  const controller = new AbortController();
  const timeoutMs = opts.timeoutMs ?? 10_000;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new RangeError('HTTP timeoutMs must be between 1 and 120000 milliseconds');
  }
  const abortFromParent = () => controller.abort(opts.signal?.reason);
  if (opts.signal?.aborted) abortFromParent();
  else opts.signal?.addEventListener('abort', abortFromParent, { once: true });
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`HTTP request timed out after ${timeoutMs}ms`);
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });
  const running = Promise.resolve().then(() => operation(controller.signal));
  try {
    return await Promise.race([running, timeout]);
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', abortFromParent);
  }
}

function httpError(res, url) {
  const e = new Error(`HTTP ${res.status} ${res.statusText} from ${url}`);
  e.status = res.status;
  e.url = url;
  return e;
}

/** Race a promise against a timeout. Throws on timeout. */
export function withTimeout(promise, ms, label = 'operation') {
  if (!Number.isFinite(ms) || ms < 1 || ms > 120_000) {
    return Promise.reject(new RangeError('timeout must be between 1 and 120000 milliseconds'));
  }
  const operation = promise;
  const controller = new AbortController();
  const running = typeof operation === 'function' ? operation(controller.signal) : operation;
  let to;
  const t = new Promise((_, rej) => {
    to = setTimeout(() => {
      controller.abort();
      rej(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
  });
  return Promise.race([running, t]).finally(() => clearTimeout(to));
}
