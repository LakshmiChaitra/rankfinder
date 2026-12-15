import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export async function sessionClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const jar = await cookies();
  if (!url || !key) return null;
  return createServerClient(url, key, {
    cookieOptions: {httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && process.env.APP_ORIGIN?.startsWith('https://')},
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (items) => {
        try {
          for (const {name, value, options} of items) jar.set(name, value, options);
        } catch { /* Server Components get refreshed cookies from middleware. */ }
      },
    },
    global: {fetch: (input, init) => fetch(input, {...init, cache: 'no-store',
      signal: init?.signal ? AbortSignal.any([AbortSignal.timeout(8000), init.signal]) : AbortSignal.timeout(8000)})},
  });
}

export async function currentSession() {
  const client = await sessionClient();
  if (!client) return null;
  const {data, error} = await client.auth.getUser();
  return !error && data.user ? {client, user: data.user} : null;
}

export async function pageSession() {
  const session = await currentSession();
  if (!session) redirect('/login');
  return session;
}
