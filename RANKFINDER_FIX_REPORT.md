# WebRocket AI RankFinder repair report

## Source and production diagnosis

- The WebRocket AI Agent GitHub repository was inspected on its only remote branch, `main` at `4428688`. It contains the Python SEO audit application and has no Next.js RankFinder module.
- This repair uses the matching RankFinder reference source at `1dbcb48` on local branch `fix/rankfinder-production`. The downloaded source matched the Git branch, apart from local Finder metadata. The public tracker showed the same navigation, fields and import flow. The actual Render deployment checkout was unavailable for inspection.
- The public homepage returned HTTP 200 with Next.js and Render origin headers. A deliberately empty POST to `/api/check-rank` returned the original application's HTTP 400 validation response without making a provider request. The server route was reachable. The browser loaded the public tracker without an observed JavaScript error. Production credentials, deployed commit, database contents and server logs were unavailable, so the cause of any specific live provider failure remains unconfirmed.
- The matching source exposed global key metadata and read ranking history through a service-role client without a user filter. It stored keys in plaintext and selected or rotated available keys automatically, including switching providers. It logged private queries and provider diagnostics and could store credit failures like missing ranks. The older code also relied on fixed page offsets and introduced null or failed results into analytics comparisons. These are confirmed source-level causes of incorrect and unsafe behavior.

## Changes

- Added independent Serper and SerpApi adapters with common organic results and explicit per-keyword statuses. Serper sends POST and a server-only API key header with numbered pages. SerpApi sends a GET to its Google Search JSON endpoint and reads the next offset from SerpApi pagination while rebuilding the request against the fixed provider origin. Each adapter stops on a match, the requested depth, output exhaustion or a bounded search failure.
- Added explicit provider and search-depth selection, optional credit-consuming fallback, domain and exact URL matching, and SerpApi mobile support. The Serper adapter currently offers desktop only. No providers are contacted during login, page load or display of stored key metadata.
- Added scoped Supabase sign-in, encrypted per-user key storage, masked key metadata, save and replacement validation, connection testing and deletion. New requests use only the signed-in user's keys. Key tests and saves make one provider call. Signed-in users cannot read stored ciphertext or legacy key records.
- Added two-worker batch processing, provider pacing, bounded retry/backoff, timeout statuses, durable request leases and duplicate request checks. Results stream to the tracker as they finish. Cancel stops dispatching further work. Provider calls already accepted may still use credits. Requests that time out after a page retain their checked count and partial status.
- Preserved the tracker layout and improved the existing import preview. CSV, XLS and XLSX files up to 10 MB can supply a selected column with or without a header. The input removes blank and duplicate keywords, normalizes whitespace and validates a batch of up to 50 unique keywords.
- Added transactional scan persistence and user-filtered History and Analytics. Records retain the website and target URL, timestamp, country, device, location, keyword, real result provider, match, status and count checked. Comparisons use the same website and comparable settings. Failed and partial requests remain outside ranking averages and unranked counts.
- Kept the existing audit and AI panels. The audit fetch checks public addresses and redirects and requires an owned ranking. Ollama recommendations require explicit configuration and a user action. Removed key, prompt and audit debug details from the affected paths.
- Updated dependencies. SheetJS is installed from its official versioned package. Test fixture responses exist only under the isolated test harness.

Provider references: [Serper](https://serper.dev/), [Serper Playground](https://serper.dev/playground), [SerpApi Google Search](https://serpapi.com/search-api), [SerpApi Pagination](https://serpapi.com/pagination), [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [SheetJS installation](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/). Some Serper Playground request details require a provider account to inspect. The Serper request contract was exercised with fixtures.


## Search locations

- The collapsible Locations picker sits below Website URL, shows the active location, and lets users search for a country or region. It lists the 50 U.S. states and DC, then 28 Indian states and eight union territories, then seven UAE emirates. Nationwide options are available in each group. The other supported Google search countries and territories appear below in alphabetical order. The Florida, India, and Dubai shortcuts select preset locations. A city or local area is optional.
- The backend validates the selected region against its country and builds a country-qualified location. Each provider request uses that geography through pagination. The result heading, saved scan, and CSV report show the submitted location. Provider responses that explicitly reject a location are shown as such and stop further requests to that provider for the scan.
- References include the [SerpApi Google country list](https://serpapi.com/google-countries) and [SerpApi location catalog](https://serpapi.com/locations-api). All 94 state, territory, and emirate presets were matched against the SerpApi location catalog. The ranking provider requests were tested with fixtures.

## Database

- Apply the two ordered migrations in `supabase/migrations` to a fresh local Supabase stack or a reviewed staging project. The first creates the baseline RankFinder tables if absent. The second adds ownership, request metadata, isolated encrypted key storage, leases, transactional save functions and row-level policies.
- Existing unowned scans and audits are retained and hidden from regular accounts. Migrate them only after verifying ownership. Legacy plaintext provider keys remain quarantined from end users. Rotate and re-enter them for the correct owners before deleting any legacy records.
- Run staging schema and ownership checks before any production migration. The migrations were exercised against real PostgreSQL semantics using PGlite, including two-user isolation, legacy isolation, inaccessible key ciphertext, anonymous denial, and retry-safe scan persistence.

## Required local environment

| Variable | Value |
| --- | --- |
| `APP_ORIGIN` | Exact app origin such as `http://localhost:3000` |
| `SUPABASE_URL` | URL of a local or staging Supabase project |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key, or the project's anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only service-role key |
| `RANKFINDER_KEY_ENCRYPTION_KEY` | Base64-encoded random 32-byte server secret |
| `PAGESPEED_API_KEY` | Optional |
| `RANKFINDER_OLLAMA_URL`, `RANKFINDER_OLLAMA_MODEL` | Optional local AI backend |

Existing `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` names remain accepted as fallbacks. Keep the service role and encryption key on the server. Create the 32-byte encryption key with `openssl rand -base64 32` and keep it stable across restarts. Provider keys belong in the app's **API Keys** page.

## Run locally and verify

1. Install Node.js 22.13 or newer and run `npm ci` from this directory.
2. For an isolated real database, run `supabase start` with the Supabase CLI and Docker available. Use the project URL, anon/publishable key and service-role key from the local stack. Alternatively, use a staging Supabase project with the included migrations applied. Create an email/password user through the Supabase authentication administration UI.
3. Copy `.env.example` to `.env.local`, then set the connection values and encryption key. Run `npm run build` and `npm start -- -H 127.0.0.1`. Open [the local app](http://localhost:3000/). Sign in and save a provider key to run real checks.
4. Run `npm test` for mocked provider tests, import tests and SQL tests. Install a Playwright browser with `npx playwright install chromium` or set `PLAYWRIGHT_CHANNEL=chrome` for existing Chrome. Run `npm run build` then `npm run test:e2e`. The browser harness starts a local service and isolated fixtures on ports 4185 and 4186. It never calls either live SERP provider.

## Verification and deployment status

- TypeScript checks, the local Next.js production build, and all 21 automated tests passed. The final dependency audit reported 0 known vulnerabilities.
- The Chrome end-to-end test passed against the production build with isolated provider responses. It verified sign-in, per-user key management, CSV import, location selection and propagation to the provider and CSV, a second-page ranking, an individual provider failure, saved history, analytics averages and denial of a second user’s scan access. The browser test also injects an upstream HTTP 500. The app reports it on the affected keyword, saves the successful keyword, and finishes without returning a 5xx response from the ranking endpoint.
- Automated tests cover valid and invalid credentials for both providers, pagination beyond the first page, 100-result stopping, domain and URL normalization, mismatched and incomplete results, rate/credit and timeout handling, country and device, opt-in fallback, batch failure and cancellation, all three import formats, encrypted keys, history persistence, SQL ownership and analytics.
- No authorized live provider credentials or real Supabase project connection were supplied. Provider responses in the automated tests are mocks. A native local Supabase stack requires the Supabase CLI and Docker. The Render deployment configuration and connectivity to its real database were unavailable.
- No production changes were made. For a future approved deployment, connect Render to the confirmed RankFinder source, use a Node web service with the build and start commands above, set `APP_ORIGIN` to the HTTPS public URL, configure the server environment values, apply the reviewed migrations, and verify with an authorized account and providers. Keep the ranking route's streaming and time budget. Validate actual Render limits on the approved instance.

## Modified areas

- `package.json`, `package-lock.json`, `.gitignore`, `.env.example`, `playwright.config.ts`
- `src/app/page.tsx`, `src/app/tracker.tsx`, `src/app/RankTable.tsx`, `src/app/login/`, `src/app/api-keys/`
- `src/app/history/`, `src/app/analytics/`, `src/components/RankingChanges.tsx`, `src/components/RunAuditButton.tsx`, `src/components/AIRecommendations.tsx`
- `src/app/api/check-rank/`, `src/app/api/api-keys/`, `src/app/api/website-audit/`, `src/app/api/ai-recommendations/`, `src/app/api/chat/`
- `src/lib/`, `src/types/index.ts`, `src/middleware.ts`, `supabase/`, `tests/`
