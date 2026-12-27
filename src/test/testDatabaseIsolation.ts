import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '../..');
export const PROTECTED_DEV_DB_PATH = path.resolve(PROJECT_ROOT, 'prisma', 'dev.db');
export const PROTECTED_ROOT_DEV_DB_PATH = path.resolve(PROJECT_ROOT, 'dev.db');

/**
 * Checks whether a given database URL or path points to a protected persistent database.
 */
export function isProtectedDatabasePath(targetUrlOrPath?: string | null): boolean {
  if (!targetUrlOrPath || typeof targetUrlOrPath !== 'string') {
    return false;
  }

  let clean = targetUrlOrPath.trim();
  if (!clean) return false;

  // Remote Postgres or remote LibSQL URLs are not local SQLite dev.db files
  if (
    clean.startsWith('postgres://') ||
    clean.startsWith('postgresql://') ||
    (clean.startsWith('libsql://') && !clean.includes('dev.db'))
  ) {
    return false;
  }

  // 1. Strip file: and sqlite: protocols (case-insensitive)
  if (clean.toLowerCase().startsWith('file:')) {
    clean = clean.slice(5);
    if (clean.startsWith('//localhost/')) {
      clean = clean.slice(11);
    } else if (clean.startsWith('//')) {
      clean = clean.slice(2);
    }
  } else if (clean.toLowerCase().startsWith('sqlite:')) {
    clean = clean.slice(7);
    if (clean.startsWith('//')) clean = clean.slice(2);
  }

  // 2. Strip URL query parameters (?mode=ro...) and hash fragments (#...)
  clean = clean.split('?')[0].split('#')[0];

  // 3. Decode URI percent encoding (e.g. %2E%2F -> ./)
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // Malformed URI encoding - fail closed if it references dev.db
    if (clean.includes('dev.db')) return true;
  }

  // 4. Normalize backslashes for cross-platform/Windows matching
  const normalizedSlash = clean.replace(/\\/g, '/');

  // 5. Strip SQLite sidecar suffixes (-wal, -shm, -journal)
  const strippedSidecar = normalizedSlash.replace(/-(wal|shm|journal)$/i, '');

  // 6. Direct pattern checks on stripped path
  if (
    strippedSidecar === './prisma/dev.db' ||
    strippedSidecar === './dev.db' ||
    strippedSidecar === 'prisma/dev.db' ||
    strippedSidecar === 'dev.db' ||
    strippedSidecar.endsWith('/prisma/dev.db') ||
    strippedSidecar.endsWith('/dev.db')
  ) {
    return true;
  }

  // 7. Canonical filesystem path resolution and symlink dereferencing
  try {
    const rawTarget = strippedSidecar;
    const resolved = path.resolve(process.cwd(), rawTarget);

    if (resolved === PROTECTED_DEV_DB_PATH || resolved === PROTECTED_ROOT_DEV_DB_PATH) {
      return true;
    }

    if (fs.existsSync(resolved)) {
      const canonical = fs.realpathSync(resolved);
      if (fs.existsSync(PROTECTED_DEV_DB_PATH) && canonical === fs.realpathSync(PROTECTED_DEV_DB_PATH)) {
        return true;
      }
      if (fs.existsSync(PROTECTED_ROOT_DEV_DB_PATH) && canonical === fs.realpathSync(PROTECTED_ROOT_DEV_DB_PATH)) {
        return true;
      }
    }
  } catch {
    if (clean.includes('dev.db')) {
      return true;
    }
  }

  return false;
}

/**
 * Asserts that a database target is isolated and not targeting protected user databases.
 * Throws a fatal Error if isolation is violated.
 */
export function assertDatabaseIsIsolated(targetUrlOrPath?: string | null, context = 'Test Execution'): void {
  if (isProtectedDatabasePath(targetUrlOrPath)) {
    throw new Error(
      `[CRITICAL TEST ISOLATION FAILURE] ${context}: Target '${targetUrlOrPath}' resolves to a protected database! ` +
      `Automated tests must run against an isolated temporary database in /tmp/ (e.g. file:/tmp/ming_vitest_<workerId>.db).`
    );
  }
}

/**
 * Returns a dedicated isolated SQLite database file path for the current test worker.
 */
export function getWorkerIsolatedDatabasePath(): string {
  const workerId =
    process.env.VITEST_POOL_ID ||
    process.env.VITEST_WORKER_ID ||
    String(process.pid);
  return path.join('/tmp', `ming_vitest_worker_${workerId}.db`);
}

/**
 * Returns the file: URI for the current worker's isolated test database.
 */
export function getWorkerIsolatedDatabaseUrl(): string {
  return `file:${getWorkerIsolatedDatabasePath()}`;
}

/**
 * Initializes and returns an isolated database URL for the active worker process (or custom isolated path).
 */
export function setupWorkerTestDatabase(customPath?: string): string {
  const dbPath = customPath || getWorkerIsolatedDatabasePath();
  const dbUrl = `file:${dbPath}`;

  // Fail-closed verification
  assertDatabaseIsIsolated(dbUrl, 'setupWorkerTestDatabase');

  // Ensure clean slate
  cleanupWorkerTestDatabase(dbPath);

  // Set environment variable for any subsequent Prisma client creations
  process.env.DATABASE_URL = dbUrl;
  return dbUrl;
}

/**
 * Safely removes a temporary worker SQLite database and associated sidecar files.
 */
export function cleanupWorkerTestDatabase(dbPath?: string): void {
  const targetPath = dbPath || getWorkerIsolatedDatabasePath();
  if (!targetPath.startsWith('/tmp/')) {
    // Safety guard: only delete temporary files in /tmp
    return;
  }

  const sidecars = [targetPath, `${targetPath}-journal`, `${targetPath}-wal`, `${targetPath}-shm`];
  for (const file of sidecars) {
    try {
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    } catch {
      // Ignore cleanup errors on temporary files
    }
  }
}
