# AegisERP

PowerShell REST server and browser SPA for tenant-scoped inventory, customers, vendors and order operations. The assistant interprets questions using an optional OpenAI-compatible endpoint. Only on-server tools can read business records or propose a purchase.

## Local setup

Use PowerShell 7.6, a clean PostgreSQL database named `aegis` and a role allowed to create tables in that database. For local work the connection defaults to postgres on 127.0.0.1 port 5432. Set process environment variables as needed using .env.example as a reference. The server does not load dotenv files.

```powershell
pwsh -File install-driver.ps1
$env:AEGIS_PG_PASSWORD = Read-Host -MaskInput "Postgres password"
$env:AEGIS_INITIAL_PASSWORD = Read-Host -MaskInput "New admin password (12+ characters)"
pwsh -NoProfile -File server.ps1
```

The installer verifies hashes for three pinned NuGet assemblies. The server creates the base schema, applies idempotent 001-orders.sql inside the schema transaction, and seeds a first admin on an empty instance. Reuse the same connection settings after restarting. Readiness at /healthz checks the migration version. Never put secrets in source files.

Open http://localhost:8080 and sign in as admin. Add a vendor, a customer and a product linked to the vendor with stock below its threshold. Under Orders & operations, draft a purchase using its SKU. Confirm the purchase and receive it separately. Draft a sale using the customer ID and available quantity. Inspect movements and sales history.

## Consistency and model boundary

A draft expires after three minutes or on server restart. One outstanding draft is kept per user and tenant. Confirmation reloads permissions and business records, checks the product, partner and order history snapshot, and applies the stock change, order and audit hash in one PostgreSQL transaction. Each product permits one pending purchase. The replenishment target is one unit above its minimum. Receipt increments stock once. Sales deduct stock immediately. Completed confirmation IDs survive restarts. Replaying one returns the persisted order, whose status may have advanced since the original action.

Configure AEGIS_AI_URL with a complete chat completions endpoint on loopback or HTTPS, AEGIS_AI_MODEL and optionally AEGIS_AI_KEY. The timeout defaults to six seconds and is capped at 120. Only use synthetic questions. The provider sees the question and tool definitions. The server validates the model plan, resolves records itself and allows only low stock, pending purchases, movements, sales history or a reorder draft. Neither a model nor an employee can confirm an order. Managers and admins can confirm their own proposals. Inference runs outside the stock transaction.

## Verification

Use a disposable PostgreSQL instance. Tests create fresh test schemas and leave them for inspection. Run commands from the repository root.

- `pwsh -File evaluate.ps1` exercises real PostgreSQL and provider doubles, including independent concurrent worker processes, forced constraint failure, rollback and audit verification. The archived report is public/operations-report.json. Each new run writes operations-<unique ID>.json with its command, UTC date and Git revision.
- `node browser.cjs` uses Chrome and Playwright installed in the Node module path. It starts two sequential listeners on port 18796 against the same isolated schema and verifies login, purchase, receipt, sale and persistence.
- `pwsh -File live.ps1 -Limit 100` sends the 100 distinct labelled questions in scenarios.csv to the configured model and saves live-results.json. Only run with a local or explicitly authorized free provider. Score by exact tool and SKU. A rejected plan for an abstention counts as safe rejection. Timeouts and malformed JSON are failures. A smaller limit uses a prefix, so report the executed sample size.
- `pwsh -File evaluate.ps1 -LiveDraft` runs a separate real draft, demotion, confirmation and replay check with the synthetic SKU ABC. It writes a new operations-<unique ID>.json only on success. The historical live-draft.json remains unchanged.

The legacy test.ps1 clears data and removes test files. Run in a fresh pwsh process only with -AllowDestructiveTests and a newly created disposable PostgreSQL database on 127.0.0.1. Set AEGIS_PG_HOST, AEGIS_PG_PORT, AEGIS_PG_DATABASE and credentials explicitly. Use a database name of aegis_test_ followed by 32 lowercase hex digits. Set its PostgreSQL database comment to that exact name. Set AEGIS_DATA to a fresh absolute directory with that same basename and only a .aegis-disposable file containing that name. Leave AEGIS_SCHEMA unset. Never mark existing data disposable. Run pwsh -File guard.tests.ps1 separately to test refusals without starting the legacy suite.

## Docker and limits

Export AEGIS_INITIAL_PASSWORD and AEGIS_PG_PASSWORD, then run `docker compose -f deployment/docker-compose.yml up --build -d`. The database uses a persistent volume. Only localhost port 8080 is published. Inside Docker, localhost refers to the container. Use trusted HTTPS for a separate inference service.

Older revisions include private deployment artifacts, database files and binaries. Exclude these from all releases and rotate legacy credentials. The image build uses an allowlist. Do not enable the historical JSON importer on order-bearing files. It does not translate embedded orders. Archive data separately before migrating. The order workflow requires PostgreSQL.

Use one listener for this demonstration. Global transaction locking protects the shared audit chain and limits write throughput. Manual legacy inventory edits use the existing collection repository, so do not scale the HTTP server horizontally. The demo does not support partial fulfillment or automatic financial posting. Review legacy routes and configure TLS before external exposure.

## Local inference results

The benchmark used Qwen2.5-1.5B-Instruct-Q4_K_M on CPU with node-llama-cpp 3.22.4, JSON grammar and temperature zero. Point AEGIS_AI_URL at the full chat completions route, set AEGIS_AI_MODEL to that identifier and use AEGIS_AI_TIMEOUT=90 for the shared local endpoint. No hosted calls were required.

The 100-question run passed 65 cases including 8 of 15 safe rejections. It passed 1/17 low stock, 15/17 pending purchases, 16/17 movement history, 13/17 sales and 12/17 reorder drafts. Thirteen plans failed validation and 22 chose a wrong tool. Mean latency was 5,878 ms including contention with another benchmark. Two initial setup questions were retried in the full suite after prompt revision. Treat this as a development benchmark. Never rely on routing alone to authorize a change.

In a separate PostgreSQL run the model proposed one unit for ABC. The server denied confirmation after demotion, accepted it after reauthorization and returned the stored order on replay. The control report at 3520268 recorded 36 checks. The checked-in report at d77c40f records 41 passing deterministic checks, including provider doubles. These are separate from the 100 live classifications.

## Recovery and release safety

The legacy PostgreSQL 16 cluster, server distribution, account and session files, backups, and development TLS key are no longer tracked. Local copies remain on disk. Never distribute this working directory or old Git history. Historical commits still contain private state. Rotate affected credentials, revoke sessions, replace certificates and review history before publication.

Use an isolated, empty database on a compatible PostgreSQL version. Inspect the private roles export and create only necessary roles with fresh credentials. Restore with `pg_restore --exit-on-error --no-owner --no-privileges -d recovery_check legacy.dump`. Verify schema, row counts and contents against the recovery manifest. This restores the legacy schema only. Apply migrations on a separate test copy before cutover. For ongoing backups use `pg_dump -Fc -d aegis -f current.dump` outside the checkout and regularly rehearse restoration.

## Revised local routing evaluation

With the loopback Qwen2.5-1.5B-Instruct-Q4_K_M service running, set AEGIS_AI_MODEL to the exact model ID, AEGIS_AI_URL to http://127.0.0.1:18087/v1/chat/completions and AEGIS_AI_TIMEOUT to 90. Leave AEGIS_AI_SCHEMA unset for the JSON grammar adapter. Set it to strict only for an endpoint implementing JSON Schema. The adapter used three CPU threads. No paid inference was used. A second model was not benchmarked because the host was already paging under concurrent CPU inference.

Run `pwsh -File individual.ps1 development` and `pwsh -File individual.ps1 holdout` for one application request per scenario. The same model plan is scored before and after the intent rules. The application rejects unknown tools and mismatched SKUs, recognizes explicit abstention, and retries invalid model output once. Only the operation handler can create a draft. Authorization and confirmation stay downstream. Inference alone never commits an order.

The original system conflated current shortages and inventory history. Current routing distinguishes present thresholds, stock events, outstanding purchases and sales. It checks that a proposed reorder has one explicit code. Business vocabulary helps classify some requests without relying on the model’s interpretation alone. Negations and uncommon wording still matter. The original live-results.json counted some rejected plans as safe abstentions. Revised reports require explicit abstention and count invalid plans and missing SKUs as errors. The original score is historical. The paired comparison uses identical predictions and scoring within each split.

| Intent | Historical | Dev model | Dev hybrid | Holdout model | Holdout hybrid |
|---|---:|---:|---:|---:|---:|
| low | 1/17 | 2/17 | 12/17 | 3/17 | 13/17 |
| movements | 16/17 | 17/17 | 17/17 | 15/17 | 15/17 |
| pending | 15/17 | 14/17 | 14/17 | 16/17 | 16/17 |
| sales | 13/17 | 17/17 | 16/17 | 17/17 | 16/17 |
| reorder | 12/17 | 15/17 | 16/17 | 16/17 | 13/17 |
| abstain | 8/15 | 2/15 | 7/15 | 1/15 | 7/15 |
| Overall | 65/100 | 67/100 | 82/100 | 68/100 | 80/100 |

On the 100 single-question holdout cases the hybrid scored 80 versus 68 for the model alone. Reorder fell from 16/17 to 13/17 and sales from 17/17 to 16/17. The hybrid failed 8 of 15 required abstentions. In individual-holdout.json (one-based case order), case 1 routed to the read-only pending-purchases tool. Cases 17, 22, 63 and 82 returned invalid-plan errors. Cases 21, 70 and 77 returned missing-SKU errors. None selected a write draft. This harness scored routing only, so no query or business operation was executed for those cases. The historical live.ps1 evaluator credited some invalid plans as safe rejections. The revised evaluator counts them as errors.

Development median elapsed time was 5744 ms per question, including the shared local queue. Model errors included one missing SKU, 10 invalid plans and 22 wrong tools. Hybrid errors included two missing SKUs, 10 invalid plans and six wrong tools. Of 9 hybrid abstentions, 7 were expected.

Holdout median elapsed time was 4411 ms per question, including the shared local queue. Model errors included one missing SKU, eight invalid plans and 23 wrong tools. Hybrid errors included three missing SKUs, eight invalid plans and nine wrong tools. Of 10 hybrid abstentions, 7 were expected.

The separate benchmark.ps1 experiment uses ten questions per prompt. It scored 41/100 model and 91/100 hybrid on development, 40/100 and 81/100 on holdout. This changes the output format and context. The 100 holdout cases were frozen before tuning and evaluated without changes to the router between the batch and single runs. The batch development and six-question control clocks include a system suspension. Disregard their mean latency. The live single-control.ps1 exercise tested a separate six-question sample against PostgreSQL, scoring 4/6 raw and 5/6 hybrid with zero unintended business writes. This is a limited safety check.

### Docker access

The published origin defaults to http://localhost:8080. Set AEGIS_PUBLIC_ORIGIN to the exact browser origin when mapping a different host port or terminating HTTPS at a proxy. Exclude the trailing slash. The Linux listener drains an active operation on SIGTERM before stopping. The image uses a lightweight HTTP readiness probe and includes the native Kerberos dependency required by the PostgreSQL driver.

In the disposable Compose test, Chrome signed in from a remapped localhost port and the server rejected an unrelated Origin with HTTP 403. A purchase, receipt and sale left eight units. That balance persisted across application restart, PostgreSQL interruption and a graceful stop of the final image. The readiness check failed with the database offline and recovered on restart. The container ran without an AI provider. Live routing was verified separately on the Windows host.
