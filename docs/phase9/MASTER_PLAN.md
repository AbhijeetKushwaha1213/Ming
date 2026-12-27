# MING — PHASE 9 MASTER EXECUTION PLAN (v2.0)
## Personal Intelligence Layer Architecture & Engineering Execution Roadmap

> **Authoritative Baseline:** Approved Blueprint v2.0 with PostgreSQL-Authoritative Data Plane, Indirect Prompt-Injection Firewall, Strict Deletion Propagation, Least-Privilege Connectors, Central Backend L0–L4 Authorization, Out-of-Repo Desktop Companion Control Plane, and Immutable-Guard Policy Registry.
> **Current Phase:** Phase 9A (Security, Architecture, Schema Reconciliation & CI Baseline).

---

## 1. Executive Summary & Vision

Ming is evolving from a multimodal study platform (RAG, BKT, DAG curriculum graphs, video/PDF exact evidence) into a continuously aware, proactive personal intelligence copilot. Phase 9 implements this transformation across 8 tightly integrated engineering phases:

- **Phase 9A:** Security, Architecture, PostgreSQL Schema Reconciliation & Test Isolation
- **Phase 9B:** Unified Personal Memory Plane (Structured Graph + 384-d Vector + 4 Provenance Tiers + Contradiction & Forget)
- **Phase 9C:** Durable Job Infrastructure & External Connectors (PG Queue, Crypto Vault, Read-Only First, Explicit Write Scope)
- **Phase 9D:** Opportunity Intelligence & Discovery (12 Normalized Categories, Deduplication, Verification, Fit Scoring)
- **Phase 9E:** Proactive Intelligence & Grounded Briefings (Anti-Spam Cooldowns, Quiet Hours, Web Push, Feedback Loop)
- **Phase 9F:** Autonomous Planning & Execution Engine (Central L0–L4 Authorization, Calendar Deconfliction, 1-Click Undo)
- **Phase 9G:** Permission-Controlled Desktop Companion (Separate OS Binary Protocol v1, Local + Server Redaction, Control Plane UI)
- **Phase 9H:** Evaluation, Continuous Calibration & Reliability (Tracks G–K, Immutable Policy Guards, Soak Verification)

---

## 2. Core Architectural Principles & Invariants

1. **PostgreSQL Is the Single Authoritative Operational Database:**
   - Production operates exclusively on PostgreSQL (`DATABASE_URL` pointing to PostgreSQL).
   - SQLite is maintained strictly as an isolated local development and fast Vitest test-harness compatibility layer.
   - All physical schemas, foreign keys, constraints, and indexes are defined authoritatively in `supabase/migrations/` and mirrored in [prisma/schema.postgresql.prisma](file:///Users/abhijeetkushwaha/Hackathon/StudyMate-Multimodal-AI-Hackathon-2026/prisma/schema.postgresql.prisma).
   - Zero runtime DDL (`CREATE TABLE IF NOT EXISTS`) is permitted on production PostgreSQL instances.
2. **Indirect Prompt-Injection Quarantine:**
   - All untrusted external inputs (emails, web scrapes, opportunity feeds, uploaded PDFs, slide decks, transcripts, companion screen text) are sanitized and isolated inside delimited blocks (`<untrusted_data source="..." nonce="...">`) before being passed to LLMs.
   - Untrusted inputs can never declare `USER_DECLARED` memory items, forge `L3` approvals, or execute tool action blocks.
3. **Data Lifecycle, Backup, and Cascading Deletion Propagation:**
   - Pre-migration snapshots with SHA-256 integrity verification are mandatory before executing any migration.
   - User-requested deletion propagates deterministically across:
     - PostgreSQL relational records
     - pgvector / vector embeddings
     - Local Chroma collection mirrors
     - Server read caches (`serverReadCache`)
     - Uploaded physical media files on storage
     - Client-side IndexedDB (Dexie) via sync tombstones.
4. **Least-Privilege Connectors (Read-Only First):**
   - External connectors (GitHub, Google Calendar, Gmail, Portal Feeds) are initialized with read-only scopes.
   - Write permissions (e.g., Google Calendar event creation) require separate, explicit incremental user consent and central backend `L3` approval.
5. **Central Backend L0–L4 Authorization:**
   - Authorization is enforced by the backend `AuthorizationEngine`. Client-side tools and UI components only stage proposals.
   - `L0`: Read-only queries.
   - `L1`: Personalized recommendations.
   - `L2`: Draft generation (persisted as draft, no external side effect).
   - `L3`: High-impact actions (deleting resources/notes, sending emails, creating calendar events) requiring single-use cryptographically verified user approval nonces.
   - `L4`: Bounded auto-reversible actions with mandatory pre-execution state snapshots and 1-click atomic undo.
6. **Separation of Desktop Companion:**
   - Native OS capture (screen, audio, accessibility) resides strictly in an out-of-repo binary/helper.
   - The web codebase hosts the **Companion Control Plane** (`ming-companion/v1` protocol, short-lived scoped JWTs, consent banner, local+server PII redaction, and kill switch).
7. **Immutable Security Guardrails:**
   - Automated self-improvement (Phase 9H) tunes only bounded numeric ranking and cooldown parameters.
   - Authentication rules, RLS policies, L0–L4 authorization tiers, PII redaction patterns, and privacy retention TTLs are marked `IMMUTABLE_SECURITY_GUARD` and cannot be modified by the agent.
8. **Protected Development Database:**
   - `prisma/dev.db` contains user data (`273` resources, `30` videos, `7,548` study plans, `17,840` learner events) and must NEVER be modified by automated tests or development scripts.
   - Automated tests run against isolated temporary databases in `/tmp/`.

---

## 3. Five Detailed Review Baselines

### Baseline A: Database Compatibility & Operational Parity
- **Production Authority:** PostgreSQL 15+ with `pgvector` extension.
- **Local Dev / Test Compatibility:** SQLite 3 with LibSQL adapter.
- **Dialect Alignment Rules:**
  - All physical database column names are lowercase `snake_case`.
  - Prisma models use `@map("column_name")` to provide idiomatic TypeScript properties (`userId` -> `user_id`).
  - Raw SQL queries must use standard ANSI SQL with `snake_case` column identifiers.
  - Parameterization helper in [server/prisma.ts](file:///Users/abhijeetkushwaha/Hackathon/StudyMate-Multimodal-AI-Hackathon-2026/server/prisma.ts) translates `?` to `$1, $2, ...` on PostgreSQL in a token-aware manner (ignoring `?` within string literals and comments).
  - PostgreSQL uses native JSONB for structured metadata; SQLite uses text columns with JSON serialization.
  - Full-text search on PostgreSQL uses `tsvector` / GIN indexing; SQLite uses standard `LIKE` or FTS5 where supported.

### Baseline B: Authentication Migration Safety Strategy
- **Current State:** Legacy routes and tests support dev fallbacks, test secret keys, and OTP `'123456'` / offline session tokens.
- **Target State:** Zero-trust JWT verification via Supabase Auth (`verifySupabaseToken()`) required on all non-public endpoints.
- **Controlled Migration Plan (Phase 9A-4):**
  1. *Telemetry Phase:* Log all requests relying on dev/offline headers without blocking them.
  2. *Client Unification:* Deploy `src/api/apiClient.ts` to attach Bearer tokens uniformly across all 9 frontend API services.
  3. *Environment Gate:* Disable test/dev bypasses strictly when `NODE_ENV === 'production'`.
  4. *Final Cutover:* Remove OTP `'123456'` and offline session bypasses from [AuthProvider.tsx](file:///Users/abhijeetkushwaha/Hackathon/StudyMate-Multimodal-AI-Hackathon-2026/src/components/auth/AuthProvider.tsx) and [RouteGuards.tsx](file:///Users/abhijeetkushwaha/Hackathon/StudyMate-Multimodal-AI-Hackathon-2026/src/components/auth/RouteGuards.tsx). Provide clear UI fallback redirecting expired sessions to `/login`.

### Baseline C: Complete Test Database Isolation
- **Isolation Scope:** Applies to all Vitest suites, parallel workers, CI runners, manual test scripts, and benchmark evaluations.
- **Implementation:**
  - Before test runs, `src/test/setup.ts` and `vitest.config.ts` configure a dedicated temporary SQLite file (`/tmp/ming_vitest_<poolId>_<timestamp>.db`).
  - Each worker process runs against its own isolated database instance.
  - Fail-closed guard in [server/prisma.ts](file:///Users/abhijeetkushwaha/Hackathon/StudyMate-Multimodal-AI-Hackathon-2026/server/prisma.ts) throws an immediate fatal error if `process.env.NODE_ENV === 'test'` or `process.env.VITEST` attempts to connect to `prisma/dev.db` or any path resolving to the protected development database.
  - Post-test hooks clean up temporary database files automatically.

### Baseline D: Explicit Deletion Semantics & Cascade Architecture
1. **Permanent User-Requested Deletion (Hard Delete / Forget):**
   - Atomically deletes relational row (`personal_memory_items`, `resources`, etc.).
   - Emits deletion cascade to `personal_memory_embeddings` / `rag_chunks` vector stores.
   - Removes physical files from local storage or object store bucket (`page-files`, `resource-files`).
   - Invalidates memory and query caches in `serverReadCache`.
   - Records an immutable tombstone in `deletion_audit_logs`.
   - Client sync fetches tombstones to purge Dexie / IndexedDB offline stores.
2. **Archival / Soft Deletion:**
   - Sets `deleted_at = NOW()` and `status = 'ARCHIVED'`.
   - RLS policies filter out soft-deleted records from standard queries.
   - Vector embeddings are marked inactive or excluded from search queries via metadata filters.
3. **Connector-Originated Deletion / Disappearance:**
   - If an external resource (e.g. GitHub repo, Google Calendar event) is deleted upstream, the connector flags the local mirror as `ORPHANED_UPSTREAM`.
   - User receives a proactive notification (`CONNECTOR_SYNC_EVENT`) giving them the option to archive, retain locally, or permanently delete the item.
4. **Data Retention & Expiry:**
   - Ephemeral buffers (`companion_observation_buffer`, raw webhook payloads) have strict TTLs (default 24h).
   - Scheduled cleanup job runs periodically to purge expired records.

### Baseline E: Independent Phase 9A Verification Gate
Phase 9A completion requires independent verification beyond passing tests:
1. **Protected DB Integrity Check:** `shasum -a 256 prisma/dev.db` matches pre-execution baseline exactly.
2. **PostgreSQL RLS Audit:** Verification script executes cross-tenant query matrix confirming zero leaks across all protected tables.
3. **Fail-Closed Auth Audit:** Direct HTTP probe script tests all `/api/*` endpoints without authentication, confirming strict `401 Unauthorized` responses.
4. **Secret Scan:** Built assets in `dist/` verified free of any `AIzaSy...` or private keys.
5. **Dual-Dialect SQL Validation:** Verification suite executes all core queries against both PostgreSQL syntax checkers and SQLite test databases.

---

## 4. Phase-by-Phase Roadmap (9A through 9H)

```text
[Phase 9A: Security, Architecture & Data Reconciliation]
   ├─ 9A-0:  Governance & Tracking Documentation (Current)
   ├─ 9A-1a: Test Database Isolation & CI Configuration (Current)
   ├─ 9A-1b: TypeScript Repair Batch 1 (server/ & api/)
   ├─ 9A-1c: TypeScript Repair Batch 2 (Supabase types & src/api/)
   ├─ 9A-1d: TypeScript Repair Batch 3 (src/ UI, hooks & utils)
   ├─ 9A-1e: TypeScript Repair Batch 4 (src/test/ suites)
   ├─ 9A-1f: ESLint Cleanup & CI Ratchet Gate
   ├─ 9A-2a: PostgreSQL-First Schema Reconciliation & Prisma Alignment
   ├─ 9A-2b: Safe Dialect Adapter & snake_case SQL Conversion
   ├─ 9A-2c: Data Lifecycle, Backup/Recovery & Deletion Propagator
   ├─ 9A-3a: Postgres RLS Policy Repair & SECURITY DEFINER Hardening
   ├─ 9A-3b: Storage Bucket Policies & user_projects Unification
   ├─ 9A-4a: Fail-Closed Server Auth Middleware & Route Lockdown
   ├─ 9A-4b: Centralized Client apiClient & Bypass Removal
   ├─ 9A-5a: Secret Exposure Removal, Strict TLS & Edge Function Lockdown
   ├─ 9A-5b: default_user Cross-Tenant Elimination & Cache Containment
   ├─ 9A-6a: Indirect Prompt-Injection Defense Layer (Core Firewall)
   └─ 9A-6b: Multimodal Fidelity Fixes & Phase 9A Verification Gate
         │
         ▼
[Phase 9B: Unified Personal Memory Plane] ──► [Phase 9C: Background Infra & Connectors]
   (9B-1..9B-4)                                    (9C-1..9C-5)
         │                                               │
         └───────────────────────┬───────────────────────┘
                                 ▼
         [Phase 9D: Opportunity Intelligence & Discovery (12 Categories)]
                                 (9D-1..9D-4)
                                 │
         ┌───────────────────────┴───────────────────────┐
         ▼                                               ▼
[Phase 9E: Proactive Intelligence & Briefings]   [Phase 9F: Autonomous Planner & L0-L4 Authz]
   (9E-1..9E-3)                                    (9F-1..9F-4)
         │                                               │
         └───────────────────────┬───────────────────────┘
                                 ▼
         [Phase 9G: Permission-Controlled Desktop Companion Control Plane]
                                 (9G-1..9G-3)
                                 │
                                 ▼
         [Phase 9H: Evaluation, Continuous Calibration & Reliability]
                                 (9H-1..9H-3)
```

---

## 5. Status Definitions for Tracking

- **PLANNED:** Fully specified in Master Plan with deliverables, test commands, acceptance criteria, and rollback steps.
- **IN_PROGRESS:** Actively being implemented under an explicit user authorization.
- **IMPLEMENTED:** Code changes complete and committed to working tree.
- **TESTED:** Passes all automated unit, integration, and regression test suites.
- **INDEPENDENTLY_VERIFIED:** Confirmed by independent security, database, or E2E audit scripts without test-harness bias.
- **PRODUCTION_READY:** Documented, reviewed, and signed off for production deployment.

---

## 6. Backup Lifecycle & Retention Policy

### Ephemeral Development Backups (`/tmp/ming_backups/`)
- Preflight backups generated via `scripts/backup_dev_db.ts` under `/tmp/ming_backups/` are **ephemeral** and temporary:
  - On macOS and many Linux distributions, the `/tmp` hierarchy is cleared upon system reboot.
  - Ephemeral backups are intended solely for safety verification during local test runs and interactive engineering sessions.

### Recommended Persistent & Production Backup Strategy
- **Persistent Location:** Cold backups must be stored in a dedicated, durable path outside of `/tmp`, such as `backups/db/` (gitignored) or an encrypted cloud storage bucket (e.g. AWS S3 with KMS or Google Cloud Storage with customer-managed encryption keys).
- **Encryption:** Backup archives should be encrypted at rest (e.g. AES-256-GCM via GPG or Cloud KMS) before storage.
- **Retention Schedule:**
  - Hourly snapshots retained for 24 hours.
  - Daily snapshots retained for 30 days.
  - Weekly snapshots retained for 12 weeks.
  - Monthly snapshots retained for 1 year.
- **Operational Boundary:** Under the Phase 9 governance policy, agents must **never** move, delete, or upload database backups without explicit user authorization.

