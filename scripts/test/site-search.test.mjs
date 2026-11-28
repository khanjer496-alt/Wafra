import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../../server/site-search/worker.mjs';

const origin = 'https://wafra-app-azg.pages.dev';
const endpoint = `${origin}/.well-known/search`;
const excerpt = 'Wafra can import supported bank alerts.';

test('GET and QUERY return indexed Wafra excerpts with public source URLs', async () => {
  const queries = [];
  const env = {
    WAFRA_SITE_ORIGIN: origin,
    SEARCH_LIMIT: { limit: async () => ({ success: true }) },
    WAFRA_AI_SEARCH: {
      search: async (options) => {
        queries.push(options.messages[0].content);
        return { chunks: [
          { text: excerpt, item: { key: `${origin}/` } },
          { text: 'Unrelated data', item: { key: 'https://another.example/' } },
          { text: 'No source URL', item: { key: 'uploaded-note.html' } },
          { text: 'Non-HTTPS source', item: { key: `blob:${origin}/invalid` } },
        ] };
      },
    },
  };
  for (const request of [
    new Request(`${endpoint}?q=bank+alerts`),
    new Request(endpoint, { method: 'QUERY', body: 'bank alerts' }),
    new Request(endpoint, { method: 'QUERY', body: '{"q":"bank alerts"}', headers: { 'Content-Type': 'application/json' } }),
  ]) {
    const response = await worker.fetch(request, env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');
    const body = await response.text();
    assert.ok(body.includes(`## ${origin}/\n\n${excerpt}`));
    assert.doesNotMatch(body, /Unrelated data|No source URL|Non-HTTPS source/);
  }
  assert.deepEqual(queries, ['bank alerts', 'bank alerts', 'bank alerts']);
});

test('invalid requests stop before Cloudflare search runs', async () => {
  const env = {};
  const cases = [
    [new Request(`${origin}/transactions?q=bank`), 404],
    [new Request(endpoint, { method: 'POST' }), 405],
    [new Request(endpoint), 400],
    [new Request(`${endpoint}?q=${'a'.repeat(513)}`), 400],
    [new Request(endpoint, { method: 'QUERY', body: '{', headers: { 'Content-Type': 'application/json' } }), 400],
    [new Request(endpoint, { method: 'QUERY', body: 'bank', headers: { 'Content-Type': 'text/html' } }), 415],
    [new Request(endpoint, { method: 'QUERY', body: Uint8Array.of(0xff), headers: { 'Content-Type': 'text/plain' } }), 400],
    [new Request(endpoint, { method: 'QUERY', body: 'a'.repeat(4097) }), 413],
  ];
  for (const [request, status] of cases) assert.equal((await worker.fetch(request, env)).status, status);
});

test('rate limits and Cloudflare errors return a retry response', async () => {
  const request = new Request(`${endpoint}?q=bank`);
  const limited = await worker.fetch(request, { SEARCH_LIMIT: { limit: async () => ({ success: false }) } });
  const unavailable = await worker.fetch(request, { SEARCH_LIMIT: { limit: async () => ({ success: true }) } });
  assert.equal(limited.status, 429);
  assert.equal(unavailable.status, 503);
  assert.equal(limited.headers.get('Retry-After'), '60');
  assert.equal(unavailable.headers.get('Retry-After'), '60');
});
