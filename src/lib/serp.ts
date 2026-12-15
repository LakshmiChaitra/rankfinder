import { matchesTarget, parseTarget } from './rank-input';
import { providerCountryCode } from './locations';
import type { RankRequest } from './rank-input';
import type { FailureCode, Provider, RankResult } from '../types';

const PAGE_SIZE = 10;
const MAX_PAGES = 12;
const SERPAPI = 'https://serpapi.com/search.json';
const SERPER = 'https://google.serper.dev/search';
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

type Search = Pick<RankRequest, 'country' | 'location' | 'device'>;
type Payload = Record<string, unknown>;
type Fetch = typeof fetch;
type Wait = (ms: number, signal: AbortSignal) => Promise<void>;

export class SearchError extends Error {
  constructor(public readonly code: FailureCode) {
    super(code);
  }
}

export const abortableWait: Wait = (ms, signal) => new Promise((resolve, reject) => {
  signal.throwIfAborted();
  function abort() {
    clearTimeout(timer);
    reject(signal.reason);
  }
  const timer = setTimeout(() => {
    signal.removeEventListener('abort', abort);
    resolve();
  }, ms);
  signal.addEventListener('abort', abort, {once: true});
});

function errorCode(status: number, body: Payload): FailureCode {
  const message = String(body.error ?? body.message ?? '').toLowerCase();
  if (/run out of searches|credits? (?:are )?exhausted|not enough credits|(?:no|zero) credits|insufficient (?:credits|balance)|out of credits|credits?.*(?:left|remaining).*0/.test(message) || status === 402) {
    return 'credits_exhausted';
  }
  if (/invalid.+key|key.+invalid|api key.+(?:expired|not found)|unauthorized|missing api key/.test(message) ||
      status === 401 || status === 403) return 'invalid_key';
  if (status === 429 || /rate limit|too many requests|throughput/.test(message)) return 'rate_limited';
  if (/(?:invalid|unsupported|unknown) (?:search )?location|location.*(?:not supported|not found|not valid)/.test(message)) {
    return 'invalid_location';
  }
  return 'provider_error';
}

async function providerRequest(
  url: string | URL, init: RequestInit, signal: AbortSignal, fetcher: Fetch, wait: Wait, attempts: number
): Promise<Payload> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    signal.throwIfAborted();
    const timeout = AbortSignal.timeout(8000);
    let response: Response;
    try {
      response = await fetcher(url, {...init, cache: 'no-store', redirect: 'error',
        signal: AbortSignal.any([signal, timeout])});
    } catch (error) {
      if (signal.aborted) throw new SearchError('cancelled');
      if (error instanceof SearchError) throw error;
      // A transport failure can follow a billable upstream request. Do not resend it blindly.
      throw new SearchError(timeout.aborted ? 'timeout' : 'provider_error');
    }
    const body = await response.json().catch(() => null) as Payload | null;
    if (timeout.aborted && !signal.aborted) throw new SearchError('timeout');
    if (signal.aborted) throw new SearchError('cancelled');
    const code = errorCode(response.status, body ?? {});
    if (response.ok && body && typeof body === 'object' && !Array.isArray(body) &&
        !body.error && code === 'provider_error') return body;
    if (attempt + 1 >= attempts || !RETRYABLE.has(response.status) || code === 'credits_exhausted' || code === 'invalid_key' || code === 'invalid_location') {
      throw new SearchError(code);
    }
    const header = response.headers.get('retry-after');
    const retryMs = header ? (/^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()) : 0;
    if (retryMs > 3000) throw new SearchError(code);
    await wait(Math.max(750 * 2 ** attempt, retryMs || 0), signal);
  }
  throw new SearchError('provider_error');
}

function organicLinks(value: unknown) {
  if (!Array.isArray(value)) throw new SearchError('provider_error');
  const links: string[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') throw new SearchError('provider_error');
    if (row.sponsored === true || ['ad', 'ads', 'shopping', 'sponsored', 'paid'].includes(row.type)) continue;
    if (typeof row.link !== 'string' || !/^https?:\/\//i.test(row.link)) throw new SearchError('provider_error');
    try {
      parseTarget(row.link);
    } catch {
      throw new SearchError('provider_error');
    }
    links.push(row.link);
  }
  return links;
}

function nextSerpApiOffset(data: Payload, offset: number) {
  const pagination = data.serpapi_pagination as {next?: unknown; next_link?: unknown} | undefined;
  const next = pagination?.next ?? pagination?.next_link;
  if (next === undefined) return null;
  if (typeof next !== 'string') throw new SearchError('provider_error');
  try {
    const url = new URL(next);
    const start = url.searchParams.get('start');
    if (url.origin === 'https://serpapi.com' && ['/search', '/search.json'].includes(url.pathname) &&
        start !== null && /^\d+$/.test(start) && Number(start) > offset && Number(start) <= 1000) {
      return Number(start);
    }
  } catch { /* Malformed pagination data */ }
  throw new SearchError('provider_error');
}

export function serpApiLocation(location: string) {
  // SerpApi's catalog spells the emirate "Ras al Khaimah".
  return location.replace(/\s*,\s*/g, ',').replace(
    /(^|,)Ras Al Khaimah(?=,United Arab Emirates$)/i,
    '$1Ras al Khaimah',
  );
}

async function searchPage(provider: Provider, key: string, keyword: string, search: Search,
  cursor: number, signal: AbortSignal, fetcher: Fetch, wait: Wait, attempts = 2) {
  const country = providerCountryCode(search.country);
  if (provider === 'serper') {
    if (search.device !== 'desktop') throw new SearchError('unsupported');
    const body = await providerRequest(SERPER, {method: 'POST',
      headers: {'X-API-KEY': key, 'Content-Type': 'application/json'},
      body: JSON.stringify({q: keyword, gl: country, hl: 'en', num: PAGE_SIZE, page: cursor,
        ...(search.location ? {location: search.location} : {})}),
    }, signal, fetcher, wait, attempts);
    const links = organicLinks(body.organic ?? (body.searchParameters ? [] : undefined));
    return { links, next: links.length ? cursor + 1 : null };
  }

  const query = new URLSearchParams({engine: 'google', q: keyword, gl: country, hl: 'en',
    device: search.device, api_key: key});
  if (cursor) query.set('start', String(cursor));
  if (search.location) query.set('location', serpApiLocation(search.location));
  const body = await providerRequest(`${SERPAPI}?${query}`, {method: 'GET'}, signal, fetcher, wait, attempts);
  const status = (body.search_metadata as {status?: unknown} | undefined)?.status;
  if (status && status !== 'Success') throw new SearchError('provider_error');
  const empty = (body.search_information as {total_results?: unknown} | undefined)?.total_results === 0;
  const links = organicLinks(body.organic_results ?? (empty ? [] : undefined));
  return {links, next: () => nextSerpApiOffset(body, cursor)};
}

export const initialCursor = (provider: Provider) => provider === 'serper' ? 1 : 0;

export async function validateKey(provider: Provider, key: string, signal: AbortSignal, fetcher: Fetch = fetch) {
  // Key tests make one search, only when explicitly requested or when a new key is saved.
  await searchPage(provider, key, 'Google', {country: 'us', device: 'desktop', location: ''},
    initialCursor(provider), signal, fetcher, abortableWait, 1);
}

export async function rankKeyword(keyword: string, request: RankRequest, provider: Provider, key: string,
  signal: AbortSignal, fetcher: Fetch = fetch, wait: Wait = abortableWait): Promise<RankResult> {
  const result: RankResult = {keyword, rank: null, page: null, positionOnPage: null, rankingUrl: null,
    device: request.device, provider, resultsChecked: 0, status: 'not_found'};
  let cursor: number | null = initialCursor(provider);
  const seen = new Set<string>();
  try {
    for (let page = 1; page <= MAX_PAGES && cursor !== null; page++) {
      const data = await searchPage(provider, key, keyword, request, cursor, signal, fetcher, wait);
      const signature = JSON.stringify(data.links);
      if (seen.has(signature)) throw new SearchError('provider_error');
      seen.add(signature);

      for (const [index, link] of data.links.entries()) {
        result.resultsChecked++;
        if (matchesTarget(link, request.target, request.match)) {
          return {...result, rank: result.resultsChecked, page, positionOnPage: index + 1,
            rankingUrl: link, status: 'found'};
        }
        if (result.resultsChecked >= request.depth) return result;
      }
      cursor = typeof data.next === 'function' ? data.next() : data.next;
    }
    if (cursor !== null) throw new SearchError('provider_error');
    return result;
  } catch (error) {
    const reason = signal.aborted ? 'cancelled' : error instanceof SearchError ? error.code : 'provider_error';
    return {...result, status: result.resultsChecked ? 'partial' : reason, reason};
  }
}
