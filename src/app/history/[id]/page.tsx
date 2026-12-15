import Link from 'next/link';
import { notFound } from 'next/navigation';
import { pageSession } from '@/lib/session';
import type { RankResult } from '@/types';
import RankTable from '../../RankTable';

export const dynamic = 'force-dynamic';

export default async function ScanDetailsPage({params}: {params: Promise<{id: string}>}) {
  const {client, user} = await pageSession();
  const {id} = await params;
  if (!/^(?:\d{1,18}|[0-9a-f-]{36})$/i.test(id)) notFound();
  const {data: scan, error} = await client.from('scans')
    .select('id,website,target_url,country,location,device,provider,scan_date').eq('id', id).eq('user_id', user.id).maybeSingle();
  if (error) return <p className="p-8" role="alert">Could not load this scan.</p>;
  if (!scan) notFound();
  const {data, error: readError} = await client.from('ranking_results').select(
    'keyword,rank,page,position_on_page,ranking_url,search_provider,results_checked,request_status,failure_code')
    .eq('scan_id', scan.id).order('keyword');
  if (readError) return <p className="p-8" role="alert">Could not load ranking results.</p>;
  const results: RankResult[] = (data ?? []).map((row) => ({
    keyword: row.keyword, rank: row.rank, page: row.page, positionOnPage: row.position_on_page,
    rankingUrl: row.ranking_url, device: scan.device, provider: row.search_provider ?? scan.provider,
    resultsChecked: row.results_checked, status: row.request_status, reason: row.failure_code,
  }));
  return <main className="mx-auto max-w-7xl space-y-4 p-6">
    <Link className="text-sky-700 underline" href="/history">Scan History</Link>
    <h1 className="text-3xl font-bold">{scan.website}</h1>
    <p className="break-all text-slate-600">{scan.target_url}</p>
    <p>{new Date(scan.scan_date).toLocaleString()} · {scan.country}{scan.location ? ` · ${scan.location}` : ''} · {scan.device}</p>
    <Link className="text-sky-700 underline" href={`/analytics/${encodeURIComponent(scan.website)}?scanId=${scan.id}`}>View analytics</Link>
    <RankTable results={results} />
  </main>;
}
