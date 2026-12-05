# Full-app Vercel pilot deployment

## What is deployed

Vite builds the frontend into `dist`. `api/index.js` is a Node 22 serverless entry for the Express application. `vercel.json` routes all `/api` requests to that function and uses SPA fallback for other routes. Browser requests use relative URLs; there is no dependency on the Arena sandbox backend.

**Do not use Vercel `/tmp` SQLite for accounts.** The serverless entry refuses to initialize without `DATABASE_URL` or `POSTGRES_URL` and returns an explicit 503 setup response. The frontend presents that response as a database-connection setup screen. This is intentionally not a working login until a database is connected.

The initial deployment is available at https://sokan-lac.vercel.app/ (Vercel-assigned alias). `/api/deployment` reports deployment/configuration status without exposing secrets; it is not a database connectivity check. `/api/health` remains HTTP 503 until the database can initialize successfully.

## Finish connecting a database

1. Open the Sōkan project in your Zelvani Vercel team.
2. In **Storage**, create a **new, dedicated PostgreSQL database** (for example, Neon through Vercel Marketplace). Review provider pricing before confirming. Do not connect an unrelated application's database.
3. Connect the database to **Production and Preview**. Ensure the integration exposes `DATABASE_URL` or `POSTGRES_URL`. Keep generated credentials in Vercel, not chat or source files.
4. Redeploy the current Sōkan branch/commit. Environment changes do not update an already-built deployment's function environment automatically.
5. Visit `/api/health`. A successful connection returns HTTP 200 with `database: "postgres"`. The API initializes the pilot schema with a PostgreSQL advisory migration lock; action transactions use a shared database row lock to serialize reservations and JSON-workspace writes across function instances.
6. Test signup/login, a manually added synthetic business, CRM edits, drafts, logout/login, and duplicate-contact blocking with two accounts. Verify saved state survives a redeploy.

Defaults configured for this project: `ENABLE_DEMO=false`, `COOKIE_SECURE=true`. Keep Vercel deployment protection on for the private pilot. If Vercel asks you to sign in, use your Vercel account rather than sharing account credentials with testers.

If preview and production use the same database, they share users and contact claims. Prefer separate provider branches/databases when testing destructive changes. Existing local SQLite demo/test data is **not automatically migrated** to PostgreSQL.

## Owner account

No real owner password or superadmin account is created by a deployment. Public registration creates ordinary workspace owners, never a platform superadmin. Reserve your intended admin email until it is provisioned.

Use `npm run admin:provision` from a secure operator environment connected to this **same dedicated database**. Supply `DATABASE_URL`, `SOKAN_ADMIN_EMAIL`, `SOKAN_ADMIN_NAME`, and `SOKAN_ADMIN_PASSWORD` through the secret manager, not shell history or Git. Remove the provisioning secrets afterward. The command is not an HTTP endpoint and refuses a second superadmin.

## Operational limits

This is a private pilot, not a production-complete SaaS. Accounts, sessions, contacts and audit data persist in PostgreSQL once connected. Action writes are intentionally globally serialized: safe for pilot testing, not designed for high-volume scouting. Database-backed authentication limits persist across cold starts. Tenant scoping is application-enforced; PostgreSQL RLS and multi-member teams are not yet implemented.

Live discovery, mail delivery/reply sync, unattended workers, verified-email onboarding, recovery, data-retention tools, and automated off-host backup verification remain disabled/not implemented. Configure backup/retention with the database provider and prove restoration before real business data or public rollout. No mail-provider secrets are needed to test this batch.

## Verification

- `npm test`: SQLite API/security coverage plus PostgreSQL dialect/transaction compatibility using embedded PGlite by default, and serverless missing-database fail-closed behavior.
- Optional `SOKAN_TEST_POSTGRES_URL`: runs the PostgreSQL suite against an **empty, disposable PostgreSQL test database** instead of PGlite. Never point it at live data. CI supplies a disposable PostgreSQL service for network-driver/row-lock coverage.
- `npm run test:browser`: real Chromium test against a temporary local SQLite database.
- Tests explicitly clear inherited production database configuration before creating synthetic accounts. Tests do not send mail or call research sources.

A build or PGlite test is not proof that the external hosted database is connected. Verify the deployed health endpoint and account persistence after the connection is configured.
