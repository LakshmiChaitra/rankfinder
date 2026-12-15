'use client';

import { useState } from 'react';
import { compareRankings, summarize, type HistoryRank } from '@/lib/rank-analytics';

interface ScanWithRankings {
  id: string;
  scan_date: string;
  rankings: HistoryRank[];
}

export default function RankingChanges({latestScanRankings, latestScanDate, previousScans}: {
  latestScanRankings: HistoryRank[];
  latestScanDate: string;
  previousScans: ScanWithRankings[];
}) {
  const [selected, setSelected] = useState(previousScans[0]?.id ?? '');
  const previous = previousScans.find((scan) => scan.id === selected);
  const changes = compareRankings(latestScanRankings, previous?.rankings ?? []);
  const series = [{id: 'current', scan_date: latestScanDate, rankings: latestScanRankings}, ...previousScans];
  return <section className="mb-8 space-y-4 overflow-hidden rounded-xl border p-5">
    <h2 className="text-xl font-semibold">Ranking Trends</h2>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr><th>Search date</th><th>Average rank</th><th>Ranked</th><th>Unranked</th><th>Incomplete</th></tr></thead>
      <tbody>{series.map((scan) => {
        const summary = summarize(scan.rankings);
        return <tr key={scan.id} className="border-t">
          <td className="py-2">{new Date(scan.scan_date).toLocaleString()}</td>
          <td>{summary.average?.toFixed(1) ?? '—'}</td><td>{summary.ranked}</td>
          <td>{summary.unranked}</td><td>{summary.incomplete}</td>
        </tr>;
      })}</tbody>
    </table></div>
    {previous && <>
      <label htmlFor="compare-scan" className="font-medium">Compare against an earlier scan</label>
      <select id="compare-scan" className="block max-w-full rounded-lg border p-2" value={selected}
        onChange={(event) => setSelected(event.target.value)}>
        {previousScans.map((scan) => <option key={scan.id} value={scan.id}>
          {new Date(scan.scan_date).toLocaleString()}</option>)}
      </select>
      <p>{changes.filter((item) => item.change > 0).length} improved · {changes.filter((item) => item.change < 0).length} declined</p>
      {changes.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr><th>Keyword</th><th>Previous rank</th><th>Current rank</th><th>Change</th></tr></thead>
        <tbody>{changes.map((item) => <tr key={item.keyword} className="border-t">
          <td className="py-2">{item.keyword}</td><td>{item.oldRank}</td><td>{item.newRank}</td>
          <td>{item.change > 0 ? '+' : ''}{item.change}</td>
        </tr>)}</tbody>
      </table></div> : <p className="text-slate-600">No comparable ranked keywords for these scans.</p>}
    </>}
  </section>;
}
