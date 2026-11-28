export const AGENT_SEARCH_PATH = '/.well-known/search';

export const agentSearchMetadata = (siteOrigin) => [
  '<meta name="agent:instructions" content="Search Wafra’s public website with a question or keywords. Results are Markdown excerpts with links to their source pages.">',
  `<meta name="agent:endpoint" content="${siteOrigin}${AGENT_SEARCH_PATH}?q={query}">`,
  '<meta name="agent:method" content="GET">',
  '<meta name="agent:documentation" content="https://developers.cloudflare.com/ai-search/how-to/search-for-agents/">',
].join('');
