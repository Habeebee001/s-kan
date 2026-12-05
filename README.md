# Sōkan

Find potential. Start conversations.

A scouting and outreach workspace for agencies. React + Vite frontend, Express API, SQLite for local development and Turso/libSQL or PostgreSQL for hosted storage. Requires Node **22.13+** (`node:sqlite` is experimental on Node 22).

## Run

```sh
npm ci
npm run dev
```

Open port 3000. The server binds to `0.0.0.0` for preview hosting. Development opens a **shared sample demo**; use the top-bar **Demo · Sign in** button or Settings to create a separate account. New accounts start empty, not with shared demo records.

```sh
npm run build
npm test
npm run test:browser
npm start
```

Production requires login by default. `ENABLE_DEMO=true` explicitly enables the shared demo. `ENABLE_DEMO=false` disables it in development as well. See `.env.example` for available configuration; the server reads environment variables, not `.env` files automatically.

`PORT` defaults to 3000; `DATA_DIR` defaults to `data`. Storage is ignored by Git and preserved on restart if the directory remains available. Preview storage is **not a backup**. Do not deploy this SQLite process onto an ephemeral/serverless filesystem.

## Working features

- Responsive dashboard, search/market/stage filters, prospect details, CSV export (including formula-prefix escaping)
- CRM stages, activity history, editable outreach drafts, schedule briefs with IANA time zones
- Password signup/login, logout/revocation, seven-day expiring server-side sessions
- Salted scrypt password hashes; random HttpOnly/SameSite cookies; hashed session tokens at rest
- Server-enforced per-account workspace scope for all prospect, draft, settings and schedule operations
- Same-origin JSON write guard, no CORS, bounded authentication attempt limiting
- Manual intake of public business research with HTTP(S) source links and website-status uncertainty
- Atomic global contact claims when reserving, saving drafts, or manually recording outreach stages
- Global suppression blocks subsequent claims and drafts; changing a local stage does not clear suppression
- Operator-provisioned superadmin with aggregate platform counts/security events, not access to other users' message bodies
- 62 API/security/database/research/integration tests, a real Chromium browser flow, and GitHub Actions CI

## Superadmin setup

**No real superadmin account has been created for the owner.** Public registration always grants the ordinary `member` role with ownership of that account's workspace. Request payloads cannot choose a platform role.

Provision your owner account **before registering that email in the public UI**:

1. Use your host's secure secret manager or secure shell to supply `SOKAN_ADMIN_EMAIL`, `SOKAN_ADMIN_NAME`, and `SOKAN_ADMIN_PASSWORD` (12–256 characters). Do not put real passwords in Git, documentation, shell command history, or chat.
2. Run `npm run admin:provision` against the same Turso/PostgreSQL credentials (or local `DATA_DIR`) as the application.
3. Remove those provisioning secrets from the environment and sign in through the UI.

The command refuses to create a second superadmin or reuse an existing email. Account recovery and role changes currently require a controlled operator workflow; there is no public promotion endpoint.

## Duplicate-contact policy in this batch

Global keys are SHA-256 digests of normalized email and normalized business name/city/country. A database transaction (SQLite `BEGIN IMMEDIATE` locally; Turso primary write transactions or PostgreSQL row-lock serialization when hosted) checks and inserts both keys before saving a claim/draft. Two workspaces researching the same exact-match business can keep their own notes, but only one can reserve it for outreach. Other users see only **Unavailable**, not claimant identity. Private and demo registries are separate.

Claims do not expire or release automatically in this batch; this favors duplicate prevention over reassignment. An operator-reviewed release/dispute policy is still required. Exact matching is not universal entity resolution: misspelled locations, branches, aliases and entirely different contacts can evade it. Provider place IDs, canonical phone numbers and reviewed fuzzy matching are planned. A future mail sender must recheck claims and suppression immediately before sending, including already-saved drafts.

## Still disabled / not implemented

No unrestricted scraping, email sending, mailbox connections, reply synchronization, automatic schedule execution, AI inference, or automated backups. Google Places research is implemented but requires an owner-configured API key and enabled provider billing; it has not been validated against a live Places account. Manually entered prospects are unscored and unverified, not automatically qualified. All seeded sample emails end in `.example`. No messages have been sent.

This remains a **pilot foundation, not a production-ready SaaS**. Before public rollout: verified-email onboarding/recovery, PostgreSQL RLS and expanded live-driver isolation coverage, per-user quotas/abuse prevention, team membership, encrypted managed backups/restoration tests, TLS and secure-cookie configuration, privacy/retention/deletion workflows, provider OAuth and compliance review. SQLite credentials/contact records are protected by local file permissions, not database encryption at rest; use an encrypted storage volume. Authentication rate limits now use database-backed fixed windows, shared across function instances. Superadmin events are local audit records, not tamper-proof external logs.

The previous Eagle Scout public homepage was reviewed as product inspiration. Its authenticated code/data were not accessed, recovered, or copied.

See [implementation plan](docs/IMPLEMENTATION_PLAN.md) and [security/release notes](docs/SECURITY.md). The Vercel project and serverless adapter are prepared. Hosted access fails closed until its dedicated Turso or PostgreSQL database is connected. See [Vercel deployment setup](docs/DEPLOYMENT.md).

## Browser verification

`npm run test:browser` builds the UI and runs headless Chromium against an isolated temporary database. It checks demo entry, signup, private business intake, claim reservation, UUID-based draft creation, persistence after reload, logout and mobile viewport overflow. Browser network requests are restricted to the local test server. Chromium is supplied by a development dependency; the browser script targets Linux x64 CI/sandbox environments. Temporary accounts and data are deleted when it exits.

## Hosted database adapters

For **Turso**, configure `TURSO_DATABASE_URL` (plain `libsql://` URL) and `TURSO_AUTH_TOKEN` (Sensitive) in Vercel, then redeploy. The server uses the HTTP libSQL client and primary write transactions. Both credentials stay server-side. Partial Turso configuration fails closed instead of connecting to another database.

PostgreSQL remains supported via `DATABASE_URL` or `POSTGRES_URL`. If either Turso setting is present, Turso takes priority. With no hosted settings, standalone local runs use SQLite; Vercel never falls back to SQLite.

Turso adapter tests use temporary local libSQL files and two independent server processes, exercising persistence, workspace isolation, concurrent reservations, rollback, and missing-token diagnostics. These do **not** prove connectivity to your Turso Cloud database. PostgreSQL tests use embedded PGlite locally and a disposable PostgreSQL service in CI. All tests clear inherited cloud database credentials and never send outreach messages.

## Business research

**Scout businesses** is now a dedicated provider-backed research workspace, separate from the CRM. Configure `GOOGLE_PLACES_API_KEY` as a Sensitive server-side Vercel variable, enable **Places API (New)** and billing in Google Cloud, and redeploy. Review Google’s current usage, attribution and permitted retention requirements before real use. Reviews and phone/website fields can trigger higher billing tiers; provider calls are not free or unlimited. Restrict the key to the Places API, not HTTP referrers for this server-side client.

A run searches up to three city/country locations (10 results per location) and shortlists operational businesses with a returned review in the past 90 days and no returned website field. Unknown activity, closed businesses and existing websites are excluded from the shortlist but visible for review. This does not prove website absence, owner identity or ability to pay. No email is guessed; Places generally supplies phone contact paths, not owner email. Phone-only leads cannot receive email drafts. Shortlist imports preserve provider provenance and join existing deduplication rules (place ID/phone plus normalized identity).

Runs persist per workspace, with a 5-run daily workspace cap and 25-run platform cap to contain costs. Foreground runs require the tab/request to remain open; saved schedules do not execute automatically. Provider snapshots older than 24 hours are hidden and cannot be imported; run history is pruned on new runs. This is not full provider-data deletion/retention enforcement: imported records and existing stored snapshots need a production purge policy and provider terms review before rollout. Automated email enrichment, broad web/ad-library research, scheduled workers and AI agents remain future work.

## Full scouting API research

See [Scouting API research and connection blueprint](docs/SCOUTING_API_RESEARCH.md) for discovery, website verification, contact enrichment, mailbox/reply integration, autonomous workers, AI, required account configuration and phased acceptance criteria. **Important:** Google Places snapshot/import persistence requires a data-rights redesign before enabling real research; the existing 24-hour snapshot window is not general storage permission. Proposed integrations and environment variables in the blueprint are not yet implemented or connected.

## Integration implementation status

The **Integrations** page now reads an authenticated server-side configuration inventory; credentials are never returned. Server adapters exist for Foursquare search, Brave web search, Firecrawl public-page extraction, Hunter verification and structured AI draft suggestions. Only Hunter is wired to a new end-user workflow in this batch (in addition to the existing Google discovery workflow). The other new adapters have fixture tests but are not yet an end-to-end research pipeline.

Hunter verification uses an existing, tenant-owned lead email, requires explicit charge approval and stores the normalized verification status. Limits are 10 checks/workspace/day and 50/platform/day in UTC, transactionally reserved before calls. Failed/pending attempts consume the safety budget; there are no automatic retries. `valid` is a provider deliverability assessment, not consent, ownership proof or guaranteed delivery. No message is sent.

No provider keys have been configured or live-verified. Nylas OAuth/reply processing, Inngest workers, durable open-data inventory ingestion, and AI draft UI remain unimplemented. Do not add keys expecting those workflows to become complete. Google snapshot/import data rights remain a launch blocker. See [deployment setup](docs/DEPLOYMENT.md).
