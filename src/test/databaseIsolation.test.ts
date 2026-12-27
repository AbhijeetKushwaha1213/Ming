import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {
  isProtectedDatabasePath,
  assertDatabaseIsIsolated,
  getWorkerIsolatedDatabasePath,
  getWorkerIsolatedDatabaseUrl,
  setupWorkerTestDatabase,
  cleanupWorkerTestDatabase,
  PROTECTED_DEV_DB_PATH,
} from './testDatabaseIsolation.ts';
import { createPrismaClient, prisma } from '../../server/prisma.ts';

function computeChecksum(filePath: string): string {
  if (!fs.existsSync(filePath)) {
    return 'FILE_NOT_FOUND';
  }
  const fileBuffer = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(fileBuffer).digest('hex');
}

describe('Phase 9A-1a — Test Database Isolation & Zero Data Mutation', () => {
  let initialProtectedChecksum: string;

  beforeAll(() => {
    // Record baseline checksum of protected database before running tests
    initialProtectedChecksum = computeChecksum(PROTECTED_DEV_DB_PATH);
  });

  describe('isProtectedDatabasePath detector', () => {
    it('identifies relative and canonical protected SQLite database strings', () => {
      expect(isProtectedDatabasePath('file:./prisma/dev.db')).toBe(true);
      expect(isProtectedDatabasePath('file:./dev.db')).toBe(true);
      expect(isProtectedDatabasePath('file:prisma/dev.db')).toBe(true);
      expect(isProtectedDatabasePath('file:dev.db')).toBe(true);
      expect(isProtectedDatabasePath('./prisma/dev.db')).toBe(true);
      expect(isProtectedDatabasePath('prisma/dev.db')).toBe(true);
      expect(isProtectedDatabasePath('dev.db')).toBe(true);
    });

    it('identifies absolute paths to protected databases', () => {
      expect(isProtectedDatabasePath(PROTECTED_DEV_DB_PATH)).toBe(true);
      expect(isProtectedDatabasePath(`file:${PROTECTED_DEV_DB_PATH}`)).toBe(true);
    });

    it('detects URL query parameters and hash fragments on protected databases', () => {
      expect(isProtectedDatabasePath('file:./prisma/dev.db?mode=ro')).toBe(true);
      expect(isProtectedDatabasePath('file:./prisma/dev.db?cache=shared&mode=rwc')).toBe(true);
      expect(isProtectedDatabasePath(`file:${PROTECTED_DEV_DB_PATH}?connection_limit=1`)).toBe(true);
      expect(isProtectedDatabasePath('file:./prisma/dev.db#test_fragment')).toBe(true);
    });

    it('detects percent-encoded paths to protected databases', () => {
      expect(isProtectedDatabasePath('file:%2E%2Fprisma%2Fdev.db')).toBe(true);
      expect(isProtectedDatabasePath('file:prisma%2Fdev.db')).toBe(true);
    });

    it('detects SQLite sidecar files (-wal, -shm, -journal)', () => {
      expect(isProtectedDatabasePath('file:./prisma/dev.db-wal')).toBe(true);
      expect(isProtectedDatabasePath('file:./prisma/dev.db-shm')).toBe(true);
      expect(isProtectedDatabasePath('file:./prisma/dev.db-journal')).toBe(true);
      expect(isProtectedDatabasePath('prisma/dev.db-wal')).toBe(true);
    });

    it('detects Windows-style backslash paths', () => {
      expect(isProtectedDatabasePath('prisma\\dev.db')).toBe(true);
      expect(isProtectedDatabasePath('.\\prisma\\dev.db')).toBe(true);
      expect(isProtectedDatabasePath('file:C:\\work\\prisma\\dev.db')).toBe(true);
      expect(isProtectedDatabasePath('file:C:\\work\\dev.db')).toBe(true);
    });

    it('detects symbolic links resolving to the protected database', () => {
      const symlinkPath = `/tmp/ming_test_symlink_${Date.now()}.db`;
      try {
        fs.symlinkSync(PROTECTED_DEV_DB_PATH, symlinkPath);
        expect(isProtectedDatabasePath(symlinkPath)).toBe(true);
        expect(isProtectedDatabasePath(`file:${symlinkPath}`)).toBe(true);
      } finally {
        try { fs.unlinkSync(symlinkPath); } catch {}
      }
    });

    it('returns false for isolated temporary test databases and external URLs', () => {
      expect(isProtectedDatabasePath('/tmp/ming_vitest_worker_1.db')).toBe(false);
      expect(isProtectedDatabasePath('file:/tmp/ming_vitest_worker_1.db')).toBe(false);
      expect(isProtectedDatabasePath('file:/tmp/ming_ci_test.db')).toBe(false);
      expect(isProtectedDatabasePath('postgresql://user:pass@localhost:5432/ming')).toBe(false);
      expect(isProtectedDatabasePath('libsql://ming-isolated-test.turso.io')).toBe(false);
      expect(isProtectedDatabasePath('')).toBe(false);
      expect(isProtectedDatabasePath(null)).toBe(false);
      expect(isProtectedDatabasePath(undefined)).toBe(false);
    });
  });

  describe('assertDatabaseIsIsolated fail-closed assertion', () => {
    it('throws a critical failure error on any protected database reference', () => {
      expect(() => {
        assertDatabaseIsIsolated('file:./prisma/dev.db', 'Unit Test Target');
      }).toThrow(/\[CRITICAL TEST ISOLATION FAILURE\]/);

      expect(() => {
        assertDatabaseIsIsolated(PROTECTED_DEV_DB_PATH, 'Direct Path');
      }).toThrow(/\[CRITICAL TEST ISOLATION FAILURE\]/);
    });

    it('allows isolated paths without throwing', () => {
      expect(() => {
        assertDatabaseIsIsolated('file:/tmp/ming_vitest_worker_99.db', 'Safe Isolated Target');
      }).not.toThrow();
    });
  });

  describe('Worker isolation path resolution', () => {
    it('resolves worker isolated paths to /tmp directory', () => {
      const dbPath = getWorkerIsolatedDatabasePath();
      const dbUrl = getWorkerIsolatedDatabaseUrl();

      expect(dbPath.startsWith('/tmp/ming_vitest_worker_')).toBe(true);
      expect(dbUrl.startsWith('file:/tmp/ming_vitest_worker_')).toBe(true);
      expect(isProtectedDatabasePath(dbPath)).toBe(false);
      expect(isProtectedDatabasePath(dbUrl)).toBe(false);
    });

    it('setupWorkerTestDatabase sets DATABASE_URL and cleans temporary state', () => {
      const probePath = `/tmp/ming_vitest_probe_${Date.now()}.db`;
      const isolatedUrl = setupWorkerTestDatabase(probePath);
      expect(process.env.DATABASE_URL).toBe(isolatedUrl);
      expect(isolatedUrl).toBe(`file:${probePath}`);
      cleanupWorkerTestDatabase(probePath);
      process.env.DATABASE_URL = getWorkerIsolatedDatabaseUrl();
    });
  });

  describe('Prisma client fail-closed enforcement', () => {
    it('fails closed when createPrismaClient is invoked targeting protected db in test mode', () => {
      expect(() => {
        createPrismaClient('file:./prisma/dev.db');
      }).toThrow(/\[CRITICAL TEST ISOLATION FAILURE\]/);
    });

    it('allows createPrismaClient when targeting isolated temporary db in test mode', () => {
      const testWorkerPath = path.join('/tmp', `ming_vitest_direct_probe_${process.pid}.db`);
      const testClient = createPrismaClient(`file:${testWorkerPath}`);
      expect(testClient).toBeDefined();
      cleanupWorkerTestDatabase(testWorkerPath);
    });
  });

  describe('Zero Data Mutation Verification', () => {
    it('ensures prisma/dev.db checksum is identical before and after test execution', async () => {
      // Execute a write query against the active isolated test database
      await prisma.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS test_isolation_probe (id INT PRIMARY KEY, name TEXT);');
      await prisma.$executeRawUnsafe("INSERT OR REPLACE INTO test_isolation_probe (id, name) VALUES (1, 'isolation_verified');");
      const rows: any = await prisma.$queryRawUnsafe('SELECT * FROM test_isolation_probe WHERE id = 1;');
      expect(rows).toBeDefined();
      expect(rows.length).toBe(1);
      expect(rows[0].name).toBe('isolation_verified');

      // Verify protected database was NOT touched
      const currentProtectedChecksum = computeChecksum(PROTECTED_DEV_DB_PATH);
      expect(currentProtectedChecksum).toBe(initialProtectedChecksum);
    });
  });
});
