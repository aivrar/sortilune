/**
 * HTTP wrapper. Uses the Tauri http plugin when available (CORS-bypassed,
 * native fetch via Rust), otherwise falls back to window.fetch for dev/web.
 * Public API: fetchText(url, opts), fetchJSON(url, opts), fetchBytes(url, opts).
 */

let _tauriFetch = null;
let _initTried = false;

async function getFetch() {
  if (_initTried) return _tauriFetch || window.fetch.bind(window);
  _initTried = true;
  try {
    if (window.__TAURI_INTERNALS__) {
      const mod = await import('@tauri-apps/plugin-http');
      _tauriFetch = mod.fetch;
    }
  } catch {
    _tauriFetch = null;
  }
  return _tauriFetch || window.fetch.bind(window);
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
  const res = await f(url, makeOptions(opts));
  if (!res.ok) throw httpError(res, url);
  return await res.text();
}

export async function fetchJSON(url, opts = {}) {
  const text = await fetchText(url, opts);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`Bad JSON from ${url}: ${e.message}`);
  }
}

export async function fetchBytes(url, opts = {}) {
  const f = await getFetch();
  const res = await f(url, makeOptions(opts));
  if (!res.ok) throw httpError(res, url);
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

function httpError(res, url) {
  const e = new Error(`HTTP ${res.status} ${res.statusText} from ${url}`);
  e.status = res.status;
  e.url = url;
  return e;
}

/** Race a promise against a timeout. Throws on timeout. */
export function withTimeout(promise, ms, label = 'operation') {
  let to;
  const t = new Promise((_, rej) => {
    to = setTimeout(() => rej(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, t]).finally(() => clearTimeout(to));
}
