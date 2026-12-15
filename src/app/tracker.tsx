'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import RankTable from './RankTable';
import { RANK_LABELS, type RankResult, type DeviceType, type Provider, type MatchMode } from '@/types';
import { normalizeKeywords, parseRankRequest, type RankRequest } from '@/lib/rank-input';
import { keywordColumn, parseKeywordFile, validateImportedKeywords } from '@/lib/keyword-import';
import Link from 'next/link';
import LocationPicker, {type LocationSelection} from '@/components/LocationPicker';
import { countryName } from '@/lib/locations';

type ImportStats = {totalRows: number; importedKeywords: number; skippedRows: number};
type ParsedImportSheet = ReturnType<typeof parseKeywordFile>;

export default function Tracker({signOut}: {signOut: () => Promise<void>}) {
  const [url, setUrl] = useState('');
  const [keywords, setKeywords] = useState('');
  const [results, setResults] = useState<RankResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState<Provider>('serpapi');
  const [fallback, setFallback] = useState(false);
  const [match, setMatch] = useState<MatchMode>('domain');
  const [depth, setDepth] = useState(100);
  const [hasHeader, setHasHeader] = useState(true);
  const [progress, setProgress] = useState({done: 0, total: 0});
  const [scanId, setScanId] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const importGeneration = useRef(0);
  useEffect(() => () => controller.current?.abort(), []);
  const [location, setLocation] = useState<LocationSelection>({country: 'in', region: '', city: ''});
  const [device, setDevice] = useState<DeviceType>('desktop');
  const [searched, setSearched] = useState<Pick<RankRequest, 'country' | 'device' | 'location'> | null>(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [importSheet, setImportSheet] = useState<ParsedImportSheet | null>(null);
  const [selectedImportColumn, setSelectedImportColumn] = useState('');
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState('');
  const [importStats, setImportStats] = useState<ImportStats | null>(null);

  const selectedColumnIndex = selectedImportColumn === '' ? -1 : Number(selectedImportColumn);

  const columnKeywords = useMemo(() => importSheet
    ? keywordColumn(importSheet, selectedColumnIndex, hasHeader) : [], [importSheet, selectedColumnIndex, hasHeader]);
  const selectedColumnSamples = columnKeywords.slice(0, 5);

  const handleImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    const serial = ++importGeneration.current;
    setImportError('');
    setImportStats(null);
    setImportSheet(null);
    setSelectedImportColumn('');
    if (!file) {
      setImportLoading(false);
      return;
    }
    setImportLoading(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Choose a file up to 10 MB.');
      const sheet = parseKeywordFile(file.name, await file.arrayBuffer());
      if (serial === importGeneration.current) setImportSheet(sheet);
    } catch (error) {
      if (serial === importGeneration.current) {
        setImportError(error instanceof Error ? error.message : 'Could not read this file.');
      }
    } finally {
      if (serial === importGeneration.current) setImportLoading(false);
    }
  };

  const handleImportKeywords = () => {
    if (!importSheet) return;
    try {
      validateImportedKeywords(columnKeywords);
      const totalRows = importSheet.rows.length - (hasHeader ? 1 : 0);
      setKeywords(columnKeywords.join('\n'));
      setImportStats({totalRows, importedKeywords: columnKeywords.length,
        skippedRows: totalRows - columnKeywords.length});
      setImportError('');
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Could not import keywords.');
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (controller.current) return;
    setError('');
    const payload = {url, keywords, provider, fallback, match, depth, device, ...location,
      requestId: crypto.randomUUID()};
    let request: RankRequest;
    try {
      request = parseRankRequest(payload);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Check your search inputs.');
      return;
    }

    const active = new AbortController();
    controller.current = active;
    setLoading(true);
    setWarning('');
    setResults([]);
    setScanId(null);
    const total = request.keywords.length;
    setProgress({done: 0, total});
    setSearched({country: request.country, device: request.device, location: request.location});

    try {
      const response = await fetch('/api/check-rank', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload),
        signal: active.signal,
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Ranking could not start. Try again.');
      }
      if (!response.body) throw new Error('The search connection did not provide results.');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const received = new Map<number, RankResult>();
      let remainder = '';
      let complete = false;
      try {
        while (true) {
          const {done, value} = await reader.read();
          if (done) break;
          remainder += decoder.decode(value, {stream: true});
          const lines = remainder.split('\n');
          remainder = lines.pop() ?? '';
          for (const line of lines) {
            if (!line) continue;
            const update = JSON.parse(line);
            if (update.type === 'result') {
              received.set(update.index, update.result);
              setResults([...received].sort(([a], [b]) => a - b).map(([, result]) => result));
              setProgress({done: received.size, total});
            } else if (update.type === 'complete') {
              complete = true;
              setScanId(update.scanId);
            } else if (update.type === 'error') {
              throw new Error(update.error);
            }
          }
        }
      } finally {
        reader.releaseLock();
      }
      if (!complete) throw new Error('The search connection ended early. Results received so far are shown.');
    } catch (error) {
      if (active.signal.aborted) setWarning('Search cancelled. Results received so far are shown.');
      else setError(error instanceof Error ? error.message : 'The search connection failed.');
    } finally {
      if (controller.current === active) controller.current = null;
      setLoading(false);
    }
  };

  const handleExportCsv = () => {
    if (results.length === 0 || !searched) return;

    const headers = [
      'Keyword',
      'Rank',
      'Page',
      'Position On Page',
      'Ranking URL',
      'Provider',
      'Status',
      'Organic results checked',
      'Country',
      'Search location',
      'Device',
      'Timestamp',
    ];

    const timestamp = new Date().toLocaleString();
    const dateStr = new Date().toISOString().split('T')[0];
    const countryLabel = countryName(searched.country);

    const csvRows = results.map((res) => {
      const deviceLabel = res.device.charAt(0).toUpperCase() + res.device.slice(1);
      const row = [
        res.keyword,
        res.rank,
        res.page,
        res.positionOnPage,
        res.rankingUrl,
        res.provider,
        RANK_LABELS[res.status],
        res.resultsChecked,
        countryLabel,
        searched.location || countryLabel,
        deviceLabel,
        timestamp,
      ];
      return row.map((value) => {
        const text = String(value ?? '');
        const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text;
        return `"${safe.replace(/"/g, '""')}"`;
      }).join(',');
    });

    const csvContent = [headers.join(','), ...csvRows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.setAttribute('download', `rankings-${dateStr}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(blobUrl);
  };

  return (
    <main className="min-h-screen px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
        <header className="rounded-[2rem] border border-slate-200 bg-white/90 px-8 py-10 shadow-xl shadow-slate-200/50 backdrop-blur-lg">
          <div className="mb-6 flex flex-wrap gap-3">
  <Link
    href="/history"
    className="rounded-xl bg-slate-900 px-4 py-2 text-white hover:bg-slate-800"
  >
    History
  </Link>

  <Link
    href="/analytics"
     className="rounded-xl bg-slate-900 px-4 py-2 text-white hover:bg-slate-800"
  >
    Analytics
  </Link>

  <Link
    href="/api-keys"
    className="rounded-xl bg-slate-900 px-4 py-2 text-white hover:bg-slate-800"
  >
    API Keys
  </Link>
  <form action={signOut}><button className="rounded-xl border border-slate-200 px-4 py-2">Sign out</button></form>
</div>
          <div className="max-w-3xl">
            <p className="mb-4 inline-flex rounded-full bg-sky-100 px-4 py-1 text-sm font-semibold uppercase tracking-[0.24em] text-sky-700">
              Rank Tracker
            </p>
            <h1 className="text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
              Monitor Google rankings for your website keywords.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-8 text-slate-600 sm:text-lg">
              Enter your website URL and keywords to check up to 100 organic Google results for each keyword.
            </p>
          </div>
        </header>

        <section className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
          <form
            onSubmit={handleSubmit}
            className="rounded-[2rem] border border-slate-200 bg-white p-8 shadow-sm shadow-slate-200/30"
          >
            <div className="space-y-6">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-2 font-medium" htmlFor="provider">Search provider
                  <select id="provider" value={provider} onChange={(event) => {
                    const value = event.target.value as Provider;
                    setProvider(value);
                    if (value === 'serper') setDevice('desktop');
                  }} className="rounded-xl border border-slate-200 p-3">
                    <option value="serpapi">SerpApi</option>
                    <option value="serper">Serper</option>
                  </select>
                </label>
                <label className="grid gap-2 font-medium" htmlFor="depth">Organic results to check
                  <select id="depth" value={depth} onChange={(event) => setDepth(Number(event.target.value))}
                    className="rounded-xl border border-slate-200 p-3">
                    {[10, 30, 50, 100].map((value) => <option key={value}>{value}</option>)}
                  </select>
                </label>
                <label className="grid gap-2 font-medium" htmlFor="match">Match type
                  <select id="match" value={match} onChange={(event) => setMatch(event.target.value as MatchMode)}
                    className="rounded-xl border border-slate-200 p-3">
                    <option value="domain">Domain and subdomains</option>
                    <option value="exact">Exact URL</option>
                  </select>
                </label>
                <label className="flex items-start gap-2 text-sm text-slate-700 sm:col-span-2">
                  <input type="checkbox" checked={fallback} disabled={device === 'mobile'}
                    onChange={(event) => setFallback(event.target.checked)} />
                  Allow charges to the other provider if this provider fails before returning organic results.
                </label>
              </div>

              <LocationPicker value={location} onChange={setLocation} />

              <div>
                <label htmlFor="device" className="mb-3 block text-sm font-semibold text-slate-700">
                  Device
                </label>
                <select
                  id="device"
                  value={device}
                  onChange={(event) => {
                    const value = event.target.value as DeviceType;
                    setDevice(value);
                    if (value === 'mobile') setFallback(false);
                  }}
                  className="w-full rounded-3xl border border-slate-200 bg-slate-50 px-5 py-4 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-100"
                >
                  <option value="desktop">Desktop</option>
                  <option value="mobile" disabled={provider === 'serper'}>Mobile (SerpApi)</option>
                </select>
              </div>

              <div>
                <label htmlFor="website" className="mb-3 block text-sm font-semibold text-slate-700">
                  Website URL
                </label>
                <input
                  id="website"
                  type="text"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="example.com"
                  className="w-full rounded-3xl border border-slate-200 bg-slate-50 px-5 py-4 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-100"
                />
              </div>

              <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Import keywords from file</p>
                    <p className="mt-1 text-sm text-slate-600">Upload File -&gt; Select Column -&gt; Preview Values -&gt; Import Keywords</p>
                  </div>
                  {importSheet ? (
                    <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
                      {importSheet.totalRows} row{importSheet.totalRows === 1 ? '' : 's'}
                    </span>
                  ) : null}
                </div>

                <div className="mt-5 space-y-5">
                  <div>
                    <label htmlFor="keyword-import-file" className="mb-2 block text-sm font-semibold text-slate-700">
                      Upload File
                    </label>
                    <input
                      id="keyword-import-file"
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={handleImportFileChange}
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 file:mr-4 file:rounded-xl file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-slate-800"
                    />
                    <p className="mt-2 text-xs text-slate-500">Supports .xlsx, .xls, and .csv files up to 10 MB.</p>
                  </div>

                  {importLoading ? (
                    <div className="rounded-2xl border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-700">
                      Reading file...
                    </div>
                  ) : null}

                  {importSheet ? (
                    <div className="space-y-5">
                      <label className="flex gap-2 text-sm">
                        <input type="checkbox" checked={hasHeader} onChange={(event) => {
                          setHasHeader(event.target.checked); setImportStats(null); setImportError('');
                        }} /> First row contains column names
                      </label>
                      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700 sm:grid-cols-3">
                        <div>
                          <p className="font-semibold text-slate-900">File</p>
                          <p className="mt-1 break-words">{importSheet.fileName}</p>
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900">Columns detected</p>
                          <p className="mt-1">{importSheet.headers.length}</p>
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900">Total rows found</p>
                          <p className="mt-1">{importSheet.rows.length - (hasHeader ? 1 : 0)}</p>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="keyword-import-column" className="mb-2 block text-sm font-semibold text-slate-700">
                          Select Column
                        </label>
                        <select
                          id="keyword-import-column"
                          value={selectedImportColumn}
                          onChange={(event) => {
                            setSelectedImportColumn(event.target.value);
                            setImportStats(null);
                            setImportError('');
                          }}
                          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                        >
                          <option value="">Choose a column</option>
                          {importSheet.headers.map((header, index) => (
                            <option key={`${header}-${index}`} value={index}>
                              {hasHeader ? header : `Column ${index + 1}`}
                            </option>
                          ))}
                        </select>
                      </div>

                      {selectedImportColumn !== '' ? (
                        <div className="rounded-2xl border border-slate-200 bg-white p-4">
                          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-sm font-semibold text-slate-900">Preview Values</p>
                            <p className="text-xs text-slate-500">First 5 unique keywords</p>
                          </div>
                          {selectedColumnSamples.length > 0 ? (
                            <ul className="mt-3 space-y-2">
                              {selectedColumnSamples.map((sample, index) => (
                                <li key={`${sample}-${index}`} className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
                                  {sample}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-500">
                              No non-empty sample values found in this column.
                            </p>
                          )}
                        </div>
                      ) : null}

                      <button
                        type="button"
                        onClick={handleImportKeywords}
                        disabled={selectedImportColumn === ''}
                        className="inline-flex items-center justify-center rounded-2xl bg-sky-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        Import Keywords
                      </button>
                    </div>
                  ) : null}

                  {importStats ? (
                    <div className="grid gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 sm:grid-cols-3">
                      <div>
                        <p className="font-semibold">Total rows found</p>
                        <p className="mt-1">{importStats.totalRows}</p>
                      </div>
                      <div>
                        <p className="font-semibold">Total keywords imported</p>
                        <p className="mt-1">{importStats.importedKeywords}</p>
                      </div>
                      <div>
                        <p className="font-semibold">Total skipped rows</p>
                        <p className="mt-1">{importStats.skippedRows}</p>
                      </div>
                    </div>
                  ) : null}

                  {importError ? (
                    <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                      {importError}
                    </div>
                  ) : null}
                </div>
              </div>

              <div>
                <label htmlFor="keywords" className="mb-3 block text-sm font-semibold text-slate-700">
                  Keywords (one per line)
                </label>
                <textarea
                  id="keywords"
                  value={keywords}
                  onChange={(event) => setKeywords(event.target.value)}
                  rows={8}
                  placeholder={"seo tools\nkeyword research\nbacklink checker"}
                  className="min-h-[220px] w-full rounded-3xl border border-slate-200 bg-slate-50 px-5 py-4 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-100"
                />
              </div>

              {warning ? (
                <div className="rounded-3xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800 shadow-sm">
                  ⚠️ {warning}
                </div>
              ) : null}

              {error ? (
                <div className="rounded-3xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700 shadow-sm">
                  {error}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center justify-center rounded-3xl bg-slate-900 px-6 py-4 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
              >
                {loading ? 'Checking rankings...' : 'Check Rankings'}
              </button>
              {loading && <div className="flex flex-wrap items-center gap-3" role="status">
                <progress aria-label="Ranking progress" value={progress.done} max={progress.total} />
                <span>{progress.done} of {progress.total} keywords checked</span>
                <button className="rounded-xl border px-3 py-1" type="button"
                  onClick={() => controller.current?.abort()}>Cancel</button>
              </div>}
              {scanId && <Link className="block text-sky-700 underline" href={`/history/${scanId}`}>View saved scan</Link>}
              <p className="text-xs text-slate-500">{normalizeKeywords(keywords.split(/\r?\n/)).length} unique keywords.
                Providers may charge for each requested page and eligible retry.</p>
            </div>
          </form>

          <aside className="rounded-[2rem] border border-slate-200 bg-white p-8 shadow-sm shadow-slate-200/30">
            <div className="space-y-6">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-500">How it works</p>
                <h2 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">Server-side ranking checks</h2>
                <p className="mt-4 text-sm leading-7 text-slate-600">
                Choose a provider and check up to 100 organic Google results per keyword.
                </p>
              </div>

              <div className="grid gap-4 rounded-3xl border border-slate-100 bg-slate-50 p-5">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Rank found</p>
                  <p className="mt-1 text-sm text-slate-600">Shows the position of the first organic match.</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">Not found</p>
                  <p className="mt-1 text-sm text-slate-600">The website was absent from the organic results successfully checked.</p>
                </div>
              </div>
            </div>
          </aside>
        </section>

        {results.length > 0 ? (
          <section className="rounded-[2rem] border border-slate-200 bg-white p-8 shadow-sm shadow-slate-200/30">
            <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-500">Results</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">
                  Keyword ranking overview
                  {searched && (
                    <span className="ml-2 text-slate-500">
                      ({searched.location || countryName(searched.country)} •{' '}
                      {searched.device === 'mobile' ? 'Mobile' : 'Desktop'})
                    </span>
                  )}
                </h2>
              </div>
              <div className="flex items-center gap-4">
                <p className="text-sm text-slate-600">Showing {results.length} keyword{results.length > 1 ? 's' : ''}.</p>
                <button
                  onClick={handleExportCsv}
                  disabled={results.length === 0}
                  className="inline-flex items-center justify-center rounded-2xl bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-700 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
                >
                  Export CSV
                </button>
              </div>
            </div>
            <RankTable results={results} />
          </section>
        ) : null}
      </div>
    </main>


  );
}
