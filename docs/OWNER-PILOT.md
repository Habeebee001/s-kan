# Owner-first scouting pilot

## Implemented in this batch

- Default owner-only access. `SOKAN_MULTI_USER_ENABLED` must explicitly be `true` to reopen member access. Public registration also requires `ALLOW_SIGNUP` not to be `false`.
- `SOKAN_OWNER_EMAIL` optionally pins access to an existing account. Without it, the sole superadmin is the owner; if none exists, only a sole existing user is accepted. Ambiguous ownership fails closed. Existing non-owner sessions no longer grant access. No accounts or workspace records are deleted.
- Registration UI follows server capability; owner-only login and settings explain that multi-user access is coming soon. Isolation is retained for future reopening.
- Immediate and scheduled discovery accept typed niche and locations. Manual intake accepts any country.
- Maps searches are limited to three locations and ten records/location. Known city centres retain 2 km samples. Other locations resolve named OSM administrative areas. Enter a country alone or region/city, country. Multiple comma-separated regions are intersected. Country aliases UK/US/USA/UAE are expanded. This is not a geocoder or exhaustive worldwide search; administrative-name ambiguity, map tagging and public Overpass timeouts can produce no results.
- Supported niche mappings work case-insensitively. Other niches match literal text across selected map tags; arbitrary natural-language concepts are not semantically understood. No raw QL supplied by the user is executed.
- First pitch is website design only. Booking, lead capture, automation and other development services remain upsells after a relevant conversation.

## Qualification contract (not an automatic qualification engine)

Mapped businesses are candidates, not qualified leads. Require:
1. Identity, service niche and actual operating location match.
2. Recent dated trading evidence, ideally corroborated (review, post, current business announcement). Map opening hours alone do not qualify.
3. Independent search for an existing standalone website; a missing map field is not proof.
4. A specific evidenced website opportunity, rather than an assumed budget or willingness to buy.
5. Publicly sourced contact, deliverability check, lawful outreach basis, suppression and prior-contact check.

The current batch preserves `qualified:false` for map records. Review remains manual. A future evidence collector should store source URL, observation date, claim, confidence, and review status, and reject undated or conflicting evidence. Do not silently label AI summaries as verified facts.

## Additional sources: proposed, not connected

- Maps: existing OSM adapter is implemented. Evaluate an additional licensed business-data API with bounded sample quality tests and data-rights review; no third-party scraper is enabled by this batch.
- Meta Ad Library: manual research link is available. Its official API is not a universal commercial-ad feed: documented commercial coverage is UK/EU delivery, with wider political/issue coverage. Account authorization, token lifecycle and exact permitted coverage must be validated before implementation. Ad delivery geography does not establish business location, and ad activity does not establish buying intent. https://www.facebook.com/ads/library/api
- Public directories and business social pages: use permitted APIs or accessible pages within source terms. Never bypass access controls. Reconcile identity before merging evidence.

## MCP design: proposed, no endpoint exposed

MCP can let an MCP-capable AI client operate Sōkan through narrow tools. It does not make every AI application compatible, nor does it provide prospect data by itself.

Initial tools: `list_prospects`, `get_prospect_evidence`, `get_research_status`, then approved `start_research` and `create_draft`. Reuse the existing backend services and budgets rather than loopback browser calls. Read-only tools should be the first release.

Remote transport should use the official SDK, supported MCP HTTP transport, OAuth/resource-bound tokens, revocation, minimal scopes, owner/workspace binding, input validation, fixed outbound provider destinations, audit records, and cost caps. Never accept third-party access tokens as Sōkan credentials or return provider secrets. Treat all scraped text/tool output as untrusted data.

No unrestricted `send_email` tool. Later sending should require a short-lived, single-use approval issued in Sōkan for an exact recipient, mailbox, subject and body. The AI cannot grant itself approval by supplying `approve:true`. Revalidate suppression, qualification, mailbox budget, expiry and the durable no-retry ledger at execution.

Reference: https://modelcontextprotocol.io/docs/2026-07-28/develop/clients/client-best-practices

## Deployment and remaining work

This document does not establish a production deployment. Deploy the tested branch, keep `SOKAN_MULTI_USER_ENABLED=false`, and pin `SOKAN_OWNER_EMAIL` to the existing owner if necessary. Do not create a new account or request credentials in chat. Production Inngest registration and a completed scheduled run still require verification. No emails were sent by this batch; the existing sending switch remains unchanged.

## Private sender profile

`SOKAN_OWNER_PROFILE` accepts JSON (optionally prefixed `json:` for connectors that coerce JSON-looking strings). Store it as a production Sensitive variable, not in source. It is allowlisted and returned only for the configured owner email in a private workspace. It supplies the first pilot's editable research defaults, sender identity and website-only offer. It does not alter which connected mailbox actually sends a message.

Template drafts include an explicit research placeholder and a conditional future-demo CTA. The prepared-demo CTA is shown as guidance only; no demo is assumed to exist. Phone numbers are not automatically included until checked. AI receives the sender offer and conditional CTA, not the postal address or phone merely for generation. Pricing and AI-search placement guarantees are not inferred from marketing copy. Updating deployment variables is not itself a deployment or proof of an existing owner account.

## One-deployment pilot verification

An operator can opt a single production deployment into `SOKAN_PILOT_ACTION=queue`. The build check validates the configured owner's existing account, private workspace, sender configuration and enabled mailbox count without creating a session. It enqueues one deterministic, deduplicated research job from the configured pilot brief, five minutes ahead. It refuses open registration, multi-user mode, enabled sending, missing owner accounts and full queues. Remove the variable immediately after starting that deployment. Normal builds do not queue anything. `status` logs only that same job's durable status/result, without re-enqueueing, reading mail or dispatching work. A queued record is not proof that Inngest executed it. A failed deployment can leave a queued job; check its ledger before another attempt.

## Approved mailbox recovery

For a specifically approved address, set `SOKAN_MAILBOX_RECOVERY_EMAIL` as a production Sensitive variable and deploy. The normal Nylas OAuth flow still requires a signed-in owner, user-bound expiring single-use state, and a fresh provider code exchange. Recovery only transfers the returned grant when BOTH the existing stored address and newly authorized address match the approved address, the destination is the signed-in configured owner's workspace, multi-user mode is off, and global sending is off. No browser-supplied grant IDs are accepted. Other grants, CRM records and delivery history stay in their original workspaces. The mailbox retains its ID/limit but starts disabled, and the transfer is audited. Remove recovery approval and redeploy after confirmation. A code deployment alone does not transfer a mailbox; the owner must finish fresh OAuth.

## Single approved mailbox test

`SOKAN_MAILBOX_TEST=true` explicitly opts one production build into a single test to the configured `SOKAN_OWNER_EMAIL`. `SOKAN_MAILBOX_TEST_SENDER` must match the approved recovery address and exactly one enabled mailbox in the owner's workspace. Multi-user and prospect sending must stay off. No recipient/body can be supplied through the browser. The operation consumes mailbox/platform budgets and records a deterministic durable attempt before calling Nylas. Repeated builds never resend, including after an uncertain result. On success only message/thread/mailbox identifiers are retained for subsequent test verification; no message content is read. Remove both test variables immediately after creating the opted-in deployment. Provider acceptance is not proof of inbox delivery or reply handling. Normal builds do not send email.

`SOKAN_MAILBOX_REPLY_CHECK=true` opts a build into read-only verification of the sole sent owner connection test. It resolves the original message's thread if needed, then requests at most 20 messages in that exact thread. A match requires the owner's sender address, the connected mailbox recipient, the same thread and a timestamp no earlier than the test. Only a boolean verification/timestamp is retained; bodies and snippets are never logged or persisted. This is not proof of CRM reply sync or webhook processing. Remove the opt-in variable after deployment creation. Prospect sending stays disabled.

## Discovery recovery pilot

Custom administrative searches resolve each named region from outermost to innermost within its parent country/region using boundary relations and `map_to_area`. Business retrieval searches only the final region rather than evaluating a nationwide business set and intersecting afterwards. Query time is bounded to 8 seconds (10-second HTTP deadline), 8 MiB and 10 records/location. This improves query scope but does not guarantee public Overpass availability, place-name resolution, current trading activity or website absence.

`SOKAN_PILOT_ACTION=rerun` explicitly creates a version-2, deterministic owner pilot ledger entry and executes it once through the normal research-job safety/budget/storage path. Existing failed version-1 history is retained. A version-2 run is not automatically retried, even if failed. Delete the temporary action variable immediately after deployment creation. Normal builds never run scouting. Candidate counts are not qualified-lead counts.

Live recovery diagnostics established that the primary Overpass deployment returns HTTP 200 with an `error` field explicitly reporting a permanent query ban. Do not rotate hosts, identities, user agents or proxies to bypass it. Public map discovery is disabled in production pending a permitted data source. Tavily's existing evidence-search adapter is not yet a scheduled discovery adapter; no successful shortlist or recent-activity qualification is claimed from these failed runs.

## Tavily scouting

Set `SOKAN_SCOUTING_PROVIDER=tavily` to select Tavily for both interactive and scheduled discovery. Keep `OPEN_DISCOVERY_ENABLED=false`; no Overpass request or mirror fallback occurs in Tavily mode. Requires the existing Tavily key. One basic search per location, up to three locations and five search sources/location, no raw content or generated answer, no automatic provider retry. Existing workspace/platform run budgets apply. Interactive runs require explicit credit approval; new schedules persist that approval. Old queued map jobs cannot silently consume Tavily credits after a provider change. Owner recovery rerun v3 explicitly approves this one bounded pilot, with a durable ledger preventing repeats.

Only title/URL/source metadata is saved in expiring research snapshots. Search hits are labelled unqualified sources and cannot be directly imported as businesses. Search text is untrusted data, never an instruction or automatic extraction target. A successful scouting run does not verify identity, niche/location fit, recent activity, website absence, business email, deliverability, or consent. Those checks remain required. No message is sent.

## Source assessment and reviewed intake

In Scout businesses, each fresh Tavily source offers **Assess this source · Firecrawl + Groq**. The confirmation discloses one public-page extraction plus one AI call, sharing up to 20,000 characters with those providers, and requires permission to process that page. Browser URLs, page bodies and proposed facts are ignored: only the owned, unexpired snapshot's source URL is used. Limits share extraction budget 5/workspace/day and 25/platform/day; AI assessment has the same caps. A durable source/run attempt is written before provider calls, preventing duplicate/repeated charges even after uncertain failures. Normal builds and scouting do not auto-assess sources.

Groq returns at most three individual-business proposals. Names must match literal source quotations; optional location/email/HTTPS website/date fields are discarded unless the literal value appears in a matching quotation. Quotes establish textual provenance, not truth, entity association or current trading activity. Raw page content is transient and is not saved. Only bounded accepted facts/quotes are retained in the expiring source snapshot. No web text is executed and no discovered link is automatically followed. Date mentions remain unverified, and website absence is never inferred.

After explicitly reviewing identity, niche/location fit and public contact association, a proposal with quoted name, location and email can be saved as **New**, score 0, unqualified. Existing websites remain recorded as present; missing website evidence stays Unknown. Reviewed quotes and source URL are retained on that lead for traceability. Global contact claims, sends, email verification, outreach drafting and qualification are not triggered by intake. Existing workspace identity checks reject duplicates.

Live source assessment still requires a permitted source and explicit operation approval; test fixtures are not live qualification evidence.

`SOKAN_SOURCE_ASSESS_PILOT=true` explicitly opts one build into assessing only the first source of the existing, unexpired version-3 owner pilot. This uses the exact same `assessOwnedSource` service as the authenticated UI (ownership, freshness, permission/credit approval, budgets, durable attempt and quote validation). Repeated deployments report the recorded attempt without retrying or selecting a different source. No fresh search, CRM intake, automatic qualification or mail operation occurs. The build logs only the source URL and a minimal proposal evidence summary, never page bodies, emails or keys. Delete the temporary variable immediately after deployment creation; deploy cleanup afterwards. An interrupted Attempting record needs operator inspection and is not retried.

The first live source assessment attempted the existing pilot's `https://org.nears.me/rodean-restaurant` source and failed with upstream HTTP 404. The original failure did not record the failed stage, so extraction vs AI is not established for that attempt. No proposals were saved and no automatic retry occurred. A separate page retrieval showed the directory lists an official website; the directory alone therefore cannot establish a no-website opportunity or recent trading activity. New assessment attempts record the failed stage and upstream HTTP status (not provider body or secrets). This instrumentation does not retroactively identify the original failure stage.

`SOKAN_SOURCE_PROVIDER_DIAGNOSTIC=true` opts one build into two isolated checks: Firecrawl extraction of `https://example.com` and Groq inference on fictional restaurant text. This does not retry the failed pilot source. Both use durable per-owner/provider v1 attempt IDs and the normal provider budgets; repeated deployments never reissue calls. Logs contain only stage, status and bounded validation/error metadata, not page content, credentials or prospect contacts. Remove the temporary variable immediately after deployment creation. Synthetic acceptance is not a qualified prospect result.

### Groq model repair check

The neutral diagnostics in `dpl_S5EAcUy4VeXtvJTDggXSAffAJtCc` returned usable Firecrawl extraction and Groq HTTP 404. This isolates a current AI-path failure, not the historical prospect failure stage. `SOKAN_GROQ_MODEL_CHECK=true` enables one durable owner-only model metadata check and at most one synthetic assessment. It checks configured availability and may test only the supported `llama-3.3-70b-versatile` fallback when listed as active. It never changes the configured model itself. No keys, raw responses, prospects, CRM writes or mail. Remove the temporary flag immediately after deployment creation. Normal builds do not invoke it. The v1 job prevents duplicate calls, including after failure.

The first Groq model check (`dpl_6qxHTApHdzfxz3uXWY698EagBbWz`) accepted metadata HTTP 200 but found neither the configured model nor the default active. It made **zero inference calls**. The follow-up v2 logs only sanitized public model IDs and allows the explicit text alternatives `llama-3.1-8b-instant` and `qwen/qwen3-32b`; still at most one inference, no automatic retry. No model selection is persisted until a synthetic check passes.

Live v2 metadata confirmed no configured/default/legacy Llama text model available. It lists `qwen/qwen3.8-27b` as active. No inference was made. A separate durable `qwen38-v1` check (`SOKAN_GROQ_MODEL_CHECK=corrected-model`) tests this observed model once. AI budget is reserved only after model availability is confirmed. Earlier attempts remain intact. Production model configuration remains unchanged until the synthetic assessment passes.

### Model correction verified

`dpl_2NDwwXrBoytXQTVbg6oAJ4sZxwNt` completed the synthetic assessment with active model `qwen/qwen3.8-27b`: valid JSON, zero accepted fictional proposals. Production `GROQ_MODEL` was updated to this verified model; code/example defaults now agree. All temporary model-check flags were deleted. No key change was required. This verifies transport/response validation, not real-world qualification quality.

`SOKAN_SOURCE_ASSESS_REMAINING=true` is an explicit one-build continuation for at most the four remaining saved pilot sources. It skips durable prior attempts and never reruns discovery or the first source, stops at the first failure or safety limit, preserves the 24-hour freshness requirement, and does not import leads or send mail. Daily safety caps remain unchanged (model metadata-only checks conservatively reserved AI slots in v1/v2). Delete the flag immediately after creating the deployment.

### Live continuation outcome

`dpl_ABcWmQZMabrTV5iHEKnPxyQZ12BL` successfully assessed saved source `https://spise.menu/list/76006436/vegetarian-friendly-restauranter-teignbridge` with the repaired model. Three literal-grounded, **unqualified** proposals: The Ley Arms (Kenn, Exeter EX6 7UW); The Bell Inn Pub Kitchen (Fore Street, Kingsteignton TQ12 3AX); Mei Wah (68 Fore Street). None had quoted email, website or dated activity evidence. No website field does **not** establish website absence. No CRM imports or sends. The next source was blocked before any provider request by the unchanged daily safety limit; three saved sources remain unattempted. The continuation flag `Q953FD7oEfFy9LqK` was deleted. Resume only after budget reset and while the saved pilot is still fresh; never renew its timestamp or bypass caps to force a run. Qualification remains zero.

### Independent review of the three proposals

Public-page review (not another Sōkan provider assessment) found working official websites for **all three** proposals. These businesses must be excluded from the no-website target, not promoted from missing directory fields:

| Business | Official page retrieved | Identity evidence on page | Disposition |
| --- | --- | --- | --- |
| The Ley Arms | https://theleyarmskenn.co.uk/about/ | The Ley Arms, village of Kenn outside Exeter; table/stay links | Exclude: website exists |
| The Bell Inn Pub Kitchen | https://bellinnkingsteignton.com/ | The Bell Inn, Kingsteignton, 29 Fore St, TQ12 3AX; menus/table link | Exclude: website exists |
| Mei Wah | https://www.meiwahchinese.com/contact-us | Mei Wah Chinese Takeaway, 68 Fore Street, Chudleigh, TQ13 0HT | Exclude: website exists |

No forms, bookings, payments, calls or outreach were made. No CRM records were added or live evidence state changed by this independent review. This is positive website-presence evidence, not a claim about current trading. Zero no-website prospects qualified.

Continuation now reports current workspace extraction/AI budget counts and the provider host's next UTC reset timestamp, without exposing workspace IDs or changing the cap. This makes the reason for a blocked continuation explicit.

The user-approved continuation in `dpl_6LfVPWr914hLKo7j5eXJSoWrYvCu` skipped the completed source and stopped before any new provider calls because the daily cap still applied. Three saved sources remain unattempted. Temporary flag `yJQlRVKB057uu2sW` was deleted immediately after deployment creation. No automatic retry or scheduled continuation was installed.

### Visible assessment safety budget

The signed-in Research screen now reads `/api/research/budget` without provider calls or budget writes. It shows separate extraction/AI workspace reservations, platform-limit blocking (not other tenants' usage), and the next UTC-day boundary in the viewer's local time. Refresh is manual; a reset never automatically resumes research. Assessment buttons are disabled while status is unknown/blocked or a snapshot is expired. Server-side transactional limits remain authoritative; the status is advisory and not a billing report. The endpoint uses the authenticated workspace, ignores client workspace selectors, requires login, and is not cached. No new live source assessments were attempted for this change.

### Owner live-pilot qualification gate (sending remains disabled)

CRM lead details now support a human evidence review or official-website exclusion. Qualification requires a public dated activity source within 30 days, two or three distinct website-check source URLs with notes checked within seven days, a public contact quote containing the exact lead email, and explicit identity/location, no-website-review and recipient-channel-eligibility confirmations. This is a human attestation with source evidence, not automated truth or a legal determination. Public email alone is not consent. Exclusions record the official website and cannot qualify for this no-website pilot.

Qualification records carry the authenticated reviewer, seven-day review expiry and a fingerprint binding the business/contact/location/website fields. Prospect sends recheck that record server-side, activity/check freshness, Qualified stage, live email verification, suppression/claims, mailbox limits, explicit approval and the existing durable delivery ledger. A pipeline label alone cannot qualify a live lead. Previously contacted prospects cannot re-enter this initial-outreach qualification flow. Drafts remain reviewable without qualification and never imply send permission.

Local mocked send tests prove unqualified and cross-tenant review denial, explicit send approval, a successful qualified send, duplicate denial, and an uncertain provider outcome persisting an unretryable ledger record. Browser tests cover evidence-review submission. No real prospect was qualified or sent during development. Production sending remains disabled; a first real batch still requires qualified records, reviewed messages and specific owner approval. Recurring autonomous research-to-send is **not** launch-ready.

### Fresh release research pilot

`SOKAN_RELEASE_RESEARCH_PILOT=true` explicitly approves a distinct, durable owner release-research v1 job using the configured niche/location: one Tavily basic search and at most three source assessments. It never retries the original v3 pilot or known previously assessed source URLs, including ambiguous durable attempts still present in saved research history. All normal budgets remain enforced. Repeating the release hook reports the prior job only; it never resumes or retries a partial run. No mailbox calls, qualification decisions, lead imports or sends. Normal builds do not invoke it. Remove the temporary flag immediately after deployment creation, then cleanup-deploy without it. Literal extracted proposals still need independent website/activity/contact review; a fresh run does not imply qualification.

### Release pilot result and request-size repair

`dpl_E1UemZcR21rdzxLnjUvjeLg9A6tb` completed one fresh Tavily search (five sources). It skipped the previously attempted Rodean and spise.menu sources. The first new source, `https://carta.menu/list/76006436/vegetarian-friendly-restaurantes-teignbridge`, extracted successfully but failed at AI assessment with upstream HTTP 413. Its durable attempt is final: no retry, zero proposals/imports/sends. The temporary release flag `a3wdT8Iv32KPBmAQ` was deleted.

Assessment requests now bound the entire serialized message array to 4,500 UTF-8 bytes (including instructions, brief, escaping and page prefix) plus a 1,000-token output allowance, instead of sending up to 20,000 page characters plus 1,800 output tokens. Multilingual/escaped payloads are tested. A smaller prefix is explicitly recorded and displayed as incomplete source coverage. Missing fields remain inconclusive; truncated AI output is still rejected, never retried automatically.

`SOKAN_RELEASE_FINAL_SOURCE=true` separately approves one assessment of only the fresh release run's fifth/final source (OpenTable in the live run), not the failed carta.menu source or the sister menu directory. It performs no search, requires the original fresh completed run, preserves standard budgets and durable no-repeat ledger, and imports/sends nothing. This checks the size repair against a previously unattempted saved source within the original three-assessment bound. Remove its temporary flag immediately after deployment creation and cleanup-deploy.

### Live size-repair verification and shortlist review

`dpl_GdqAi4ctx4vPNjnZjWVgZkCoeUqK` successfully assessed the saved OpenTable regional source after byte bounding. `sourceTruncated=true`; three literal-grounded proposals, all with no quoted location/email/website/date in the limited prefix: The Ivy Exeter, The Elephant Restaurant, The Old Rydon Inn. All remained unqualified; zero imports/sends. Temporary final-source flag `EOQIoRreHWrLyoYg` was deleted.

Independent official-page checks (not CRM writes or qualification approvals) exclude all three from the no-website target:

- The Ivy Exeter: https://ivycollection.com/restaurants-near-me/the-ivy-south-west/the-ivy-exeter/ — named Exeter restaurant, 65–67 High Street, menus and venue details.
- The Elephant Restaurant: https://www.elephantrestaurant.co.uk/ — named restaurant by Torquay harbour, booking link and news. The regional directory also includes places outside the requested area; do not infer Teignbridge fit from its heading.
- The Old Rydon Inn: https://www.oldrydoninn.co.uk/ — named Kingsteignton venue, menu and contact links.

No bookings, forms, calls, email or payments were made. No qualified shortlist or first outreach batch exists. The current broad query returned the same two prior sources, two sibling-language menu directories and OpenTable. Discovery targeting/source diversity—not sending enablement—is the next product limitation to address. Do not spend more assessments on those repeated directory families expecting evidence of website absence. The original carta.menu 413 attempt remains final and was not retried.

### Local discovery targeting revision (local-social-v1)

New Tavily discovery now uses the complete requested geography in quotes and targets Facebook/Instagram pages, with one basic request and at most five provider results per location as before. This favours local social-only candidates, but does not establish local fit, current trading or absence of an official website. Country-only or broad-region briefs may still return poor coverage; use a specific locality and country. No automatic locality expansion or replacement search is made.

Deterministic post-filtering removes known menu-directory siblings and broad booking/review aggregators, broad social/search pages, canonical tracking-URL duplicates and repeated domains (separate social accounts can coexist). Other public business pages remain eligible for review, including their homepages; they must never be interpreted as no-website prospects. Manual and queued research pass only the current workspace's retained source URLs to suppress repeats across recent runs. Retention remains bounded by existing history policy; this is not a permanent global dedupe ledger. Existing durable assessment and send ledgers are unchanged.

Filtered counts and reasons appear in run warnings; social/other source-kind labels explicitly remain unverified. A smaller or empty sample is an honest outcome, not a reason to spend another credit automatically. No snippets are persisted or used for scoring. Known-directory filters are heuristic and cannot detect every directory or guarantee quality. Social-site extraction may be inaccessible or disallowed: review permission before any paid extraction, and use manual evidence review when needed.

Verification: 102 automated tests and browser checks pass, including exact geography/query bounds, sibling-family exclusions, tracking normalization, per-account diversity, recent-source suppression and one-call/no-replacement behaviour. No live research batch or outreach was performed for this revision. A fresh owner-approved live sample is still required to measure discovery yield; passing tests alone does not validate market coverage.

`SOKAN_LOCAL_DISCOVERY_SAMPLE=true` authorizes one owner-profile locality search of the revised targeting (durable local-discovery version 2 job). No source assessments, imports or sends are performed. Existing research and Tavily budgets apply, and repeated flags skip the job even after failure. Remove the flag after creating the sample deployment, then deploy normally. This sample measures source selection only, not qualification yield.

### Live local-social-v1 result — not validated for useful discovery

Sample deployment `dpl_2KQ4oNXVP19AejQZLVdrfme6VfQt` ran one Tavily search via the durable local-discovery version 2 job. Four retained URLs: `https://facebook.com/TeignCVS`, `https://facebook.com/FHAHTeign`, `https://facebook.com/TeignbridgeLeisure`, and a `BuckfastleighTownCouncil/posts/...` page. These do not establish any restaurant identities; the retained social links are not a usable restaurant shortlist. Zero page extractions, AI assessments, business proposals, CRM imports or sends. No replacement search was made. The temporary flag `51J1EPukdubxlmA2` was deleted immediately after deployment creation.

Conclusion: directory suppression works as a selection rule, but this single sample does not demonstrate improved prospect discovery. Full district/country exact-phrase social targeting can surface civic pages instead of niche businesses. Do not promote this sample to qualification or spend source-assessment credits on it. Next revision should use explicitly chosen town-level geography and an evidence-labelled niche relevance screen before assessment, without claiming snippets prove activity or website absence. No extra live batch is authorised by this completed sample hook. Tests (102), browser checks and CI 50299788097 passed; those checks do not override this poor live yield.
