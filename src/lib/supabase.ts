import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let privileged: SupabaseClient | undefined;

export function adminClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase server configuration is missing.');
  return privileged ??= createClient(url, key, {
    auth: {persistSession: false, autoRefreshToken: false},
    global: {fetch: (input, init) => fetch(input, {...init, cache: 'no-store',
      signal: init?.signal ? AbortSignal.any([AbortSignal.timeout(8000), init.signal]) : AbortSignal.timeout(8000)})},
  });
}

// Existing server-only audit routes retain their database integration.
export const supabase = {
  from(table: string) {
    return adminClient().from(table);
  },
};
