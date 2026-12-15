import { isCountryCode, resolveLocation } from './locations';
import type { CountryCode, DeviceType, MatchMode, Provider } from '../types';

export const MAX_KEYWORDS = 50;
export const MAX_KEYWORD_LENGTH = 200;
export const MAX_DEPTH = 100;
export const isProvider = (value: unknown): value is Provider => value === 'serper' || value === 'serpapi';

export function normalizeKeywords(lines: string[]) {
  const seen = new Set<string>();
  return lines.map((line) => line.trim().replace(/\s+/g, ' ')).filter((keyword) => {
    const key = keyword.toLowerCase();
    if (!keyword || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function parseTarget(input: string): URL {
  const value = input.trim();
  if (!value || value.length > 2048 || /[\s<>\\]/u.test(value)) throw new Error('Enter a valid website URL.');
  const parsed = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password ||
      !parsed.hostname.includes('.') || !/^[a-z\d.-]+$/i.test(parsed.hostname)) {
    throw new Error('Enter a valid HTTP or HTTPS website URL.');
  }
  parsed.hash = '';
  return parsed;
}

function host(url: URL) {
  return url.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
}

export function matchesTarget(link: string, target: URL, mode: MatchMode): boolean {
  try {
    const result = parseTarget(link);
    if (mode === 'domain') return host(result) === host(target) || host(result).endsWith(`.${host(target)}`);
    const comparison = (url: URL) => {
      const params = new URLSearchParams(url.search);
      params.sort();
      const path = url.pathname.replace(/%[\da-f]{2}/gi, (escape) => {
        const char = String.fromCharCode(Number.parseInt(escape.slice(1), 16));
        return /^[\w.~-]$/.test(char) ? char : escape.toUpperCase();
      });
      return [host(url), url.port, path.replace(/\/+$/, '') || '/', params.toString()];
    };
    return JSON.stringify(comparison(result)) === JSON.stringify(comparison(target));
  } catch {
    return false;
  }
}

export interface RankRequest {
  target: URL;
  keywords: string[];
  provider: Provider;
  fallback: boolean;
  country: CountryCode;
  location: string;
  device: DeviceType;
  match: MatchMode;
  depth: number;
  requestId: string;
}

export function parseRankRequest(value: unknown): RankRequest {
  if (!value || typeof value !== 'object') throw new Error('Send a ranking request.');
  const input = value as Record<string, unknown>;
  if (typeof input.url !== 'string' || typeof input.keywords !== 'string' || input.keywords.length > 24000) {
    throw new Error('Enter a website and a valid keyword list.');
  }
  const target = parseTarget(input.url);
  const keywords = normalizeKeywords(input.keywords.split(/\r?\n/));
  if (!keywords.length || keywords.length > MAX_KEYWORDS ||
      keywords.some((keyword) => keyword.length > MAX_KEYWORD_LENGTH)) {
    throw new Error(`Enter 1–${MAX_KEYWORDS} unique keywords, each up to ${MAX_KEYWORD_LENGTH} characters.`);
  }
  const {provider, device, match, depth, fallback, requestId} = input;
  const country = input.country === 'gb' ? 'uk' : input.country;
  if (!isProvider(provider) || typeof fallback !== 'boolean' || !isCountryCode(country) ||
      (device !== 'desktop' && device !== 'mobile') || (match !== 'domain' && match !== 'exact') ||
      (depth !== 10 && depth !== 30 && depth !== 50 && depth !== 100) ||
      typeof requestId !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(requestId)) {
    throw new Error('Select a valid provider, country, device, match type and search depth.');
  }
  let location: string;
  if ('region' in input || 'city' in input) {
    location = resolveLocation(country, input.region ?? '', input.city ?? '');
  } else {
    const legacy = input.location ?? '';
    if (typeof legacy !== 'string' || legacy.length > 160 || /[\u0000-\u001f\u007f]/.test(legacy)) {
      throw new Error('Enter a location up to 160 characters.');
    }
    location = legacy.trim();
  }
  if (device === 'mobile' && (provider === 'serper' || fallback)) {
    throw new Error('Mobile searches require SerpApi with fallback turned off.');
  }
  return {target, keywords, provider, fallback, country, location,
    device, match, depth, requestId};
}
