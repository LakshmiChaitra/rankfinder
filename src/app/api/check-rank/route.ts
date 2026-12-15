import { authenticate, json, readJson } from '@/lib/rank-http';
import { parseRankRequest } from '@/lib/rank-input';
import { claim, loadKey, recordScan, release } from '@/lib/rank-store';
import { runBatch } from '@/lib/rank-batch';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (auth.error) return auth.error;
  let options;
  try {
    options = parseRankRequest(await readJson(request));
  } catch (error) {
    return json({error: error instanceof Error && !(error instanceof SyntaxError)
      ? error.message : 'Enter a valid ranking request.'}, 400);
  }

  const userId = auth.session.user.id;
  const primary = options.provider;
  const other = primary === 'serper' ? 'serpapi' : 'serper';

  try {
    const [first, second] = await Promise.all([
      loadKey(userId, primary),
      options.fallback ? loadKey(userId, other) : Promise.resolve(null),
    ]);
    if (!first || (options.fallback && !second)) {
      return json({error: options.fallback ? 'Save both provider keys to use fallback.' :
        'Save a key for the selected provider on the API Keys page.', code: 'no_key'}, 422);
    }
    if (!await claim(userId, options.requestId, 'scan')) {
      return json({error: 'A search is already running or was just submitted. Wait before trying again.'}, 429);
    }

    const cancellation = new AbortController();
    const limits = AbortSignal.any([request.signal, cancellation.signal, AbortSignal.timeout(90_000)]);
    const encoder = new TextEncoder();
    let connected = true;
    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: object) => {
          if (connected) {
            try {
              controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
            } catch {
              connected = false;
              cancellation.abort();
            }
          }
        };
        const heartbeat = setInterval(() => send({type: 'heartbeat'}), 10_000);
        try {
          send({type: 'start', total: options.keywords.length});
          const results = await runBatch(options, {[primary]: first, ...(second ? {[other]: second} : {})}, limits,
            (result, index) => send({type: 'result', result, index}));
          const scanId = await recordScan(userId, options, results);
          send({type: 'complete', scanId});
        } catch {
          send({type: 'error', error: 'The search could not finish saving. Results received so far are still shown.'});
        } finally {
          clearInterval(heartbeat);
          await release(userId, options.requestId, 'scan').catch(() => undefined);
          if (connected) controller.close();
        }
      },
      cancel() {
        connected = false;
        cancellation.abort();
      },
    });
    return new Response(stream, {headers: {'Content-Type': 'application/x-ndjson', 'Cache-Control': 'private, no-store',
      'X-Accel-Buffering': 'no'}});
  } catch {
    return json({error: 'Ranking storage is unavailable. Try again later.'}, 503);
  }
}
