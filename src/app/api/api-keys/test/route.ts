import { randomUUID } from 'node:crypto';
import { authenticate, json, readJson } from '@/lib/rank-http';
import { isProvider } from '@/lib/rank-input';
import { claim, loadKey, release } from '@/lib/rank-store';
import { SearchError, validateKey } from '@/lib/serp';
import { RANK_LABELS } from '@/types';

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (auth.error) return auth.error;
  const body = await readJson(request, 512).catch(() => null) as {provider?: unknown} | null;
  const provider = body?.provider;
  if (!isProvider(provider)) return json({error: 'Select a provider.'}, 400);
  const owner = auth.session.user.id;
  const id = randomUUID();
  try {
    if (!await claim(owner, id, 'key-test')) return json({error: 'Wait a moment before testing another key.'}, 429);
    try {
      const key = await loadKey(owner, provider);
      if (!key) return json({error: 'Save a key for this provider first.'}, 400);
      await validateKey(provider, key, request.signal);
      return json({success: true});
    } finally {
      await release(owner, id, 'key-test');
    }
  } catch (error) {
    if (error instanceof SearchError) return json({error: RANK_LABELS[error.code], code: error.code}, 422);
    return json({error: 'Could not test the API key.'}, 503);
  }
}
