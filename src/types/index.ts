export type { CountryCode } from '../lib/locations';
export type DeviceType = 'desktop' | 'mobile';
export type Provider = 'serper' | 'serpapi';
export type MatchMode = 'domain' | 'exact';
export type FailureCode = 'invalid_key' | 'credits_exhausted' | 'rate_limited' | 'timeout' |
  'provider_error' | 'invalid_location' | 'unsupported' | 'cancelled' | 'no_key';
export type RankStatus = 'found' | 'not_found' | 'partial' | FailureCode;

export interface RankResult {
  keyword: string;
  rank: number | null;
  page: number | null;
  positionOnPage: number | null;
  rankingUrl: string | null;
  device: DeviceType;
  provider: Provider;
  resultsChecked: number;
  status: RankStatus;
  reason?: FailureCode;
}

export const RANK_LABELS: Record<RankStatus, string> = {
  found: 'Found', not_found: 'Not found', partial: 'Partial results', invalid_key: 'Invalid API key',
  credits_exhausted: 'API credits exhausted', rate_limited: 'Rate limit exceeded', timeout: 'Request timed out',
  provider_error: 'Provider request failed', invalid_location: 'Location is not supported by this provider', unsupported: 'Unsupported search option',
  cancelled: 'Cancelled', no_key: 'API key required',
};
