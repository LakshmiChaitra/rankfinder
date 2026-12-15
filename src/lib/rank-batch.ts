import { abortableWait, rankKeyword, SearchError } from './serp';
import type { RankRequest } from './rank-input';
import type { FailureCode, Provider, RankResult } from '../types';

const FALLBACK_ERRORS = new Set<FailureCode>(['invalid_key', 'credits_exhausted', 'rate_limited', 'provider_error', 'timeout']);
const STOP_PROVIDER = new Set<FailureCode>(['invalid_key', 'credits_exhausted', 'rate_limited', 'invalid_location']);

export async function runBatch(request: RankRequest, keys: Partial<Record<Provider, string>>, signal: AbortSignal,
  notify: (result: RankResult, index: number) => void, upstream = fetch) {
  const results: RankResult[] = new Array(request.keywords.length);
  const blocked: Partial<Record<Provider, FailureCode>> = {};
  const nextRequestAt: Partial<Record<Provider, number>> = {};
  const alternate = request.provider === 'serpapi' ? 'serper' : 'serpapi';
  let next = 0;

  const check = async (keyword: string, provider: Provider): Promise<RankResult> => {
    const key = keys[provider];
    const reason = signal.aborted ? 'cancelled' : blocked[provider] || (!key ? 'no_key' : undefined);
    if (reason || !key) {
      return {keyword, provider, device: request.device, rank: null, page: null, positionOnPage: null,
        rankingUrl: null, resultsChecked: 0, status: reason ?? 'no_key'};
    }
    const pacedFetch: typeof fetch = async (url, init) => {
      const now = Date.now();
      const at = Math.max(now, nextRequestAt[provider] ?? 0);
      nextRequestAt[provider] = at + 450;
      if (at > now) await abortableWait(at - now, init?.signal ?? signal);
      init?.signal?.throwIfAborted();
      const rejection = blocked[provider];
      if (rejection) throw new SearchError(rejection);
      return upstream(url, init);
    };
    const result = await rankKeyword(keyword, request, provider, key, signal, pacedFetch);
    if (result.reason && STOP_PROVIDER.has(result.reason)) blocked[provider] = result.reason;
    return result;
  };

  async function worker() {
    while (next < request.keywords.length) {
      const index = next++;
      const keyword = request.keywords[index];
      let result = await check(keyword, request.provider);
      const failure = result.reason ?? result.status as FailureCode;
      if (request.fallback && result.resultsChecked === 0 && FALLBACK_ERRORS.has(failure) && !signal.aborted) {
        result = await check(keyword, alternate);
      }
      results[index] = result;
      notify(result, index);
    }
  }

  await Promise.all(Array.from({length: Math.min(request.keywords.length, 2)}, () => worker()));
  return results;
}
