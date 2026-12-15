begin;

-- Keep the existing RankFinder records. Legacy scans without a verified owner remain private.
alter table public.scans add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.scans add column if not exists request_id uuid;
alter table public.scans add column if not exists target_url text;
alter table public.scans add column if not exists provider text;
alter table public.scans add column if not exists location text;
alter table public.scans add column if not exists match_mode text;
create index if not exists rankfinder_scans_owner_date on public.scans (user_id, scan_date desc);
create unique index if not exists rankfinder_scans_request on public.scans (user_id, request_id);

alter table public.ranking_results add column if not exists search_provider text;
alter table public.ranking_results add column if not exists request_status text;
alter table public.ranking_results add column if not exists failure_code text;
alter table public.ranking_results add column if not exists results_checked integer;
create index if not exists rankfinder_results_scan on public.ranking_results (scan_id);

alter table public.website_audits add column if not exists user_id uuid references auth.users(id) on delete cascade;
create index if not exists rankfinder_audits_owner on public.website_audits (user_id, website);

create table if not exists public.rankfinder_provider_keys (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('serper', 'serpapi')),
  ciphertext text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);

create table if not exists public.rankfinder_request_locks (
  user_id uuid not null references auth.users(id) on delete cascade,
  purpose text not null check (purpose in ('scan', 'key-test')),
  request_id uuid not null,
  lock_until timestamptz not null,
  next_allowed timestamptz not null,
  primary key (user_id, purpose)
);

alter table public.scans enable row level security;
alter table public.ranking_results enable row level security;
alter table public.website_audits enable row level security;
alter table public.rankfinder_provider_keys enable row level security;
alter table public.rankfinder_request_locks enable row level security;

-- Remove legacy permissive policies on these ranking tables before creating user-only SELECT policies.
do $$
declare item record;
begin
  for item in select tablename, policyname from pg_policies
      where schemaname = 'public' and tablename in ('scans', 'ranking_results', 'website_audits')
  loop
    execute format('drop policy %I on public.%I', item.policyname, item.tablename);
  end loop;
end
$$;

revoke all on public.scans, public.ranking_results, public.website_audits, public.rankfinder_provider_keys, public.rankfinder_request_locks
  from public, anon, authenticated;
grant select on public.scans, public.ranking_results, public.website_audits to authenticated;
grant select, insert, update, delete on public.rankfinder_provider_keys, public.rankfinder_request_locks to service_role;
grant select, insert on public.scans, public.ranking_results, public.website_audits to service_role;

create policy rankfinder_own_audits on public.website_audits for select to authenticated
  using (user_id = (select auth.uid()));
create policy rankfinder_own_scans on public.scans for select to authenticated
  using (user_id = (select auth.uid()));
create policy rankfinder_own_results on public.ranking_results for select to authenticated
  using (exists (select 1 from public.scans where scans.id = ranking_results.scan_id and scans.user_id = (select auth.uid())));

do $$
begin
  if to_regclass('public.api_keys') is not null then
    execute 'alter table public.api_keys enable row level security';
    execute 'revoke all on public.api_keys from public, anon, authenticated';
  end if;
end
$$;

create or replace function public.rankfinder_claim(p_user uuid, p_request uuid, p_purpose text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare acquired boolean;
declare at_time timestamptz := clock_timestamp();
begin
  if p_purpose not in ('scan', 'key-test') or (p_purpose = 'scan' and exists
    (select 1 from public.scans where user_id = p_user and request_id = p_request)) then
    return false;
  end if;

  insert into public.rankfinder_request_locks (user_id, purpose, request_id, lock_until, next_allowed)
    values (p_user, p_purpose, p_request, at_time + interval '135 seconds', at_time + interval '10 seconds')
    on conflict (user_id, purpose) do update
      set request_id = excluded.request_id, lock_until = excluded.lock_until, next_allowed = excluded.next_allowed
      where rankfinder_request_locks.lock_until <= at_time and rankfinder_request_locks.next_allowed <= at_time
    returning true into acquired;
  return coalesce(acquired, false);
end
$$;

create or replace function public.rankfinder_release(p_user uuid, p_request uuid, p_purpose text)
returns void language sql security invoker set search_path = '' as $$
  update public.rankfinder_request_locks set lock_until = clock_timestamp()
    where user_id = p_user and request_id = p_request and purpose = p_purpose
$$;

create or replace function public.rankfinder_save_scan(
  p_user uuid, p_request uuid, p_website text, p_target text, p_country text,
  p_location text, p_device text, p_provider text, p_match text, p_results jsonb
)
returns text language plpgsql security invoker set search_path = '' as $$
declare scan public.scans.id%type;
begin
  insert into public.scans (user_id, request_id, website, target_url, country, location, device, provider, match_mode)
    values (p_user, p_request, p_website, p_target, p_country, nullif(p_location, ''), p_device, p_provider, p_match)
    on conflict (user_id, request_id) do nothing
    returning id into scan;
  if scan is null then
    select id into scan from public.scans where user_id = p_user and request_id = p_request;
    return scan::text;
  end if;
  insert into public.ranking_results (scan_id, keyword, rank, ranking_url, page, position_on_page,
    search_provider, request_status, failure_code, results_checked)
    select scan, item->>'keyword', (item->>'rank')::integer, item->>'rankingUrl', (item->>'page')::integer,
      (item->>'positionOnPage')::integer, item->>'provider', item->>'status', item->>'reason', (item->>'resultsChecked')::integer
    from jsonb_array_elements(p_results) as item;
  return scan::text;
end
$$;

revoke execute on function public.rankfinder_claim(uuid, uuid, text), public.rankfinder_release(uuid, uuid, text),
  public.rankfinder_save_scan(uuid, uuid, text, text, text, text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.rankfinder_claim(uuid, uuid, text), public.rankfinder_release(uuid, uuid, text),
  public.rankfinder_save_scan(uuid, uuid, text, text, text, text, text, text, text, jsonb)
  to service_role;
commit;
