import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  DatabaseBackup,
  Download,
  Upload,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  HardDrive,
  Table2,
  Trash2,
  RotateCcw,
  ShieldCheck,
  FileCode2,
  Clock,
  Loader2,
  Lock,
  Check,
  Server,
  X,
  FolderArchive,
} from 'lucide-react';
import {
  MySqlBackupTableInfo,
  MySqlBackupSnapshotInfo,
  MySqlRestoreResult,
  fetchMySqlBackupTables,
  createMySqlBackup,
  downloadMySqlBackupSnapshot,
  deleteMySqlBackupSnapshot,
  restoreMySqlDatabase,
} from '../lib/mysqlClientApi';

interface MySqlBackupRestoreManagerProps {
  currentUserRole?: 'admin' | 'supervisor' | 'kasir' | 'gudang';
  onOpenMySqlConfig?: () => void;
}

type BackupSubTab = 'backup' | 'restore' | 'history';

interface ClientSqlPreview {
  filename: string;
  sizeBytes: number;
  statementCount: number;
  createTableCount: number;
  dropTableCount: number;
  insertCount: number;
  alterTableCount: number;
  tablesDetected: string[];
  warnings: string[];
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(iso)) + ' WIB';
  } catch {
    return iso;
  }
}

function analyzeSqlFileOnClient(filename: string, content: string): ClientSqlPreview {
  const sizeBytes = new Blob([content]).size;
  const lines = content.split(/\r?\n/);
  const cleanedLines = lines.filter((line) => {
    const t = line.trim();
    return t.length > 0 && !t.startsWith('--') && !t.startsWith('#');
  });
  const cleaned = cleanedLines.join('\n');

  const createMatches = cleaned.match(/CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+`?([a-zA-Z0-9_]+)`?/gi) || [];
  const dropMatches = cleaned.match(/DROP\s+TABLE(?:\s+IF\s+EXISTS)?\s+`?([a-zA-Z0-9_]+)`?/gi) || [];
  const insertMatches = cleaned.match(/(?:INSERT|REPLACE)(?:\s+IGNORE)?\s+INTO\s+`?([a-zA-Z0-9_]+)`?/gi) || [];
  const alterMatches = cleaned.match(/ALTER\s+TABLE\s+`?([a-zA-Z0-9_]+)`?/gi) || [];

  const tablesSet = new Set<string>();
  const extractTable = (str: string, regex: RegExp) => {
    const m = str.match(regex);
    if (m && m[1]) tablesSet.add(m[1]);
  };
  createMatches.forEach((m) => extractTable(m, /TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+`?([a-zA-Z0-9_]+)`?/i));
  dropMatches.forEach((m) => extractTable(m, /TABLE(?:\s+IF\s+EXISTS)?\s+`?([a-zA-Z0-9_]+)`?/i));
  insertMatches.forEach((m) => extractTable(m, /INTO\s+`?([a-zA-Z0-9_]+)`?/i));
  alterMatches.forEach((m) => extractTable(m, /TABLE\s+`?([a-zA-Z0-9_]+)`?/i));

  const warnings: string[] = [];
  if (/\bINTO\s+(OUTFILE|DUMPFILE)\b/i.test(cleaned)) {
    warnings.push('Terdeteksi perintah INTO OUTFILE/DUMPFILE (akan ditolak server).');
  }
  if (/\bLOAD_FILE\s*\(/i.test(cleaned) || /\bLOAD\s+DATA\b/i.test(cleaned)) {
    warnings.push('Terdeteksi perintah LOAD_FILE/LOAD DATA (akan ditolak server).');
  }
  if (/^\s*(GRANT|REVOKE|CREATE\s+USER|ALTER\s+USER|DROP\s+USER)\b/im.test(cleaned)) {
    warnings.push('Terdeteksi perintah manajemen hak akses/user MySQL (akan ditolak server).');
  }
  if (/^\s*(CREATE|DROP)\s+DATABASE\b/im.test(cleaned) || /^\s*USE\s+/im.test(cleaned)) {
    warnings.push('Terdeteksi perintah CREATE/DROP DATABASE atau USE (akan ditolak server).');
  }

  const approxStatements = cleaned
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean).length;

  return {
    filename,
    sizeBytes,
    statementCount: approxStatements,
    createTableCount: createMatches.length,
    dropTableCount: dropMatches.length,
    insertCount: insertMatches.length,
    alterTableCount: alterMatches.length,
    tablesDetected: Array.from(tablesSet),
    warnings,
  };
}

function triggerSqlDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/sql;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const MySqlBackupRestoreManager: React.FC<MySqlBackupRestoreManagerProps> = ({
  currentUserRole = 'admin',
  onOpenMySqlConfig,
}) => {
  const isAdmin = currentUserRole === 'admin';
  const canBackup = currentUserRole === 'admin' || currentUserRole === 'supervisor';

  const [subTab, setSubTab] = useState<BackupSubTab>('backup');
  const [isLoading, setIsLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [databaseName, setDatabaseName] = useState('');
  const [dbHost, setDbHost] = useState('');
  const [dbPort, setDbPort] = useState<number>(3306);
  const [dbVersion, setDbVersion] = useState<string | null>(null);
  const [tables, setTables] = useState<MySqlBackupTableInfo[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [snapshots, setSnapshots] = useState<MySqlBackupSnapshotInfo[]>([]);

  // Backup options
  const [selectedTables, setSelectedTables] = useState<string[]>([]);
  const [includeSchema, setIncludeSchema] = useState(true);
  const [includeData, setIncludeData] = useState(true);
  const [addDropTable, setAddDropTable] = useState(true);
  const [saveToServer, setSaveToServer] = useState(true);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [tableFilter, setTableFilter] = useState('');

  // Restore options
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadedSqlContent, setUploadedSqlContent] = useState<string | null>(null);
  const [sqlPreview, setSqlPreview] = useState<ClientSqlPreview | null>(null);
  const [autoBackupBeforeRestore, setAutoBackupBeforeRestore] = useState(true);
  const [stopOnError, setStopOnError] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<MySqlRestoreResult | null>(null);

  // Confirm modals (no window.confirm)
  const [confirmRestoreTarget, setConfirmRestoreTarget] = useState<
    | { mode: 'upload'; label: string }
    | { mode: 'snapshot'; filename: string; label: string }
    | null
  >(null);
  const [confirmRestoreChecked, setConfirmRestoreChecked] = useState(false);
  const [confirmDeleteFilename, setConfirmDeleteFilename] = useState<string | null>(null);
  const [busySnapshot, setBusySnapshot] = useState<string | null>(null);

  // Toast/Banner feedback
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);

  const loadMetadata = useCallback(async () => {
    setIsLoading(true);
    setAuthError(null);
    const res = await fetchMySqlBackupTables();
    if (res.authError) {
      setAuthError(res.message);
      setConnected(false);
      setTables([]);
      setSnapshots([]);
      setIsLoading(false);
      return;
    }
    setConnected(res.connected);
    setStatusMessage(res.message);
    setDatabaseName(res.database || '');
    setDbHost(res.host || '');
    setDbPort(res.port || 3306);
    setDbVersion(res.version || null);
    setTables(res.tables);
    setTotalRows(res.totalRows);
    setTotalBytes(res.totalBytes);
    setSnapshots(res.snapshots);
    setSelectedTables((prev) => {
      if (prev.length === 0) return res.tables.map((t) => t.name);
      const valid = new Set(res.tables.map((t) => t.name));
      const kept = prev.filter((name) => valid.has(name));
      return kept.length > 0 ? kept : res.tables.map((t) => t.name);
    });
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  const filteredTables = tables.filter((t) =>
    t.name.toLowerCase().includes(tableFilter.trim().toLowerCase())
  );

  const toggleTable = (name: string) => {
    setSelectedTables((prev) =>
      prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name]
    );
  };

  const selectAllTables = () => setSelectedTables(tables.map((t) => t.name));
  const clearAllTables = () => setSelectedTables([]);

  const handleCreateBackup = async (downloadFile: boolean) => {
    setFeedback(null);
    if (!canBackup) {
      setFeedback({ type: 'error', text: 'Akses ditolak: hanya Admin atau Supervisor yang dapat membuat backup.' });
      return;
    }
    if (!includeSchema && !includeData) {
      setFeedback({ type: 'warning', text: 'Pilih minimal satu opsi: Struktur Tabel atau Isi Data.' });
      return;
    }
    if (selectedTables.length === 0) {
      setFeedback({ type: 'warning', text: 'Pilih minimal satu tabel untuk dibackup.' });
      return;
    }

    setIsBackingUp(true);
    const result = await createMySqlBackup({
      tables: selectedTables,
      includeSchema,
      includeData,
      addDropTable,
      saveToServer: downloadFile ? saveToServer : true,
      prefix: downloadFile ? 'manual' : 'snapshot',
    });
    setIsBackingUp(false);

    if (!result.success) {
      setFeedback({ type: 'error', text: result.message });
      return;
    }

    if (result.snapshots) {
      setSnapshots(result.snapshots);
    }

    if (downloadFile && result.sqlContent && result.filename) {
      triggerSqlDownload(result.filename, result.sqlContent);
    }

    setFeedback({
      type: 'success',
      text: `${result.message} File: ${result.filename || 'backup.sql'} (${formatBytes(result.sizeBytes || 0)})${result.savedToDisk ? ' — tersimpan juga di server.' : '.'}`,
    });
  };

  const processSelectedFile = async (file: File) => {
    setFeedback(null);
    setRestoreResult(null);

    if (!file.name.toLowerCase().endsWith('.sql')) {
      setFeedback({ type: 'error', text: 'Format file tidak didukung. Harap unggah file berekstensi .sql' });
      return;
    }

    const maxBytes = 50 * 1024 * 1024;
    if (file.size > maxBytes) {
      setFeedback({ type: 'error', text: 'Ukuran file melebihi batas maksimal 50 MB.' });
      return;
    }

    try {
      const content = await file.text();
      if (!content.trim()) {
        setFeedback({ type: 'error', text: 'Isi file SQL kosong.' });
        return;
      }
      setUploadedSqlContent(content);
      setSqlPreview(analyzeSqlFileOnClient(file.name, content));
    } catch {
      setFeedback({ type: 'error', text: 'Gagal membaca isi file .sql dari komputer Anda.' });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processSelectedFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processSelectedFile(file);
    }
  };

  const openConfirmRestoreUpload = () => {
    if (!isAdmin) {
      setFeedback({ type: 'error', text: 'Hanya akun Administrator yang dapat menjalankan Restore database.' });
      return;
    }
    if (!uploadedSqlContent || !sqlPreview) {
      setFeedback({ type: 'warning', text: 'Pilih file backup .sql terlebih dahulu.' });
      return;
    }
    setConfirmRestoreChecked(false);
    setConfirmRestoreTarget({ mode: 'upload', label: sqlPreview.filename });
  };

  const openConfirmRestoreSnapshot = (filename: string) => {
    if (!isAdmin) {
      setFeedback({ type: 'error', text: 'Hanya akun Administrator yang dapat menjalankan Restore database.' });
      return;
    }
    setConfirmRestoreChecked(false);
    setConfirmRestoreTarget({ mode: 'snapshot', filename, label: filename });
  };

  const executeConfirmedRestore = async () => {
    if (!confirmRestoreTarget) return;
    const target = confirmRestoreTarget;
    setConfirmRestoreTarget(null);
    setConfirmRestoreChecked(false);
    setFeedback(null);
    setRestoreResult(null);
    setIsRestoring(true);

    const res = await restoreMySqlDatabase(
      target.mode === 'snapshot'
        ? {
            snapshotFilename: target.filename,
            autoBackupBeforeRestore,
            stopOnError,
          }
        : {
            sqlContent: uploadedSqlContent || '',
            autoBackupBeforeRestore,
            stopOnError,
          }
    );

    setIsRestoring(false);
    setRestoreResult(res);
    if (res.snapshots) {
      setSnapshots(res.snapshots);
    }

    if (res.success) {
      setFeedback({ type: 'success', text: res.message });
      await loadMetadata();
    } else if (res.partialSuccess) {
      setFeedback({ type: 'warning', text: res.message });
      await loadMetadata();
    } else {
      setFeedback({ type: 'error', text: res.message });
    }
  };

  const handleDownloadSnapshot = async (filename: string) => {
    setBusySnapshot(filename);
    const res = await downloadMySqlBackupSnapshot(filename);
    setBusySnapshot(null);
    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
  };

  const handleDeleteSnapshot = async (filename: string) => {
    setConfirmDeleteFilename(null);
    setBusySnapshot(filename);
    const res = await deleteMySqlBackupSnapshot(filename);
    setBusySnapshot(null);
    if (res.snapshots) {
      setSnapshots(res.snapshots);
    }
    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
  };

  const selectedRowsCount = tables
    .filter((t) => selectedTables.includes(t.name))
    .reduce((sum, t) => sum + t.rows, 0);

  return (
    <div className="space-y-5">
      {/* Header Status Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#C026D3] to-[#A21CAF] text-white flex items-center justify-center shrink-0 shadow-sm">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-lg font-bold text-slate-900 tracking-tight">
                  Backup &amp; Restore Database MySQL
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                    connected
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : authError
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      connected ? 'bg-emerald-500' : authError ? 'bg-rose-500' : 'bg-amber-500'
                    }`}
                  />
                  {connected ? 'Terhubung' : authError ? 'Perlu Login Ulang' : 'Offline'}
                </span>
              </div>
              <p className="text-sm text-slate-500 mt-1">
                Cadangkan seluruh struktur dan data toko ke file <span className="font-mono text-xs text-slate-700">.sql</span>, atau pulihkan database kapan saja dengan proteksi auto-backup.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {onOpenMySqlConfig && (
              <button
                type="button"
                onClick={onOpenMySqlConfig}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Server className="w-3.5 h-3.5" />
                Pengaturan MySQL
              </button>
            )}
            <button
              type="button"
              onClick={loadMetadata}
              disabled={isLoading}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Segarkan Status
            </button>
          </div>
        </div>

        {/* Summary Metrics Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5 pt-5 border-t border-slate-100">
          <div className="rounded-xl bg-slate-50/80 border border-slate-200/60 px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500">Database Aktif</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5 truncate" title={databaseName || '-'}>
              {databaseName || '—'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate tabular-nums">
              {dbHost ? `${dbHost}:${dbPort}` : 'Belum terhubung'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50/80 border border-slate-200/60 px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500">Total Tabel</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
              {connected ? `${tables.length} tabel` : '—'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
              {dbVersion ? dbVersion : 'Menunggu koneksi MySQL'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50/80 border border-slate-200/60 px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500">Total Baris &amp; Ukuran</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
              {connected ? `${totalRows.toLocaleString('id-ID')} baris` : '—'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
              {connected ? formatBytes(totalBytes) : '—'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50/80 border border-slate-200/60 px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500">Snapshot di Server</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
              {snapshots.length} file
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
              {formatBytes(snapshots.reduce((sum, s) => sum + s.sizeBytes, 0))}
            </div>
          </div>
        </div>
      </div>

      {/* Role Warning / Auth Error / Offline Banner */}
      {authError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 flex items-start gap-3 text-sm text-rose-800">
          <Lock className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
          <div>
            <div className="font-semibold">Autentikasi Server Diperlukan</div>
            <p className="text-xs text-rose-700 mt-0.5">
              {authError} Tutup dan buka kembali login Panel Admin menggunakan akun Administrator untuk memperbarui sesi aman Anda.
            </p>
          </div>
        </div>
      )}

      {!authError && !canBackup && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 flex items-start gap-3 text-sm text-amber-800">
          <Lock className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
          <div>
            <div className="font-semibold">Mode Terbatas</div>
            <p className="text-xs text-amber-700 mt-0.5">
              Hanya akun dengan role <strong>Admin</strong> atau <strong>Supervisor</strong> yang dapat membuat backup, dan hanya <strong>Admin</strong> yang dapat menjalankan restore atau menghapus snapshot.
            </p>
          </div>
        </div>
      )}

      {!authError && !isLoading && !connected && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3.5 flex items-start gap-3 text-sm text-amber-900">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
          <div className="space-y-1">
            <div className="font-semibold">Server MySQL Saat Ini Sedang Offline</div>
            <p className="text-xs text-amber-800 leading-relaxed">
              {statusMessage || 'Koneksi ke MySQL tidak tersedia pada environment ini.'} Fitur Backup &amp; Restore langsung akan aktif otomatis begitu aplikasi terhubung ke server MySQL / MariaDB di VPS Anda.
            </p>
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 flex items-start justify-between gap-3 text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : feedback.type === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
            ) : feedback.type === 'warning' ? (
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
            ) : (
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
            )}
            <span className="text-xs sm:text-sm leading-relaxed">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Content Card with Underline Sub-Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        {/* Underline Tabs */}
        <div className="px-5 sm:px-6 border-b border-slate-200/80 flex items-center gap-6 overflow-x-auto">
          <button
            type="button"
            onClick={() => setSubTab('backup')}
            className={`py-3.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              subTab === 'backup'
                ? 'border-[#C026D3] text-[#A21CAF]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Download className="w-4 h-4" />
            Backup Database
          </button>
          <button
            type="button"
            onClick={() => setSubTab('restore')}
            className={`py-3.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              subTab === 'restore'
                ? 'border-[#C026D3] text-[#A21CAF]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Upload className="w-4 h-4" />
            Restore Database
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`py-3.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              subTab === 'history'
                ? 'border-[#C026D3] text-[#A21CAF]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <FolderArchive className="w-4 h-4" />
            Riwayat Snapshot
            {snapshots.length > 0 && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 tabular-nums">
                {snapshots.length}
              </span>
            )}
          </button>
        </div>

        {/* TAB 1: BACKUP DATABASE */}
        {subTab === 'backup' && (
          <div className="p-5 sm:p-6 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Table Picker */}
              <div className="lg:col-span-8 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Pilih Tabel yang Dibackup</h4>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {selectedTables.length} dari {tables.length} tabel dipilih · {selectedRowsCount.toLocaleString('id-ID')} baris data
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={tableFilter}
                      onChange={(e) => setTableFilter(e.target.value)}
                      placeholder="Cari tabel..."
                      className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#C026D3] focus:outline-none w-40"
                    />
                    <button
                      type="button"
                      onClick={selectAllTables}
                      disabled={tables.length === 0}
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      Pilih Semua
                    </button>
                    <button
                      type="button"
                      onClick={clearAllTables}
                      disabled={tables.length === 0}
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  {isLoading ? (
                    <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
                      <Loader2 className="w-5 h-5 animate-spin text-[#C026D3]" />
                      <span className="text-xs">Membaca daftar tabel dari MySQL...</span>
                    </div>
                  ) : !connected ? (
                    <div className="py-12 px-4 text-center space-y-2">
                      <Table2 className="w-8 h-8 text-slate-300 mx-auto" />
                      <div className="text-sm font-semibold text-slate-700">Daftar tabel belum tersedia</div>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Pastikan layanan MySQL/MariaDB aktif di VPS Anda dengan konfigurasi <span className="font-mono">MYSQL_HOST</span>, <span className="font-mono">MYSQL_USER</span>, dan <span className="font-mono">MYSQL_DATABASE</span> yang sesuai.
                      </p>
                    </div>
                  ) : filteredTables.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">
                      Tidak ada tabel yang cocok dengan pencarian "{tableFilter}".
                    </div>
                  ) : (
                    <div className="max-h-[360px] overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 text-slate-500 uppercase tracking-wider text-[10px]">
                          <tr>
                            <th className="py-2.5 pl-4 pr-2 w-10">
                              <input
                                type="checkbox"
                                checked={tables.length > 0 && selectedTables.length === tables.length}
                                onChange={(e) => (e.target.checked ? selectAllTables() : clearAllTables())}
                                className="rounded border-slate-300 accent-[#C026D3] cursor-pointer"
                                aria-label="Pilih semua tabel"
                              />
                            </th>
                            <th className="py-2.5 px-3">Nama Tabel</th>
                            <th className="py-2.5 px-3 text-right">Baris</th>
                            <th className="py-2.5 px-3 text-right">Ukuran</th>
                            <th className="py-2.5 px-4 text-right">Engine</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredTables.map((table) => {
                            const checked = selectedTables.includes(table.name);
                            return (
                              <tr
                                key={table.name}
                                onClick={() => toggleTable(table.name)}
                                className={`transition-colors cursor-pointer ${
                                  checked ? 'bg-fuchsia-50/35 hover:bg-fuchsia-50/60' : 'hover:bg-slate-50'
                                }`}
                              >
                                <td className="py-2.5 pl-4 pr-2" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleTable(table.name)}
                                    className="rounded border-slate-300 accent-[#C026D3] cursor-pointer"
                                    aria-label={`Pilih tabel ${table.name}`}
                                  />
                                </td>
                                <td className="py-2.5 px-3 font-mono font-medium text-slate-800">
                                  {table.name}
                                </td>
                                <td className="py-2.5 px-3 text-right text-slate-700 tabular-nums">
                                  {table.rows.toLocaleString('id-ID')}
                                </td>
                                <td className="py-2.5 px-3 text-right text-slate-500 tabular-nums">
                                  {formatBytes(table.totalBytes)}
                                </td>
                                <td className="py-2.5 px-4 text-right text-slate-500">
                                  {table.engine}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Export Options & Actions */}
              <div className="lg:col-span-4 space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
                  <h4 className="text-sm font-bold text-slate-900">Opsi Ekspor SQL</h4>

                  <div className="space-y-3 text-xs">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSchema}
                        onChange={(e) => setIncludeSchema(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 accent-[#C026D3]"
                      />
                      <div>
                        <div className="font-semibold text-slate-800">Struktur Tabel (CREATE TABLE)</div>
                        <div className="text-slate-500">Sertakan definisi kolom, index, dan primary key.</div>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeData}
                        onChange={(e) => setIncludeData(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 accent-[#C026D3]"
                      />
                      <div>
                        <div className="font-semibold text-slate-800">Isi Data (INSERT INTO)</div>
                        <div className="text-slate-500">Sertakan seluruh baris data dalam format batched SQL.</div>
                      </div>
                    </label>

                    <label className={`flex items-start gap-2.5 ${includeSchema ? 'cursor-pointer' : 'opacity-50'}`}>
                      <input
                        type="checkbox"
                        checked={addDropTable}
                        disabled={!includeSchema}
                        onChange={(e) => setAddDropTable(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 accent-[#C026D3]"
                      />
                      <div>
                        <div className="font-semibold text-slate-800">Sertakan DROP TABLE IF EXISTS</div>
                        <div className="text-slate-500">Memudahkan restore bersih tanpa bentrok tabel lama.</div>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer pt-2 border-t border-slate-200/70">
                      <input
                        type="checkbox"
                        checked={saveToServer}
                        onChange={(e) => setSaveToServer(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 accent-[#C026D3]"
                      />
                      <div>
                        <div className="font-semibold text-slate-800">Simpan salinan di server</div>
                        <div className="text-slate-500">Arsip otomatis di folder backup terisolasi VPS agar mudah direstore ulang.</div>
                      </div>
                    </label>
                  </div>

                  <div className="pt-2 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => handleCreateBackup(true)}
                      disabled={isBackingUp || !connected || !canBackup || selectedTables.length === 0}
                      className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#C026D3] to-[#A21CAF] hover:from-[#A21CAF] hover:to-[#86198F] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-45 cursor-pointer"
                    >
                      {isBackingUp ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      {isBackingUp ? 'Membuat Backup...' : 'Buat & Unduh Backup (.sql)'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCreateBackup(false)}
                      disabled={isBackingUp || !connected || !canBackup || selectedTables.length === 0}
                      className="w-full py-2 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-45 cursor-pointer"
                    >
                      <HardDrive className="w-3.5 h-3.5" />
                      Simpan Snapshot di Server Saja
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 flex items-start gap-2.5 text-xs text-slate-600">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Backup dibuat langsung via koneksi terenkripsi &amp; escaping driver MySQL tanpa perintah shell sistem, sehingga aman dari karakter khusus atau injeksi perintah.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: RESTORE DATABASE */}
        {subTab === 'restore' && (
          <div className="p-5 sm:p-6 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: File Dropzone & Preview */}
              <div className="lg:col-span-7 space-y-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".sql,text/plain,application/sql"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer ${
                    isDragging
                      ? 'border-[#C026D3] bg-fuchsia-50/50'
                      : 'border-slate-200 hover:border-[#C026D3]/60 bg-slate-50/50'
                  }`}
                >
                  <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-center mx-auto mb-3 text-[#A21CAF]">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    Pilih atau seret file backup <span className="font-mono">.sql</span> ke sini
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Mendukung file hasil backup panel ini atau ekspor phpMyAdmin / mysqldump (maks. 50 MB).
                  </p>
                </div>

                {/* Preview Card */}
                {sqlPreview && (
                  <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileCode2 className="w-4 h-4 text-[#A21CAF] shrink-0" />
                        <span className="text-xs font-bold text-slate-900 truncate font-mono">
                          {sqlPreview.filename}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                          ({formatBytes(sqlPreview.sizeBytes)})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUploadedSqlContent(null);
                          setSqlPreview(null);
                          setRestoreResult(null);
                        }}
                        className="text-xs text-slate-500 hover:text-rose-600 font-semibold cursor-pointer shrink-0"
                      >
                        Ganti File
                      </button>
                    </div>

                    <div className="p-4 space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="rounded-xl bg-slate-50 px-3 py-2 border border-slate-100">
                          <div className="text-[10px] text-slate-500 uppercase">Total Query</div>
                          <div className="text-sm font-bold text-slate-900 tabular-nums">{sqlPreview.statementCount}</div>
                        </div>
                        <div className="rounded-xl bg-slate-50 px-3 py-2 border border-slate-100">
                          <div className="text-[10px] text-slate-500 uppercase">CREATE TABLE</div>
                          <div className="text-sm font-bold text-slate-900 tabular-nums">{sqlPreview.createTableCount}</div>
                        </div>
                        <div className="rounded-xl bg-slate-50 px-3 py-2 border border-slate-100">
                          <div className="text-[10px] text-slate-500 uppercase">INSERT INTO</div>
                          <div className="text-sm font-bold text-slate-900 tabular-nums">{sqlPreview.insertCount}</div>
                        </div>
                        <div className="rounded-xl bg-slate-50 px-3 py-2 border border-slate-100">
                          <div className="text-[10px] text-slate-500 uppercase">DROP TABLE</div>
                          <div className="text-sm font-bold text-slate-900 tabular-nums">{sqlPreview.dropTableCount}</div>
                        </div>
                      </div>

                      {sqlPreview.tablesDetected.length > 0 && (
                        <div>
                          <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                            Tabel Terdeteksi ({sqlPreview.tablesDetected.length}):
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {sqlPreview.tablesDetected.slice(0, 18).map((tbl) => (
                              <span
                                key={tbl}
                                className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[11px]"
                              >
                                {tbl}
                              </span>
                            ))}
                            {sqlPreview.tablesDetected.length > 18 && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px]">
                                +{sqlPreview.tablesDetected.length - 18} lainnya
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {sqlPreview.warnings.length > 0 && (
                        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 space-y-1">
                          <div className="font-bold flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                            Peringatan Keamanan SQL
                          </div>
                          {sqlPreview.warnings.map((w, idx) => (
                            <div key={idx}>• {w}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Execution Result */}
                {restoreResult && (
                  <div
                    className={`rounded-2xl border p-4 space-y-3 ${
                      restoreResult.success
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : restoreResult.partialSuccess
                          ? 'bg-amber-50/70 border-amber-200'
                          : 'bg-rose-50/70 border-rose-200'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {restoreResult.success ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      )}
                      <div className="text-xs space-y-1 min-w-0">
                        <div className="font-bold text-slate-900 text-sm">{restoreResult.message}</div>
                        <div className="text-slate-600 tabular-nums">
                          Berhasil: <strong>{restoreResult.executedStatements ?? 0}</strong> · Gagal:{' '}
                          <strong>{restoreResult.failedStatements ?? 0}</strong>
                          {typeof restoreResult.durationMs === 'number'
                            ? ` · Durasi: ${(restoreResult.durationMs / 1000).toFixed(2)} dtk`
                            : ''}
                        </div>
                        {restoreResult.safetyBackupFile && (
                          <div className="text-emerald-800">
                            Safety backup otomatis tersimpan sebagai:{' '}
                            <span className="font-mono font-semibold">{restoreResult.safetyBackupFile}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {restoreResult.errors && restoreResult.errors.length > 0 && (
                      <div className="rounded-xl bg-white/90 border border-rose-200 p-3 max-h-48 overflow-y-auto space-y-2 text-[11px]">
                        <div className="font-bold text-rose-700">Detail Query yang Gagal (maks. 25):</div>
                        {restoreResult.errors.map((err, idx) => (
                          <div key={idx} className="border-t border-slate-100 pt-1.5 first:border-t-0 first:pt-0">
                            <div className="font-semibold text-rose-800">
                              Query #{err.index}: {err.error}
                            </div>
                            <div className="font-mono text-slate-500 truncate">{err.statement}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Right: Restore Safeguards & Action */}
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
                  <h4 className="text-sm font-bold text-slate-900">Pengaturan Keamanan Restore</h4>

                  <div className="space-y-3 text-xs">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoBackupBeforeRestore}
                        onChange={(e) => setAutoBackupBeforeRestore(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 accent-[#C026D3]"
                      />
                      <div>
                        <div className="font-semibold text-slate-800">Buat backup otomatis sebelum restore</div>
                        <div className="text-slate-500">
                          Sangat disarankan. Menyimpan kondisi database saat ini ke snapshot server sebelum perubahan diterapkan.
                        </div>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={stopOnError}
                        onChange={(e) => setStopOnError(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 accent-[#C026D3]"
                      />
                      <div>
                        <div className="font-semibold text-slate-800">Hentikan jika ada query gagal</div>
                        <div className="text-slate-500">
                          Jika dimatikan, proses restore akan tetap melanjutkan query berikutnya dan menampilkan daftar error di akhir.
                        </div>
                      </div>
                    </label>
                  </div>

                  <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-3 text-xs text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      Restore dapat menimpa data tabel aktif apabila file SQL memuat perintah <span className="font-mono">DROP TABLE</span> atau <span className="font-mono">REPLACE/INSERT</span>. Pastikan Anda memilih file backup yang tepat.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={openConfirmRestoreUpload}
                    disabled={
                      isRestoring ||
                      !connected ||
                      !isAdmin ||
                      !sqlPreview ||
                      (sqlPreview.warnings?.length || 0) > 0
                    }
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#C026D3] to-[#A21CAF] hover:from-[#A21CAF] hover:to-[#86198F] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-45 cursor-pointer"
                  >
                    {isRestoring ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RotateCcw className="w-4 h-4" />
                    )}
                    {isRestoring ? 'Menjalankan Restore...' : 'Jalankan Restore Database'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: RIWAYAT SNAPSHOT SERVER */}
        {subTab === 'history' && (
          <div className="p-5 sm:p-6">
            {snapshots.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <FolderArchive className="w-9 h-9 text-slate-300 mx-auto" />
                <div className="text-sm font-semibold text-slate-700">Belum ada snapshot tersimpan di server</div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Aktifkan opsi <strong>Simpan salinan di server</strong> saat melakukan backup, atau jalankan restore dengan auto-backup agar riwayat cadangan tampil di sini.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Nama File Snapshot</th>
                      <th className="py-3 px-4">Waktu Dibuat</th>
                      <th className="py-3 px-4 text-right">Ukuran</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {snapshots.map((snap) => {
                      const isBusy = busySnapshot === snap.filename;
                      return (
                        <tr key={snap.filename} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <FileCode2 className="w-4 h-4 text-[#A21CAF] shrink-0" />
                              <span className="font-mono font-semibold text-slate-800">{snap.filename}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              {formatDateTime(snap.modifiedAt)}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right text-slate-700 font-medium tabular-nums whitespace-nowrap">
                            {formatBytes(snap.sizeBytes)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDownloadSnapshot(snap.filename)}
                                disabled={isBusy || !canBackup}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                Unduh
                              </button>
                              <button
                                type="button"
                                onClick={() => openConfirmRestoreSnapshot(snap.filename)}
                                disabled={isBusy || isRestoring || !connected || !isAdmin}
                                className="px-2.5 py-1.5 rounded-lg border border-fuchsia-200 bg-fuchsia-50 hover:bg-fuchsia-100 text-[#A21CAF] font-semibold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Restore
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteFilename(snap.filename)}
                                disabled={isBusy || !isAdmin}
                                className="p-1.5 rounded-lg border border-slate-200 hover:border-rose-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                                title="Hapus snapshot"
                                aria-label={`Hapus ${snap.filename}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Confirmation Modal: Restore Database */}
      {confirmRestoreTarget && (
        <div className="fixed inset-0 z-[80] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">Konfirmasi Restore Database</h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Anda akan menjalankan restore database <strong className="text-slate-800">{databaseName || 'MySQL'}</strong> menggunakan file:
                </p>
                <div className="mt-2 px-3 py-2 rounded-xl bg-slate-100 font-mono text-xs text-slate-800 break-all">
                  {confirmRestoreTarget.label}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
              <div>
                • Auto-backup sebelum restore:{' '}
                <strong className={autoBackupBeforeRestore ? 'text-emerald-700' : 'text-rose-700'}>
                  {autoBackupBeforeRestore ? 'AKTIF (Disarankan)' : 'NONAKTIF'}
                </strong>
              </div>
              <div>• Relasi foreign key sementara dinonaktifkan saat eksekusi, lalu dipulihkan otomatis.</div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmRestoreChecked}
                onChange={(e) => setConfirmRestoreChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 accent-[#C026D3]"
              />
              <span>
                Saya memahami bahwa perintah SQL di dalam file tersebut dapat menimpa atau mengubah data pada database aktif.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRestoreTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!confirmRestoreChecked}
                onClick={executeConfirmedRestore}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#C026D3] to-[#A21CAF] hover:from-[#A21CAF] hover:to-[#86198F] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Ya, Jalankan Restore
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Delete Snapshot */}
      {confirmDeleteFilename && (
        <div className="fixed inset-0 z-[80] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">Hapus Snapshot?</h4>
                <p className="text-xs text-slate-500 mt-1">
                  File backup ini akan dihapus permanen dari penyimpanan server:
                </p>
                <div className="mt-2 px-3 py-2 rounded-xl bg-slate-100 font-mono text-xs text-slate-800 break-all">
                  {confirmDeleteFilename}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteFilename(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => handleDeleteSnapshot(confirmDeleteFilename)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Hapus Permanen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
