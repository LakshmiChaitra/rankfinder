import type { Provider, RankStatus } from '../types';

export interface HistoryRank {
  keyword: string;
  rank: number | null;
  request_status: RankStatus | null;
  search_provider: Provider | null;
}

export function summarize(rows: HistoryRank[]) {
  const ranked = rows.filter((row) => row.request_status === 'found' && typeof row.rank === 'number' &&
    Number.isInteger(row.rank) && row.rank > 0).map((row) => row.rank as number);
  const unranked = rows.filter((row) => row.request_status === 'not_found').length;
  return {ranked: ranked.length, top10: ranked.filter((rank) => rank <= 10).length,
    top20: ranked.filter((rank) => rank <= 20).length,
    average: ranked.length ? ranked.reduce((sum, rank) => sum + rank, 0) / ranked.length : null,
    unranked, incomplete: rows.length - ranked.length - unranked};
}

export function compareRankings(current: HistoryRank[], previous: HistoryRank[]) {
  const key = (row: HistoryRank) => JSON.stringify([row.keyword.toLowerCase(), row.search_provider]);
  const earlier = new Map(previous.map((row) => [key(row), row]));
  return current.flatMap((row) => {
    const old = earlier.get(key(row));
    if (old?.request_status !== 'found' || row.request_status !== 'found' || !old.rank || !row.rank) return [];
    return [{keyword: row.keyword, oldRank: old.rank, newRank: row.rank, change: old.rank - row.rank}];
  });
}
