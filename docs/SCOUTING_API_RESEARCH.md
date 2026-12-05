# Sōkan scouting API research and connection blueprint

Research date: 5 December 2026. This is an implementation recommendation, not a statement that these integrations are connected. Existing code was inspected; Google Places is the only implemented discovery adapter. No paid accounts were opened, credentials requested, or live paid searches executed for this research. Vendor pricing and permissions must be reconfirmed against the purchased plan.

## 1. Recommended stack

| Need | Recommended choice | Role and connection requirement | Sōkan status |
|---|---|---|---|
| Durable business inventory | Foursquare OS Places, or a negotiated POI data licence | Open dataset ingestion/indexing; retain required Apache licence/NOTICE. Hosted Foursquare API is a separate product whose contract needs review. | Not implemented |
| Optional interactive listing lookup | Google Places API (New) | Existing server adapter; Cloud project, Places API enabled, billing, restricted server key. Not a licence to build/export a permanent prospect database. | Adapter implemented, key absent; retention/import redesign required before real use |
| Independent website discovery | Brave Search API with suitable storage rights | Search business name + city + phone; inspect identity matches, candidate domains and social/contact links. Standard plan results should remain transient; durable evidence requires appropriate rights. | Not implemented |
| Public-page extraction | Firecrawl v2, optional | Read a small number of permitted public contact/about pages and extract published business contacts with source URLs. Does not grant rights to scrape a target or bypass login. | Not implemented |
| Email enrichment/verification | Hunter API v2 | Search known companies/domains, find named contacts where justified, verify an already sourced address. Cannot promise owner email for a domainless business. | Not implemented |
| Multiple mailboxes + replies | Nylas v3 | User-authorized mailbox grants; Google/Microsoft provider setup, hosted OAuth and signed inbound webhooks. | Not implemented |
| Autonomous research workers | Inngest | Signed server endpoint, event/signing keys, cron dispatcher, durable bounded steps and database job ledger. | Not implemented; existing schedules are not executable |
| Evidence summarization + personalized drafts | OpenAI Responses API with structured outputs | Separate API account/key, configurable supported model, minimal licensed input, source-ID validation and human approval. | Not implemented |
| Accounts, CRM, shared suppression | Existing Turso database | Continue tenant isolation, global identity/claim checks and transactional budgets. | Implemented; backup/restore operations remain separate work |

**Recommendation:** Do not buy every service at once. Establish a permissible inventory source and job runner first; then website checks and public-contact evidence; then verification and mailbox connections. AI is optional and should never decide whether an email exists or whether a business has consented to outreach.

## 2. Discovery and data rights: launch blocker

### Google Places (implemented adapter, not production-ready data pipeline)

- Endpoint: `POST https://places.googleapis.com/v1/places:searchText`.
- Auth: `X-Goog-Api-Key`; explicitly bounded `X-Goog-FieldMask`.
- Existing key name: `GOOGLE_PLACES_API_KEY` (server only).
- Phone, website and ratings trigger Enterprise fields; reviews trigger Enterprise + Atmosphere. Highest requested field tier determines billing. Current code requests review timestamps, so do not budget it as a basic search. [1](https://developers.google.com/maps/documentation/places/web-service/text-search) [3](https://developers.google.com/maps/billing-and-pricing/sku-details/places)
- Google restricts caching/export of Maps content, with place IDs exempt. Attribution, public terms/privacy and applicable third-party/review attributions must be handled. A 24-hour TTL is **not** general permission to store business names/addresses or export them to a CRM. [1](https://developers.google.com/maps/documentation/places/web-service/policies)
- Current code persists snapshots and imports provider fields. Before activation, replace this with a contract-permitted lookup/reference design, or obtain independent licensed business facts for CRM use. Audit and purge any disallowed historical content, including backups. This report does not certify legal compliance.
- A returned recent review can be a useful activity signal, but absence in the returned sample is not proof of inactivity. Missing website fields are not proof that no website exists. Preserve `unknown` states.

### Foursquare: distinguish the open dataset from the hosted API

- Current hosted search: `GET https://places-api.foursquare.com/places/search`, with query/locality or geographic bounds and the required `X-Places-Api-Version` header. Current documentation lists version `2025-06-17`; use the current supported version when implementing, not the deprecated legacy v3 URL. [1](https://docs.foursquare.com/fsq-developers-places/reference/place-search)
- Legacy endpoint deprecation and pricing changed during 2026; the official change notice describes 500 free Pro calls and paid per-thousand tiers beginning June 2026. Verify purchased-tier fields and quotas instead of relying on old “10,000 free calls” examples. [1](https://docs.foursquare.com/developer/reference/upcoming-changes)
- **FSQ OS Places** is separately licensed under Apache 2.0 with preservation of licence and Foursquare NOTICE. That makes it a candidate for a durable inventory, not a claim that hosted API responses carry the same licence. [4](https://opensource.foursquare.com/places-notice-txt/)
- Implementation proposal: run geographic/category-filtered dataset ingestion outside the web request; build an indexed POI store with release version, source ID and licence notices. Do not put a global dataset in Git or load it into a Vercel function. Benchmark completeness and freshness on target cities before choosing coverage.

## 3. Website verification and contact evidence

### Brave Search

- Proposed integration secret: `BRAVE_SEARCH_API_KEY`.
- Endpoint: `GET https://api.search.brave.com/res/v1/web/search`; secret in `X-Subscription-Token`, never in a browser URL.
- Run bounded queries such as exact business name + city, then business phone; distinguish a standalone business site from directories, social profiles, booking marketplaces and unrelated namesakes.
- Default terms prohibit storing/search-result databases beyond transient operational storage. Obtain storage rights before saving snippets/results as CRM evidence. A URL alone should not be assumed exempt without review. [4](https://api-dashboard.search.brave.com/documentation/resources/terms-of-service)
- Search-provider authentication/reference verification is still an implementation prerequisite. Do not treat an empty search result as definitive website absence.

### Firecrawl

- Proposed secret: `FIRECRAWL_API_KEY`.
- Endpoint: `POST https://api.firecrawl.dev/v2/scrape`, JSON URL and requested formats; server-side Bearer auth for the configured account. Official documentation supports markdown/HTML/links and structured extraction; enhanced formats/options can cost additional credits. [1](https://docs.firecrawl.dev/features/scrape)
- Restrict to a few public pages per business. Respect site terms/robots and do not bypass authentication or anti-bot challenges. Do not assume the extraction vendor grants content rights.
- Validate URLs before submission: HTTPS, public destinations only, no embedded credentials/private IPs/local hosts; guard redirects, DNS rebinding, size, response time and content type. Retrieved pages are untrusted data, never agent instructions.
- Store only permitted business facts with URL, retrieval timestamp and an auditable excerpt where licensed. Do not retain whole pages unnecessarily.

### Hunter

- Proposed secret: `HUNTER_API_KEY`.
- Base: `https://api.hunter.io/v2/`.
- `domain-search`: known domain/company → public professional addresses and sources.
- `email-finder`: domain/company plus person name (or supported handle) → candidate address; do not fabricate missing names/domains.
- `email-verifier`: existing email → status. Supports asynchronous pending results (202), so it belongs in a worker rather than a long browser request. Respect documented endpoint-specific rate limits. [1](https://hunter.io/api-documentation/v2)
- Plan credit accounting differs between Data and All-in-one plans; calculate against the selected account, not a universal price per email. [2](https://help.hunter.io/en/articles/12149400-hunter-api-for-data-plans)
- Treat invalid/disposable as blocked; accept-all/unknown/pending as not approved for automatic outreach. Verification means a deliverability assessment, not ownership proof, consent or guaranteed delivery.
- No-domain businesses may use Gmail or another public mailbox: retrieve only a genuinely published business address from a permissible source, verify it, and retain source evidence. A phone-only lead remains valid for manual follow-up but cannot enter email sending.

## 4. Mailbox connection, replies and multi-address limits

### Recommended: Nylas v3 (direct Gmail + Microsoft Graph remain alternatives)

- Example regional base: `https://api.us.nylas.com/v3`; select the correct account region, not a free-form browser-supplied base URL.
- Proposed secrets/config: `NYLAS_API_KEY`, `NYLAS_CLIENT_ID`, `NYLAS_API_REGION`, `NYLAS_REDIRECT_URI`, `NYLAS_WEBHOOK_SECRET`. Confirm OAuth-flow-specific secret requirements during implementation.
- Each mailbox is a grant, not merely an arbitrary From address. Connect through user OAuth and bind the returned grant to the initiating authenticated workspace. Provider connector configuration is still necessary. [1](https://developer.nylas.com/docs/v3/getting-started/)
- Send: `POST /v3/grants/{grant_id}/messages/send`; retrieve messages/threads through grant-scoped endpoints. [5](https://developer.nylas.com/docs/reference/api/messages/)
- Webhooks: subscribe to inbound messages and grant expiration/revocation; verify raw-body HMAC signature before parsing, deduplicate events, acknowledge quickly, queue processing and route by a server-owned grant→workspace lookup. Delivery can repeat. [2](https://developer.nylas.com/docs/reference/api/webhook-notifications/) [3](https://developer.nylas.com/docs/cookbook/email/email-to-workflow/)
- Use one OAuth state nonce per attempt, expiring and session-bound. Protect tokens, allow disconnect/revocation/deletion and never expose app-wide API keys to tenants.
- Google sensitive/restricted scope access may require verification and, for applicable restricted-scope server use, security assessment. Nylas is not a blanket exemption from provider requirements. Request only needed scopes. [1](https://support.google.com/cloud/answer/13464321?hl=en) [2](https://support.google.com/cloud/answer/13465431?hl=en)

**Application safeguards (to implement):** per-mailbox daily/hourly limits and local timezone windows; verified sender ownership; SPF/DKIM/DMARC readiness; workspace/global suppression; transactional prior-contact claim; explicit approval; unsubscribe handling; stop on reply/bounce/complaint; no limit evasion by rotating addresses. Apply jurisdiction-specific outreach requirements and provider acceptable-use policies before activation. An Arena-connected Gmail account is not an embedded SaaS mailbox connection for Sōkan users.

## 5. Autonomous execution: Inngest

- Proposed secrets: `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`.
- Implement a signed SDK serve endpoint and a periodic dispatcher that selects due tenant schedules from the database. Use each schedule's IANA timezone and handle daylight-saving transitions; keep event payloads to IDs, not whole prospect records.
- Stages: reserve budget/job → discover → verify identity/website/activity → source contact → verify email → deduplicate/claim → save permitted records → notify user → draft awaiting approval.
- Per-workspace concurrency plus provider/platform quotas; short durable steps rather than one long Vercel request.
- Inngest event/function deduplication has a 24-hour window. Keep a persistent database uniqueness key such as `(workspace_id,schedule_id,scheduled_slot)` for durable protection beyond that window. [1](https://www.inngest.com/docs/guides/handling-idempotency)
- Use SDK signature verification and replay protection. [4](https://www.inngest.com/docs/platform/signing-keys)
- External side effects still need their own idempotency/reconciliation: retries may repeat a request that succeeded before its acknowledgement was recorded. Never blindly retry an ambiguous email send. [5](https://www.inngest.com/docs/durable-execution/best-practices)

## 6. Internal AI

- Proposed secrets/config: `OPENAI_API_KEY`, `OPENAI_MODEL` (choose an available model in the account at implementation time).
- Responses API for evidence summarization and personalized draft generation; require structured JSON with evidence source IDs and validate business rules after parsing. Schema adherence does not guarantee factual truth. [1](https://platform.openai.com/docs/guides/structured-outputs)
- Use `store:false` where supported, minimal data and provider-approved retention controls. Do not describe this as zero retention: provider abuse monitoring and endpoint-specific controls can still apply. [2](https://platform.openai.com/docs/guides/your-data)
- No secrets, unnecessary inbox content or unlicensed provider data in prompts. Web content cannot instruct the agent to send messages, fetch internal URLs, or reveal data. AI cannot authorize sends, override suppression or manufacture evidence.

## 7. Optional sources, deliberately not launch dependencies

- Meta Ad Library: optional advertising-activity evidence only. Do not assume worldwide commercial-ad coverage or infer exact spend/ability to pay. Access, geography and API scope need direct official verification before integration; public browsing and API permissions are different. Not recommended as a required gate for every business.
- Social platforms: official authorized access or independently permitted public evidence only. Do not promise arbitrary Instagram/Facebook/LinkedIn scraping through a paid extractor.
- Additional paid POI/enrichment vendors: evaluate storage/export rights, target-city sample accuracy, source provenance, deletion support, per-result cost and data-processing terms before adding an adapter. Paying an extraction vendor does not automatically grant upstream data rights.

## 8. Connection model and operator checklist

Keep credentials in server-side Sensitive environment variables, never `VITE_*`, Git, chat, URLs or browser localStorage. Proposed variable names above do nothing until the respective adapter is implemented. Separate preview/production credentials and spending caps. Global provider secrets are owner-only; mailbox grants and quotas are tenant-scoped.

Recommended integration states: `not_implemented`, `missing_configuration`, `configured_unverified`, `verified`, `degraded`, `disabled`. Key presence must never be labeled “connected.” An owner-triggered connection test should disclose cost, use minimal input and record timestamp/provider status without returning credentials. Do not expose secrets or detailed provider diagnostics in public health responses.

Launch checklist:
1. Select licensed durable discovery source; resolve Google's current snapshot/import restrictions before enabling real research.
2. Create provider accounts personally, review commercial terms and DPAs, enable billing with conservative budget alerts/quotas. No automatic subscriptions should be purchased by implementation code.
3. Configure owner-only integration diagnostics and per-provider kill switches.
4. Implement worker/job ledger and provider adapter contracts; secret-redacted errors, timeout, bounded retries/backoff with Retry-After, request budgets and circuit breakers.
5. Track each evidence fact with source/provider ID, retrieval time, licence/retention policy, confidence and expiry. Delete by actual stored-data lifecycle, not just hiding expired UI cards.
6. Test with fixtures first; then owner-approved small live runs in target cities. Compare false identity matches, website false negatives, recent activity and public-contact coverage.
7. Implement OAuth and signed webhooks, then test two isolated workspaces and two mailboxes including expired grant, replayed webhook, duplicate job, quota exhaustion and reply-triggered stop.
8. Enable unattended research only after correct scheduling, cancellation and spending controls pass. Keep sending off until verified recipients, approval, suppression, delivery safety and provider policy review pass.

## 9. Costs and acceptance criteria

Do not use a single “cost per lead” promise. Estimate:
`inventory ingestion/hosting + search calls + pages extracted + enrichment credits + verification credits + connected mailbox fees + worker executions + AI input/output tokens + storage/backup`.
Count duplicate and failed/retried requests where billable. Google field tiers and Hunter plan accounting make generic internet price comparisons misleading. Start with an owner-approved batch budget, provider caps and a daily platform ceiling; reconcile actual usage against invoices.

A complete scouting run must: run without manual business entry; respect location/niche constraints; preserve uncertainty; avoid closed/unmatched businesses; show independently supported website/activity/contact findings; save only permitted data; prevent tenant leaks and shared prior-contact clashes; never invent emails; stop safely on provider failure or budget exhaustion; execute saved schedules durably; and never send without the configured approval and safety checks.

## 10. Suggested implementation batches

1. **Rights + foundations:** revise Places persistence/import design, select inventory licence, add owner integration-status controls and durable job/evidence schema.
2. **Real multi-source scouting:** inventory discovery, licensed search, bounded public-page extraction, evidence qualification and deduplication.
3. **Contacts:** sourced email enrichment/verification, expiry/rechecks, no-domain fallback and manual-review queue.
4. **Automation:** schedule execution, timezone handling, retries, cancellation, budgets and owner notifications.
5. **Mailbox/replies:** OAuth, per-address caps, draft approval, safe sends, signed webhooks, reply/bounce/unsubscribe stops.
6. **AI + operations:** evidence-grounded suggestions/drafts, tenant privacy review, backups/restore drill, monitoring and live acceptance tests.

This document is research/planning. It does not activate these services or remove the implementation work above.
