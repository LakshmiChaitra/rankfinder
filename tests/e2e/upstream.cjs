// Loaded only by the local end-to-end harness. It never runs with the normal npm start command.
const original = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  const serpapi = url.hostname === 'serpapi.com';
  const serper = url.hostname === 'google.serper.dev';
  if (!serpapi && !serper) return original(input, options);
  const payload = serper ? JSON.parse(options?.body || '{}') : {};
  const keyword = serpapi ? url.searchParams.get('q') : payload.q;
  const key = serpapi ? url.searchParams.get('api_key') : new Headers(options?.headers).get('x-api-key');
  if (!key?.startsWith('fixture-valid-')) return Response.json({error:'Invalid API key'}, {status:401});
  if (keyword === 'failed query') return Response.json({error:'Upstream unavailable'}, {status:500});
  if (serpapi && keyword === 'coat rack' &&
      (url.searchParams.get('gl') !== 'us' || url.searchParams.get('location') !== 'Miami,Florida,United States')) {
    return Response.json({error:'Invalid location'}, {status:400});
  }
  const secondPage = serpapi ? url.searchParams.get('start') === '10' : payload.page === 2;
  const entries = Array.from({length:10}, (_, index) => ({link:`https://other.example/page-${index}`}));
  if (secondPage) return Response.json({[serpapi ? 'organic_results' : 'organic']:[{link:'https://shop.example.com/coat'}]});
  if (keyword === 'coat rack') return Response.json({[serpapi ? 'organic_results' : 'organic']: entries,
    ...(serpapi && {serpapi_pagination:{next:'https://serpapi.com/search.json?start=10'}})});
  return Response.json({[serpapi ? 'organic_results' : 'organic']:[{link:'https://elsewhere.example/'}]});
};
