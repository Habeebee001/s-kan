# Full-app Vercel pilot deployment

## What is deployed

Vite builds the frontend into `dist`. `api/index.js` is a Node 22 serverless entry for the Express application. `vercel.json` routes all `/api` requests to that function and uses SPA fallback for other routes. Browser requests use relative URLs; there is no dependency on the Arena sandbox backend.

**Do not use Vercel `/tmp` SQLite for accounts.** The serverless entry refuses to initialize without a complete Turso or PostgreSQL configuration and returns an explicit 503 setup response. The frontend presents that response as a database-connection setup screen. This is intentionally not a working login until a database is connected.

The initial deployment is available at https://sokan-lac.vercel.app/ (Vercel-assigned alias). `/api/deployment` reports deployment/configuration status without exposing secrets; it is not a database connectivity check. `/api/health` remains HTTP 503 until the database can initialize successfully.

## Finish connecting Turso (selected provider)

1. Create a new dedicated **standard libSQL-compatible database** in Turso, in a US East region close to the Vercel function. Do not enable the separate TursoDB engine for this adapter.
2. Set **`TURSO_DATABASE_URL`** to the plain `libsql://` URL from Turso in the Sōkan Vercel project. Do not paste a Markdown hyperlink or replace its scheme with `http://`.
3. Generate a database-scoped read/write token in the Turso dashboard. It needs DDL permissions for initial schema creation. Add it as **`TURSO_AUTH_TOKEN`**, type **Sensitive**, in **Vercel → Zelvani → sokan → Settings → Environment Variables** for **Production and Preview**. Never share it in chat or Git and never prefix server credentials with `VITE_`.
4. Redeploy the current Sōkan branch/commit after adding the token. Environment changes do not update an existing deployment's function environment automatically.
5. Visit `/api/deployment`: `databaseConfigured: true` means both settings exist, **not** that they were verified. `/api/health` must return HTTP 200 with `database: "turso"` to prove the deployed application initialized its database.
6. Keep `SOKAN_MULTI_USER_ENABLED=false` for the owner pilot; verify owner login and closed registration. In an isolated test deployment only, enable multi-user access to test signup/login, a manually added synthetic business, CRM changes, a draft, logout/login, and competing contact claims with two accounts. Verify saved state survives a redeploy. The tables are initialized automatically on the first successful database connection; no SQLite-file upload is needed. Existing local accounts/leads are not migrated automatically.

### PostgreSQL alternative

Connect a **new, dedicated PostgreSQL database** (for example, Neon) and supply `DATABASE_URL` or `POSTGRES_URL`. Clear both Turso variables if intentionally switching to either hosted database. A partial Turso configuration must fail closed, not silently switch storage. PostgreSQL initialization uses an advisory migration lock; workspace writes use a shared row lock. On successful health check the database kind is `postgres`.

Defaults configured for this project: `ENABLE_DEMO=false`, `COOKIE_SECURE=true`. Keep Vercel deployment protection on for the private pilot. If Vercel asks you to sign in, use your Vercel account rather than sharing account credentials with testers.

If preview and production use the same database, they share users and contact claims. Prefer separate provider branches/databases when testing destructive changes. Existing local SQLite demo/test data is **not automatically migrated** to either hosted database.

## Owner account

No real owner password or superadmin account is created by a deployment. Public registration creates ordinary workspace owners, never a platform superadmin. Reserve your intended admin email until it is provisioned.

Use `npm run admin:provision` from a secure operator environment connected to this **same dedicated database**. Supply the selected database credentials (`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`, or `DATABASE_URL`), plus `SOKAN_ADMIN_EMAIL`, `SOKAN_ADMIN_NAME`, and `SOKAN_ADMIN_PASSWORD` through the secret manager, not shell history or Git. Remove the provisioning secrets afterward. The command is not an HTTP endpoint and refuses a second superadmin.

## Operational limits

This is a private pilot, not a production-complete SaaS. Accounts, sessions, contacts and audit data persist in the selected hosted database once connected. Action writes are intentionally globally serialized: safe for pilot testing, not designed for high-volume scouting. Database-backed authentication limits persist across cold starts. Tenant scoping is application-enforced; PostgreSQL RLS and multi-member teams are not yet implemented.

Live discovery, mail delivery/reply sync, unattended workers, verified-email onboarding, recovery, data-retention tools, and automated off-host backup verification remain disabled/not implemented. Configure backup/retention with the database provider and prove restoration before real business data or public rollout. No mail-provider secrets are needed to test this batch.

## Verification

- `npm test`: SQLite API/security coverage, local libSQL adapter coverage across two server processes, PostgreSQL compatibility, and missing-database/token fail-closed behavior. libSQL test transactions use dedicated native connections, corresponding to isolated HTTP transaction streams; no local libSQL file or test override is used on Vercel.
- Optional `SOKAN_TEST_POSTGRES_URL`: runs the PostgreSQL suite against an **empty, disposable PostgreSQL test database** instead of PGlite. Never point it at live data. CI supplies a disposable PostgreSQL service for network-driver/row-lock coverage.
- `npm run test:browser`: real Chromium test against a temporary local SQLite database.
- Tests explicitly clear inherited production database configuration before creating synthetic accounts. Tests do not send mail or call research sources.

A build, local libSQL test, or PGlite test is not proof that the external hosted database is connected. Verify the deployed health endpoint and account persistence after the connection is configured.

## Turso transaction boundaries

The server uses `@libsql/client/http`, not embedded replicas or a Vercel-local database file. Each business action opens a primary `write` transaction (BEGIN IMMEDIATE semantics), forces lock acquisition before reading, and uses AsyncLocalStorage to keep all subsequent reads/claim inserts/workspace updates on that transaction. Busy/locked acquisition may retry before application work; callbacks and commit acknowledgments are never automatically replayed. Keep transactions short and SQL-only, within provider transaction lifetime limits. Schema creation uses an atomic, idempotent write batch.

Transient network failures or lost commit acknowledgments require inspection before a user repeats a non-idempotent action; full action idempotency remains release work. Database-scoped tokens should be rotated through Vercel and followed by redeployment. Backup/retention and restoration still need provider configuration and verification. No superadmin is created automatically by connecting a database.

## Research provider setup

The database is independent of the research provider: a working Turso connection does not enable business discovery. Add `GOOGLE_PLACES_API_KEY` as Sensitive in Production/Preview, enable **Places API (New)** and billing in your Google Cloud project, and restrict the server key to that API. Review current provider fees, branding/attribution and content-retention rules before real use; the review/phone fields may incur higher pricing tiers. Do not put keys in chat or `VITE_*` variables. Redeploy after configuring.

The first research implementation is a foreground API search over up to three cities, not unattended scouting or universal web scraping. No email enrichment is connected. The UI and API fail explicitly without the key and never substitute sample leads. CI uses a test-only injected fetch fixture; no paid external searches occur in tests.

## Workspace access diagnostics

The workspace selector in the sidebar now opens account/workspace settings; the navigation list has its own vertical scroll area. Signup creates an ordinary private workspace; no default superadmin password exists. The current pilot is owner-only: use **Sign in** with the existing owner account. **Create account** is shown only when an operator explicitly enables multi-user access and signup. Server cookies must be allowed. A login response is followed by a session check, and cookie/session confirmation errors are no longer silently treated as success. Origin validation supports trusted Vercel deployment environment hostnames while rejecting arbitrary client-supplied forwarded hosts. Browser checks cover the full-page login gate and a short viewport’s sidebar controls. If a real deployed session still fails, collect the visible error and request HTTP status, not passwords or cookie values.

## Integration adapters and verification workflow (December 2026)

Open **Integrations** after signing in to see required variable names and missing configuration. Status is configuration-only, not an outbound credential probe. `configured_unverified` must not be interpreted as an authenticated, billable provider connection. This endpoint exposes neither key values nor mailbox data.

For the newly wired **Hunter email verification** workflow:
1. Create a Hunter account, choose an appropriate API plan and review credit costs/data processing terms.
2. Set `HUNTER_API_KEY` as a Sensitive server environment variable in Vercel (Production; use separate restricted test credentials for Preview).
3. Redeploy. Choose an existing email-bearing lead in Integrations and approve the provider credit charge.
4. Inspect the returned normalized status; invalid, unknown, accept-all, disposable, webmail or pending are not automatically marked deliverable. A pending response can be manually checked again later and counts against the request budget.

Foursquare (`FOURSQUARE_API_KEY`), Brave (`BRAVE_SEARCH_API_KEY`), Firecrawl (`FIRECRAWL_API_KEY`), and AI (`OPENAI_API_KEY`, `OPENAI_MODEL`) now have internal server adapters with isolated tests. They are not yet connected into a durable scouting pipeline or user-triggered paid endpoints. Do not activate Google discovery for CRM persistence until its data-rights redesign is complete. Public-page extraction URL screening is defense-in-depth; it is not a replacement for extractor-side DNS/redirect/SSRF protection or site permissions.

Nylas and Inngest are shown as not implemented even if keys are set. No OAuth callback/worker URL has been registered, and no platform account or subscription has been purchased automatically. Database backup/restore is not provided by these integrations. Keep sending off until grant ownership, webhook signatures, consent/compliance, suppression and send reconciliation are implemented and tested.

## Current default: key-free public discovery

The current `/api/research/run` uses OpenStreetMap/Overpass, **not Google Places**. Earlier Google setup notes describe the retained adapter, not the active route. No paid key is needed to enable the public mode. `OPEN_DISCOVERY_ENABLED=true` and `OPEN_DISCOVERY_INSTANCE=primary` are valid non-secret settings; setting the enable flag to false provides an operator kill switch. The primary and secondary endpoints are fixed allowlisted public Overpass instances. Switching is manual, not retry-based quota evasion.

Only foreground, authenticated category/market searches are enabled: fixed city centres, 2 km radius, up to 10 results/city and 3 cities/run. Public-service timeout is 7 seconds/city, bounded within the Vercel 30-second request limit. Keep 5 runs/workspace/day and 25/platform/day. This mode has no service-level guarantee and has not been live-provider-validated from the restricted development sandbox; fixtures cover the API and import path. Check an explicit small run from the production UI to verify provider availability. Do not claim that a health flag is a successful real search.

The UI explicitly labels activity/website absence as unverified, preserves OpenStreetMap attribution and ODbL links, and imports only server-owned OSM candidates with no website tag and a returned contact path as **New / needs review**, not Qualified. CSV includes provenance, attribution and licence. Review ODbL obligations before distributing large combined datasets. This is an initial discovery mode, not equivalent to Eagle Scout's advertised enrichment or active-business qualification. Scheduled/background public queries are not enabled.

Google snapshot imports are blocked. Existing stored records are not automatically purged; audit prior Google data before distribution. New OSM imports retain their provider identity prefix to avoid collisions with other sources.

## Tavily / Emailable credential batch

Production Sensitive variable storage now covers Tavily, Emailable, Firecrawl, Mistral, Nylas and both Inngest keys. These were explicitly supplied for connection setup. No secret values are in repository files or test fixtures; rotate chat-exposed values directly in the provider dashboards and Vercel. Preview does not receive these new production credentials.

The credential labeled OpenAI has an apparent provider-prefix mismatch and was neither stored as OpenAI nor sent to any provider. Confirm its issuer through the provider dashboard; do not paste it again. Mistral storage and a metadata smoke check do not implement an AI inference adapter. Nylas grant-list authentication does not implement mailbox OAuth, callbacks or reply processing. Inngest keys do not create or register a worker.

The new `/api/integrations/tavily/search` and `/api/integrations/emailable/verify` endpoints require authentication, same-origin JSON, a tenant-owned lead and explicit provider-credit approval. Tavily results remain transient; raw search snippets are discarded. Emailable test keys are explicitly marked simulated and never treated as live deliverability approval. The existing Hunter route shares the verification budget to prevent bypass by switching providers.

The Tavily setup guide was reviewed. Sōkan follows its REST application-integration path rather than installing global CLI/agent tools or changing the development environment. A real provider smoke command is available as an explicit operator action, separate from normal builds and CI. Record its outcome separately from fixture tests; do not infer credential validity from presence in Vercel.

## Provider workflow implementation batch (Groq confirmed)

This batch supersedes the previous storage-only status for Mistral, Nylas and Inngest. See `server/provider-routes.js`, `server/provider-jobs.js`, and `src/provider-workflows.jsx`. Groq and Mistral have separate native REST endpoints and validated suggestion workflows; Firecrawl has a source-page extraction workflow. The old OpenAI adapter remains a legacy, separate integration and never receives the Groq key.

### Activation after credential rotation

1. Rotate the seven provider secrets already stored in production. Set the confirmed Groq credential under **GROQ_API_KEY** as a Sensitive server variable. It was not stored under OpenAI and no OpenAI requests have been made with it. Do not paste rotated secrets into chat or Git.
2. For Nylas, configure `NYLAS_CLIENT_ID` from the existing application, region (`NYLAS_REGION=us` or `eu`), and registered callback `https://sokan-lac.vercel.app/api/integrations/nylas/callback`. The callback environment variable has been set in production. Register `/api/webhooks/nylas` for message.created, grant.deleted and grant.expired and store the provider-issued `NYLAS_WEBHOOK_SECRET` as Sensitive. A random local secret does not establish a provider subscription. Authorize each mailbox through the app; arbitrary browser-provided grant IDs cannot attach mailboxes.
3. Sync **https://sokan-lac.vercel.app/api/inngest** in the existing Inngest environment. The SDK uses `INNGEST_SIGNING_KEY` to authenticate callbacks and `INNGEST_EVENT_KEY` to publish events. Check both research-worker and cron-dispatcher registration. The 15-minute cron is registered with Inngest, not Vercel cron. Keys alone do not sync the app.
4. Redeploy, run operator connection checks, then test real authorized flows: search, extraction, both AI providers, verify an approved address, OAuth, contact-filtered reply sync, a queued research job and signed webhook reception. The CLI metadata smoke command does not replace these workflow checks.
5. Keep **OUTREACH_SENDING_ENABLED=false** until a controlled send to an address you own has been reviewed and authorized. Then enable it deliberately. There is no background sender.

### Failure and recovery semantics

The database migration adds isolated mailbox mappings, expiring OAuth states, job ledger, delivery-attempt ledger and webhook-event dedupe. Existing data is retained. Running research jobs remain locked if a process dies during provider access; uncertain event publications remain `Dispatch uncertain`. Review provider logs before creating replacement jobs. A send attempt is persisted before network access, and the same draft cannot be retried even after an error. Inspect the actual mailbox before any replacement action. This intentionally sacrifices automatic retry/liveness to prevent repeated sends and repeated provider charges.

The SDK depends on `zod/v3`; the maintained Zod 4 package exports that compatibility path. An npm override selects patched Zod 4 while preserving that path; glob/minimatch overrides address transitive advisories. CI exercises SDK production signature rejection and application startup; audit must remain clean. Review overrides when upgrading the SDK.

No live-provider acceptance, external OAuth connector approval, provider subscription registration or successful Inngest execution is implied by the fixture tests. Legacy saved scouting briefs remain separate from the new executable one-shot research queue. Full repeating autonomous campaigns, evidence-backed active/no-website qualification and backup restore remain distinct work.
