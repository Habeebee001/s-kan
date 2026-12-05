# Account isolation and contact protection — batch 2

## Implemented trust boundaries

- Each authenticated user is tied to one workspace in the database. The server obtains the workspace exclusively from the verified session, never from a caller-supplied workspace ID.
- Reads/writes use that workspace. Lead IDs supplied from another workspace return 404. Authentication responses never return password hashes, session token hashes or workspace-private records.
- Public signup explicitly selects ordinary membership; it does not pass role fields to the account-creation service. Superadmin provisioning is an operator-only CLI and cannot happen through HTTP. Existing ordinary accounts are not silently promoted.
- Session cookies contain 256-bit random secrets; only hashes are stored. Cookies are HttpOnly, SameSite=Lax, secure on HTTPS forwarded requests or with COOKIE_SECURE=true. Seven-day absolute expiry; logout deletes the corresponding session.
- All API writes require JSON plus a custom request header. Explicit cross-site fetch metadata and mismatched Origins are rejected. No CORS permission is emitted. Set APP_ORIGIN to your actual HTTPS origin when the reverse proxy rewrites Host. Only use trusted TLS proxies.
- Production anonymous access is disabled unless ENABLE_DEMO=true. Demo data and contact registry scope are separate from private accounts. Requests marked as private cannot silently write into the demo after session expiry.

## Contact registry

Identity keys: canonical email and normalized name/city/country, hashed before storage. Email normalization is conservative (case folding; no unsafe provider-specific alias stripping). Hashes are not a substitute for encrypted storage and can be guessed by an attacker with database access.

A write transaction serializes lookup + claim insertion + workspace update. Local SQLite uses BEGIN IMMEDIATE; hosted PostgreSQL locks a shared pilot write-lock row before any workspace action. PostgreSQL schema startup is serialized with an advisory migration lock. Claims are permanent in the current pilot. Reserving, drafting and marking an outreach stage all enforce claim ownership; recording do-not-contact suppresses matching keys globally. Suppression is intentionally monotonic through the API. Never infer consent from a successful claim.

Do-not-contact propagation is currently based on a user's manual record, not an independently verified recipient opt-out webhook. A public multi-user rollout needs verified users, abuse controls, suppression dispute handling and a supervised administrative review process. Existing draft text can still be viewed for audit; future sending must revalidate suppression and claims at send time. No sender exists now.

Exact-match identity is an initial guard, not proof all duplicates are eliminated. Source IDs/phones, address normalization, entity aliases/branches and reviewed fuzzy matching remain future work. Registry lookup reveals availability only for a business the user has entered; never expose a list of another tenant's contacts or claimants.

## Release blockers

- Email ownership verification, account recovery, stronger operator recovery, optional MFA and team invitations.
- Managed durable database, proper migration history and rollback, PostgreSQL row-level policies before scaling. Current schema upgrades use idempotent startup DDL; original demo state is copied into the new workspace table without importing demo data into user accounts.
- Per-user quotas, distributed rate limiting, observability, brute-force and signup abuse controls. This pilot is not designed for untrusted high-volume public traffic.
- Off-host encrypted backups with retention, scheduled snapshots and a demonstrated restore. Copying a live SQLite main file without coordinating WAL is not a safe backup procedure.
- Encrypted storage volume and managed secrets. File permissions are restrictive but database content is not itself encrypted.
- Expanded browser/a11y coverage, hardened production CSP/headers suited to the hosting environment, operational alerting and externally protected audits.
- Approved discovery providers; permitted public data use; evidence timestamps, lawful-basis records, suppression import, privacy notice, retention and deletion tooling.
- OAuth mailbox integration, sender authentication, legal outreach checks, per-mailbox pacing and signed reply/bounce/complaint webhooks. Do not add real sending as a raw action on this API without send-time guard checks and an idempotent worker.

## Verification

`npm test` covers demo actions plus authentication, empty private workspaces, cross-workspace reads/writes, ignored privilege/tenant payload injection, password/session storage, logout/expiry, CSRF guards, concurrent claims, normalized entity conflicts, global suppression, source validation and superadmin access.

The local test suite uses temporary databases and fictional `.example` contacts. It neither scrapes nor sends mail. A real headless Chromium check also passes signup, manual intake, prospect claim, draft creation, reload persistence, logout and mobile viewport checks against a temporary database. Broader accessibility, browser compatibility and adversarial UI coverage remain release work.

## Vercel adapter update

PostgreSQL support and a Vercel serverless entry are implemented. No SQLite fallback is permitted on Vercel, and missing/unreachable database configuration returns 503 without accepting account writes. Authentication throttling is now database-backed. PostgreSQL RLS, managed backup/restore verification and account-verification/recovery are still release work. See DEPLOYMENT.md for infrastructure setup and testing limitations.

## Turso adapter update

Hosted storage now also supports standard Turso/libSQL with a server-only HTTPS client. Complete URL + token configuration is required; partial Turso setup cannot fall back to PostgreSQL or SQLite. Vercel deployment diagnostics reveal only provider/configuration flags, never tokens or database URLs.

Business-action transactions use libSQL primary write transactions and force lazy BEGIN/lock acquisition before application reads. All related queries use the same transaction context. No callback/commit retry is allowed after work starts. The local test suite uses two processes with separate native libSQL connections for reservations, tenant access and persistence; Turso Cloud HTTP connectivity, credentials, provider timeouts and redeploy persistence must still be verified after the real token is installed.
