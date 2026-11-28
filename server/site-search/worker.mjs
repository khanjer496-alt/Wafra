import { AGENT_SEARCH_PATH } from '../../src/marketing/agent-search.mjs';

const queryLimit = 512;
const queryBodyLimit = 4096;

const markdown = (text, status = 200, headers = {}) => new Response(text, {
  status,
  headers: {
    'Content-Type': 'text/markdown; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
    ...headers,
  },
});

async function readQueryBody(request) {
  const mediaType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (mediaType !== 'text/plain' && mediaType !== 'application/json') {
    return { error: markdown('Use a plain-text query or a JSON object with a `q` field.', 415) };
  }
  if (!request.body) return { query: '' };

  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > queryBodyLimit) {
      await reader.cancel();
      return { error: markdown('The search request is too large.', 413) };
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  return { query: mediaType === 'application/json' ? JSON.parse(text)?.q : text };
}

function sourceUrl(key, siteOrigin) {
  if (typeof key !== 'string') return null;
  try {
    const url = new URL(key);
    if (url.protocol === 'https:' && url.origin === siteOrigin && !url.username && !url.password && !url.search && !url.hash) return url.href;
  } catch {
    // The crawler returns URLs. An uploaded filename has no public source.
  }
  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== AGENT_SEARCH_PATH) return markdown('Not found.', 404);
    if (request.method !== 'GET' && request.method !== 'QUERY') {
      return markdown('Use GET or QUERY to search.', 405, { Allow: 'GET, QUERY' });
    }

    let input;
    try {
      input = request.method === 'GET' ? { query: url.searchParams.get('q') } : await readQueryBody(request);
    } catch {
      return markdown('The search request could not be read.', 400);
    }
    if (input.error) return input.error;
    const query = typeof input.query === 'string' ? input.query.trim() : '';
    if (!query || query.length > queryLimit) {
      return markdown(`Send a search query of 1–${queryLimit} characters.`, 400);
    }

    try {
      const { success } = await env.SEARCH_LIMIT.limit({
        key: request.headers.get('CF-Connecting-IP') || 'unknown',
      });
      if (!success) return markdown('Too many searches. Try again in a minute.', 429, { 'Retry-After': '60' });

      const { chunks } = await env.WAFRA_AI_SEARCH.search({
        messages: [{ role: 'user', content: query }],
        ai_search_options: { retrieval: { max_num_results: 6, retrieval_type: 'hybrid' } },
      });
      const results = [];
      for (const chunk of chunks) {
        const source = sourceUrl(chunk.item?.key, env.WAFRA_SITE_ORIGIN);
        if (source && typeof chunk.text === 'string' && chunk.text.trim()) {
          results.push(`## ${source}\n\n${chunk.text.trim()}`);
        }
      }
      return markdown(`# Search results from Wafra\n\n${results.join('\n\n') || 'No matching pages.'}\n`);
    } catch {
      return markdown('Wafra search is temporarily unavailable.', 503, { 'Retry-After': '60' });
    }
  },
};
