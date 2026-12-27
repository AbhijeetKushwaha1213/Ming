#!/usr/bin/env node
/**
 * Safe, Checksummed Database Backup and Verification Tool
 * Part of Ming Phase 9A-1a Protected Database Invariant
 *
 * Requirements:
 * 1. Never overwrite an existing backup silently.
 * 2. Verify source and backup SHA-256 checksums match.
 * 3. Verify backup is physically readable via SQLite integrity_check.
 * 4. Verify table and row counts match between source and destination.
 * 5. Never modify the source database.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

export interface BackupResult {
  success: boolean;
  sourcePath: string;
  sourceSize: number;
  sourceSha256: string;
  destinationPath: string;
  destinationSize: number;
  destinationSha256: string;
  checksumsMatch: boolean;
  sourceIntegrity: string;
  destinationIntegrity: string;
  sourceTableCounts: Record<string, number>;
  destinationTableCounts: Record<string, number>;
  verifiedReadable: boolean;
  durationMs: number;
  error?: string;
}

export function computeFileSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const buffer = fs.readFileSync(filePath);
  hash.update(buffer);
  return hash.digest('hex');
}

export function checkSqliteIntegrity(filePath: string): string {
  try {
    const stdout = execFileSync('sqlite3', ['-readonly', filePath, 'PRAGMA integrity_check;'], {
      encoding: 'utf8',
      timeout: 15000,
    });
    return stdout.trim();
  } catch (err: any) {
    return `ERROR: ${err.message || String(err)}`;
  }
}

export function getSqliteTableCounts(filePath: string): Record<string, number> {
  const counts: Record<string, number> = {};
  try {
    const tablesOutput = execFileSync(
      'sqlite3',
      ['-readonly', filePath, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';"],
      { encoding: 'utf8', timeout: 15000 }
    );
    const tables = tablesOutput
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean);

    for (const table of tables) {
      try {
        const countOutput = execFileSync(
          'sqlite3',
          ['-readonly', filePath, `SELECT count(*) FROM "${table}";`],
          { encoding: 'utf8', timeout: 15000 }
        );
        counts[table] = parseInt(countOutput.trim(), 10) || 0;
      } catch {
        counts[table] = -1;
      }
    }
  } catch (err: any) {
    counts['__error__'] = -1;
  }
  return counts;
}

export function createVerifiedBackup(options: {
  sourcePath?: string;
  destinationDir?: string;
  explicitDestinationPath?: string;
  overwrite?: boolean;
}): BackupResult {
  const startTime = Date.now();
  const sourcePath = path.resolve(options.sourcePath || path.join(PROJECT_ROOT, 'prisma', 'dev.db'));

  if (!fs.existsSync(sourcePath)) {
    return {
      success: false,
      sourcePath,
      sourceSize: 0,
      sourceSha256: '',
      destinationPath: '',
      destinationSize: 0,
      destinationSha256: '',
      checksumsMatch: false,
      sourceIntegrity: 'SOURCE_NOT_FOUND',
      destinationIntegrity: 'NOT_RUN',
      sourceTableCounts: {},
      destinationTableCounts: {},
      verifiedReadable: false,
      durationMs: Date.now() - startTime,
      error: `Source database not found at: ${sourcePath}`,
    };
  }

  // 1. Read-only inspection of source
  const sourceStat = fs.statSync(sourcePath);
  const sourceSize = sourceStat.size;
  const sourceSha256 = computeFileSha256(sourcePath);
  const sourceIntegrity = checkSqliteIntegrity(sourcePath);
  const sourceTableCounts = getSqliteTableCounts(sourcePath);

  if (sourceIntegrity !== 'ok') {
    return {
      success: false,
      sourcePath,
      sourceSize,
      sourceSha256,
      destinationPath: '',
      destinationSize: 0,
      destinationSha256: '',
      checksumsMatch: false,
      sourceIntegrity,
      destinationIntegrity: 'NOT_RUN',
      sourceTableCounts,
      destinationTableCounts: {},
      verifiedReadable: false,
      durationMs: Date.now() - startTime,
      error: `Source database integrity check failed: ${sourceIntegrity}`,
    };
  }

  // 2. Prepare destination path
  const targetDir = options.destinationDir || '/tmp/ming_backups';
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true, mode: 0o700 });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const shaPrefix = sourceSha256.slice(0, 12);
  const destinationPath =
    options.explicitDestinationPath || path.join(targetDir, `dev_db_backup_${timestamp}_${shaPrefix}.db`);

  // Requirement: Never overwrite silently
  if (fs.existsSync(destinationPath) && !options.overwrite) {
    return {
      success: false,
      sourcePath,
      sourceSize,
      sourceSha256,
      destinationPath,
      destinationSize: 0,
      destinationSha256: '',
      checksumsMatch: false,
      sourceIntegrity,
      destinationIntegrity: 'NOT_RUN',
      sourceTableCounts,
      destinationTableCounts: {},
      verifiedReadable: false,
      durationMs: Date.now() - startTime,
      error: `Destination file already exists and overwrite was not requested: ${destinationPath}`,
    };
  }

  // 3. Execute copy safely
  try {
    fs.copyFileSync(sourcePath, destinationPath);
  } catch (err: any) {
    return {
      success: false,
      sourcePath,
      sourceSize,
      sourceSha256,
      destinationPath,
      destinationSize: 0,
      destinationSha256: '',
      checksumsMatch: false,
      sourceIntegrity,
      destinationIntegrity: 'COPY_FAILED',
      sourceTableCounts,
      destinationTableCounts: {},
      verifiedReadable: false,
      durationMs: Date.now() - startTime,
      error: `Failed to copy database: ${err.message || String(err)}`,
    };
  }

  // 4. Verify destination integrity, checksum and table counts
  const destStat = fs.statSync(destinationPath);
  const destinationSize = destStat.size;
  const destinationSha256 = computeFileSha256(destinationPath);
  const checksumsMatch = sourceSha256 === destinationSha256 && sourceSize === destinationSize;
  const destinationIntegrity = checkSqliteIntegrity(destinationPath);
  const destinationTableCounts = getSqliteTableCounts(destinationPath);

  // Table counts equality check
  let tableCountsMatch = true;
  const sourceKeys = Object.keys(sourceTableCounts).sort();
  const destKeys = Object.keys(destinationTableCounts).sort();
  if (sourceKeys.length !== destKeys.length || !sourceKeys.every((k, i) => k === destKeys[i])) {
    tableCountsMatch = false;
  } else {
    for (const key of sourceKeys) {
      if (sourceTableCounts[key] !== destinationTableCounts[key]) {
        tableCountsMatch = false;
        break;
      }
    }
  }

  const verifiedReadable =
    checksumsMatch &&
    destinationIntegrity === 'ok' &&
    tableCountsMatch &&
    destinationSize > 0;

  return {
    success: verifiedReadable,
    sourcePath,
    sourceSize,
    sourceSha256,
    destinationPath,
    destinationSize,
    destinationSha256,
    checksumsMatch,
    sourceIntegrity,
    destinationIntegrity,
    sourceTableCounts,
    destinationTableCounts,
    verifiedReadable,
    durationMs: Date.now() - startTime,
    error: verifiedReadable ? undefined : 'Backup verification failed: checksum or readability mismatch',
  };
}

// CLI Execution Support
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const args = process.argv.slice(2);
  const overwrite = args.includes('--force') || args.includes('--overwrite');
  const targetDir = args.find((a) => a.startsWith('--dir='))?.split('=')[1];

  console.log('🔒 Ming Protected Database Backup & Verification Tool');
  console.log('----------------------------------------------------');
  const result = createVerifiedBackup({ overwrite, destinationDir: targetDir });

  console.log(`Source:         ${result.sourcePath} (${result.sourceSize} bytes)`);
  console.log(`Source SHA-256: ${result.sourceSha256}`);
  console.log(`Source Integrity: ${result.sourceIntegrity}`);
  console.log(`Destination:    ${result.destinationPath} (${result.destinationSize} bytes)`);
  console.log(`Dest SHA-256:   ${result.destinationSha256}`);
  console.log(`Dest Integrity: ${result.destinationIntegrity}`);
  console.log(`Checksum Match: ${result.checksumsMatch ? 'YES (Identical)' : 'NO (MISMATCH)'}`);
  console.log(`Verified Read:  ${result.verifiedReadable ? 'PASS (100% Readable)' : 'FAIL'}`);
  console.log(`Duration:       ${result.durationMs}ms`);

  console.log('\nVerified Table Row Counts:');
  for (const [table, count] of Object.entries(result.destinationTableCounts)) {
    console.log(`  • ${table.padEnd(28)}: ${count}`);
  }

  if (!result.success) {
    console.error(`\n❌ BACKUP FAILED: ${result.error}`);
    process.exit(1);
  } else {
    console.log('\n✅ BACKUP VERIFICATION SUCCESSFUL. Protected database verified and backed up safely.');
    process.exit(0);
  }
}

