'use client';

import {useState} from 'react';

export default function AIRecommendations(props: Record<string, unknown>) {
  const [recommendation,setRecommendation] = useState('');
  const [loading,setLoading] = useState(false);

  async function ask() {
    if (loading) return;
    setLoading(true);
    try {
      const response = await fetch('/api/ai-recommendations',{
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(props),
      });
      const data = await response.json();
      setRecommendation(data.recommendation || 'Could not generate recommendations.');
    } catch {
      setRecommendation('Could not connect to the AI service.');
    } finally {
      setLoading(false);
    }
  }

  return <section className="space-y-4 rounded-xl border p-6 shadow-sm">
    <h2 className="text-xl font-bold">AI SEO Recommendations</h2>
    <button className="rounded-lg border px-3 py-2" disabled={loading} onClick={ask}>
      {loading ? 'Generating…' : 'Generate recommendations'}
    </button>
    {recommendation && <p className="whitespace-pre-wrap break-words text-sm" role="status">{recommendation}</p>}
  </section>;
}
