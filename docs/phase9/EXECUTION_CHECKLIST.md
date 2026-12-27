# MING — PHASE 9 EXECUTION CHECKLIST (v2.0)
## Unit-Level Status, Dependencies, Acceptance Criteria & Evidence Tracker

> **Legend:**
> - `[ ] PLANNED` — Defined with deliverables, test commands, acceptance criteria, and rollback instructions.
> - `[/] IN_PROGRESS` — Actively authorized and executing.
> - `[x] TESTED` — Code complete, unit and integration tests passing.
> - `[*] VERIFIED` — Independently verified against safety, database, and security baselines.
> - `[!] BLOCKED` — Impassable blocker identified; requires resolution before proceeding.

---

## Phase 9A: Security, Architecture & Data Reconciliation

| Unit | Title | Status | Dependencies | Deliverables & Test Commands | Rollback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **9A-0** | Phase 9 Tracking & Governance Docs | `[*] VERIFIED` | None | `docs/phase9/MASTER_PLAN.md`, `ARCHITECTURE_DECISIONS.md`, `EXECUTION_CHECKLIST.md`, `CHANGELOG.md`<br>`git status --short` | `rm -rf docs/phase9` |
| **9A-1a** | Test DB Isolation & CI Groundwork | `[*] VERIFIED` | 9A-0 | `scripts/backup_dev_db.ts`, `scripts/verify_db_isolation.ts`, `src/test/setup.ts`, `src/test/testDatabaseIsolation.ts`, `src/test/databaseIsolation.test.ts`, `server/prisma.ts` isolation guard, `tsconfig.server.json`<br>`npm run verify:isolation && npx vitest --run src/test/databaseIsolation.test.ts` | Revert test setup & config changes |
| **9A-1b** | TS Repair Batch 1 (server & api) | `[*] VERIFIED` | 9A-1a | `server/types.ts`, `server/bktService.ts`, `server/citationVerifier.ts`, `server/assessmentTypes.ts`, `server/numericalVerifier.ts`, `server/studyAgentService.ts`, `server/evaluationEngine.ts`, `src/types/resource.ts`<br>`npm run typecheck:server && npm run verify:isolation` | Revert touched server/api files |
| **9A-1c** | TS Repair Batch 2 (Supabase & src/api) | `[*] VERIFIED` | 9A-1b | `src/integrations/supabase/types.ts`, `src/api/{pageAPI,shareAPI,templateAPI,searchAPI,fileAPI}.ts`<br>`./node_modules/.bin/tsc --noEmit -p tsconfig.app.json` | Revert touched src/api files |
| **9A-1d** | TS Repair Batch 3 (src/ UI, hooks, utils) | `[x] TESTED` | 9A-1c | `src/components/**`, `src/hooks/**`, `src/services/agentActionEngine.ts`, `src/utils/{dagEngine,dailyPlanGenerator}.ts`, `src/api/{ragAPI,assessmentAPI,evaluationAPI}.ts`, `server/supabaseAuth.ts`<br>`./node_modules/.bin/tsc --noEmit -p tsconfig.app.json` (0 non-test errors; 56 test-file errors remain for 9A-1e) | Revert touched src UI/hook/util files |
| **9A-1e** | TS Repair Batch 4 (src/test suites) | `[x] TESTED` | 9A-1d | `src/api/__tests__/importAPI.test.ts`, 10 `src/test/*.test.ts(x)` files<br>`npm run typecheck` (0 errors across app, node & server) | Revert touched test files |
| **9A-1f** | ESLint Cleanup & CI Ratchet Gate | `[ ] PLANNED` | 9A-1e | `eslint.config.js` update, rule cleanup across codebase<br>`npm run lint && npm run typecheck` | Revert eslint changes |
| **9A-2a** | PostgreSQL-First Schema Reconciliation | `[ ] PLANNED` | 9A-1f | `supabase/migrations/20261112000001_phase9a_schema_reconciliation.sql`, `prisma/*.prisma`<br>`npx prisma validate --schema=prisma/schema.postgresql.prisma` | Drop additive migration |
| **9A-2b** | Safe Dialect Adapter & snake_case SQL | `[ ] PLANNED` | 9A-2a | Token-aware `? -> $n` adapter, convert 11 server files to snake_case<br>`npx vitest --run src/test/dialectSqlParity.test.ts` | Revert SQL changes |
| **9A-2c** | Data Lifecycle, Backup & Deletion Propagator | `[ ] PLANNED` | 9A-2b | `server/deletionService.ts`, `scripts/verify_backup_restore.ts`<br>`npx vitest --run src/test/deletionPropagation.test.ts` | Revert deletion service |
| **9A-3a** | Postgres RLS Repair & SECURITY DEFINER Hardening | `[ ] PLANNED` | 9A-2a | `supabase/migrations/20261112000002_phase9a_rls_hardening.sql`<br>`npx vitest --run src/test/rlsPolicyMatrix.test.ts` | Rollback migration |
| **9A-3b** | Storage Bucket Policies & user_projects Unification | `[ ] PLANNED` | 9A-3a | `supabase/migrations/20261112000003_phase9a_storage_and_projects.sql`<br>`npx vitest --run src/test/fileAPI.test.ts` | Rollback migration |
| **9A-4a** | Fail-Closed Server Auth Middleware | `[ ] PLANNED` | 9A-2b | `server/authMiddleware.ts`, protect unauth routes<br>`npx vitest --run src/test/productionAuthenticationHarden.test.ts` | Revert auth middleware |
| **9A-4b** | Centralized Client apiClient & Bypass Removal | `[ ] PLANNED` | 9A-4a | `src/api/apiClient.ts`, remove OTP '123456' & offline bypass<br>`npx vitest --run src/test/authFlow.test.tsx` | Revert client auth |
| **9A-5a** | Secret Removal, Strict TLS & Edge Fn Lockdown | `[ ] PLANNED` | 9A-4b | Remove `VITE_GEMINI_API_KEY`, remove `ssl.CERT_NONE`, lock Edge Fn<br>`npm run build && ! grep -rn "AIzaSy" dist/` | Revert secret stripping |
| **9A-5b** | default_user Elimination & Cache Containment | `[ ] PLANNED` | 9A-5a | Remove default_user -> SYSTEM_PUBLIC, fix Dexie scoping<br>`npx vitest --run src/test/productionSecurityAndIsolation.test.ts` | Revert tenant isolation |
| **9A-6a** | Indirect Prompt-Injection Defense Layer | `[ ] PLANNED` | 9A-5a | `server/promptInjectionDefense.ts`, context delimiters<br>`npx vitest --run src/test/promptInjectionDefense.test.ts` | Revert defense module |
| **9A-6b** | Multimodal Fidelity Fixes & Phase 9A Gate | `[ ] PLANNED` | 9A-6a | `pdf_extractor.py`, `pptx_extractor.py` honest fallbacks<br>`npm run typecheck && npm run lint && npm test && npm run build` | Revert extractor fixes |

---

## Phase 9B: Unified Personal Memory Foundation

| Unit | Title | Status | Dependencies | Deliverables & Test Commands | Rollback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **9B-1** | Memory Schema, Provenance Tiers & RLS | `[ ] PLANNED` | 9A complete | `supabase/migrations/20261112000004_phase9b_personal_memory.sql`, `prisma/*.prisma`<br>`npx vitest --run src/test/memorySchemaAndRls.test.ts` | Drop 9B tables |
| **9B-2** | Memory Service & 384-d Semantic Retrieval | `[ ] PLANNED` | 9B-1 | `server/memoryService.ts`, `server/memory_embedder.py`<br>`npx vitest --run src/test/memoryRetrieval.test.ts` | Unmount memory API |
| **9B-3** | Conflict Resolution & Cascading Forget | `[ ] PLANNED` | 9B-2 | `server/memoryConflictService.ts`, forget cascade<br>`npx vitest --run src/test/memoryConflictsAndForget.test.ts` | Revert conflict service |
| **9B-4** | Personal Memory Explorer UI | `[ ] PLANNED` | 9B-3 | `src/components/memory/PersonalMemoryPage.tsx`<br>`npx vitest --run src/test/memoryUi.test.tsx` | Remove UI tab |

---

## Phase 9C: Background Infrastructure & External Connectors

| Unit | Title | Status | Dependencies | Deliverables & Test Commands | Rollback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **9C-1** | Durable Postgres Job Queue & DLQ | `[ ] PLANNED` | 9A complete | `server/jobQueueService.ts`, `jobScheduler.ts`<br>`npx vitest --run src/test/jobQueueAndDlq.test.ts` | Stop queue worker |
| **9C-2** | Encrypted OAuth Vault & Sync Cursors | `[ ] PLANNED` | 9C-1 | `server/cryptoVault.ts`, `connectorService.ts`<br>`npx vitest --run src/test/cryptoVaultAndOAuthState.test.ts` | Unmount connector API |
| **9C-3** | Read-Only Connectors (GitHub, GCal, Gmail) | `[ ] PLANNED` | 9C-2, 9B-3 | `server/connectors/{github,googleCalendar,gmail}Connector.ts`<br>`npx vitest --run src/test/connectorsReadOnly.test.ts` | Disable connectors |
| **9C-4** | Portal Feed Connector & Real Integrations UI | `[ ] PLANNED` | 9C-3 | `portalFeedConnector.ts`, `IntegrationsPage.tsx` rewrite<br>`npx vitest --run src/test/portalConnectorAndIntegrationsUi.test.tsx` | Revert integrations UI |
| **9C-5** | Incremental OAuth Write Upgrade (Gated 9F) | `[ ] PLANNED` | 9C-3 | `upgrade-write` flow, internal calendar write endpoint<br>`npx vitest --run src/test/connectorWriteUpgrade.test.ts` | Disable write scopes |

---

## Phase 9D: Opportunity Intelligence & Discovery (12 Categories)

| Unit | Title | Status | Dependencies | Deliverables & Test Commands | Rollback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **9D-1** | 12-Category Opportunity Schema | `[ ] PLANNED` | 9B-1, 9C-1 | `supabase/migrations/20261112000006_phase9d_opportunities.sql`<br>`npx vitest --run src/test/opportunitySchema.test.ts` | Drop 9D tables |
| **9D-2** | Sanitized Ingestion & Dedup Worker | `[ ] PLANNED` | 9D-1, 9C-4, 9A-6a | `server/opportunityIngestor.ts`, `opportunity_parser.py`<br>`npx vitest --run src/test/opportunityIngestionAndDedup.test.ts` | Pause ingest trigger |
| **9D-3** | Eligibility Check & Explainable Match Scorer | `[ ] PLANNED` | 9D-2, 9B-2 | `server/opportunityMatcher.ts`, `/api/opportunities`<br>`npx vitest --run src/test/opportunityMatcher.test.ts` | Unmount API route |
| **9D-4** | Opportunity Radar UI (Replace Mocked Discover) | `[ ] PLANNED` | 9D-3 | `OpportunityRadar.tsx`, `DiscoverResources.tsx` rewrite<br>`npx vitest --run src/test/opportunityRadarUi.test.tsx` | Revert Discover page |

---

## Phase 9E: Proactive Intelligence & Notifications

| Unit | Title | Status | Dependencies | Deliverables & Test Commands | Rollback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **9E-1** | Proactive Trigger Engine & Cooldown Policies | `[ ] PLANNED` | 9B-2, 9C-1, 9D-3 | `server/proactiveEngine.ts`, `notificationPolicy.ts`<br>`npx vitest --run src/test/proactiveEngine.test.ts` | Pause trigger job |
| **9E-2** | Grounded Morning Briefing & Weekly Digest | `[ ] PLANNED` | 9E-1 | `server/briefingService.ts`, `/api/proactive/briefing`<br>`npx vitest --run src/test/briefingGrounding.test.ts` | Unmount briefing API |
| **9E-3** | Upgraded Notification Drawer & Push UI | `[ ] PLANNED` | 9E-2 | `NotificationCenter.tsx`, `BriefingCard.tsx`<br>`npx vitest --run src/test/proactiveUi.test.tsx` | Revert UI updates |

---

## Phase 9F: Autonomous Planning & Central L0–L4 Authorization

| Unit | Title | Status | Dependencies | Deliverables & Test Commands | Rollback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **9F-1** | Unified Goal Schema & L0–L4 Action Log | `[ ] PLANNED` | 9B-1, 9D-1 | `supabase/migrations/20261112000008_phase9f_planner_and_authorization.sql`<br>`npx vitest --run src/test/authorizationSchema.test.ts` | Drop 9F tables |
| **9F-2** | Central Backend AuthorizationEngine (L0–L4) | `[ ] PLANNED` | 9F-1, 9C-5 | `server/authorizationEngine.ts`, `actionExecutor.ts`<br>`npx vitest --run src/test/authorizationEngine.test.ts` | Revert engine |
| **9F-3** | Autonomous Calendar-Aware Scheduler | `[ ] PLANNED` | 9F-1, 9C-3, 9E-1 | `server/autonomousPlannerService.ts`<br>`npx vitest --run src/test/autonomousPlanner.test.ts` | Fallback to studyAgent |
| **9F-4** | Unified Planner UI & Approval Queue Drawer | `[ ] PLANNED` | 9F-2, 9F-3 | `MultiLevelPlanner.tsx` rewrite, `ApprovalQueueDrawer.tsx`<br>`npx vitest --run src/test/plannerAndApprovalsUi.test.tsx` | Revert planner UI |

---

## Phase 9G: Permission-Controlled Desktop Companion

| Unit | Title | Status | Dependencies | Deliverables & Test Commands | Rollback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **9G-1** | Protocol v1, Scoped Tokens & Session State | `[ ] PLANNED` | 9A auth, 9B, 9F | `docs/phase9/COMPANION_PROTOCOL_V1.md`, `companionService.ts`<br>`npx vitest --run src/test/companionSessionAndTokens.test.ts` | Unmount companion API |
| **9G-2** | Dual-Layer PII Redaction & Ephemeral Buffer | `[ ] PLANNED` | 9G-1, 9C-1, 9A-6a | `shared/companionRedactor.ts`, buffer TTL purge<br>`npx vitest --run src/test/companionRedactionFuzz.test.ts` | Fail-closed drop |
| **9G-3** | In-App Consent Banner, Kill Switch & Mock Client | `[ ] PLANNED` | 9G-2 | `CompanionBanner.tsx`, `scripts/mock_companion_harness.ts`<br>`npx vitest --run src/test/companionControlPlaneE2E.test.tsx` | Unmount banner |

---

## Phase 9H: Evaluation, Continuous Calibration & Reliability

| Unit | Title | Status | Dependencies | Deliverables & Test Commands | Rollback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **9H-1** | Evaluation Tracks G–K & Benchmark Datasets | `[ ] PLANNED` | 9B–9G complete | `evaluationContract.ts`, `evaluationEngine.ts` Tracks G–K<br>`npx vitest --run src/test/phase9EvaluationTracks.test.ts` | Revert new tracks |
| **9H-2** | Immutable-Guard Policy Registry & Tuning Gate | `[ ] PLANNED` | 9H-1 | `server/policyRegistryService.ts`, `calibrationTuner.ts`<br>`npx vitest --run src/test/policyRegistryAndImmutableGuard.test.ts` | Atomic version rollback |
| **9H-3** | Full Soak, Security & Production Signoff | `[ ] PLANNED` | 9H-2 | `phase9_master_e2e.test.ts`, readiness report<br>`npm run typecheck && npm run lint && npm test && npm run build` | Full rollback runbook |
