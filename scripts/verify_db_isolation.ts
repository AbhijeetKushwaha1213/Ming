/**
 * scripts/verify_db_isolation.ts
 * Standalone verification script for CI and preflight checks.
 * Verifies test database isolation and zero-mutation guarantee for protected databases.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PROTECTED_DEV_DB = path.resolve(PROJECT_ROOT, 'prisma', 'dev.db');

// Set test environment for validation
process.env.NODE_ENV = 'test';

function computeChecksum(filePath: string): string {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Target file not found for checksum: ${filePath}`);
  }
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function runIsolationVerification() {
  console.log('================================================================');
  console.log('MING — PHASE 9A-1a DATABASE ISOLATION PREFLIGHT VERIFICATION');
  console.log('================================================================\n');

  // 1. Verify protected database exists and record checksum
  if (!fs.existsSync(PROTECTED_DEV_DB)) {
    console.error(`[-] FATAL: Protected database missing at ${PROTECTED_DEV_DB}`);
    process.exit(1);
  }

  const baselineChecksum = computeChecksum(PROTECTED_DEV_DB);
  const baselineSize = fs.statSync(PROTECTED_DEV_DB).size;
  console.log(`[+] Protected DB Path:     ${PROTECTED_DEV_DB}`);
  console.log(`[+] Protected DB Size:     ${baselineSize.toLocaleString()} bytes`);
  console.log(`[+] Protected DB SHA-256:  ${baselineChecksum}\n`);

  // Dynamically import isolation helpers from compiled/stripped TS
  const {
    isProtectedDatabasePath,
    assertDatabaseIsIsolated,
    getWorkerIsolatedDatabasePath,
    getWorkerIsolatedDatabaseUrl,
    cleanupWorkerTestDatabase,
  } = await import('../src/test/testDatabaseIsolation.ts');

  const { createPrismaClient } = await import('../server/prisma.ts');

  // 2. Verify isProtectedDatabasePath
  console.log('[*] Testing isProtectedDatabasePath detector...');
  const symlinkProbePath = `/tmp/ming_verify_symlink_${Date.now()}.db`;
  try {
    fs.symlinkSync(PROTECTED_DEV_DB, symlinkProbePath);
  } catch {}

  const protectedTargets = [
    'file:./prisma/dev.db',
    'file:./dev.db',
    'file:prisma/dev.db',
    'file:dev.db',
    './prisma/dev.db',
    'prisma/dev.db',
    'dev.db',
    PROTECTED_DEV_DB,
    'file:./prisma/dev.db?mode=ro',
    'file:./prisma/dev.db?cache=shared',
    'file:./prisma/dev.db#section',
    'file:%2E%2Fprisma%2Fdev.db',
    'file:./prisma/dev.db-wal',
    'file:./prisma/dev.db-journal',
    'prisma\\dev.db',
    '.\\prisma\\dev.db',
    symlinkProbePath,
    `file:${symlinkProbePath}`,
  ];

  for (const target of protectedTargets) {
    if (!isProtectedDatabasePath(target)) {
      console.error(`[-] Detection FAILED for protected target: ${target}`);
      try { fs.unlinkSync(symlinkProbePath); } catch {}
      process.exit(1);
    }
  }
  try { fs.unlinkSync(symlinkProbePath); } catch {}

  const safeTargets = [
    'file:/tmp/ming_vitest_worker_1.db',
    '/tmp/ming_test.db',
    'file:/tmp/ming_ci_test.db',
    'postgresql://localhost:5432/ming',
    '',
    null,
  ];

  for (const target of safeTargets) {
    if (isProtectedDatabasePath(target)) {
      console.error(`[-] False positive detected for safe target: ${target}`);
      process.exit(1);
    }
  }
  console.log('    [PASS] isProtectedDatabasePath correctly classifies protected and safe targets.');

  // 3. Verify assertDatabaseIsIsolated
  console.log('[*] Testing assertDatabaseIsIsolated assertion...');
  let caughtAssertion = false;
  try {
    assertDatabaseIsIsolated('file:./prisma/dev.db', 'Preflight Check');
  } catch (err: any) {
    if (err.message.includes('[CRITICAL TEST ISOLATION FAILURE]')) {
      caughtAssertion = true;
    }
  }

  if (!caughtAssertion) {
    console.error('[-] assertDatabaseIsIsolated failed to throw on protected database path!');
    process.exit(1);
  }
  console.log('    [PASS] assertDatabaseIsIsolated throws critical failure on protected targets.');

  // 4. Verify createPrismaClient fail-closed behavior
  console.log('[*] Testing createPrismaClient fail-closed enforcement...');
  let caughtPrismaInit = false;
  try {
    createPrismaClient('file:./prisma/dev.db');
  } catch (err: any) {
    if (err.message.includes('[CRITICAL TEST ISOLATION FAILURE]')) {
      caughtPrismaInit = true;
    }
  }

  if (!caughtPrismaInit) {
    console.error('[-] createPrismaClient allowed protected database initialization during test execution!');
    process.exit(1);
  }
  console.log('    [PASS] createPrismaClient fails closed when targeting protected database.');

  // 5. Verify worker isolated database path resolution
  console.log('[*] Testing worker isolated database path resolution...');
  const workerDbPath = getWorkerIsolatedDatabasePath();
  const workerDbUrl = getWorkerIsolatedDatabaseUrl();
  if (!workerDbPath.startsWith('/tmp/ming_vitest_worker_')) {
    console.error(`[-] Invalid worker DB path: ${workerDbPath}`);
    process.exit(1);
  }
  if (!workerDbUrl.startsWith('file:/tmp/ming_vitest_worker_')) {
    console.error(`[-] Invalid worker DB URL: ${workerDbUrl}`);
    process.exit(1);
  }
  console.log(`    [PASS] Worker DB URL resolved to: ${workerDbUrl}`);

  // 6. Execute temporary write against isolated test database and verify zero mutation
  console.log('[*] Testing write against isolated test DB and verifying zero dev.db mutation...');
  const probeDbPath = `/tmp/ming_preflight_probe_${Date.now()}.db`;
  const probeClient = createPrismaClient(`file:${probeDbPath}`);
  await probeClient.$executeRawUnsafe('CREATE TABLE probe_test (id INT PRIMARY KEY, name TEXT);');
  await probeClient.$executeRawUnsafe("INSERT INTO probe_test (id, name) VALUES (1, 'isolation_ok');");
  const rows: any = await probeClient.$queryRawUnsafe('SELECT * FROM probe_test;');
  if (!rows || rows.length !== 1 || rows[0].name !== 'isolation_ok') {
    console.error('[-] Failed to query isolated test table.');
    process.exit(1);
  }
  cleanupWorkerTestDatabase(probeDbPath);
  console.log('    [PASS] Isolated test write and query succeeded.');

  // 7. Verify post-run checksum of protected database
  const finalChecksum = computeChecksum(PROTECTED_DEV_DB);
  const finalSize = fs.statSync(PROTECTED_DEV_DB).size;
  if (finalChecksum !== baselineChecksum || finalSize !== baselineSize) {
    console.error(`[-] CRITICAL FAILURE: Protected database was mutated!`);
    console.error(`    Baseline: ${baselineChecksum} (${baselineSize} bytes)`);
    console.error(`    Final:    ${finalChecksum} (${finalSize} bytes)`);
    process.exit(1);
  }
  console.log('    [PASS] Protected DB checksum exactly matches baseline (zero mutation verified).\n');

  console.log('================================================================');
  console.log('DATABASE ISOLATION VERIFICATION PASSED (ALL CHECKS OK)');
  console.log('================================================================');
}

runIsolationVerification().catch((err) => {
  console.error('[-] Fatal error running isolation verification:', err);
  process.exit(1);
});

