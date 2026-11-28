export const onRequest = async ({ env, request }) => {
  if (env.SITE_SEARCH) {
    try {
      return await env.SITE_SEARCH.fetch(request);
    } catch {
      // Keep an unavailable binding from turning this route into a Pages error.
    }
  }
  return new Response('Wafra search is temporarily unavailable.', {
    status: 503,
    headers: { 'Cache-Control': 'no-store', 'Retry-After': '60', 'X-Robots-Tag': 'noindex' },
  });
};
