import { randomUUID } from 'node:crypto';
import { authenticate, json, readJson } from '@/lib/rank-http';
import { isProvider } from '@/lib/rank-input';
import { claim, deleteKey, listKeys, release, saveKey } from '@/lib/rank-store';
import { SearchError, validateKey } from '@/lib/serp';
import { RANK_LABELS } from '@/types';

export async function GET() {
  const auth = await authenticate();
  if (auth.error) return auth.error;
  try {
    return json({keys: await listKeys(auth.session.user.id)});
  } catch {
    return json({error: 'Could not load the API keys.'}, 503);
  }
}

export async function PUT(request: Request) {
  const auth = await authenticate(request);
  if (auth.error) return auth.error;
  const body = await readJson(request, 2048).catch(() => null) as {provider?: unknown; key?: unknown} | null;
  if (!body || !isProvider(body.provider) || typeof body.key !== 'string' ||
      !/^[\x21-\x7e]{8,512}$/.test(body.key.trim())) return json({error: 'Enter a valid provider and API key.'}, 400);
  const owner = auth.session.user.id;
  const id = randomUUID();
  try {
    if (!await claim(owner, id, 'key-test')) return json({error: 'Wait a moment before testing another key.'}, 429);
    try {
      await validateKey(body.provider, body.key.trim(), request.signal);
      await saveKey(owner, body.provider, body.key.trim());
      return json({success: true});
    } finally {
      await release(owner, id, 'key-test');
    }
  } catch (error) {
    if (error instanceof SearchError) return json({error: RANK_LABELS[error.code], code: error.code}, 422);
    return json({error: 'Could not save the API key.'}, 503);
  }
}

export async function DELETE(request: Request) {
  const auth = await authenticate(request);
  if (auth.error) return auth.error;
  const provider = new URL(request.url).searchParams.get('provider');
  if (!isProvider(provider)) return json({error: 'Select a provider.'}, 400);
  try {
    await deleteKey(auth.session.user.id, provider);
    return json({success: true});
  } catch {
    return json({error: 'Could not delete the API key.'}, 503);
  }
}
