import { RANK_LABELS, type RankResult } from '@/types';

export default function RankTable({results}: {results: RankResult[]}) {
  const headings = ['Keyword', 'Status', 'Rank', 'Page', 'Device', 'Provider', 'Organic checked', 'Ranking URL'];
  return (
    <div className="mt-6 overflow-x-auto">
      <table className="min-w-full border border-slate-200 text-sm">
        <thead><tr className="bg-slate-50">{headings.map((heading) =>
          <th key={heading} scope="col" className="border px-3 py-2 text-left">{heading}</th>)}</tr></thead>
        <tbody>
          {results.map((result) => (
            <tr key={result.keyword}>
              <td className="border px-3 py-2">{result.keyword}</td>
              <td className="border px-3 py-2">{RANK_LABELS[result.status]}
                {result.status === 'partial' && result.reason && <span className="block text-xs text-slate-500">{RANK_LABELS[result.reason]}</span>}
              </td>
              <td className="border px-3 py-2">{result.rank ?? '—'}</td>
              <td className="border px-3 py-2">{result.page ?? '—'}</td>
              <td className="border px-3 py-2 capitalize">{result.device}</td>
              <td className="border px-3 py-2">{result.provider === 'serpapi' ? 'SerpApi' : 'Serper'}</td>
              <td className="border px-3 py-2">{result.resultsChecked}</td>
              <td className="border px-3 py-2 break-all">{result.rankingUrl && /^https?:\/\//i.test(result.rankingUrl)
                ? <a href={result.rankingUrl} target="_blank" rel="noreferrer" className="text-sky-700 underline">{result.rankingUrl}</a>
                : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
