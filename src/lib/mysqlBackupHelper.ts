import path from 'path';
import fs from 'fs';

export const BACKUP_SNAPSHOT_FILENAME_REGEX = /^backup_[a-zA-Z0-9_-]+\.sql$/;
export const MAX_SQL_RESTORE_BYTES = 50 * 1024 * 1024; // 50 MB
export const DEFAULT_BACKUP_BATCH_SIZE = 200;

export interface BackupTableInfo {
  name: string;
  rows: number;
  dataBytes: number;
  indexBytes: number;
  totalBytes: number;
  engine: string;
  collation: string;
}

export interface BackupSnapshotInfo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  modifiedAt: string;
}

export interface SqlPreviewSummary {
  totalBytes: number;
  statementCount: number;
  createTableCount: number;
  dropTableCount: number;
  insertCount: number;
  alterTableCount: number;
  otherCount: number;
  tablesDetected: string[];
  blockedStatements: string[];
}

export interface GenerateDumpOptions {
  databaseName: string;
  tables: string[];
  includeSchema?: boolean;
  includeData?: boolean;
  addDropTable?: boolean;
  batchSize?: number;
}

/**
 * Folder penyimpanan snapshot backup yang terisolasi di dalam workspace aplikasi.
 */
export function getBackupDirectory(): string {
  return path.resolve(process.cwd(), 'backups', 'mysql');
}

export function ensureBackupDirectory(): string {
  const dir = getBackupDirectory();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

/**
 * Membuat nama file snapshot backup aman tanpa input mentah dari pengguna.
 */
export function generateSafeBackupFilename(prefix: string = 'auto'): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '_',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('');
  const cleanPrefix = String(prefix || 'manual')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 16) || 'manual';
  const rand = Math.random().toString(36).slice(2, 6);
  return `backup_${cleanPrefix}_${stamp}_${rand}.sql`;
}

/**
 * Validasi ketat nama file snapshot dan batasi path hanya di dalam direktori backups/mysql.
 */
export function resolveSafeSnapshotPath(filename: string): string | null {
  if (!filename || typeof filename !== 'string') return null;
  const trimmed = filename.trim();
  if (!BACKUP_SNAPSHOT_FILENAME_REGEX.test(trimmed)) return null;
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) return null;

  const baseDir = getBackupDirectory();
  const resolved = path.resolve(baseDir, trimmed);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

/**
 * Escape identifier tabel/kolom MySQL dengan backtick ganda yang aman.
 */
export function escapeMySqlIdentifier(identifier: string): string {
  return '`' + String(identifier).replace(/`/g, '``') + '`';
}

/**
 * Membaca daftar snapshot backup yang tersimpan di direktori aman.
 */
export function listBackupSnapshots(): BackupSnapshotInfo[] {
  try {
    const dir = ensureBackupDirectory();
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const snapshots: BackupSnapshotInfo[] = [];

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!BACKUP_SNAPSHOT_FILENAME_REGEX.test(entry.name)) continue;
      const safePath = resolveSafeSnapshotPath(entry.name);
      if (!safePath) continue;
      try {
        const stat = fs.statSync(safePath);
        snapshots.push({
          filename: entry.name,
          sizeBytes: stat.size,
          createdAt: stat.birthtime.toISOString(),
          modifiedAt: stat.mtime.toISOString(),
        });
      } catch {
        // Lewati file yang tidak bisa dibaca
      }
    }

    return snapshots.sort(
      (a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime()
    );
  } catch {
    return [];
  }
}

/**
 * Memisahkan script SQL menjadi pernyataan-pernyataan individual secara akurat
 * dengan memperhatikan tanda kutip tunggal/ganda, backtick, escape backslash, serta komentar SQL.
 */
export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;

  const len = sql.length;

  for (let i = 0; i < len; i++) {
    const ch = sql[i];
    const next = i + 1 < len ? sql[i + 1] : '';

    // Sedang dalam komentar satu baris (-- atau #)
    if (inLineComment) {
      if (ch === '\n' || ch === '\r') {
        inLineComment = false;
        current += '\n';
      }
      continue;
    }

    // Sedang dalam komentar blok /* ... */
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    // Deteksi awal komentar saat di luar string/identifier
    if (!inSingleQuote && !inDoubleQuote && !inBacktick) {
      // Komentar -- (diikuti spasi, tab, atau newline sesuai standar MySQL)
      if (ch === '-' && next === '-') {
        const third = i + 2 < len ? sql[i + 2] : '';
        if (third === ' ' || third === '\t' || third === '\n' || third === '\r' || third === '') {
          inLineComment = true;
          i++;
          continue;
        }
      }
      if (ch === '#') {
        inLineComment = true;
        continue;
      }
      if (ch === '/' && next === '*') {
        // Lewati komentar blok biasa kecuali conditional comment MySQL /*! ... */
        const third = i + 2 < len ? sql[i + 2] : '';
        if (third === '!') {
          // Biarkan pernyataan conditional MySQL seperti /*!40101 SET ... */ utuh atau abaikan jika hanya wrapper
          inBlockComment = true;
          i++;
          continue;
        }
        inBlockComment = true;
        i++;
        continue;
      }
    }

    // Tangani escape backslash di dalam tanda kutip tunggal atau ganda
    if ((inSingleQuote || inDoubleQuote) && ch === '\\') {
      current += ch;
      if (i + 1 < len) {
        current += sql[i + 1];
        i++;
      }
      continue;
    }

    // Toggle tanda kutip tunggal (termasuk '' sebagai escape)
    if (ch === "'" && !inDoubleQuote && !inBacktick) {
      current += ch;
      if (inSingleQuote && next === "'") {
        current += next;
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    // Toggle tanda kutip ganda (termasuk "" sebagai escape)
    if (ch === '"' && !inSingleQuote && !inBacktick) {
      current += ch;
      if (inDoubleQuote && next === '"') {
        current += next;
        i++;
      } else {
        inDoubleQuote = !inDoubleQuote;
      }
      continue;
    }

    // Toggle backtick
    if (ch === '`' && !inSingleQuote && !inDoubleQuote) {
      current += ch;
      inBacktick = !inBacktick;
      continue;
    }

    // Pemisah statement
    if (ch === ';' && !inSingleQuote && !inDoubleQuote && !inBacktick) {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      current = '';
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail.length > 0) {
    statements.push(tail);
  }

  return statements;
}

const DANGEROUS_SQL_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\bINTO\s+OUTFILE\b/i, reason: 'Perintah INTO OUTFILE tidak diizinkan demi keamanan server.' },
  { pattern: /\bINTO\s+DUMPFILE\b/i, reason: 'Perintah INTO DUMPFILE tidak diizinkan demi keamanan server.' },
  { pattern: /\bLOAD_FILE\s*\(/i, reason: 'Fungsi LOAD_FILE() tidak diizinkan demi keamanan server.' },
  { pattern: /\bLOAD\s+DATA\b/i, reason: 'Perintah LOAD DATA tidak diizinkan demi keamanan server.' },
  { pattern: /^\s*GRANT\b/i, reason: 'Perintah GRANT hak akses database diblokir.' },
  { pattern: /^\s*REVOKE\b/i, reason: 'Perintah REVOKE hak akses database diblokir.' },
  { pattern: /^\s*(CREATE|ALTER|DROP)\s+USER\b/i, reason: 'Manipulasi akun user MySQL diblokir.' },
  { pattern: /^\s*SHUTDOWN\b/i, reason: 'Perintah SHUTDOWN server diblokir.' },
  { pattern: /^\s*(INSTALL|UNINSTALL)\s+PLUGIN\b/i, reason: 'Manipulasi plugin MySQL diblokir.' },
  { pattern: /^\s*(CREATE|DROP)\s+DATABASE\b/i, reason: 'Perintah CREATE/DROP DATABASE diblokir (gunakan database toko aktif).' },
  { pattern: /^\s*USE\s+/i, reason: 'Perintah USE database diblokir agar restore hanya berjalan pada database toko aktif.' },
];

/**
 * Hilangkan literal string agar pengecekan keyword berbahaya tidak terkena false positive
 * pada isi kolom teks produk/pelanggan di dalam INSERT INTO.
 */
function stripStringLiterals(sql: string): string {
  return sql
    .replace(/'(?:\\.|''|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|""|[^"\\])*"/g, '""');
}

export function validateSqlStatementSafety(stmt: string): { safe: true; reason?: undefined } | { safe: false; reason: string } {
  const scrubbed = stripStringLiterals(stmt).trim();
  if (!scrubbed) return { safe: true };

  for (const rule of DANGEROUS_SQL_PATTERNS) {
    if (rule.pattern.test(scrubbed)) {
      return { safe: false, reason: rule.reason };
    }
  }

  return { safe: true };
}

/**
 * Menganalisis ringkasan isi file SQL sebelum restore.
 */
export function analyzeSqlContent(sql: string): SqlPreviewSummary {
  const statements = splitSqlStatements(sql);
  let createTableCount = 0;
  let dropTableCount = 0;
  let insertCount = 0;
  let alterTableCount = 0;
  let otherCount = 0;
  const tablesSet = new Set<string>();
  const blockedStatements: string[] = [];

  for (const stmt of statements) {
    const safety = validateSqlStatementSafety(stmt);
    if (!safety.safe) {
      blockedStatements.push(safety.reason);
    }

    const createMatch = stmt.match(/^\s*CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+`?([a-zA-Z0-9_]+)`?/i);
    if (createMatch) {
      createTableCount++;
      tablesSet.add(createMatch[1]);
      continue;
    }

    const dropMatch = stmt.match(/^\s*DROP\s+TABLE(?:\s+IF\s+EXISTS)?\s+`?([a-zA-Z0-9_]+)`?/i);
    if (dropMatch) {
      dropTableCount++;
      tablesSet.add(dropMatch[1]);
      continue;
    }

    const insertMatch = stmt.match(/^\s*(?:INSERT|REPLACE)(?:\s+IGNORE)?\s+INTO\s+`?([a-zA-Z0-9_]+)`?/i);
    if (insertMatch) {
      insertCount++;
      tablesSet.add(insertMatch[1]);
      continue;
    }

    const alterMatch = stmt.match(/^\s*ALTER\s+TABLE\s+`?([a-zA-Z0-9_]+)`?/i);
    if (alterMatch) {
      alterTableCount++;
      tablesSet.add(alterMatch[1]);
      continue;
    }

    otherCount++;
  }

  return {
    totalBytes: Buffer.byteLength(sql, 'utf8'),
    statementCount: statements.length,
    createTableCount,
    dropTableCount,
    insertCount,
    alterTableCount,
    otherCount,
    tablesDetected: Array.from(tablesSet),
    blockedStatements: Array.from(new Set(blockedStatements)),
  };
}

/**
 * Menghasilkan isi file .sql murni menggunakan koneksi mysql2 asli (tanpa shell mysqldump).
 */
export async function generateMySqlSqlDump(
  connection: any,
  options: GenerateDumpOptions
): Promise<{ sql: string; tableCount: number; rowCount: number }> {
  const {
    databaseName,
    tables,
    includeSchema = true,
    includeData = true,
    addDropTable = true,
    batchSize = DEFAULT_BACKUP_BATCH_SIZE,
  } = options;

  const lines: string[] = [];
  const generatedAt = new Date().toISOString();

  lines.push(`-- ==========================================================`);
  lines.push(`-- Backup Database MySQL / MariaDB`);
  lines.push(`-- Database : ${String(databaseName).replace(/[\r\n]/g, '')}`);
  lines.push(`-- Waktu    : ${generatedAt}`);
  lines.push(`-- Tabel    : ${tables.length} tabel`);
  lines.push(`-- ==========================================================`);
  lines.push('');
  lines.push("SET NAMES utf8mb4;");
  lines.push("SET FOREIGN_KEY_CHECKS = 0;");
  lines.push("SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';");
  lines.push("SET time_zone = '+00:00';");
  lines.push('');

  let totalRowsExported = 0;

  for (const tableName of tables) {
    const safeTable = escapeMySqlIdentifier(tableName);
    lines.push(`-- ----------------------------------------------------------`);
    lines.push(`-- Tabel: ${safeTable}`);
    lines.push(`-- ----------------------------------------------------------`);

    if (includeSchema) {
      if (addDropTable) {
        lines.push(`DROP TABLE IF EXISTS ${safeTable};`);
      }
      const [createRows]: any = await connection.query(`SHOW CREATE TABLE ${safeTable}`);
      const createSql =
        createRows?.[0]?.['Create Table'] ||
        createRows?.[0]?.['Create View'] ||
        '';
      if (createSql) {
        lines.push(`${createSql};`);
      }
      lines.push('');
    }

    if (includeData) {
      const [rows]: any = await connection.query(`SELECT * FROM ${safeTable}`);
      if (Array.isArray(rows) && rows.length > 0) {
        const columns = Object.keys(rows[0]);
        const escapedColumns = columns.map((col) => escapeMySqlIdentifier(col)).join(', ');

        for (let i = 0; i < rows.length; i += batchSize) {
          const batch = rows.slice(i, i + batchSize);
          const valueTuples = batch.map((row: Record<string, any>) => {
            const vals = columns.map((col) => {
              const value = row[col];
              if (value === null || value === undefined) return 'NULL';
              if (typeof value === 'number') {
                return Number.isFinite(value) ? String(value) : 'NULL';
              }
              if (typeof value === 'boolean') {
                return value ? '1' : '0';
              }
              if (value instanceof Date) {
                return connection.escape(value);
              }
              if (Buffer.isBuffer(value)) {
                return `X'${value.toString('hex')}'`;
              }
              if (typeof value === 'object') {
                return connection.escape(JSON.stringify(value));
              }
              return connection.escape(value);
            });
            return `(${vals.join(', ')})`;
          });

          lines.push(`INSERT INTO ${safeTable} (${escapedColumns}) VALUES`);
          lines.push(`${valueTuples.join(',\n')};`);
          totalRowsExported += batch.length;
        }
        lines.push('');
      } else {
        lines.push(`-- (Tidak ada baris data di tabel ${safeTable})`);
        lines.push('');
      }
    }
  }

  lines.push('SET FOREIGN_KEY_CHECKS = 1;');
  lines.push(`-- Selesai: ${tables.length} tabel, ${totalRowsExported} baris data.`);
  lines.push('');

  return {
    sql: lines.join('\n'),
    tableCount: tables.length,
    rowCount: totalRowsExported,
  };
}
