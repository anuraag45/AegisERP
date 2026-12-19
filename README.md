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

- `pwsh -File evaluate.ps1` exercises real PostgreSQL and provider doubles, including independent concurrent worker processes, forced constraint failure, rollback and audit verification. The deterministic report is public/operations-report.json.
- `node browser.cjs` uses Chrome and Playwright installed in the Node module path. It starts two sequential listeners on port 18796 against the same isolated schema and verifies login, purchase, receipt, sale and persistence.
- `pwsh -File live.ps1 -Limit 100` sends the 100 distinct labelled questions in scenarios.csv to the configured model and saves live-results.json. Only run with a local or explicitly authorized free provider. Score by exact tool and SKU. A rejected plan for an abstention counts as safe rejection. Timeouts and malformed JSON are failures. A smaller limit uses a prefix, so report the executed sample size.
- `pwsh -File evaluate.ps1 -LiveDraft` runs a separate real draft, demotion, confirmation and replay check with the synthetic SKU ABC. It writes live-draft.json only on success.

The legacy test.ps1 can purge configured databases. Never run it against a shared database.

## Docker and limits

Export AEGIS_INITIAL_PASSWORD and AEGIS_PG_PASSWORD, then run `docker compose -f deployment/docker-compose.yml up --build -d`. The database uses a persistent volume. Only localhost port 8080 is published. Inside Docker, localhost refers to the container. Use trusted HTTPS for a separate inference service.

The checkout includes historical tracked data, private deployment artifacts and binaries. Exclude these from all releases and rotate legacy credentials. The image build uses an allowlist. Do not enable the historical JSON importer on order-bearing files. It does not translate embedded orders. Archive data separately before migrating. The order workflow requires PostgreSQL.

Use one listener for this demonstration. Global transaction locking protects the shared audit chain and limits write throughput. Manual legacy inventory edits use the existing collection repository, so do not scale the HTTP server horizontally. The demo does not support partial fulfillment or automatic financial posting. Review legacy routes and configure TLS before external exposure.

## Local inference results

The benchmark used Qwen2.5-1.5B-Instruct-Q4_K_M on CPU with node-llama-cpp 3.22.4, JSON grammar and temperature zero. Point AEGIS_AI_URL at the full chat completions route, set AEGIS_AI_MODEL to that identifier and use AEGIS_AI_TIMEOUT=90 for the shared local endpoint. No hosted calls were required.

The 100-question run passed 65 cases including 8 of 15 safe rejections. It passed 1/17 low stock, 15/17 pending purchases, 16/17 movement history, 13/17 sales and 12/17 reorder drafts. Thirteen plans failed validation and 22 chose a wrong tool. Mean latency was 5,878 ms including contention with another benchmark. Two initial setup questions were retried in the full suite after prompt revision. Treat this as a development benchmark. Never rely on routing alone to authorize a change.

In a separate PostgreSQL run the model proposed one unit for ABC. The server denied confirmation after demotion, accepted it after reauthorization and returned the stored order on replay. The 36 control checks include provider doubles and are independent of the 100 live classifications.

## Recovery and release safety

The legacy PostgreSQL 16 cluster, server distribution, account and session files, backups, and development TLS key are no longer tracked. Local copies remain on disk. Never distribute this working directory or old Git history. Historical commits still contain private state. Rotate affected credentials, revoke sessions, replace certificates and review history before publication.

Use an isolated, empty database on a compatible PostgreSQL version. Inspect the private roles export and create only necessary roles with fresh credentials. Restore with `pg_restore --exit-on-error --no-owner --no-privileges -d recovery_check legacy.dump`. Verify schema, row counts and contents against the recovery manifest. This restores the legacy schema only. Apply migrations on a separate test copy before cutover. For ongoing backups use `pg_dump -Fc -d aegis -f current.dump` outside the checkout and regularly rehearse restoration.
