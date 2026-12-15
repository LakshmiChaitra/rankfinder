import 'server-only';
import { NextResponse } from 'next/server';
import { currentSession } from './session';

const responseHeaders = {'Cache-Control': 'private, no-store'};

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, {status, headers: responseHeaders});
}

export function fromSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  return request.headers.get('sec-fetch-site') !== 'cross-site' &&
    (!origin || origin === (process.env.APP_ORIGIN || new URL(request.url).origin));
}

export async function authenticate(request?: Request) {
  if (request && request.method !== 'GET' && !fromSameOrigin(request)) {
    return {error: json({error: 'This request must come from RankFinder.'}, 403)};
  }
  try {
    const session = await currentSession();
    if (!session) return {error: json({error: 'Sign in to use RankFinder.'}, 401)};
    return {session};
  } catch {
    return {error: json({error: 'RankFinder’s account service is temporarily unavailable.'}, 503)};
  }
}

export async function readJson(request: Request, limit = 32768): Promise<unknown> {
  if (!request.headers.get('content-type')?.split(';')[0].trim().match(/^application\/json$/i) || !request.body) {
    throw new Error('Send a JSON request.');
  }
  const chunks: Uint8Array[] = [];
  const reader = request.body.getReader();
  let size = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        throw new Error('The request is too large.');
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    reader.releaseLock();
  }
}
