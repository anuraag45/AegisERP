# AegisERP Technical Specification & Systems Blueprint

---

## 1. Executive Summary

AegisERP is an enterprise-class Enterprise Resource Planning (ERP) platform designed for high-fidelity operations in secure Windows environments. The system utilizes a decoupled, multi-tier full-stack architecture comprised of an HTML5/Vanilla CSS/ES6 Single-Page Application (SPA) client and a pure PowerShell 5.1+ HTTP REST service tier. 

In its current development configuration, AegisERP operates in an **Embedded/Local Mode**, using transactional, failsafe JSON file collections managed with mutual exclusion locks and atomic temporary file swaps. This specification establishes a robust engineering plan and a concrete, three-phase transition path to scale the platform into a containerized, database-backed enterprise deployment tier in production.

---

## 2. Scope Discipline

To guarantee complete technical honesty and prevent the blurring of developmental stages, all features, logic blocks, and security mechanisms detailed in this specification are strictly classified under one of the following three categories:

1. **`[IMPLEMENTED]`**: Fully coded, operational, and verified within the active codebase.
2. **`[ROADMAP]`**: Planned enterprise-grade upgrades required for production-level scale.
3. **`[TEST-ONLY/SIMULATED]`**: Placeholder logic or simulated thresholds utilized solely within automated testing suites and development harnesses, explicitly labeled as non-production code.

---

## 3. Architecture

AegisERP enforces a strict separation of concerns across a multi-tier enterprise structure, separating presentation, transport, business logic, and storage.

```mermaid
graph TD
    subgraph Presentation Tier (Browser Client)
        A[HTML5 Entrypoint & Cosmo CSS] --> B[app.js Coordinator]
        B --> C[Lazy-Loaded ES6 Viewports]
        B --> D[IndexedDB Durable Offline Queue]
    end

    subgraph Transport & API Security Tier
        E[Nginx Reverse Proxy / SSL Termination] --> F[HttpListener server.ps1]
        F --> G[Rate Limiter Sliding Window]
        F --> H[Security Header & CSP Sanitizers]
    end

    subgraph Logical Services Tier (Business Logic)
        I[Auth & Session Manager]
        J[Ledger Balancing Engine]
        K[Depreciation Simulator]
        L[Geofence punched clock]
    end

    subgraph Data Access & Storage Tier (Repository Pattern)
        M[Repository Interface] --> N[(JSON File Database Mode)]
        M --> O[(Enterprise RDBMS Mode)]
    end

    B -- HTTPS / JSON Payload --> E
    F --> I & J & K & L
    I & J & K & L --> M
```

### A. Presentation Tier
* **Modular Viewports `[IMPLEMENTED]`**: Independent ES6 modules (e.g., `dashboard.js`, `hr.js`) render viewports dynamically client-side inside the main HTML entry point (`index.html`). No dynamic templates are evaluated on the server, minimizing processing overhead.
* **Offline Transaction Queue `[IMPLEMENTED]`**: Mutational REST operations (`POST`, `PUT`, `DELETE`) initiated during network drops are intercepted and queued inside the browser's native `IndexedDB` transaction buffer.
* **Sensitive Local Data Encryption `[ROADMAP]`**: payloads inside `IndexedDB` will be encrypted using Web Crypto API AES-GCM-256 keys derived from the user's authenticated session hash.

### B. Transport Tier
* **HTTP Processing Service `[IMPLEMENTED]`**: Manages file serving and maps REST API queries using a synchronous routing loop mapped to DotNet's `System.Net.HttpListener`.
* **Path Traversal Protection `[IMPLEMENTED]`**: Enforces path sanitization using `[System.IO.Path]::GetFullPath` to block directory traversal attempts (`../`) beyond the boundary of the `public/` directory.
* **Reverse Proxy Integration `[ROADMAP]`**: Deploy Nginx as the front-end reverse proxy to terminate SSL/TLS, manage keep-alive connections, serve static assets, enforce request size limits, and forward sanitized headers to the background container.

### C. Business Logic Tier
* **Role-Based Access Control `[IMPLEMENTED]`**: Session role parameters are verified at the route dispatcher level. Standard employee roles are blocked from administrative controllers, returning `403 Forbidden`.
* **Double-Entry Balance Checker `[IMPLEMENTED]`**: Prior to committing ledger transactions, the engine validates that the sum of debits exactly equals the sum of credits.
* **Sub-Ledger Control Matrices `[ROADMAP]`**: Incorporate controls to block posting to closed financial periods and automate bank reconciliation matching.

### D. Data Access Tier
* **Storage Abstraction `[ROADMAP]`**: Decouples business logic controllers from underlying database drivers using a clean Repository Pattern interface.
* **Embedded/Local Database Mode `[IMPLEMENTED]`**: Stores normalized datasets in local JSON files under `database/app_data/`. Thread safety is enforced via `[System.Threading.Monitor]::Enter()` locks per collection, and write durability is guaranteed by writing to a temporary file (`.tmp`) first, checking structural integrity, and swapping files via `[System.IO.File]::Replace()`.
* **Production RDBMS Database Mode `[ROADMAP]`**: Replaces filesystem JSON storage with parameterized SQL queries executed against a central clustered PostgreSQL database.

### E. Observability
* **Structured Logs `[IMPLEMENTED]`**: Generates chronological server logs with dedicated tags (`[INFO]`, `[SUCCESS]`, `[WARNING]`, `[ERROR]`, `[SECURITY]`).
* **Test Redirection `[IMPLEMENTED]`**: The verification harness redirects stdout and stderr streams to `server_test.log` and `server_test_err.log` respectively, facilitating isolated failures audit.

---

## 4. Data Model

### A. Integrity & Scoping Rules
* **Stable Relational Identifiers**: Scopes relations using stable, immutable GUIDs (e.g., `customerId` or `vendor_id`) rather than mutable display names. Display names are kept purely as display-only attributes.
* **Automatic Tenant Scoping**: All database operations (Select, Insert, Update, Soft Delete) inject `$session.TenantId` into their queries, guaranteeing logical data boundaries in multi-tenant environments.
* **Soft Delete Strategy**: Critical operational collections utilize an `is_deleted` boolean flag and a `deleted_at` timestamp. This preserves transactional history, audit trails, and referential constraints, avoiding broken foreign keys.

### B. Relational Schema Blueprint
All data collections are defined with explicit field types and relational constraints:

#### 1. Tenants Workspace Collection (`database/tenants.json`)
* `id` `[String - Primary Key]`: Scoped workspace prefix (e.g., `tenant-default`).
* `name` `[String]`: Corporate entity name.
* `status` `[String]`: Toggles workspace access (`Active`, `Suspended`).
* `subscription_plan` `[String]`: System billing tier (`Enterprise`, `Standard`).
* `created_at` `[String (ISO-8601)]`: Tenant registration timestamp.

#### 2. Users Collection (`database/users.json`)
Registers secure administrative profiles and brute-force tracking metrics.
* `id` `[String (GUID) - Primary Key]`: Immutable profile identifier.
* `username` `[String - Unique]`: Login handle.
* `email` `[String - Nullable]`: Onboarding notification address (duplicate checks ignored on blank parameters).
* `password_hash` `[String]`: Salted password hash.
* `salt` `[String]`: 16-byte random cryptographic salt in hex.
* `role` `[String]`: RBAC authorization levels (`Super-Admin`, `Admin`, `Manager`, `Employee`).
* `tenant_ids` `[Array of Strings]`: Scoped corporate tenant units.
* `failed_attempts` `[Integer]`: Login failure tracking counter.
* `locked_until` `[String (ISO-8601) - Nullable]`: Brute-force account lock threshold.
* `mfa_enabled` `[Boolean]`: Multi-factor security challenge active flag.
* `mfa_secret` `[String - Encrypted]` `[ROADMAP]`: Base32 encoded seed for RFC 6238 TOTP computation.
* `created_at` `[String (ISO-8601)]`: Profile creation timestamp.

#### 3. Employees Collection (`database/app_data/employees.json`)
* `id` `[String (GUID) - Primary Key]`: Immutable employee identifier.
* `name` `[String]`: Full name.
* `email` `[String]`: Corporate email.
* `department` `[String]`: Division assignment.
* `role` `[String]`: Operational designation.
* `salary` `[Double]`: Base annual compensation.
* `joining_date` `[String (Date)]`: Contract start date (`yyyy-MM-dd`).
* `tenantId` `[String - Foreign Key]`: Scoped workspace mapping.
* `is_deleted` `[Boolean]`: Soft delete flag.
* `deleted_at` `[String (ISO-8601) - Nullable]`: Soft deletion timestamp.

#### 4. Attendance Collection (`database/app_data/attendance.json`)
* `id` `[String (GUID) - Primary Key]`: Immutable record identifier.
* `employeeId` `[String (GUID) - Foreign Key linking to Employees]`: Linked employee.
* `date` `[String (Date)]`: Punch date (`yyyy-MM-dd`).
* `checkIn` `[String (Time)]`: Checked-in timestamp (`HH:mm:ss`).
* `checkOut` `[String (Time) - Nullable]`: Checked-out timestamp.
* `checkInIp` `[String]`: Checked-in host IP address.
* `checkOutIp` `[String - Nullable]`: Checked-out host IP address.
* `status` `[String]`: Status classification (`Present`, `Late`, `Absent`).
* `tenantId` `[String - Foreign Key]`: Scoped workspace mapping.

#### 5. Leave Applications Collection (`database/app_data/leaves.json`)
* `id` `[String (GUID) - Primary Key]`: Immutable request identifier.
* `employeeId` `[String (GUID) - Foreign Key linking to Employees]`: Linked employee.
* `startDate` `[String (Date)]`: Vacation start date.
* `endDate` `[String (Date)]`: Vacation end date.
* `type` `[String]`: Classification (`Annual Leave`, `Medical Leave`, `Casual Leave`).
* `status` `[String]`: Current state (`Pending`, `Approved`, `Rejected`).
* `approvedBy` `[String - Nullable]`: Manager username who processed the request.
* `remarks` `[String]`: Context notes.
* `tenantId` `[String - Foreign Key]`: Scoped workspace mapping.

#### 6. Supply Chain Vendors Collection (`database/app_data/vendors.json`)
* `id` `[String - Primary Key]`: Immutable vendor identifier (e.g., `VND-EBC9632A`).
* `name` `[String]`: Supplier representative contact name.
* `company` `[String]`: Affiliated supply corporation.
* `email` `[String]`: Primary sales email address.
* `phone` `[String]`: Contact phone number.
* `status` `[String]`: Partnership status (`Active`, `Inactive`).
* `tenantId` `[String - Foreign Key]`: Scoped workspace mapping.

#### 7. Warehouse Stock Collection (`database/app_data/inventory.json`)
* `id` `[String (GUID) - Primary Key]`: Immutable item identifier.
* `sku` `[String - Unique within Tenant]`: Corporate SKU code.
* `name` `[String]`: Product name.
* `category` `[String]`: Logistics classification.
* `quantity` `[Integer]`: Quantity units currently on hand.
* `min_alert_threshold` `[Integer]`: Warning threshold for low-stock flags.
* `price` `[Double]`: Unit purchasing cost.
* `vendor_id` `[String - Foreign Key linking to Vendors]`: Scoped supply partner.
* `tenantId` `[String - Foreign Key]`: Scoped workspace mapping.
* `is_deleted` `[Boolean]`: Soft delete flag.
* `deleted_at` `[String (ISO-8601) - Nullable]`: Soft deletion timestamp.
* `created_at` `[String (ISO-8601)]`: Item creation date.

#### 8. CRM Customers Collection (`database/app_data/customers.json`)
* `id` `[String - Primary Key]`: Immutable customer identifier (e.g., `cust-054a184b`).
* `name` `[String]`: Full customer or enterprise name.
* `email` `[String]`: Primary email address.
* `phone` `[String]`: Contact phone number.
* `address` `[String]`: Physical business address.
* `status` `[String]`: Operational status (`Active`, `Inactive`).
* `tenantId` `[String - Foreign Key]`: Scoped workspace mapping.

#### 9. Client Billing Invoices (`database/app_data/invoices.json`)
* `id` `[String (GUID) - Primary Key]`: Immutable invoice identifier.
* `invoiceNumber` `[String - Unique within Tenant]`: Serial number (e.g., `INV-20260525-1`).
* `customerId` `[String - Foreign Key linking to Customers]`: Linked customer profile.
* `customerName` `[String]`: Customer display name (separated from primary relation ID).
* `amount` `[Double]`: Pre-tax base amount.
* `tax` `[Double]`: Tax amount.
* `status` `[String]`: Payment state (`Draft`, `Unpaid`, `Paid`).
* `dueDate` `[String (Date)]`: Payment deadline.
* `items` `[Array]`: Nested descriptions, quantities, and tax rates.
* `tenantId` `[String - Foreign Key]`: Scoped workspace mapping.

#### 10. General Ledger Collection (`database/app_data/ledger.json`)
* `id` `[String (GUID) - Primary Key]`: Immutable ledger entry identifier.
* `date` `[String (Date)]`: Transaction posting date (`yyyy-MM-dd`).
* `account` `[String]`: Target chart account (e.g., `Cash`, `Accounts Receivable`, `Revenue`).
* `debit` `[Double]`: Debit amount (must be $\ge 0.0$).
* `credit` `[Double]`: Credit amount (must be $\ge 0.0$).
* `description` `[String]`: Explanatory transaction details.
* `refType` `[String]`: Source document category (`Invoice`, `Purchase`, `Payroll`).
* `refId` `[String (GUID) - Foreign Key]`: Linked document identifier.
* `tenantId` `[String - Foreign Key]`: Scoped workspace mapping.

#### 11. Corporate Assets Collection (`database/app_data/assets.json`)
* `id` `[String (GUID) - Primary Key]`: Immutable asset identifier.
* `name` `[String]`: Description.
* `category` `[String]`: Classification (`IT Infrastructure`, `Office Furniture`).
* `cost` `[Double]`: Initial acquisition cost.
* `salvageValue` `[Double]`: Salvage value at end of useful life.
* `lifeYears` `[Integer]`: Useful lifespan in years.
* `purchaseDate` `[String (Date)]`: Purchase date.
* `custodian` `[String (GUID) - Foreign Key linking to Employees]`: Employee custodian.
* `currentValue` `[Double]`: Current book value.
* `depreciationMethod` `[String]`: Depreciation method (`Straight-Line`).
* `tenantId` `[String - Foreign Key]`: Scoped workspace mapping.

#### 12. Multi-Tenant Configurations (`database/app_data/settings.json`)
* `id` `[String (GUID) - Primary Key]`: Settings ID.
* `tenantId` `[String - Foreign Key]`: Scoped workspace mapping.
* `approvalThresholdPurchase` `[Double]`: Purchase approvals trigger limit.
* `requireSupervisorLeaveAppr` `[Boolean]`: Leave supervisor approvals flag.
* `taxRateDefault` `[Double]`: Default sales tax percentage.
* `updatedAt` `[String (ISO-8601)]`: Configurations update timestamp.

#### 13. Audit Trail Collection (`database/app_data/audit_logs.json`)
* `id` `[String (GUID) - Primary Key]`: Log ID.
* `timestamp` `[String (ISO-8601)]`: Event timestamp.
* `userId` `[String (GUID) - Foreign Key linking to Users]`: Performing user ID.
* `username` `[String]`: Operator username.
* `tenantId` `[String - Foreign Key]`: Scoped workspace mapping.
* `action` `[String]`: Operation (`CREATE_USER`, `DELETE_INVENTORY_ITEM`, etc.).
* `entityType` `[String]`: Target collection table.
* `entityId` `[String (GUID)]`: Modified target record ID.
* `details` `[String]`: Event description.
* `ipAddress` `[String]`: Operator network host IP.

---

## 5. Security Model

### A. Authentication & Session Management
* **Transitional Hash Verification `[IMPLEMENTED]`**: `Get-PasswordHash` generates simple salted SHA-256 password hash (`Password + Salt`). Constant-time comparison is not yet implemented.
* **Argon2id Hashing `[ROADMAP]`**: Upgrade password validation routines to standard **PBKDF2-HMAC-SHA256** with **600,000 iterations** (OWASP compliance) or native **Argon2id**. Constant-time comparison will be introduced to prevent timing side-channel attacks.
* **Token Issuance `[IMPLEMENTED]`**: Generates cryptographically secure session tokens using 128-bit GUIDs. Session objects are registered in an active registry with custom expiration dates.
* **Token Rotation `[IMPLEMENTED]`**: On every valid API transaction, the session's expiration window is extended dynamically by one hour.
* **Active Session Termination `[IMPLEMENTED]`**: Standard users can query their active logins and instantly revoke session keys. This updates the server's session table, blocking all subsequent Bearer header calls on compromised devices with `401 Unauthorized`.
* **State Persistence Layer `[ROADMAP]`**: Move active sessions and lockout logs from volatile server memory into a persistent cache tier (e.g., Redis or dedicated SQL tables), securing session persistence across routine server restarts.

### B. Access Control & multi-Tenant Scopes
* **RBAC Enforcement `[IMPLEMENTED]`**: Standard routes inspect the authenticated session role. Non-privileged roles (`Employee`) are blocked from mutations and administrative options, returning `403 Forbidden`.
* **Automatic Tenant Boundaries `[IMPLEMENTED]`**: Every controller enforces tenant boundaries by injecting `$session.TenantId` into database operations.
* **Scoped Referential Checks `[IMPLEMENTED]`**: Validates that foreign reference keys (e.g., `vendor_id` on inventory and `customerId` on invoices) actually exist in the database *and* belong to the caller's active tenant ID, preventing cross-tenant logical bypasses.

### C. Multi-Factor Authentication
* **TOTP MFA Flow `[TEST-ONLY/SIMULATED]`**: Standard users can toggle MFA on from Settings. If ON, standard login returns a `202 Accepted` status with a temporary challenge token. Submitting code `"123456"` to `/api/auth/mfa` within 5 minutes bypasses the challenge and returns the full session token.
* **TOTP MFA Flow `[ROADMAP]`**: Transition the simulated `"123456"` verification sequence to standard, key-based, time-ticking **RFC 6238 TOTP** generation utilizing custom PowerShell HMAC-SHA1 tokens.

### D. Hardened HTTP Headers
Every HTTP response serves strict security headers:
* `X-Content-Type-Options: nosniff` — Prevents browser MIME-type sniffing.
* `X-Frame-Options: DENY` — Prevents clickjacking attacks.
* `X-XSS-Protection: 1; mode=block` — Enforces built-in browser XSS protections.
* `Content-Security-Policy: default-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:;` — Strict script-source policies preventing unauthorized external script injections.

---

## 6. Business Logic

AegisERP implements actual business logic math and workflows in the backend and client modules:

### A. Geofenced Clock Punch Timer
* **Late Threshold Rules `[IMPLEMENTED]`**: Standard arrival is expected before 09:15 AM. If check-in occurs after this threshold, the server logs the record's status as `Late` instead of `Present`, providing automated punctuality tracking.
* **Punch IP Logging `[IMPLEMENTED]`**: Registers the checked-in/out device IP address directly into the attendance collection.
* **Attendance Logs Drawer `[IMPLEMENTED]`**: The HR staff roster roster now binds click handlers to the "Logs" button. This launches a slide-out drawer rendering date-specific check-ins, check-outs, device IP addresses, and Late status.

### B. Monthly Payroll Payslip Calculator `[IMPLEMENTED]`
The HR module implements high-fidelity payroll tax calculations:
* **Basic Monthly Salary**: Calculated as $\text{Basic Annual Salary} / 12$.
* **Standard Allowance**: Adds $12\%$ of basic monthly salary for housing/performance.
* **Federal Tax Withholding**: Deducts $15\%$ of gross salary.
* **Health Premium Deductible**: Deducts $5\%$ of gross salary.

$$\text{Gross Salary} = \text{Basic Salary} + (\text{Basic Salary} \times 0.12)$$
$$\text{Tax Withheld} = \text{Gross Salary} \times 0.15$$
$$\text{Health Premium} = \text{Gross Salary} \times 0.05$$
$$\text{Net Salary} = \text{Gross Salary} - \text{Tax Withheld} - \text{Health Premium}$$

### C. Asset Depreciation Simulator `[IMPLEMENTED]`
The Assets module integrates straight-line depreciation tracking:
* **Depreciable Cost Base**: Calculated as $\text{Acquisition Cost} - \text{Salvage Value}$.
* **Annual Depreciation Rate**: Calculated as $\text{Depreciable Cost} / \text{Expected Lifespan (Years)}$.
* **Decline Schedule**: Dynamically computes year-by-year step-down book values. If selected, generates a comprehensive table mapping annual write-offs against remaining asset valuations.

### D. Durable Offline Synchronisation `[IMPLEMENTED]`
* **IndexedDB Offline Transaction Queue**: When the client loses connection, mutational requests (`POST`, `PUT`, `DELETE` APIs) are intercepted. They are assigned random transaction IDs and queued in a browser-native local transaction buffer (`IndexedDB` storage).
* **Reconciliation Side-Drawer**: When the client reconnects, it checks timestamps. If a data conflict is detected (the server was modified concurrently by another user), it launches a side-by-side **Data Conflict Resolution Drawer** allowing the user to select which state is correct (Accept Server vs. Overwrite with Offline).
* **Toast Warning Integrations**: Evaluates queue sizes upon sync completion and alerts users with clear, color-coded warning/error toasts if any sync actions fail.

---

## 7. Test Strategy

The testing harness executes three automated verification stages:

### A. Stage 1: Unit Testing
* **Cryptographic Salting Verification**: Computes a salted hash against a password and verifies that matching credentials generate identical hashes, while invalid credentials generate complete mismatches.
* **General Ledger Balancing Check**: Feeds double-entry ledger objects to verify that debit aggregates equal credit aggregates.
* **Asset Depreciation Formula Validation**: Runs straight-line calculations against cost, salvage, and lifespan variables to verify accuracy.

### B. Stage 2: Integration Testing
* **Durable Write Integrity**: Posts record entries to database collection files using the atomic temporary replace method, verifying that loaded data exactly matches the input data.

### C. Stage 3: REST API System Testing
* **Auth Endpoint login Verification (System Test 3.1)**: Posts credentials to `/api/auth/login` to obtain an authentication token and verify Super-Admin roles.
* **Session Details validation (System Test 3.2)**: Sends the Bearer token in request headers to `/api/auth/session` to verify authorization checks.
* **Multi-Tenant Isolation Scoping (System Test 3.3)**: Logs a product to the warehouse and verifies that the record contains the active tenant ID, proving logical data boundaries.
* **CRM & Vendor CRUD validation (System Test 3.4)**: Tests creating, reading, updating, and deleting CRM customers and suppliers.
* **Referential Integrity Constraints validation (System Test 3.5)**: Verifies that inventory POSTs with invalid `vendor_id` and invoice POSTs with invalid `customerId` are successfully blocked with `400 Bad Request`.
* **MFA Challenge Login Flow (System Test 3.6)`[TEST-ONLY/SIMULATED]`**: Toggles MFA on, verifies that standard login returns a `202 Accepted` challenge status, and checks that submitting simulated code `123456` resolves to a valid session token.
* **Active Sessions Remote Revocation (System Test 3.7)**: Spawns a second login session, fetches active sessions, invalidates the second session remotely, and verifies it is blocked from further requests (401 Unauthorized).
* **Flood Attack & Rate Limiter Block (System Test 3.8)**: Sends **120 rapid consecutive requests** to verify that the server correctly limits requests and returns `429 Too Many Requests`.
* **Teardown Clean-up**: Automatically terminates the background server process cleanly and cleans up test data after testing completes.

---

## 8. UI/UX System

The Presentation viewport is styled using a custom HSL dark theme ("Cosmo Dark"):

### A. Design Tokens & Color Palette
* **Background Surface**: `hsl(222, 47%, 6%)` (Deep slate navy).
* **Card Surface**: `hsl(220, 39%, 10%)` (Glassmorphic dark panels).
* **Primary Accent**: `hsl(243, 75%, 59%)` (Vibrant indigo royal blue).
* **Secondary Accent**: `hsl(262, 83%, 58%)` (Deep purple glow).
* **Success Border**: `hsl(142, 72%, 29%)` (Curated emerald green).
* **Warning Border**: `hsl(38, 92%, 50%)` (Curated amber orange).
* **Danger Border**: `hsl(350, 89%, 60%)` (Curated coral crimson).

### B. Interface Guidelines & Visual Hierarchy
* **Spacing Scale**: Follows a standard `8px` grid (e.g., `margin-bottom: 32px;` or `gap: 24px;` for primary grids).
* **Typography**: Leverages modern Google Font families `Outfit` and `Inter` with explicit weight parameters (bold `700`, medium `600`, regular `400`).
* **Glassmorphic Boundaries**: UI cards float using modern styles:
  ```css
  .card {
    background: rgba(20, 26, 40, 0.6);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 12px;
    box-shadow: 0 8px 32px 0 rgba(0, 0, 0, 0.37);
    backdrop-filter: blur(12px);
    transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
  }
  .card:hover {
    transform: translateY(-4px);
    border-color: rgba(255, 255, 255, 0.15);
  }
  ```
* **Accessible Micro-Animations**: Active buttons scale down on press (`transform: scale(0.98);`), hover transitions transition over a standard `300ms` window, and alerts use high-performance fade-in entry paths.

---

## 9. Roadmap

To shift AegisERP from its zero-dependency local PowerShell script environment to a scalable, containerized production environment, follow the roadmap below:

```mermaid
timeline
    title AegisERP Production Scaling Timeline
    Phase 1 : RDBMS Transition : Abstract storage using Repository interfaces : Connect backend controllers to PostgreSQL DB
    Phase 2 : Containerization : Wrap PowerShell in Docker container : Set up Nginx reverse proxy for SSL & Static caching
    Phase 3 : Microservices Upgrade : Transition logic from server.ps1 to ASP.NET Core : Deploy clustered instances in Kubernetes
```

### A. Phase 1: Database Migration (JSON to PostgreSQL)
1. **Repository Porting**: Map the data-layer reads/writes from the local JSON files to standard parameterized SQL query functions in PowerShell using the `System.Data.SqlClient` module.
2. **Schema Seeding**: Port the normalized collection schemas into relational SQL tables with active primary/foreign key constraints and cascade delete properties.
3. **Connection Pooling**: Configure resilient connection pooling to handle concurrent client sessions efficiently.

### B. Phase 2: Dockerization & Reverse Proxy Setup
1. **Container Isolation**: Wrap the backend PowerShell engine in a hardened Docker container using `mcr.microsoft.com/powershell` as the base image.
2. **Reverse Proxy Configuration**: Deploy Nginx as the front-end reverse proxy. Configure SSL/TLS termination, HTTP/2 multiplexing, static asset caching, and route API calls to the background PowerShell container.
3. **Persisted State Caching**: Deploy Redis to store active session mappings and rate-limiting sliding windows. This ensures sessions survive container recycling and updates.

### C. Phase 3: Application Tier Transition (ASP.NET Core)
1. **Controller Porting**: Rewrite the PowerShell web controllers into clean, compiled C# controllers using ASP.NET Core Web API.
2. **Entity Framework Integration**: Utilize Entity Framework Core for database queries, enforcing compile-time type safety and advanced optimization checks.
3. **Clustered Deployments**: Deploy the containerized application on a Kubernetes cluster. Use Horizontal Pod Autoscalers to handle high concurrent client traffic.

---

## 10. Known Gaps and Fixes

The following table logs all documented refinements made to AegisERP's codebase:

| Mod Ref | Component File | Description | Rationale / Fix |
|:---|:---|:---|:---|
| `MOD-01` | [server.ps1](file:///c:/Users/anura/OneDrive/Desktop/ERP/server.ps1) | Added environment variable override `env:AEGIS_PORT` | Enables automated tests to bind to port overrides dynamically, preventing conflicts with the active application. |
| `MOD-02` | [server.ps1](file:///c:/Users/anura/OneDrive/Desktop/ERP/server.ps1) | Replaced `Start-ThreadJob` async router with synchronous routing loop | Resolves a critical runtime error on environments where the `ThreadJob` module is not pre-installed. |
| `MOD-03` | [server.ps1](file:///c:/Users/anura/OneDrive/Desktop/ERP/server.ps1) | Forced pipeline array evaluation `@(...)` in `Check-RateLimit` | Resolves a type-conversion exception (`op_Addition`) when the pipeline returned a single date scalar. |
| `MOD-04` | [test.ps1](file:///c:/Users/anura/OneDrive/Desktop/ERP/test.ps1) | Added preemptive socket port termination | Cleans up lingering sockets from previous crashed runs to ensure a clean launch. |
| `MOD-05` | [test.ps1](file:///c:/Users/anura/OneDrive/Desktop/ERP/test.ps1) | Replaced ThreadJob jobs with process identifiers | Leverages native `Start-Process` and `$serverProcess | Stop-Process` for reliable background execution. |
| `MOD-06` | [test.ps1](file:///c:/Users/anura/OneDrive/Desktop/ERP/test.ps1) | Wrapped dashboard metrics in PowerShell sub-expressions `$(...)` | Corrects parser errors when evaluating inline ternary statements inside `Write-Host`. |
| `MOD-07` | [server.ps1](file:///c:/Users/anura/OneDrive/Desktop/ERP/server.ps1) | Wrapped `Get-Collection` assignments in `@(...)` | Prevents PowerShell pipeline unrolling exceptions on 1-element arrays inside inventory and stock movements routes. |
| `MOD-08` | [server.ps1](file:///c:/Users/anura/OneDrive/Desktop/ERP/server.ps1) | Replaced direct property set with `Add-Member` | Prevents PSCustomObject property-not-found exceptions when standard profiles toggle MFA ON. |
| `MOD-09` | [test.ps1](file:///c:/Users/anura/OneDrive/Desktop/ERP/test.ps1) | Expanded automated system test phases & shifted ports | Integrates program tests verifying CRM/Vendors CRUD, referential checks, MFA logins, session revocations, and shifts port to 8088. |
| `MOD-10` | [server.ps1](file:///c:/Users/anura/OneDrive/Desktop/ERP/server.ps1) | Scoped referential validation to active TenantId | Enforces logical multi-tenant boundaries by scoping database checks to the active tenant, preventing cross-tenant referential bypasses. |
| `MOD-11` | [server.ps1](file:///c:/Users/anura/OneDrive/Desktop/ERP/server.ps1) | Isolated duplicate email filters from blank strings | Prevents duplicate user collisions on blank email fields during operator onboarding. |
| `MOD-12` | [app.js](file:///c:/Users/anura/OneDrive/Desktop/ERP/public/js/app.js) | Dynamic sync toaster evaluations | Distinguishes between successful sync and partial/total failures, providing accurate status reports to the operator. |
| `MOD-13` | [hr.js](file:///c:/Users/anura/OneDrive/Desktop/ERP/public/js/modules/hr.js) | Connected attendance logs drawer | Binds the click handlers for the dead "Logs" buttons to a dynamic drawer rendering individual dates, IP logs, and geofence punch history. |
