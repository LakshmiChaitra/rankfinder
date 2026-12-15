'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function RunAuditButton({website, rankings}: {
  website: string;
  rankings: {keyword: string; ranking_url: string | null}[];
}) {
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState('');
  const router = useRouter();
  const targets = rankings.filter((row) => row.ranking_url && /^https?:\/\//i.test(row.ranking_url));

  async function runAudit() {
    setRunning(true);
    let completed = 0;
    for (const [index, result] of targets.entries()) {
      setNotice(`Checking page ${index+1} of ${targets.length}…`);
      try {
        const response = await fetch('/api/website-audit',{
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({website, keyword:result.keyword, pageUrl:result.ranking_url}),
        });
        if (response.ok) completed++;
      } catch { /* Continue with the remaining owned pages. */ }
    }
    setNotice(`Audited ${completed} of ${targets.length} pages.`);
    setRunning(false);
    if (completed) router.refresh();
  }

  return <div className="space-y-2">
    <button onClick={runAudit} disabled={running || !targets.length}
      className="rounded-lg bg-green-700 px-4 py-2 text-white disabled:opacity-60">
      {running ? 'Auditing pages…' : 'Run Website Audit'}
    </button>
    {notice && <p className="text-sm" role="status">{notice}</p>}
  </div>;
}
