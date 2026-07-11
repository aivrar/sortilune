import assert from 'node:assert/strict';
import test from 'node:test';

test('HTTP wrapper aborts the underlying operation when its timeout expires', async () => {
  globalThis.window = {
    fetch: (_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
    }),
  };
  const { fetchText } = await import(`../src/lib/http.js?timeout=${Date.now()}`);
  await assert.rejects(fetchText('https://example.invalid', { timeoutMs: 10 }), /timed out/);
});

test('HTTP wrapper times out even when the transport ignores AbortSignal', async () => {
  globalThis.window = {
    fetch: () => new Promise(() => {}),
  };
  const { fetchText } = await import(`../src/lib/http.js?noncooperative=${Date.now()}`);
  await assert.rejects(fetchText('https://example.invalid', { timeoutMs: 10 }), /timed out/);
});

test('HTTP wrapper rejects invalid timeout configuration before fetching', async () => {
  let called = false;
  globalThis.window = { fetch: async () => { called = true; return new Response('ok'); } };
  const { fetchText, withTimeout } = await import(`../src/lib/http.js?bounds=${Date.now()}`);
  await assert.rejects(fetchText('https://example.invalid', { timeoutMs: Infinity }), /timeoutMs/);
  await assert.rejects(withTimeout(Promise.resolve('ok'), 0), /timeout/);
  assert.equal(called, false);
});
