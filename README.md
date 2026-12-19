# AegisERP
AegisERP is a modern enterprise resource planning (ERP) platform featuring CRM, Inventory Management, Vendor Management, Human Resources, Finance, Asset Management, Audit Logging, Role-Based Access Control, Multi-Factor Authentication, PostgreSQL support, and a responsive enterprise-grade UI.

## Orders and operations demo

Use PowerShell 7.5 or newer on Windows. Run one local listener and choose an isolated empty directory. The historical repository includes tracked data, session files and bundled database binaries. Do not publish those files, run the bundled binaries or reuse the historical credentials. The following uses the JSON repository only. For the local demo copy just server.ps1, operations.ps1 and public into a clean directory or run from this checkout with AEGIS_DATA set.

```powershell
$env:AEGIS_DATA = "$PWD/.local-demo"
$env:AEGIS_STORAGE_ENGINE = "json"
$env:AEGIS_INITIAL_PASSWORD = Read-Host -MaskInput "Choose at least 12 characters"
pwsh -NoProfile -File ./server.ps1
```

Visit http://localhost:8080 with username admin. The password seeds a fresh database only. Create a vendor and customer, then a product linked to that vendor with a quantity below its alert threshold. Open Orders & operations. Draft a purchase for its SKU, confirm it, then receive it with a separate confirmation. Draft a sale using the customer ID and available units. Employee access is read-only here.

The listener scopes inventory to the authenticated tenant. Purchases target the alert threshold plus one. Only one purchase may be open per SKU. Each preview replaces the previous proposal for that user and tenant and expires after three minutes. Confirmation rechecks membership, role, partner, quantity, and the product and partner snapshot. Inventory and embedded orders share a single atomic JSON replacement. The movement view combines completed orders with manual inventory movements. The existing audit chain records the correlation ID, actor, model, tool, item and outcome separately. Audit writes remain best-effort and are outside the stock transaction.

## Model and checks

Set environment variables in PowerShell before launch. The example file lists variable names only. AEGIS_AI_URL is a full OpenAI-compatible chat completions URL on loopback or trusted HTTPS. Set AEGIS_AI_MODEL and optionally AEGIS_AI_KEY. AEGIS_AI_TIMEOUT defaults to six seconds, capped at twelve. The synchronous server blocks during the single bounded request. Only type synthetic questions. The model sees the question and tool definitions, never stored rows. It may choose low stock, open purchases, sales history, movements or a reorder draft. The server validates its plan and returns actual records. No write tool is exposed to the model. Manual controls work without configuration.

Run `pwsh -NoProfile -File ./evaluate.ps1` in a separate process. This seeds isolated synthetic JSON files under the system temporary directory, checks policy decisions, stale writes, receipt, sale, audit and provider doubles, and writes public/operations-report.json with expected and actual outcomes and elapsed milliseconds. The checks measure control behavior only. No model accuracy has been measured. The historical test.ps1 also resets storage and can purge PostgreSQL tables. Only run that suite inside a disposable, isolated environment.

This is a local demonstration. The order extension rejects PostgreSQL because the original relational mapping lacks embedded orders. There is no financial posting, partial fulfillment or multi-process coordination. Before external deployment, migrate orders to transactional tables, review legacy endpoints and stored credentials, isolate fresh storage, require TLS and disable all test bypasses.
