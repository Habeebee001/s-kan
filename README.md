# Sōkan

Find potential. Start conversations.

A scouting and outreach workspace for agencies. React + Vite frontend, Express API, SQLite for local development and Turso/libSQL or PostgreSQL for hosted storage. Requires Node **22.13+** (`node:sqlite` is experimental on Node 22).

## Owner-only pilot

Sōkan now defaults to a private owner-only pilot. Multi-user access is **coming soon**; member access and public signup require explicit operator opt-in. Set `SOKAN_OWNER_EMAIL` to an existing account if ownership is ambiguous. Keep `SOKAN_MULTI_USER_ENABLED=false` in production. No account records are deleted.

Research and scheduling use typed niches and country/region locations instead of fixed lists. The current OSM provider is a bounded candidate-discovery tool, not an automatic activity or buying-intent verifier. Website design leads the initial offer; other development services remain upsells.

See [owner pilot, additional sources and MCP plan](docs/OWNER-PILOT.md) for current limitations and proposed—not connected—ad-library/MCP integrations.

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
- 70 API/security/database/research/integration tests, a real Chromium browser flow, and GitHub Actions CI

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

**Scout businesses** now uses key-free **OpenStreetMap / Overpass** discovery by default. Choose a supported category and up to three markets; Sōkan fetches up to ten mapped businesses within 2 km of each city centre, identifies missing website tags with published contact paths, saves run history and lets users save unverified candidates for review. No manual business entry or paid discovery key is required. Attribution and licence links travel into the CRM and CSV.

These are incomplete public map samples, **not verified active/no-website leads**. Mapped opening hours do not establish recent trading activity. Results have score 0 and `qualified:false`; `needsReview` is a separate flag. No emails are invented or treated as deliverability-verified. Public-service failure returns a real error; no sample data replaces results. Safeguards: 5 runs/workspace/day and 25/platform/day, up to 3×10 records/run; no unattended public-service jobs.

The Google adapter remains unit-tested but is disconnected from the live research route. Its prior CRM import path is blocked pending a data-rights redesign. Existing historical records are not silently deleted. OSM data is ODbL-licensed; preserve attribution and assess share-alike obligations before larger distributions/derived databases. The public discovery service is best-effort, not an SLA or a scalable bulk-data backend. No public Nominatim geocoder is used: cities have fixed centre coordinates.

Optional server configuration: `OPEN_DISCOVERY_ENABLED=true` (default unless explicitly false) and `OPEN_DISCOVERY_INSTANCE=primary` (`secondary` selects the other allowlisted instance; no automatic endpoint hopping on failures). For larger deployments, move to licensed/self-hosted inventory infrastructure rather than raising public-service usage.

## Full scouting API research

See [Scouting API research and connection blueprint](docs/SCOUTING_API_RESEARCH.md) for discovery, website verification, contact enrichment, mailbox/reply integration, autonomous workers, AI, required account configuration and phased acceptance criteria. **Important:** Google Places snapshot/import persistence requires a data-rights redesign before enabling real research; the existing 24-hour snapshot window is not general storage permission. Proposed integrations and environment variables in the blueprint are not yet implemented or connected.

## Integration implementation status

The **Integrations** page now reads an authenticated server-side configuration inventory; credentials are never returned. Server adapters exist for Foursquare search, Brave web search, Firecrawl public-page extraction, Hunter verification and structured AI draft suggestions. Hunter verification and OpenStreetMap discovery are wired to end-user workflows. The other new adapters have fixture tests but are not yet an end-to-end research pipeline.

Hunter verification uses an existing, tenant-owned lead email, requires explicit charge approval and stores the normalized verification status. Limits are 10 checks/workspace/day and 50/platform/day in UTC, transactionally reserved before calls. Failed/pending attempts consume the safety budget; there are no automatic retries. `valid` is a provider deliverability assessment, not consent, ownership proof or guaranteed delivery. No message is sent.

No provider keys have been configured or live-verified. Nylas OAuth/reply processing, Inngest workers, durable open-data inventory ingestion, and AI draft UI remain unimplemented. Do not add keys expecting those workflows to become complete. Google snapshot/import data rights block that provider only; the default OSM path preserves its own licence/attribution. See [deployment setup](docs/DEPLOYMENT.md).

## Tavily and Emailable workflows

The Integrations page now supports **Tavily website-search evidence** and **Emailable email verification**. Both use server-only Bearer credentials (`TAVILY_API_KEY`, `EMAILABLE_API_KEY`). Search uses basic depth, max five results, no generated answer/raw content and no automatic retries. Search queries are derived from a tenant-owned CRM lead, not arbitrary client queries. Results stay transient in the current browser view and are not saved as CRM facts or proof of website absence. Search caps: 5/workspace/day, 25/platform/day (UTC).

Emailable is the default verifier; Hunter remains a legacy option. Both share one persisted 10/workspace/day and 50/platform/day verification budget. Verification requires a sourced lead email and explicit credit approval. Emailable risky/unknown/incomplete/simulated responses never authorize deliverability; conservative checks also require negative accept-all, disposable, full-mailbox and no-reply flags. Verification does not prove contact ownership or consent. This workflow does not send email.

Optional operator-only connection smoke command: `node scripts/check-provider-connections.mjs` in an environment with the relevant secrets. It can consume **one Tavily search and one Firecrawl page extraction** and logs only provider status, never keys, results, account identities or mailbox contents. It does not publish Inngest events, generate AI text or send email. It is not part of CI or the normal build.

## Groq, Mistral, Firecrawl, Nylas and Inngest workflows

The Integrations page now includes the following implemented application workflows (superseding earlier “adapter pending” notes):

- **Groq / Mistral:** bounded JSON draft suggestions, fixed separate provider endpoints, server-owned CRM facts, validated evidence IDs, explicit credit approval and a reviewed-save action. Groq uses `GROQ_API_KEY`, never `OPENAI_API_KEY`. Model defaults can be changed with `GROQ_MODEL` / `MISTRAL_MODEL`. An AI response is a suggestion, not verified business research.
- **Firecrawl:** extract an owned lead's source URL after permission/credit approval. Text is escaped by React and remains transient. Target-site content rights are still required.
- **Nylas:** hosted OAuth with expiring, one-use user/workspace-bound state, isolated multi-mailbox grant mappings, configurable per-mailbox limits, contact-filtered recent message sync, raw-body HMAC webhooks and explicitly approved sending. Webhooks are deduplicated and do not persist message bodies. Full automatic threading/reply classification is not implemented.
- **Sending:** off by default. `OUTREACH_SENDING_ENABLED=true` enables the explicit send action only after operator activation. Requires a recent live deliverable verification, reviewed draft, lawful-basis confirmation, enabled authorized mailbox and global contact-claim checks. A unique persisted attempt ledger blocks sending the same draft twice, including after timeouts. Ambiguous outcomes require manual mailbox inspection, never blind retries. Limits: configured mailbox limit (1–25), 25/workspace/day and 100/platform/day; budget counters include attempts. Sender identity/legal footer must be included in the reviewed message. The app adds a reply-to-stop notice, not a substitute for jurisdiction-specific compliance.
- **Inngest:** official SDK signed `/api/inngest` endpoint, a 15-minute due-job dispatcher and bounded research worker. Schedule/cancel/status UI, persisted ledger, durable dedupe and no automatic provider retries. Research shares the interactive 5/workspace/day and 25/platform/day limits. This implements one-shot scheduled research, not repeating campaign schedules or automatic outreach. An interrupted Running job or uncertain dispatch is never retried automatically.

Provider authentication tests use synthetic fixtures. These tests do not prove a real credential is accepted, OAuth connectors are approved, grants are authorized, webhooks are registered, or Inngest has synced the app. Those external activation steps must be completed and live-tested before production readiness is claimed. The existing seven production provider secrets remain server-side; Groq's separate server variable is part of the rotation/activation checklist.
