import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let response = NextResponse.next({request});
  if (!url || !key) return response;

  const client = createServerClient(url, key, {
    cookieOptions: {httpOnly: true, sameSite: 'lax', secure: process.env.APP_ORIGIN?.startsWith('https://')},
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(items) {
        for (const {name, value} of items) request.cookies.set(name, value);
        response = NextResponse.next({request});
        for (const {name, value, options} of items) response.cookies.set(name, value, options);
      },
    },
    global: {fetch: (input, init) => fetch(input, {...init, cache: 'no-store',
      signal: init?.signal ? AbortSignal.any([AbortSignal.timeout(8000), init.signal]) : AbortSignal.timeout(8000)})},
  });
  await client.auth.getClaims().catch(() => undefined);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = {matcher: ['/', '/login', '/api-keys', '/history/:path*', '/analytics/:path*']};
