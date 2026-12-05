# Sōkan implementation plan

## Batch 1 — working workspace (implemented)

Dashboard, demo lead records, CRM stages, research brief capture, template drafts, local persistence, CSV, API tests, CI. All non-live features labeled. Public Eagle Scout features used as requirements: Maps discovery, contact enrichment, website verification, qualification, CSV/Telegram delivery, seasonal research.

## Batch 2 — identity, tenancy, durable infrastructure (pilot foundation implemented)

Implemented locally: password accounts/session lifecycle, per-account server-scoped workspaces, operator-only superadmin provisioning and aggregate controls, public-research intake, transactional exact-match contact claims, global suppression, same-origin write guards, and isolation/security tests. See SECURITY.md for limits. PostgreSQL/RLS, provider identity matching, verified-email onboarding/recovery, managed backups and deployment hardening remain open.

### Target production architecture / remaining infrastructure

- Managed PostgreSQL and migrations; authenticated session/OAuth identity; verified owner onboarding. Never grant superadmin to the first arbitrary public signup.
- Tenant-scoped API authorization and database row-level policies. Membership roles: owner, admin, operator, reviewer. Test cross-tenant read/write denial for every route.
- Tables: users, workspaces, memberships, business_entities, source_evidence, tenant_leads, contact_points, contact_claims, suppression, mailboxes, campaigns, drafts, messages, reply_events, schedules, job_runs, audit_events.
- Shared business dedupe via source ID, canonical phone/domain and normalized name/address. Do not expose another tenant's identity or messages.
- Transactional global contact claim before queuing outreach, unique canonical contact constraint, enforced again at send time. Claims prevent concurrent sends from different tenants. Global opt-out suppression overrides all campaigns. Establish fair lead reservation/expiry and dispute policy with owner.
- Public business data still has privacy obligations; minimize collection, record provenance/lawful basis, honor deletion and retention limits. Country-specific outreach rules require review, particularly Canada consent rules, UK PECR, and UAE requirements.
- Encrypted secrets, rate limiting, CSRF/origin protections, input schemas, logging redaction, retention controls. Automated encrypted backups, point-in-time recovery and tested restores.

## Batch 3 — real scouting and qualification

- Approved Google Places integration first. Verify permitted use, field retention, attribution and provider costs. No bypassing logins, access codes, CAPTCHAs, or platform restrictions.
- Record exact source and retrieval timestamp for each claim. Discover only publicly available business contacts; distinguish official contacts from inferred identities. Never fabricate owner emails.
- Website state: verified owned site, directory/social-only, no site found, unknown. A missing provider field is not proof of no website. Search and recheck before qualification.
- Activity evidence: dated recent reviews, posts, listings, current hours; reject permanently closed businesses. Stale/unknown evidence goes to review.
- Explainable fit scoring: activity, reputation, service relevance, reachability, observed web gap. Budget is a hypothesis until buyer confirms; no guarantee of ability to pay.
- Later: permitted public ad-library signals, social research, seasonal opportunities, Telegram notifications. Provider cost caps and per-workspace quotas.

## Batch 4 — mailboxes and trustworthy outreach

- Gmail/Microsoft OAuth with encrypted refresh tokens and least-privilege scopes. Multiple mailboxes per workspace; per-account pacing and health checks. No credentials in browser storage.
- SPF/DKIM/DMARC sender verification, unsubscribe mechanism, business identity/postal address, bounce/complaint suppression, consent/lawful-basis checks, jurisdiction gates.
- Compose from evidence: genuine compliment, qualified observation, practical improvement, realistic benefit, permission to share a reference, one clear CTA. No fear tactics, invented lost sales, false familiarity, fake samples, or guaranteed AI recommendations.
- Human approval first. Transactional claim + suppression check immediately before sending; provider message IDs, idempotency keys, retry policy, dead-letter queue.
- Signed provider webhooks or secure incremental mailbox sync. Match replies by thread/message references, stop follow-ups on replies/opt-outs/bounces. Review uncertain classification; distinguish autoresponders.

## Batch 5 — unattended schedules and supervised agent

- Durable job queue and separate workers (not serverless timers). IANA time zones, daylight-saving behavior, schedule pause, idempotency, overlap locks, missed-run policy, retries, spend caps, run history and alerts.
- Agent tools use tenant authorization, scoped provider access, evidence citations, strict output schemas and action audit. Untrusted web/email content cannot issue tool instructions.
- Agent proposes qualification, drafts, reply labels and next steps. Human approval required for sending until validated policy controls are explicitly enabled. Sensitive replies and pricing commitments stay human-owned.
- Measure qualified prospects, verified contact rate, delivery, reply type, positive replies, meetings, conversions, opt-outs and complaints. Never treat email opens as reliable buyer intent.

## CI/CD release gates

CI runs install, production build, API tests and dependency audit. Before public deployment add end-to-end accessibility/mobile tests, authentication/tenant isolation tests, database migration checks, secret scanning and job/mail idempotency tests. Use staging with synthetic contacts and a mail sandbox. Deployment requires managed database, worker host, secret store, backup/restore proof, health/observability, and rollback procedures. Vercel can host a frontend/API tier after backend storage and workers are separated; this local SQLite server should not be deployed unchanged to an ephemeral filesystem.

## Owner decisions needed next

Verified admin identity; agency name/domain, postal address and authentic reference samples; initial niche/cities; website offer/pricing; chosen discovery provider and budget; mailboxes and sending limits; hosting/DB preference; jurisdiction-specific outreach policy. No passwords or tokens in chat.

## Hosted pilot deployment update

A separate Sōkan Vercel project is prepared with a Node 22 API entry, PostgreSQL adapter, serialized database-backed contact/workspace writes, shared authentication throttling and fail-closed database setup screen. SQLite remains local-only. PostgreSQL compatibility tests run on embedded PGlite; CI can exercise a disposable PostgreSQL service. The dedicated hosted database connection, real deployment persistence checks and backup/restore proof are pending owner setup. See DEPLOYMENT.md.

## Turso deployment update

Turso/libSQL is now an alternative hosted adapter with primary write transactions, schema initialization, fail-closed URL/token validation, provider-specific diagnostics and multi-process local libSQL regression tests. The database URL is configured in Vercel; a server-side TURSO_AUTH_TOKEN is still required before cloud connectivity and deployed persistence can be verified. PostgreSQL remains available but is not a fallback for a partial Turso configuration.

## Research/navigation update

Added favicon, independently scrollable sidebar, functional workspace-settings selector, explicit signup/cookie confirmation, trusted Vercel-origin handling, and dedicated research workspace. A bounded Google Places (New) search adapter now supports multiple cities, recent-review/activity qualification, provider-source evidence, per-workspace run history, shortlisting and CRM import. Provider setup is still required; no live Google account has been used. Tests use isolated server fixtures, never fabricated results in the deployed product. Foreground search is not scheduled/background scouting, and Places does not supply emails. Data-retention/Google attribution requirements need owner review before real usage.

## Reference alignment and immediately usable discovery

Revisited the public Eagle Scout reference. Its advertised flow is niche/city → Maps extraction → website/contact enrichment → qualification → Telegram/CSV, plus seasonal suggestions. The public site does not expose its source code, service credentials or private integration API. No access-code bypass, private data access or copied credentials is attempted.

Sōkan now supplies a key-free interactive discovery alternative with 14 supported categories and 16 supported markets, server-owned unverified candidate imports, persisted history and attributed CSV export. It is deliberately not presented as feature parity: active-business confirmation, broad website verification, enrichment for missing contacts, Telegram delivery, seasonal intelligence, autonomous schedules and mailbox/reply handling remain unfinished. Existing paid-provider adapters still need real credentials plus workflow implementation. This work removes the paid-key prerequisite from initial research without fabricating credentials or evidence.
