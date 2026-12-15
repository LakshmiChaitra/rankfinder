'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Provider } from '@/types';

const names = {serper: 'Serper', serpapi: 'SerpApi'};
const providers = ['serper', 'serpapi'] as const;
type KeyMetadata = {provider: Provider; updatedAt: string; masked: string};

export default function KeySettings() {
  const [keys, setKeys] = useState<KeyMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Provider | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const running = useRef(false);

  async function refresh(signal?: AbortSignal) {
    const result = await fetch('/api/api-keys', {signal});
    const data = await result.json();
    if (!result.ok) throw new Error(data.error || 'Could not load saved keys.');
    setKeys(data.keys);
  }

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal).catch((error) => {
      if (!controller.signal.aborted) setError(error.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, []);

  async function change(provider: Provider, kind: 'save' | 'test' | 'remove', form?: HTMLFormElement) {
    if (running.current) return;
    if (kind === 'remove' && !window.confirm(`Remove your ${names[provider]} API key?`)) return;
    running.current = true;
    setBusy(provider);
    setError('');
    setNotice('');
    try {
      const key = kind === 'save' && form ? String(new FormData(form).get('key') ?? '').trim() : '';
      if (form) form.reset();
      const path = kind === 'test' ? '/api/api-keys/test' :
        kind === 'remove' ? `/api/api-keys?provider=${provider}` : '/api/api-keys';
      const options = kind === 'remove' ? {method: 'DELETE'} : {
        method: kind === 'save' ? 'PUT' : 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(kind === 'save' ? {provider, key} : {provider}),
      };
      const response = await fetch(path, options);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'The request failed.');
      await refresh();
      setNotice(`${names[provider]} key ${kind === 'save' ? 'saved' : kind === 'test' ? 'verified' : 'removed'}.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not manage this key.');
    } finally {
      setBusy(null);
      running.current = false;
    }
  }

  return <main className="mx-auto max-w-4xl space-y-6 p-6 sm:p-10">
    <Link href="/" className="text-sky-700 underline">Rank Tracker</Link>
    <h1 className="text-3xl font-bold">API Keys</h1>
    <p className="text-slate-600">Saving or testing a key makes one provider request and may use one credit.</p>
    {loading && <p role="status">Loading saved keys…</p>}
    {notice && <p role="status" className="text-green-700">{notice}</p>}
    {error && <p role="alert" className="text-rose-700">{error}</p>}
    <div className="grid gap-6 sm:grid-cols-2">{providers.map((provider) => {
      const saved = keys.find((key) => key.provider === provider);
      return <section key={provider} className="space-y-4 rounded-3xl border bg-white p-6">
        <h2 className="text-xl font-semibold">{names[provider]}</h2>
        <p className="text-sm text-slate-600">{saved ? `Saved key: ${saved.masked}` : (loading ? 'Loading…' : 'No key saved')}</p>
        <form onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          void change(provider, 'save', event.currentTarget);
        }} className="grid gap-3">
          <label className="grid gap-2" htmlFor={provider}>{names[provider]} API key
            <input id={provider} name="key" type="password" autoComplete="off" required maxLength={512}
              className="rounded-xl border px-4 py-2" disabled={busy !== null} />
          </label>
          <button disabled={busy !== null || loading} className="rounded-xl bg-slate-900 px-3 py-2 text-white disabled:opacity-60">
            {busy === provider ? 'Working…' : saved ? 'Validate and replace key' : 'Validate and save key'}
          </button>
        </form>
        {saved && <div className="flex flex-wrap gap-3">
          <button type="button" disabled={busy !== null} onClick={() => change(provider, 'test')}
            className="rounded-xl border px-3 py-2">Test {names[provider]} connection</button>
          <button type="button" disabled={busy !== null} onClick={() => change(provider, 'remove')}
            className="rounded-xl border px-3 py-2 text-rose-700">Remove {names[provider]} key</button>
        </div>}
      </section>;
    })}</div>
  </main>;
}
