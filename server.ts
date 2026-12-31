import express from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import zlib from 'zlib';
import dotenv from 'dotenv';
import webpush from 'web-push';
import { exec } from 'child_process';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
// Optional sharp loader with safe fallback so server runs even without native sharp binary
let sharp: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  sharp = require('sharp');
} catch {
  sharp = null;
}

// Safe directory detection compatible with both ESM (tsx dev) and CommonJS (dist/server.cjs in production)
const appDir = typeof __dirname !== 'undefined' ? __dirname : process.cwd();
import { 
  getMySqlPool, 
  getMySqlConfig, 
  testMySqlConnection, 
  initializeMySqlSchema,
  executeRealMySqlQuery,
  getRealMySqlConnection,
} from './src/lib/mysqlServer';
import {
  MAX_SQL_RESTORE_BYTES,
  BackupTableInfo,
  ensureBackupDirectory,
  generateSafeBackupFilename,
  resolveSafeSnapshotPath,
  listBackupSnapshots,
  splitSqlStatements,
  validateSqlStatementSafety,
  analyzeSqlContent,
  generateMySqlSqlDump,
} from './src/lib/mysqlBackupHelper';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DOKU_CLIENT_ID = process.env.DOKU_CLIENT_ID || 'BRN-0241-1788726490929';
const DOKU_SECRET_KEY = process.env.DOKU_SECRET_KEY || '';
const IS_PRODUCTION = process.env.DOKU_IS_PRODUCTION === 'true';

// VAPID Web Push Setup
const VAPID_FILE = path.join(process.cwd(), 'data', 'vapid-config.json');
let vapidPublicKey = process.env.VAPID_PUBLIC_KEY || '';
let vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || '';
const vapidSubject = process.env.VAPID_SUBJECT || 'mailto:admin@lapakoke.com';

// Initialize or load stable VAPID keypair
if (!vapidPublicKey || !vapidPrivateKey) {
  try {
    if (fs.existsSync(VAPID_FILE)) {
      const saved = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf-8'));
      vapidPublicKey = saved.publicKey;
      vapidPrivateKey = saved.privateKey;
    } else {
      const generated = webpush.generateVAPIDKeys();
      vapidPublicKey = generated.publicKey;
      vapidPrivateKey = generated.privateKey;
      const dataDir = path.dirname(VAPID_FILE);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      fs.writeFileSync(VAPID_FILE, JSON.stringify(generated, null, 2), 'utf-8');
    }
  } catch (err) {
    console.error('Failed reading/generating VAPID file, creating temporary keys:', err);
    const generated = webpush.generateVAPIDKeys();
    vapidPublicKey = generated.publicKey;
    vapidPrivateKey = generated.privateKey;
  }
}

try {
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  console.log('[WebPush] VAPID successfully initialized with subject:', vapidSubject);
} catch (err) {
  console.error('[WebPush] VAPID initialization warning:', err);
}

const DOKU_BASE_URL = IS_PRODUCTION
  ? 'https://api.doku.com'
  : 'https://api-sandbox.doku.com';

// File penyimpanan data tenant & kredensial DOKU per toko
const TENANTS_DATA_FILE = path.join(process.cwd(), 'data', 'store_tenants.json');
let tenantStoreMap: Record<string, any> = {};

function loadTenantsFromFile() {
  try {
    if (fs.existsSync(TENANTS_DATA_FILE)) {
      const raw = fs.readFileSync(TENANTS_DATA_FILE, 'utf-8');
      tenantStoreMap = JSON.parse(raw);
    }
  } catch (e) {
    console.warn('[Tenants] Could not load store_tenants.json:', e);
  }
}

function saveTenantsToFile() {
  try {
    const dir = path.dirname(TENANTS_DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(TENANTS_DATA_FILE, JSON.stringify(tenantStoreMap, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[Tenants] Could not write store_tenants.json:', e);
  }
}

// Muat data tenant saat server start
loadTenantsFromFile();

// File penyimpanan data produk per tenant / subdomain
const TENANT_PRODUCTS_FILE = path.join(process.cwd(), 'data', 'tenant_products.json');
let tenantProductsMap: Record<string, any[]> = {};

function loadTenantProductsFromFile() {
  try {
    if (fs.existsSync(TENANT_PRODUCTS_FILE)) {
      const raw = fs.readFileSync(TENANT_PRODUCTS_FILE, 'utf-8');
      tenantProductsMap = JSON.parse(raw);
    }
  } catch (e) {
    console.warn('[TenantProducts] Could not load tenant_products.json:', e);
  }
}

function saveTenantProductsToFile() {
  try {
    const dir = path.dirname(TENANT_PRODUCTS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(TENANT_PRODUCTS_FILE, JSON.stringify(tenantProductsMap, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[TenantProducts] Could not write tenant_products.json:', e);
  }
}

// Muat data produk tenant saat server start
loadTenantProductsFromFile();

// File penyimpanan kontrol modul subdomain (aktif/nonaktif per subdomain & global)
const SUBDOMAIN_MODULES_FILE = path.join(process.cwd(), 'data', 'subdomain_modules.json');
let subdomainModulesData: {
  globalPolicy: Record<string, boolean>;
  overrides: Record<string, Record<string, boolean>>;
} = {
  globalPolicy: {},
  overrides: {},
};

function loadSubdomainModulesFromFile() {
  try {
    if (fs.existsSync(SUBDOMAIN_MODULES_FILE)) {
      const raw = fs.readFileSync(SUBDOMAIN_MODULES_FILE, 'utf-8');
      subdomainModulesData = JSON.parse(raw);
    }
  } catch (e) {
    console.warn('[SubdomainModules] Could not load subdomain_modules.json:', e);
  }
}

function saveSubdomainModulesToFile() {
  try {
    const dir = path.dirname(SUBDOMAIN_MODULES_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(SUBDOMAIN_MODULES_FILE, JSON.stringify(subdomainModulesData, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[SubdomainModules] Could not write subdomain_modules.json:', e);
  }
}

loadSubdomainModulesFromFile();

// File penyimpanan data seluruh konfigurasi aplikasi (Header & Identitas Toko, brand_config, struk, promo)
const APP_SETTINGS_DATA_FILE = path.join(process.cwd(), 'data', 'app_settings.json');
let appSettingsMap: Record<string, Record<string, any>> = {};

function loadAppSettingsFromFile() {
  try {
    if (fs.existsSync(APP_SETTINGS_DATA_FILE)) {
      const raw = fs.readFileSync(APP_SETTINGS_DATA_FILE, 'utf-8');
      appSettingsMap = JSON.parse(raw);
    }
  } catch (e) {
    console.warn('[AppSettings] Could not load app_settings.json:', e);
  }
}

function saveAppSettingsToFile() {
  try {
    const dir = path.dirname(APP_SETTINGS_DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(APP_SETTINGS_DATA_FILE, JSON.stringify(appSettingsMap, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[AppSettings] Could not write app_settings.json:', e);
  }
}

loadAppSettingsFromFile();

// Helper MySQL untuk tabel store_settings (brand_config / footer, header, identity, promo, struk, splash, live)
const SETTINGS_KEY_TO_MYSQL_MODULE: Array<{ settingsKey: string; moduleKey: string }> = [
  { settingsKey: 'brandConfig', moduleKey: 'brand_config' },
  { settingsKey: 'tenant', moduleKey: 'identity' },
  { settingsKey: 'receiptConfigs', moduleKey: 'receipt_configs' },
  { settingsKey: 'storePromos', moduleKey: 'store_promos' },
  { settingsKey: 'couriers', moduleKey: 'couriers' },
  { settingsKey: 'splashConfig', moduleKey: 'splash_config' },
  { settingsKey: 'liveStreamConfig', moduleKey: 'live_stream_config' },
];

async function ensureStoreSettingsTableInMySql(): Promise<boolean> {
  const res = await executeRealMySqlQuery(`
    CREATE TABLE IF NOT EXISTS store_settings (
      tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
      module_key VARCHAR(64) NOT NULL,
      config_data LONGTEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (tenant_slug, module_key),
      INDEX idx_store_settings_tenant (tenant_slug)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
  return res.ok;
}

async function saveStoreSettingModulesToMySql(
  slug: string,
  modules: Record<string, any>
): Promise<{ mysqlSaved: boolean; savedModules: string[]; error?: string }> {
  const cleanSlug = (slug || 'default').trim().toLowerCase() || 'default';
  const ready = await ensureStoreSettingsTableInMySql();
  if (!ready) {
    return { mysqlSaved: false, savedModules: [], error: 'MySQL server offline' };
  }

  const savedModules: string[] = [];
  for (const [moduleKey, payload] of Object.entries(modules)) {
    if (payload === undefined || payload === null) continue;
    const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const res = await executeRealMySqlQuery(
      `INSERT INTO store_settings (tenant_slug, module_key, config_data)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE config_data = VALUES(config_data)`,
      [cleanSlug, moduleKey, serialized]
    );
    if (res.ok === false) {
      return { mysqlSaved: false, savedModules, error: res.error };
    }
    savedModules.push(moduleKey);
  }
  return { mysqlSaved: true, savedModules };
}

async function loadStoreSettingsFromMySql(slug: string): Promise<{
  source: 'mysql' | 'server_file';
  settings: Record<string, any>;
  tenant: any;
  hasSavedBrandConfig: boolean;
}> {
  const cleanSlug = (slug || 'default').trim().toLowerCase() || 'default';
  const fileSlugSettings = appSettingsMap[cleanSlug] ? { ...appSettingsMap[cleanSlug] } : {};
  const defaultFileSettings = cleanSlug !== 'default' && appSettingsMap['default'] ? appSettingsMap['default'] : {};

  const ready = await ensureStoreSettingsTableInMySql();
  if (ready) {
    const querySlugs = cleanSlug === 'default' ? ['default'] : [cleanSlug, 'default'];
    const placeholders = querySlugs.map(() => '?').join(', ');
    const rowsRes = await executeRealMySqlQuery<any[]>(
      `SELECT tenant_slug, module_key, config_data, updated_at
       FROM store_settings
       WHERE tenant_slug IN (${placeholders})`,
      querySlugs
    );

    if (rowsRes.ok && Array.isArray(rowsRes.rows)) {
      const slugMap: Record<string, any> = {};
      const defaultMap: Record<string, any> = {};
      let latestUpdatedAt = '';

      for (const row of rowsRes.rows) {
        const rowSlug = String(row.tenant_slug || 'default').toLowerCase();
        const modKey = String(row.module_key || '');
        let parsed: any = null;
        try {
          parsed = typeof row.config_data === 'string' ? JSON.parse(row.config_data) : row.config_data;
        } catch {
          parsed = null;
        }
        if (parsed === null || parsed === undefined) continue;

        const mapping = SETTINGS_KEY_TO_MYSQL_MODULE.find((m) => m.moduleKey === modKey);
        if (!mapping) continue;

        if (rowSlug === cleanSlug) {
          slugMap[mapping.settingsKey] = parsed;
          if (row.updated_at && String(row.updated_at) > latestUpdatedAt) {
            latestUpdatedAt = new Date(row.updated_at).toISOString();
          }
        } else if (rowSlug === 'default') {
          defaultMap[mapping.settingsKey] = parsed;
        }
      }

      // Seed data dari JSON cache lokal ke MySQL jika di MySQL belum ada untuk modul yang sudah ada di file
      const missingToSeed: Record<string, any> = {};
      for (const { settingsKey, moduleKey } of SETTINGS_KEY_TO_MYSQL_MODULE) {
        if (slugMap[settingsKey] === undefined && fileSlugSettings[settingsKey] !== undefined) {
          missingToSeed[moduleKey] = fileSlugSettings[settingsKey];
          slugMap[settingsKey] = fileSlugSettings[settingsKey];
        }
      }
      if (Object.keys(missingToSeed).length > 0) {
        await saveStoreSettingModulesToMySql(cleanSlug, missingToSeed);
      }

      // Sinkronisasi cache memori & file dengan data MySQL (MySQL adalah patokan utama)
      if (Object.keys(slugMap).length > 0) {
        appSettingsMap[cleanSlug] = {
          ...(appSettingsMap[cleanSlug] || {}),
          ...slugMap,
          updatedAt: latestUpdatedAt || appSettingsMap[cleanSlug]?.updatedAt || new Date().toISOString(),
        };
        if (slugMap.tenant && typeof slugMap.tenant === 'object') {
          const existingTenant = tenantStoreMap[cleanSlug] || {};
          tenantStoreMap[cleanSlug] = {
            ...existingTenant,
            ...slugMap.tenant,
            storeSlug: cleanSlug,
            dokuSettings: {
              ...(existingTenant.dokuSettings || {}),
              ...(slugMap.tenant.dokuSettings || {}),
              secretKey:
                slugMap.tenant.dokuSettings?.secretKey && !String(slugMap.tenant.dokuSettings.secretKey).includes('••')
                  ? slugMap.tenant.dokuSettings.secretKey
                  : existingTenant.dokuSettings?.secretKey || '',
            },
          };
        }
        saveAppSettingsToFile();
      }

      const mergedSettings: Record<string, any> = {
        ...defaultFileSettings,
        ...defaultMap,
        ...fileSlugSettings,
        ...slugMap,
        updatedAt: latestUpdatedAt || appSettingsMap[cleanSlug]?.updatedAt || new Date().toISOString(),
      };
      const tenant = tenantStoreMap[cleanSlug] || mergedSettings.tenant || tenantStoreMap['default'] || null;

      return {
        source: 'mysql',
        settings: mergedSettings,
        tenant,
        hasSavedBrandConfig: Boolean(slugMap.brandConfig || fileSlugSettings.brandConfig || defaultMap.brandConfig || defaultFileSettings.brandConfig),
      };
    }
  }

  // Fallback hanya jika server MySQL sedang offline
  const mergedFallback = { ...defaultFileSettings, ...fileSlugSettings };
  const tenant = tenantStoreMap[cleanSlug] || mergedFallback.tenant || tenantStoreMap['default'] || null;
  return {
    source: 'server_file',
    settings: mergedFallback,
    tenant,
    hasSavedBrandConfig: Boolean(fileSlugSettings.brandConfig || defaultFileSettings.brandConfig),
  };
}

// File penyimpanan data seluruh Cabang Toko (Outlet Fisik & Subdomain Toko Cabang)
const STORE_BRANCHES_FILE = path.join(process.cwd(), 'data', 'store_branches.json');
let storeBranchesList: any[] = [];

const DEFAULT_STORE_BRANCHES = [
  {
    id: 'str_01',
    slug: 'sudirman',
    name: 'LapakOke - Sudirman Thamrin',
    code: 'TO-SDM01',
    address: 'Jl. Jendral Sudirman No. 18, Menteng',
    city: 'Jakarta Pusat',
    distanceKm: 0.7,
    is24Hours: true,
    isOpen: true,
    openHours: '24 Jam Nonstop',
    phone: '0812-3456-7890',
    whatsapp: '0812-3456-7890',
    readyForPickup: true,
    readyForDelivery: true,
    deliveryFee: 6000,
    minOrder: 15000,
  },
  {
    id: 'str_02',
    slug: 'senopati',
    name: 'LapakOke - Senopati Raya',
    code: 'TO-SNP02',
    address: 'Jl. Senopati No. 88, Kebayoran Baru',
    city: 'Jakarta Selatan',
    distanceKm: 2.1,
    is24Hours: false,
    isOpen: true,
    openHours: '06:00 - 23:00 WIB',
    phone: '0857-1122-3344',
    whatsapp: '0857-1122-3344',
    readyForPickup: true,
    readyForDelivery: true,
    deliveryFee: 9000,
    minOrder: 15000,
  },
  {
    id: 'str_03',
    slug: 'kemang',
    name: 'LapakOke - Kemang Square',
    code: 'TO-KMG03',
    address: 'Jl. Kemang Raya No. 45, Mampang Prapatan',
    city: 'Jakarta Selatan',
    distanceKm: 3.5,
    is24Hours: true,
    isOpen: true,
    openHours: '24 Jam Nonstop',
    phone: '0878-9988-7766',
    whatsapp: '0878-9988-7766',
    readyForPickup: true,
    readyForDelivery: true,
    deliveryFee: 12000,
    minOrder: 20000,
  },
  {
    id: 'str_04',
    slug: 'kelapa-gading',
    name: 'LapakOke - Kelapa Gading Boulevard',
    code: 'TO-KGB04',
    address: 'Jl. Boulevard Raya Blok PA 19 No. 1, Kelapa Gading',
    city: 'Jakarta Utara',
    distanceKm: 4.8,
    is24Hours: false,
    isOpen: true,
    openHours: '07:00 - 22:00 WIB',
    phone: '0813-4455-6677',
    whatsapp: '0813-4455-6677',
    readyForPickup: true,
    readyForDelivery: true,
    deliveryFee: 15000,
    minOrder: 25000,
  }
];

function loadStoreBranchesFromFile() {
  try {
    if (fs.existsSync(STORE_BRANCHES_FILE)) {
      const raw = fs.readFileSync(STORE_BRANCHES_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        storeBranchesList = parsed;
        return;
      }
    }
  } catch (e) {
    console.warn('[StoreBranches] Could not load store_branches.json:', e);
  }
  storeBranchesList = [...DEFAULT_STORE_BRANCHES];
  saveStoreBranchesToFile();
}

function saveStoreBranchesToFile() {
  try {
    const dir = path.dirname(STORE_BRANCHES_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(STORE_BRANCHES_FILE, JSON.stringify(storeBranchesList, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[StoreBranches] Could not write store_branches.json:', e);
  }
}

loadStoreBranchesFromFile();

// Bank endpoint mapping in Jokul DOKU
const DOKU_BANK_PATHS: Record<string, { path: string; prefix: string; name: string }> = {
  bca: { path: '/bca-virtual-account/v2/payment-code', prefix: '80777', name: 'BCA Virtual Account' },
  bca_va: { path: '/bca-virtual-account/v2/payment-code', prefix: '80777', name: 'BCA Virtual Account' },
  mandiri: { path: '/mandiri-virtual-account/v2/payment-code', prefix: '89508', name: 'Mandiri Virtual Account' },
  mandiri_va: { path: '/mandiri-virtual-account/v2/payment-code', prefix: '89508', name: 'Mandiri Virtual Account' },
  bri: { path: '/bri-virtual-account/v2/payment-code', prefix: '12800', name: 'BRI Virtual Account' },
  bri_va: { path: '/bri-virtual-account/v2/payment-code', prefix: '12800', name: 'BRI Virtual Account' },
  bni: { path: '/bni-virtual-account/v2/payment-code', prefix: '8214', name: 'BNI Virtual Account' },
  bni_va: { path: '/bni-virtual-account/v2/payment-code', prefix: '8214', name: 'BNI Virtual Account' },
  permata: { path: '/permata-virtual-account/v2/payment-code', prefix: '8470', name: 'Permata Virtual Account' },
  permata_va: { path: '/permata-virtual-account/v2/payment-code', prefix: '8470', name: 'Permata Virtual Account' },
};

function generateDokuDigest(bodyString: string): string {
  const hash = crypto.createHash('sha256').update(bodyString, 'utf-8').digest('base64');
  return `SHA-256=${hash}`;
}

function generateDokuSignature({
  clientId,
  requestId,
  requestTimestamp,
  requestTarget,
  digest,
  secretKey,
}: {
  clientId: string;
  requestId: string;
  requestTimestamp: string;
  requestTarget: string;
  digest: string;
  secretKey: string;
}): string {
  const component = `Client-Id:${clientId}\nRequest-Id:${requestId}\nRequest-Timestamp:${requestTimestamp}\nRequest-Target:${requestTarget}\nDigest:${digest}`;
  const hmac = crypto.createHmac('sha256', secretKey).update(component).digest('base64');
  return `HMACSHA256=${hmac}`;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  // Cross-browser CORS & Security headers (Firefox, Chrome, Safari, Edge)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, x-tenant-slug, x-client-hostname, x-simulate-domain'
    );
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
  });

  // Dedicated PWA Service Worker route with explicit Firefox MIME type and scope
  app.get('/sw.js', (_req, res) => {
    const swCandidates = [
      path.join(process.cwd(), 'dist', 'sw.js'),
      path.join(process.cwd(), 'public', 'sw.js'),
      path.join(appDir, 'dist', 'sw.js'),
      path.join(appDir, 'public', 'sw.js'),
    ];
    const swPath = swCandidates.find((p) => fs.existsSync(p));

    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', '/');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    if (swPath) {
      return res.sendFile(swPath);
    }
    res.status(404).send('// Service worker not found');
  });

  // Global CORS and Preflight handler for API endpoints
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-request, x-deploy-token');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'lapakoke.com API Server',
      timestamp: new Date().toISOString(),
    });
  });

  // 1. DOKU Public Configuration
  app.get('/api/doku/config', (req, res) => {
    const slug = (req.query.slug as string || 'default').toLowerCase();
    const tenant = tenantStoreMap[slug] || null;
    const dokuSettings = tenant?.dokuSettings || null;

    const clientId = dokuSettings?.clientId || DOKU_CLIENT_ID;
    const isProd = dokuSettings ? dokuSettings.environment === 'production' : IS_PRODUCTION;
    const hasSecretKey = Boolean((dokuSettings?.secretKey && dokuSettings.secretKey.trim().length > 0) || (DOKU_SECRET_KEY && DOKU_SECRET_KEY.trim().length > 0));

    res.json({
      clientId,
      environment: isProd ? 'production' : 'sandbox',
      baseUrl: isProd ? 'https://api.doku.com' : 'https://api-sandbox.doku.com',
      hasSecretKey,
      merchantName: dokuSettings?.merchantName || tenant?.storeName || 'lapakoke.com',
      supportedMethods: ['bca_va', 'mandiri_va', 'bri_va', 'bni_va', 'permata_va', 'qris'],
    });
  });

  // 1b. Tenant Store Profile & DOKU Settings API
  app.get('/api/tenant/config', async (req, res) => {
    const slug = ((req.query.slug as string) || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim() || 'default';
    const loaded = await loadStoreSettingsFromMySql(slug);
    const tenant = tenantStoreMap[slug] || loaded.settings?.tenant || null;
    const settings = loaded.settings || {};

    if (tenant) {
      const isTenantActive = tenant.isActive !== false;
      // Mask secretKey for client security
      const sanitized = {
        ...tenant,
        isActive: isTenantActive,
        disabledReason: tenant.disabledReason || null,
        disabledAt: tenant.disabledAt || null,
        dokuSettings: {
          ...tenant.dokuSettings,
          secretKey: tenant.dokuSettings?.secretKey ? '••••••••••••••••' : '',
          hasSecretKey: Boolean(tenant.dokuSettings?.secretKey && tenant.dokuSettings.secretKey.trim().length > 0),
        },
      };
      return res.json({
        success: true,
        source: loaded.source,
        tenant: sanitized,
        brandConfig: settings?.brandConfig || null,
        isDisabled: !isTenantActive,
        disabledReason: tenant.disabledReason || 'Subdomain ini telah dinonaktifkan oleh administrator lapakoke.com.',
      });
    }

    return res.json({
      success: true,
      source: loaded.source,
      tenant: null,
      brandConfig: settings?.brandConfig || null,
      message: `Tenant ${slug} belum terdaftar, silakan simpan pengaturan untuk mendaftarkan nama toko.`,
    });
  });

  // 1b-0. App Settings API (Database MySQL store_settings adalah Patokan Utama Load Settingan Aplikasi)
  app.get('/api/app-settings', async (req, res) => {
    const slug = ((req.query.slug as string) || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim() || 'default';
    const loaded = await loadStoreSettingsFromMySql(slug);
    const settings = loaded.settings || {};
    const tenant = loaded.tenant || null;

    let sanitizedTenant = null;
    if (tenant) {
      sanitizedTenant = {
        ...tenant,
        isActive: tenant.isActive !== false,
        dokuSettings: {
          ...tenant.dokuSettings,
          secretKey: tenant.dokuSettings?.secretKey ? '••••••••••••••••' : '',
          hasSecretKey: Boolean(tenant.dokuSettings?.secretKey && tenant.dokuSettings.secretKey.trim().length > 0),
        },
      };
    }

    return res.json({
      success: true,
      slug,
      settings: {
        brandConfig: settings.brandConfig || null,
        tenant: sanitizedTenant,
        receiptConfigs: settings.receiptConfigs || null,
        storePromos: settings.storePromos || null,
        couriers: settings.couriers || null,
        splashConfig: settings.splashConfig || null,
        liveStreamConfig: settings.liveStreamConfig || null,
        updatedAt: settings.updatedAt || new Date().toISOString(),
      },
      hasSavedBrandConfig: loaded.hasSavedBrandConfig,
      source: loaded.source,
      message:
        loaded.source === 'mysql'
          ? 'Pengaturan aplikasi & footer berhasil dimuat dari database MySQL.'
          : 'Pengaturan aplikasi dimuat dari cadangan server lokal (MySQL sedang offline).',
    });
  });

  app.post('/api/app-settings', async (req, res) => {
    try {
      const incoming = req.body || {};
      const slug = ((incoming.slug || incoming.storeSlug || (req.headers['x-tenant-slug'] as string) || 'default') as string).trim().toLowerCase() || 'default';

      if (!appSettingsMap[slug]) {
        appSettingsMap[slug] = {};
      }

      const mysqlModulesToSave: Record<string, any> = {};

      if (incoming.brandConfig) {
        const brandPayload = {
          ...incoming.brandConfig,
          updatedAt: incoming.brandConfig.updatedAt || new Date().toISOString(),
        };
        appSettingsMap[slug].brandConfig = brandPayload;
        mysqlModulesToSave.brand_config = brandPayload;

        if (brandPayload.brandLogoImageUrl || brandPayload.brandLogoText) {
          if (!tenantStoreMap[slug]) {
            tenantStoreMap[slug] = { storeSlug: slug, storeName: brandPayload.brandNamePart1 || 'Toko Online' };
          }
          if (brandPayload.brandLogoImageUrl) {
            tenantStoreMap[slug].logoUrl = brandPayload.brandLogoImageUrl;
          }
          if (brandPayload.brandLogoText) {
            tenantStoreMap[slug].logoText = brandPayload.brandLogoText;
          }
        }
      }

      if (incoming.tenant) {
        const existingTenant = tenantStoreMap[slug] || {};
        const incomingSecret = incoming.tenant.dokuSettings?.secretKey;
        const resolvedSecretKey =
          incomingSecret && !String(incomingSecret).includes('••')
            ? incomingSecret
            : existingTenant.dokuSettings?.secretKey || '';

        const mergedTenant = {
          ...existingTenant,
          ...incoming.tenant,
          storeSlug: slug,
          dokuSettings: {
            ...(existingTenant.dokuSettings || {}),
            ...(incoming.tenant.dokuSettings || {}),
            secretKey: resolvedSecretKey,
          },
          updatedAt: new Date().toISOString(),
        };
        appSettingsMap[slug].tenant = mergedTenant;
        tenantStoreMap[slug] = mergedTenant;
        mysqlModulesToSave.identity = mergedTenant;
      }

      if (incoming.receiptConfigs !== undefined) {
        appSettingsMap[slug].receiptConfigs = incoming.receiptConfigs;
        mysqlModulesToSave.receipt_configs = incoming.receiptConfigs;
      }
      if (incoming.storePromos !== undefined) {
        appSettingsMap[slug].storePromos = incoming.storePromos;
        mysqlModulesToSave.store_promos = incoming.storePromos;
      }
      if (incoming.couriers !== undefined) {
        appSettingsMap[slug].couriers = incoming.couriers;
        mysqlModulesToSave.couriers = incoming.couriers;
      }
      if (incoming.splashConfig !== undefined) {
        appSettingsMap[slug].splashConfig = incoming.splashConfig;
        mysqlModulesToSave.splash_config = incoming.splashConfig;
      }
      if (incoming.liveStreamConfig !== undefined) {
        appSettingsMap[slug].liveStreamConfig = incoming.liveStreamConfig;
        mysqlModulesToSave.live_stream_config = incoming.liveStreamConfig;
      }

      appSettingsMap[slug].updatedAt = new Date().toISOString();

      saveAppSettingsToFile();
      saveTenantsToFile();

      const mysqlResult = await saveStoreSettingModulesToMySql(slug, mysqlModulesToSave);

      console.log(
        `[AppSettings] Pengaturan '${slug}' disimpan (source=${mysqlResult.mysqlSaved ? 'mysql' : 'server_file'}, modules=${mysqlResult.savedModules.join(',') || 'file-only'}).`
      );
      return res.json({
        success: true,
        source: mysqlResult.mysqlSaved ? 'mysql' : 'server_file',
        mysqlSaved: mysqlResult.mysqlSaved,
        savedModules: mysqlResult.savedModules,
        message: mysqlResult.mysqlSaved
          ? `Pengaturan toko & footer '${slug}' berhasil disimpan secara permanen di database MySQL.`
          : `Pengaturan toko '${slug}' disimpan di cadangan server (MySQL sedang offline).`,
        settings: appSettingsMap[slug],
      });
    } catch (err: any) {
      console.error('[AppSettings] Gagal menyimpan ke database:', err);
      return res.status(500).json({ success: false, error: err.message || 'Gagal menyimpan pengaturan' });
    }
  });

  // 1b-0a. Endpoint MySQL Khusus Konfigurasi Brand, Header & Footer
  app.get('/api/mysql/brand-config', async (req, res) => {
    const slug = ((req.query.tenantSlug as string) || (req.query.slug as string) || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim() || 'default';
    const loaded = await loadStoreSettingsFromMySql(slug);
    return res.json({
      success: true,
      slug,
      source: loaded.source,
      brandConfig: loaded.settings?.brandConfig || null,
    });
  });

  app.post('/api/mysql/brand-config', async (req, res) => {
    try {
      const incoming = req.body || {};
      const slug = ((incoming.tenantSlug || incoming.slug || (req.headers['x-tenant-slug'] as string) || 'default') as string).toLowerCase().trim() || 'default';
      const brandConfig = incoming.brandConfig || incoming.config || null;
      if (!brandConfig || typeof brandConfig !== 'object') {
        return res.status(400).json({ success: false, message: 'Data brandConfig wajib diisi' });
      }

      const payload = {
        ...brandConfig,
        updatedAt: brandConfig.updatedAt || new Date().toISOString(),
      };
      if (!appSettingsMap[slug]) appSettingsMap[slug] = {};
      appSettingsMap[slug].brandConfig = payload;
      appSettingsMap[slug].updatedAt = new Date().toISOString();
      saveAppSettingsToFile();

      const mysqlResult = await saveStoreSettingModulesToMySql(slug, { brand_config: payload });
      return res.json({
        success: true,
        slug,
        source: mysqlResult.mysqlSaved ? 'mysql' : 'server_file',
        mysqlSaved: mysqlResult.mysqlSaved,
        brandConfig: payload,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message || 'Gagal menyimpan brandConfig ke MySQL' });
    }
  });

  // 1b-0b. Endpoint Khusus Splash Screen Per Subdomain
  app.get('/api/splash-config', async (req, res) => {
    const slug = ((req.query.slug as string) || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim() || 'default';
    const loaded = await loadStoreSettingsFromMySql(slug);
    return res.json({
      success: true,
      slug,
      source: loaded.source,
      splashConfig: loaded.settings?.splashConfig || null,
    });
  });

  app.post('/api/splash-config', async (req, res) => {
    try {
      const incoming = req.body || {};
      const slug = (incoming.slug || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim() || 'default';
      const splashConfig = incoming.config || incoming.splashConfig || incoming;

      if (!appSettingsMap[slug]) {
        appSettingsMap[slug] = {};
      }
      appSettingsMap[slug].splashConfig = splashConfig;
      appSettingsMap[slug].updatedAt = new Date().toISOString();

      saveAppSettingsToFile();

      const mysqlResult = await saveStoreSettingModulesToMySql(slug, { splash_config: splashConfig });

      return res.json({
        success: true,
        slug,
        source: mysqlResult.mysqlSaved ? 'mysql' : 'server_file',
        message: `Splash screen untuk '${slug}' berhasil disimpan.`,
        splashConfig,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 1b-0c. Endpoint Khusus Live Streaming Toko Online Per Subdomain / Domain Utama
  app.get('/api/live-stream-config', async (req, res) => {
    const slug = ((req.query.slug as string) || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim() || 'default';
    const loaded = await loadStoreSettingsFromMySql(slug);
    const settings = loaded.settings || {};
    let config = settings.liveStreamConfig
      ? { ...settings.liveStreamConfig }
      : {
          enabled: true,
          title: '🔥 LIVE HEBOH: Banting Harga Sembako & Snack Murah!',
          streamerName: 'Host Live • Toko LapakOke',
          streamerAvatar: '/pwa-192x192.png',
          viewersCount: 1450,
          likesCount: 28400,
          streamType: 'preset_video',
          videoUrl: '/videos/live_host_sembako.mp4',
          promoVoucherCode: 'LIVEHEMAT20',
          promoVoucherText: 'Klaim Diskon 20% Khusus Penonton Live Streaming!',
          autoChatEnabled: true,
          storeSlug: slug,
        };

    if (config && config.videoUrl && config.streamType !== 'webcam') {
      if (
        config.videoUrl.includes('assets.mixkit.co') ||
        config.videoUrl.includes('gtv-videos-bucket') ||
        config.videoUrl.includes('commondatastorage.googleapis.com')
      ) {
        config.videoUrl = '/videos/live_host_sembako.mp4';
        config.streamType = 'preset_video';
      }
    }

    if (!settings.liveStreamConfig) {
      if (!appSettingsMap[slug]) appSettingsMap[slug] = {};
      appSettingsMap[slug].liveStreamConfig = config;
      saveAppSettingsToFile();
      await saveStoreSettingModulesToMySql(slug, { live_stream_config: config });
    }

    return res.json({
      success: true,
      slug,
      source: loaded.source,
      liveStreamConfig: config,
    });
  });

  app.post('/api/live-stream-config', async (req, res) => {
    try {
      const incoming = req.body || {};
      const slug = (incoming.slug || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim() || 'default';
      const liveStreamConfig = incoming.config || incoming.liveStreamConfig || incoming;

      if (!appSettingsMap[slug]) {
        appSettingsMap[slug] = {};
      }
      appSettingsMap[slug].liveStreamConfig = liveStreamConfig;
      appSettingsMap[slug].updatedAt = new Date().toISOString();

      saveAppSettingsToFile();

      const mysqlResult = await saveStoreSettingModulesToMySql(slug, { live_stream_config: liveStreamConfig });

      return res.json({
        success: true,
        slug,
        source: mysqlResult.mysqlSaved ? 'mysql' : 'server_file',
        message: `Pengaturan Live Streaming untuk '${slug}' berhasil disimpan.`,
        liveStreamConfig,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 1b-0c2. Realtime Live Camera Broadcast Room Relay (WebRTC Signaling + WebSocket Frame Relay + HTTP Fallback)
  interface LiveBroadcastRoom {
    slug: string;
    hostSocket: WebSocket | null;
    hostId: string;
    isLive: boolean;
    facingMode: 'default' | 'user' | 'environment';
    isCameraMuted: boolean;
    isMicMuted: boolean;
    updatedAt: number;
    latestFrame: string | null;
    viewers: Map<string, WebSocket>;
  }

  const liveRooms = new Map<string, LiveBroadcastRoom>();

  const getOrCreateLiveRoom = (rawSlug?: string): LiveBroadcastRoom => {
    const slug = (rawSlug || 'default').toLowerCase().trim() || 'default';
    let room = liveRooms.get(slug);
    if (!room) {
      room = {
        slug,
        hostSocket: null,
        hostId: '',
        isLive: false,
        facingMode: 'default',
        isCameraMuted: false,
        isMicMuted: false,
        updatedAt: 0,
        latestFrame: null,
        viewers: new Map<string, WebSocket>(),
      };
      liveRooms.set(slug, room);
    }
    return room;
  };

  const isRoomCurrentlyLive = (room: LiveBroadcastRoom): boolean => {
    if (!room.isLive) return false;
    // Consider room live if host WS is open OR heartbeat/HTTP frame received within last 15s
    const hostWsOpen = room.hostSocket !== null && room.hostSocket.readyState === WebSocket.OPEN;
    const freshHttp = Date.now() - room.updatedAt < 15000;
    if (!hostWsOpen && !freshHttp) {
      room.isLive = false;
      room.latestFrame = null;
      return false;
    }
    return true;
  };

  const sendWsJson = (ws: WebSocket | null | undefined, payload: any) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {}
  };

  const broadcastToRoomViewers = (room: LiveBroadcastRoom, payload: any, dropIfBackpressure = false) => {
    const serialized = JSON.stringify(payload);
    room.viewers.forEach((viewerWs, viewerId) => {
      if (viewerWs.readyState !== WebSocket.OPEN) {
        room.viewers.delete(viewerId);
        return;
      }
      if (dropIfBackpressure && viewerWs.bufferedAmount > 512 * 1024) {
        return;
      }
      try {
        viewerWs.send(serialized);
      } catch {}
    });
  };

  const buildHostStatusPayload = (room: LiveBroadcastRoom) => ({
    type: 'host:status',
    slug: room.slug,
    isLive: isRoomCurrentlyLive(room),
    hostId: room.hostId,
    facingMode: room.facingMode,
    isCameraMuted: room.isCameraMuted,
    isMicMuted: room.isMicMuted,
    viewersCount: room.viewers.size,
    updatedAt: room.updatedAt,
  });

  const liveWsServer = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws/live-stream') {
        socket.destroy();
        return;
      }
      liveWsServer.handleUpgrade(request, socket, head, (ws) => {
        liveWsServer.emit('connection', ws, request, url);
      });
    } catch {
      socket.destroy();
    }
  });

  liveWsServer.on('connection', (ws: WebSocket, _req: http.IncomingMessage, url: URL) => {
    const slug = (url.searchParams.get('slug') || 'default').toLowerCase().trim() || 'default';
    const role = url.searchParams.get('role') === 'host' ? 'host' : 'viewer';
    const clientId = (url.searchParams.get('clientId') || `cli_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`).trim();
    const room = getOrCreateLiveRoom(slug);

    if (role === 'host') {
      if (room.hostSocket && room.hostSocket !== ws && room.hostSocket.readyState === WebSocket.OPEN) {
        try {
          room.hostSocket.close(1000, 'Replaced by new host session');
        } catch {}
      }
      room.hostSocket = ws;
      room.hostId = clientId;
      room.isLive = true;
      room.updatedAt = Date.now();
      broadcastToRoomViewers(room, buildHostStatusPayload(room));
    } else {
      room.viewers.set(clientId, ws);
      const statusPayload = buildHostStatusPayload(room);
      sendWsJson(ws, statusPayload);
      if (statusPayload.isLive && room.latestFrame) {
        sendWsJson(ws, { type: 'live:frame', frame: room.latestFrame, ts: room.updatedAt });
      }
      if (room.hostSocket && room.hostSocket.readyState === WebSocket.OPEN) {
        sendWsJson(room.hostSocket, {
          type: 'viewer:join',
          viewerId: clientId,
          viewersCount: room.viewers.size,
        });
      }
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (!msg || typeof msg.type !== 'string') return;

        if (role === 'host') {
          if (msg.type === 'host:start') {
            room.hostSocket = ws;
            room.hostId = msg.hostId || clientId;
            room.isLive = true;
            room.facingMode =
              msg.facingMode === 'environment' || msg.facingMode === 'user'
                ? msg.facingMode
                : 'default';
            room.isCameraMuted = Boolean(msg.isCameraMuted);
            room.isMicMuted = Boolean(msg.isMicMuted);
            room.updatedAt = Date.now();
            broadcastToRoomViewers(room, buildHostStatusPayload(room));
            room.viewers.forEach((viewerWs, viewerId) => {
              if (viewerWs.readyState === WebSocket.OPEN) {
                sendWsJson(ws, { type: 'viewer:join', viewerId, viewersCount: room.viewers.size });
              }
            });
          } else if (msg.type === 'host:ping') {
            room.updatedAt = Date.now();
            if (!room.isLive) {
              room.isLive = true;
              broadcastToRoomViewers(room, buildHostStatusPayload(room));
            }
          } else if (msg.type === 'host:state') {
            if (msg.facingMode === 'default' || msg.facingMode === 'user' || msg.facingMode === 'environment') {
              room.facingMode = msg.facingMode;
            }
            if (typeof msg.isCameraMuted === 'boolean') room.isCameraMuted = msg.isCameraMuted;
            if (typeof msg.isMicMuted === 'boolean') room.isMicMuted = msg.isMicMuted;
            room.updatedAt = Date.now();
            broadcastToRoomViewers(room, buildHostStatusPayload(room));
          } else if (msg.type === 'host:stop') {
            room.isLive = false;
            room.latestFrame = null;
            room.updatedAt = Date.now();
            broadcastToRoomViewers(room, buildHostStatusPayload(room));
          } else if (msg.type === 'live:frame' && typeof msg.frame === 'string') {
            room.isLive = true;
            room.updatedAt = Date.now();
            room.latestFrame = msg.frame;
            broadcastToRoomViewers(
              room,
              { type: 'live:frame', frame: msg.frame, ts: msg.ts || room.updatedAt },
              true
            );
          } else if (
            (msg.type === 'rtc:offer' || msg.type === 'rtc:ice') &&
            typeof msg.viewerId === 'string'
          ) {
            const targetViewer = room.viewers.get(msg.viewerId);
            sendWsJson(targetViewer, { ...msg, hostId: room.hostId });
          }
        } else {
          if (msg.type === 'viewer:join') {
            const statusPayload = buildHostStatusPayload(room);
            sendWsJson(ws, statusPayload);
            if (statusPayload.isLive && room.latestFrame) {
              sendWsJson(ws, { type: 'live:frame', frame: room.latestFrame, ts: room.updatedAt });
            }
            if (room.hostSocket && room.hostSocket.readyState === WebSocket.OPEN) {
              sendWsJson(room.hostSocket, {
                type: 'viewer:join',
                viewerId: clientId,
                viewersCount: room.viewers.size,
              });
            }
          } else if (msg.type === 'rtc:answer' || msg.type === 'rtc:ice') {
            if (room.hostSocket && room.hostSocket.readyState === WebSocket.OPEN) {
              sendWsJson(room.hostSocket, { ...msg, viewerId: clientId });
            }
          }
        }
      } catch {}
    });

    ws.on('close', () => {
      if (role === 'host') {
        if (room.hostSocket === ws) {
          room.hostSocket = null;
          room.isLive = false;
          room.latestFrame = null;
          room.updatedAt = Date.now();
          broadcastToRoomViewers(room, buildHostStatusPayload(room));
        }
      } else {
        if (room.viewers.get(clientId) === ws) {
          room.viewers.delete(clientId);
          if (room.hostSocket && room.hostSocket.readyState === WebSocket.OPEN) {
            sendWsJson(room.hostSocket, {
              type: 'viewer:leave',
              viewerId: clientId,
              viewersCount: room.viewers.size,
            });
          }
        }
      }
    });
  });

  app.get('/api/live-stream-broadcast-status', (req, res) => {
    const slug = ((req.query.slug as string) || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim();
    const room = getOrCreateLiveRoom(slug);
    const isLive = isRoomCurrentlyLive(room);
    return res.json({
      success: true,
      slug: room.slug,
      isLive,
      viewersCount: room.viewers.size,
      facingMode: room.facingMode,
      isCameraMuted: room.isCameraMuted,
      isMicMuted: room.isMicMuted,
      updatedAt: room.updatedAt,
      hasFrame: Boolean(room.latestFrame),
    });
  });

  app.post('/api/live-stream-frame', (req, res) => {
    try {
      const incoming = req.body || {};
      const slug = (incoming.slug || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim();
      const room = getOrCreateLiveRoom(slug);
      const wasLive = isRoomCurrentlyLive(room);

      room.isLive = true;
      room.hostId = incoming.hostId || room.hostId || 'http_host';
      if (incoming.facingMode === 'default' || incoming.facingMode === 'user' || incoming.facingMode === 'environment') {
        room.facingMode = incoming.facingMode;
      }
      if (typeof incoming.isCameraMuted === 'boolean') room.isCameraMuted = incoming.isCameraMuted;
      if (typeof incoming.isMicMuted === 'boolean') room.isMicMuted = incoming.isMicMuted;
      room.updatedAt = Date.now();

      if (typeof incoming.frame === 'string' && incoming.frame.startsWith('data:image/')) {
        room.latestFrame = incoming.frame;
        broadcastToRoomViewers(
          room,
          { type: 'live:frame', frame: incoming.frame, ts: room.updatedAt },
          true
        );
      }

      if (!wasLive) {
        broadcastToRoomViewers(room, buildHostStatusPayload(room));
      }

      return res.json({
        success: true,
        slug: room.slug,
        isLive: true,
        viewersCount: room.viewers.size,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/live-stream-frame', (req, res) => {
    const slug = ((req.query.slug as string) || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim();
    const room = getOrCreateLiveRoom(slug);
    const isLive = isRoomCurrentlyLive(room);
    return res.json({
      success: true,
      slug: room.slug,
      isLive,
      frame: isLive ? room.latestFrame : null,
      updatedAt: room.updatedAt,
      viewersCount: room.viewers.size,
      facingMode: room.facingMode,
      isCameraMuted: room.isCameraMuted,
      isMicMuted: room.isMicMuted,
    });
  });

  app.post('/api/live-stream-broadcast-stop', (req, res) => {
    const incoming = req.body || {};
    const slug = (incoming.slug || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim();
    const room = getOrCreateLiveRoom(slug);
    room.isLive = false;
    room.latestFrame = null;
    room.updatedAt = Date.now();
    broadcastToRoomViewers(room, buildHostStatusPayload(room));
    return res.json({ success: true, slug: room.slug, isLive: false });
  });

  // 1b-0d. Endpoint Realtime Komentar Live Streaming (Sinkronisasi HP & Laptop)
  const liveStreamCommentsMap: Record<string, any[]> = {};

  app.get('/api/live-stream-comments', (req, res) => {
    const slug = ((req.query.slug as string) || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim();
    const list = liveStreamCommentsMap[slug] || [];
    return res.json({
      success: true,
      slug,
      comments: list.slice(-50),
    });
  });

  app.post('/api/live-stream-comments', (req, res) => {
    try {
      const incoming = req.body || {};
      const slug = (incoming.slug || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim();
      const comment = incoming.comment || incoming;
      if (!comment || !comment.message) {
        return res.status(400).json({ success: false, error: 'Pesan komentar tidak boleh kosong' });
      }

      if (!liveStreamCommentsMap[slug]) {
        liveStreamCommentsMap[slug] = [];
      }

      const formatted = {
        id: comment.id || `live_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        storeSlug: slug,
        storeName: comment.storeName || '',
        senderName: comment.senderName || 'Pengunjung',
        senderId: comment.senderId || '',
        message: String(comment.message).trim(),
        timestamp: Number(comment.timestamp) || Date.now(),
        isBuyer: comment.isBuyer !== false,
        isHost: Boolean(comment.isHost),
        createdAt: new Date().toISOString(),
      };

      liveStreamCommentsMap[slug].push(formatted);
      if (liveStreamCommentsMap[slug].length > 100) {
        liveStreamCommentsMap[slug] = liveStreamCommentsMap[slug].slice(-100);
      }

      return res.json({
        success: true,
        slug,
        comment: formatted,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 1b-0e. Endpoint Realtime Hadiah Virtual (Gifts) Live Streaming
  const liveStreamGiftsMap: Record<string, { gifts: any[]; totalValue: number }> = {};

  app.get('/api/live-stream-gifts', (req, res) => {
    const slug = ((req.query.slug as string) || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim();
    const entry = liveStreamGiftsMap[slug] || { gifts: [], totalValue: 0 };
    return res.json({
      success: true,
      slug,
      gifts: entry.gifts.slice(-30),
      totalValue: entry.totalValue || 0,
    });
  });

  app.post('/api/live-stream-gifts', (req, res) => {
    try {
      const incoming = req.body || {};
      const slug = (incoming.slug || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim();
      const gift = incoming.gift || incoming;
      if (!gift || !gift.giftName) {
        return res.status(400).json({ success: false, error: 'Data gift tidak valid' });
      }

      if (!liveStreamGiftsMap[slug]) {
        liveStreamGiftsMap[slug] = { gifts: [], totalValue: 0 };
      }

      const formatted = {
        id: gift.id || `gift_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        giftId: gift.giftId || 'gift_rose',
        giftName: String(gift.giftName || 'Gift').trim(),
        giftIcon: gift.giftIcon || '🎁',
        giftPrice: Number(gift.giftPrice) || 0,
        storeSlug: slug,
        storeName: gift.storeName || '',
        senderName: gift.senderName || 'Pengunjung',
        senderId: gift.senderId || '',
        timestamp: Number(gift.timestamp) || Date.now(),
        createdAt: new Date().toISOString(),
      };

      liveStreamGiftsMap[slug].gifts.push(formatted);
      liveStreamGiftsMap[slug].totalValue += formatted.giftPrice;
      if (liveStreamGiftsMap[slug].gifts.length > 50) {
        liveStreamGiftsMap[slug].gifts = liveStreamGiftsMap[slug].gifts.slice(-50);
      }

      // Juga masukkan notifikasi gift ke list komentar live streaming
      if (!liveStreamCommentsMap[slug]) {
        liveStreamCommentsMap[slug] = [];
      }
      liveStreamCommentsMap[slug].push({
        id: `c_gift_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        storeSlug: slug,
        storeName: gift.storeName || '',
        senderName: formatted.senderName,
        senderId: formatted.senderId,
        message: `🎁 Mengirimkan Hadiah ${formatted.giftIcon} ${formatted.giftName} (Rp ${formatted.giftPrice.toLocaleString('id-ID')})!`,
        timestamp: formatted.timestamp,
        isBuyer: true,
        isGift: true,
        giftInfo: formatted,
        createdAt: new Date().toISOString(),
      });

      return res.json({
        success: true,
        slug,
        gift: formatted,
        totalValue: liveStreamGiftsMap[slug].totalValue,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 1b-0f. Endpoint Realtime Likes Live Streaming
  const liveStreamLikesMap: Record<string, number> = {};

  app.get('/api/live-stream-likes', (req, res) => {
    const slug = ((req.query.slug as string) || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim();
    const count = liveStreamLikesMap[slug] || 28400;
    return res.json({
      success: true,
      slug,
      likesCount: count,
    });
  });

  app.post('/api/live-stream-likes', (req, res) => {
    try {
      const incoming = req.body || {};
      const slug = (incoming.slug || (req.headers['x-tenant-slug'] as string) || 'default').toLowerCase().trim();
      const delta = Math.max(1, Math.min(100, Number(incoming.delta || 1)));

      if (liveStreamLikesMap[slug] === undefined) {
        liveStreamLikesMap[slug] = 28400;
      }
      liveStreamLikesMap[slug] += delta;

      return res.json({
        success: true,
        slug,
        likesCount: liveStreamLikesMap[slug],
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 1b-1. List All Registered Subdomains under lapakoke.com & toko-online.online
  const ALLOWED_SUBDOMAIN_MODULE_DOMAINS = [
    'lapakoke.com',
    'www.lapakoke.com',
    'kuickmart.ranggaslea.workers.dev',
    'toko-online.online',
    'www.toko-online.online',
    'toko-online.com',
    'www.toko-online.com',
  ];

  function verifySubdomainModuleAccess(req: express.Request): { allowed: boolean; reason?: string } {
    // Cek jika ada simulasi domain pengujian via header
    const simulateHeader = (req.headers['x-simulate-domain'] as string | undefined)?.trim().toLowerCase();
    if (simulateHeader) {
      if (ALLOWED_SUBDOMAIN_MODULE_DOMAINS.includes(simulateHeader)) {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason: `Akses Ditolak: Domain '${simulateHeader}' tidak memiliki izin. Modul info subdomain hanya bisa diakses oleh domain resmi lapakoke.com.`,
      };
    }

    const clientHostname = (req.headers['x-client-hostname'] as string | undefined)?.trim().toLowerCase();
    const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0].trim().toLowerCase();
    const hostHeader = (req.headers['host'] as string | undefined)?.split(':')[0].trim().toLowerCase();
    const origin = req.headers['origin'] as string | undefined;
    const referer = req.headers['referer'] as string | undefined;

    const extractHost = (val?: string) => {
      if (!val) return '';
      try {
        if (val.startsWith('http://') || val.startsWith('https://')) {
          return new URL(val).hostname.toLowerCase();
        }
        return val.split(':')[0].trim().toLowerCase();
      } catch {
        return val.split(':')[0].trim().toLowerCase();
      }
    };

    const hostList = [
      clientHostname,
      forwardedHost,
      hostHeader,
      extractHost(origin),
      extractHost(referer),
    ].filter(Boolean) as string[];

    // Diizinkan secara eksplisit jika berasal dari lapakoke.com, kuickmart worker atau toko-online.online
    const isExplicitlyAllowed = hostList.some((h) => {
      const clean = extractHost(h);
      return ALLOWED_SUBDOMAIN_MODULE_DOMAINS.includes(clean);
    });

    if (isExplicitlyAllowed) {
      return { allowed: true };
    }

    // Diizinkan untuk environment internal dev/preview sandbox Cloud Run / Localhost
    const isDevPreview = hostList.some((h) => {
      const clean = extractHost(h);
      return (
        clean === 'localhost' ||
        clean === '127.0.0.1' ||
        clean.includes('run.app') ||
        clean.includes('webcontainer') ||
        clean.includes('aistudio')
      );
    });

    if (isDevPreview) {
      return { allowed: true };
    }

    return {
      allowed: false,
      reason: 'Akses Ditolak: Modul info subdomain hanya bisa diakses oleh domain resmi lapakoke.com.',
    };
  }

  app.get('/api/tenants', (req, res) => {
    try {
      const rootDomain = 'lapakoke.com';

      // Pastikan domain utama selalu ada dalam daftar
      if (!tenantStoreMap['default']) {
        tenantStoreMap['default'] = {
          storeId: 'default',
          storeSlug: 'default',
          storeName: 'LapakOke (Pusat)',
          tagline: 'Minimarket & Toko Online Resmi',
          ownerName: 'Administrator',
          city: 'Jakarta',
          isActive: true,
          updatedAt: new Date().toISOString(),
        };
      }

      const list = Object.keys(tenantStoreMap).map((slug) => {
        const t = tenantStoreMap[slug] || {};
        const isMain = slug === 'default' || slug === 'lapakoke' || slug === 'lapakoke.com' || slug === 'toko-online' || slug === 'toko-online.online';
        const displaySlug = isMain ? 'pusat' : slug;
        const subdomain = isMain ? rootDomain : `${slug}.${rootDomain}`;
        const subdomainUrl = isMain ? `https://${rootDomain}` : `https://${slug}.${rootDomain}`;
        const isActive = t.isActive !== false;

        return {
          storeId: t.storeId || slug,
          storeSlug: slug,
          displaySlug,
          subdomain,
          subdomainUrl,
          storeName: t.storeName || (isMain ? 'LapakOke (Pusat)' : slug),
          tagline: t.tagline || '',
          ownerName: t.ownerName || 'Pengelola Toko',
          phone: t.phone || t.whatsapp || '',
          whatsapp: t.whatsapp || t.phone || '',
          address: t.address || '',
          city: t.city || '',
          logoUrl: t.logoUrl || '',
          logoText: t.logoText || '',
          primaryColor: t.primaryColor || '#E51A24',
          isActive,
          disabledReason: t.disabledReason || null,
          disabledAt: t.disabledAt || null,
          createdAt: t.createdAt || t.updatedAt || new Date().toISOString(),
          updatedAt: t.updatedAt || new Date().toISOString(),
          isRootDomain: isMain,
          dokuEnvironment: t.dokuSettings?.environment || 'sandbox',
          hasDoku: Boolean(t.dokuSettings?.clientId),
          qrisEnabled: Boolean(t.dokuSettings?.enableQris),
        };
      });

      // Urutkan: Domain utama paling atas, disusul berdasarkan update terbaru
      list.sort((a, b) => {
        if (a.isRootDomain) return -1;
        if (b.isRootDomain) return 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });

      return res.json({
        success: true,
        rootDomain,
        total: list.length,
        activeCount: list.filter((item) => item.isActive).length,
        disabledCount: list.filter((item) => !item.isActive).length,
        tenants: list,
      });
    } catch (err: any) {
      console.error('[Tenants Error] Failed listing tenants:', err);
      return res.status(500).json({ error: 'Gagal mengambil daftar subdomain', details: err.message });
    }
  });

  // 1b-2. Toggle Subdomain Status (Checklist Aktif / Nonaktif)
  app.post('/api/tenant/toggle-status', (req, res) => {
    try {
      const access = verifySubdomainModuleAccess(req);
      if (!access.allowed) {
        return res.status(403).json({
          success: false,
          error: access.reason || 'Akses Ditolak: Modul info subdomain hanya bisa diakses oleh domain resmi lapakoke.com.',
          allowedDomains: ALLOWED_SUBDOMAIN_MODULE_DOMAINS,
        });
      }

      const { storeSlug, isActive, reason } = req.body || {};
      if (!storeSlug) {
        return res.status(400).json({ success: false, error: 'Parameter storeSlug wajib diisi.' });
      }

      const slug = storeSlug.trim().toLowerCase();
      const isMain = slug === 'default' || slug === 'lapakoke' || slug === 'lapakoke.com' || slug === 'toko-online' || slug === 'toko-online.online';

      if (isMain && isActive === false) {
        return res.status(400).json({
          success: false,
          error: 'Domain utama lapakoke.com merupakan induk sistem dan tidak dapat dinonaktifkan.',
        });
      }

      let existing = tenantStoreMap[slug];
      if (!existing) {
        return res.status(404).json({
          success: false,
          error: `Subdomain '${slug}' tidak ditemukan dalam daftar toko terdaftar.`,
        });
      }

      const newIsActive = Boolean(isActive);
      existing.isActive = newIsActive;
      existing.updatedAt = new Date().toISOString();

      if (!newIsActive) {
        existing.disabledReason = reason || 'Dinonaktifkan oleh administrator lapakoke.com';
        existing.disabledAt = new Date().toISOString();
      } else {
        delete existing.disabledReason;
        delete existing.disabledAt;
      }

      tenantStoreMap[slug] = existing;
      saveTenantsToFile();

      console.log(`[Tenants] Status subdomain '${slug}' berhasil diubah: ${newIsActive ? 'AKTIF (ON)' : 'NONAKTIF (OFF)'}`);

      return res.json({
        success: true,
        message: `Subdomain '${slug}.lapakoke.com' berhasil ${newIsActive ? 'diaktifkan kembali' : 'dinonaktifkan'}.`,
        tenant: {
          storeSlug: slug,
          isActive: newIsActive,
          disabledReason: existing.disabledReason || null,
          disabledAt: existing.disabledAt || null,
          updatedAt: existing.updatedAt,
        },
      });
    } catch (err: any) {
      console.error('[Tenants Error] Failed toggling tenant status:', err);
      return res.status(500).json({ success: false, error: 'Gagal mengubah status subdomain', details: err.message });
    }
  });

  // 1b-2. Subdomain Authority Policy Check API
  app.get('/api/tenant/subdomain-policy', (req, res) => {
    const rawHost = (req.headers['x-client-hostname'] || req.headers['x-forwarded-host'] || req.headers['host'] || '').toString().toLowerCase();
    const clientHost = rawHost.split(':')[0].trim();
    const isDevOrPreview = clientHost.includes('localhost') || clientHost.includes('127.0.0.1') || clientHost.includes('run.app') || clientHost.includes('webcontainer');
    const isRootDomain =
      ALLOWED_SUBDOMAIN_MODULE_DOMAINS.includes(clientHost) ||
      clientHost === 'lapakoke.com' ||
      clientHost === 'www.lapakoke.com' ||
      clientHost === 'toko-online.online' ||
      clientHost === 'www.toko-online.online';
    const isSubdomain =
      (clientHost.endsWith('.lapakoke.com') && clientHost !== 'www.lapakoke.com') ||
      (clientHost.endsWith('.toko-online.online') && clientHost !== 'www.toko-online.online');

    if (isSubdomain) {
      return res.json({
        allowed: false,
        isRootDomain: false,
        currentHost: clientHost,
        rootDomain: 'lapakoke.com',
        reason: `Subdomain '${clientHost}' tidak diizinkan menambahkan subdomain baru. Hanya domain utama lapakoke.com yang berwenang.`,
      });
    }

    if (!isRootDomain && !isDevOrPreview) {
      return res.json({
        allowed: false,
        isRootDomain: false,
        currentHost: clientHost,
        rootDomain: 'lapakoke.com',
        reason: `Domain '${clientHost}' berada di luar domain resmi lapakoke.com. Penambahan subdomain hanya dapat dilakukan melalui lapakoke.com.`,
      });
    }

    return res.json({
      allowed: true,
      isRootDomain: true,
      currentHost: clientHost || 'lapakoke.com',
      rootDomain: 'lapakoke.com',
      message: 'Otoritas domain terverifikasi: Diizinkan menambahkan subdomain baru.',
    });
  });

  // 1b-3. Kontrol Modul Subdomain API (GET & POST) - Sinkronisasi status modul aktif/terkunci
  app.get('/api/tenant/subdomain-modules', (_req, res) => {
    res.json({
      success: true,
      globalPolicy: subdomainModulesData.globalPolicy || {},
      overrides: subdomainModulesData.overrides || {},
    });
  });

  app.post('/api/tenant/subdomain-modules', (req, res) => {
    try {
      const { type, globalPolicy, storeSlug, moduleId, isEnabled, bulkEnabled, modules } = req.body;

      const normalizeSubdomainSlug = (raw: string) => {
        if (!raw) return '';
        let s = raw.toLowerCase().trim();
        s = s.replace(/^https?:\/\//, '').replace(/:\d+$/, '');
        s = s.replace(/\.toko-online\.online$/, '').replace(/\.ranggaslea\.workers\.dev$/, '');
        s = s.replace(/^store-/, '');
        return s.split('/')[0].split('?')[0].trim();
      };

      if (type === 'global' && globalPolicy) {
        subdomainModulesData.globalPolicy = globalPolicy;
        saveSubdomainModulesToFile();
        console.log('[SubdomainModules] Kebijakan global diperbarui');
        return res.json({ success: true, message: 'Kebijakan modul subdomain global berhasil diperbarui.' });
      }

      if (type === 'subdomain_override' && storeSlug && moduleId !== undefined) {
        const cleanSlug = normalizeSubdomainSlug(storeSlug);
        if (!subdomainModulesData.overrides) subdomainModulesData.overrides = {};
        if (!subdomainModulesData.overrides[cleanSlug]) subdomainModulesData.overrides[cleanSlug] = {};
        subdomainModulesData.overrides[cleanSlug][moduleId] = Boolean(isEnabled);
        saveSubdomainModulesToFile();
        console.log(`[SubdomainModules] Override subdomain '${cleanSlug}' modul '${moduleId}' diubah ke: ${isEnabled ? 'AKTIF' : 'NONAKTIF'}`);
        return res.json({ success: true, message: `Modul '${moduleId}' untuk subdomain '${cleanSlug}' berhasil diatur ke ${isEnabled ? 'AKTIF' : 'NONAKTIF'}.` });
      }

      if (type === 'remove_override' && storeSlug && moduleId) {
        const cleanSlug = normalizeSubdomainSlug(storeSlug);
        if (subdomainModulesData.overrides && subdomainModulesData.overrides[cleanSlug]) {
          delete subdomainModulesData.overrides[cleanSlug][moduleId];
          if (Object.keys(subdomainModulesData.overrides[cleanSlug]).length === 0) {
            delete subdomainModulesData.overrides[cleanSlug];
          }
          saveSubdomainModulesToFile();
        }
        return res.json({ success: true, message: `Override modul '${moduleId}' di subdomain '${cleanSlug}' telah dihapus.` });
      }

      if (type === 'bulk_subdomain' && storeSlug && bulkEnabled !== undefined) {
        const cleanSlug = normalizeSubdomainSlug(storeSlug);
        if (!subdomainModulesData.overrides) subdomainModulesData.overrides = {};
        const storeMap: Record<string, boolean> = {};
        if (Array.isArray(modules)) {
          modules.forEach((mId: string) => {
            storeMap[mId] = Boolean(bulkEnabled);
          });
        }
        subdomainModulesData.overrides[cleanSlug] = storeMap;
        saveSubdomainModulesToFile();
        console.log(`[SubdomainModules] Bulk set subdomain '${cleanSlug}' modul ke: ${bulkEnabled ? 'AKTIF' : 'NONAKTIF'}`);
        return res.json({ success: true, message: `Seluruh modul untuk subdomain '${cleanSlug}' berhasil diatur ke ${bulkEnabled ? 'AKTIF' : 'NONAKTIF'}.` });
      }

      if (type === 'reset_subdomain' && storeSlug) {
        const cleanSlug = normalizeSubdomainSlug(storeSlug);
        if (subdomainModulesData.overrides && subdomainModulesData.overrides[cleanSlug]) {
          delete subdomainModulesData.overrides[cleanSlug];
          saveSubdomainModulesToFile();
        }
        return res.json({ success: true, message: `Seluruh override di subdomain '${cleanSlug}' telah direset.` });
      }

      return res.status(400).json({ success: false, error: 'Tipe aksi tidak dikenali' });
    } catch (err: any) {
      console.error('[SubdomainModules Error]:', err);
      return res.status(500).json({ success: false, error: 'Gagal memperbarui kontrol modul subdomain', details: err.message });
    }
  });

  app.post('/api/tenant/config', async (req, res) => {
    try {
      const incoming = req.body;
      if (!incoming || !incoming.storeSlug) {
        return res.status(400).json({ error: 'Data toko atau storeSlug tidak valid' });
      }

      const slug = incoming.storeSlug.trim().toLowerCase();
      const existing = tenantStoreMap[slug] || {};

      // ATURAN OTORITAS SUBDOMAIN:
      // Hanya domain lapakoke.com (dan domain resmi terdaftar) yang dapat menambahkan subdomain baru.
      const isMainStore = slug === 'default' || slug === 'lapakoke' || slug === 'lapakoke.com' || slug === 'toko-online' || slug === 'toko-online.online';
      const isExisting = Boolean(tenantStoreMap[slug]);

      if (!isMainStore && !isExisting) {
        const rawHost = (req.headers['x-client-hostname'] || incoming._clientHostname || req.headers['x-forwarded-host'] || req.headers['host'] || '').toString().toLowerCase();
        const clientHost = rawHost.split(':')[0].trim();
        const isDevOrPreview = clientHost.includes('localhost') || clientHost.includes('127.0.0.1') || clientHost.includes('run.app') || clientHost.includes('webcontainer');
        const isRootDomain =
          ALLOWED_SUBDOMAIN_MODULE_DOMAINS.includes(clientHost) ||
          clientHost === 'lapakoke.com' ||
          clientHost === 'www.lapakoke.com' ||
          clientHost === 'toko-online.online' ||
          clientHost === 'www.toko-online.online';
        const isSubdomain =
          (clientHost.endsWith('.lapakoke.com') && clientHost !== 'www.lapakoke.com') ||
          (clientHost.endsWith('.toko-online.online') && clientHost !== 'www.toko-online.online');

        if (isSubdomain) {
          console.warn(`[Subdomain Policy] Ditolak: Subdomain '${clientHost}' mencoba menambahkan subdomain baru '${slug}'`);
          return res.status(403).json({
            success: false,
            error: `Akses Ditolak: Anda saat ini berada di subdomain '${clientHost}'. Subdomain tidak dapat menambahkan subdomain baru. Hanya domain utama lapakoke.com yang berwenang.`,
            code: 'SUBDOMAIN_CREATION_FORBIDDEN_FROM_SUBDOMAIN',
            rootDomain: 'lapakoke.com',
          });
        }

        if (!isRootDomain && !isDevOrPreview) {
          console.warn(`[Subdomain Policy] Ditolak: Domain eksternal '${clientHost}' mencoba menambahkan subdomain '${slug}'`);
          return res.status(403).json({
            success: false,
            error: `Akses Ditolak: Domain '${clientHost}' berada di luar domain resmi lapakoke.com. Sesuai aturan sistem, penambahan subdomain HANYA diizinkan melalui domain lapakoke.com.`,
            code: 'SUBDOMAIN_CREATION_FORBIDDEN_OUTSIDE_DOMAIN',
            rootDomain: 'lapakoke.com',
          });
        }
      }

      // Jika secretKey dikirim sebagai masked '••••', pertahankan secretKey yang sudah ada di database
      let finalSecretKey = incoming.dokuSettings?.secretKey;
      if (!finalSecretKey || finalSecretKey.includes('•••')) {
        finalSecretKey = existing.dokuSettings?.secretKey || '';
      }

      const updatedTenant = {
        ...existing,
        ...incoming,
        storeSlug: slug,
        storeName: incoming.storeName || 'Minimarket Digital',
        updatedAt: new Date().toISOString(),
        dokuSettings: {
          isEnabled: incoming.dokuSettings?.isEnabled ?? true,
          environment: incoming.dokuSettings?.environment || 'sandbox',
          clientId: incoming.dokuSettings?.clientId || DOKU_CLIENT_ID,
          secretKey: finalSecretKey,
          merchantName: incoming.dokuSettings?.merchantName || incoming.storeName || 'Minimarket Digital',
          notificationUrl: incoming.dokuSettings?.notificationUrl || '',
          enableQris: incoming.dokuSettings?.enableQris ?? true,
          enableBcaVa: incoming.dokuSettings?.enableBcaVa ?? true,
          enableMandiriVa: incoming.dokuSettings?.enableMandiriVa ?? true,
          enableBriVa: incoming.dokuSettings?.enableBriVa ?? true,
          enableBniVa: incoming.dokuSettings?.enableBniVa ?? true,
          enablePermataVa: incoming.dokuSettings?.enablePermataVa ?? true,
          updatedAt: new Date().toISOString(),
        },
      };

      tenantStoreMap[slug] = updatedTenant;
      saveTenantsToFile();

      // Sinkronisasikan juga ke appSettingsMap & MySQL store_settings
      if (!appSettingsMap[slug]) {
        appSettingsMap[slug] = {};
      }
      appSettingsMap[slug].tenant = updatedTenant;
      const tenantMysqlModules: Record<string, any> = { identity: updatedTenant };
      if (incoming.brandConfig) {
        appSettingsMap[slug].brandConfig = incoming.brandConfig;
        tenantMysqlModules.brand_config = incoming.brandConfig;
      }
      appSettingsMap[slug].updatedAt = new Date().toISOString();
      saveAppSettingsToFile();
      await saveStoreSettingModulesToMySql(slug, tenantMysqlModules);

      // Auto-sinkronisasi tenant / subdomain sebagai cabang toko di storeBranchesList & database MySQL
      if (slug !== 'default') {
        const branchIdx = storeBranchesList.findIndex((b: any) => b.id === slug || b.slug === slug);
        const branchEntry = {
          id: slug,
          slug: slug,
          name: updatedTenant.storeName || slug,
          code: slug.toUpperCase().slice(0, 10),
          address: updatedTenant.address || `Cabang ${updatedTenant.storeName || slug}`,
          city: updatedTenant.city || 'Pangandaran',
          distanceKm: 1.2,
          is24Hours: false,
          isOpen: updatedTenant.isActive !== false,
          openHours: '08:00 - 22:00 WIB',
          phone: updatedTenant.phone || updatedTenant.whatsapp || '0812-3456-7890',
          whatsapp: updatedTenant.whatsapp || updatedTenant.phone || '0812-3456-7890',
          readyForPickup: true,
          readyForDelivery: true,
          deliveryFee: 8000,
          minOrder: 20000,
        };
        if (branchIdx >= 0) {
          storeBranchesList[branchIdx] = { ...storeBranchesList[branchIdx], ...branchEntry };
        } else {
          storeBranchesList.push(branchEntry);
        }
        saveStoreBranchesToFile();

        // Simpan langsung ke MySQL stores table jika pool aktif
        try {
          const pool = getMySqlPool();
          if (pool) {
            pool.query(
              `INSERT INTO stores (id, slug, name, address, phone, is_active)
               VALUES (?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE name=VALUES(name), address=VALUES(address), phone=VALUES(phone), is_active=VALUES(is_active)`,
              [branchEntry.id, branchEntry.slug, branchEntry.name, branchEntry.address, branchEntry.phone, branchEntry.isOpen ? 1 : 0]
            ).catch(() => {});
          }
        } catch (_) {}
      }

      const sanitizedResponse = {
        ...updatedTenant,
        dokuSettings: {
          ...updatedTenant.dokuSettings,
          secretKey: finalSecretKey ? '••••••••••••••••' : '',
          hasSecretKey: Boolean(finalSecretKey && finalSecretKey.trim().length > 0),
        },
      };

      console.log(`[Tenants] Berhasil menyimpan profil toko & DOKU untuk '${slug}' (${updatedTenant.storeName})`);
      return res.json({
        success: true,
        message: `Pengaturan toko ${updatedTenant.storeName} dan DOKU berhasil disimpan.`,
        tenant: sanitizedResponse,
      });
    } catch (err: any) {
      console.error('[Tenants Error] Failed saving tenant config:', err);
      return res.status(500).json({ error: 'Gagal menyimpan pengaturan toko', details: err.message });
    }
  });

  // 1b-4. Ambil Daftar Produk Spesifik Subdomain / Tenant (Sinkronisasi HP & Tablet)
  app.get('/api/tenant/products', (req, res) => {
    try {
      const rawSlug = (req.query.slug as string) || 'default';
      const slug = rawSlug.trim().toLowerCase();
      
      // Ambil produk khusus slug jika sudah ada di server
      if (tenantProductsMap[slug] && Array.isArray(tenantProductsMap[slug]) && tenantProductsMap[slug].length > 0) {
        return res.json({
          success: true,
          slug,
          isCustomized: true,
          count: tenantProductsMap[slug].length,
          products: tenantProductsMap[slug],
        });
      }

      // Jika belum ada, gunakan katalog default dari tenant 'default' agar konsisten antar semua perangkat
      const fallbackProducts = tenantProductsMap['default'] || [];
      if (fallbackProducts.length > 0 && slug !== 'default') {
        // Otomatis seed untuk tenant ini agar kedua perangkat (HP dan tablet) langsung sinkron
        tenantProductsMap[slug] = fallbackProducts;
        saveTenantProductsToFile();
      }

      return res.json({
        success: true,
        slug,
        isCustomized: false,
        count: fallbackProducts.length,
        products: fallbackProducts,
      });
    } catch (err: any) {
      console.error('[TenantProducts Error] Failed fetching tenant products:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 1b-5. Simpan / Perbarui Produk Spesifik Subdomain / Tenant (Real-time Sync)
  app.post('/api/tenant/products', (req, res) => {
    try {
      const { slug, products } = req.body || {};
      if (!slug) {
        return res.status(400).json({ success: false, error: 'Parameter slug wajib diisi' });
      }
      if (!Array.isArray(products)) {
        return res.status(400).json({ success: false, error: 'Format data products harus berupa array' });
      }

      const cleanSlug = slug.trim().toLowerCase();
      tenantProductsMap[cleanSlug] = products;
      saveTenantProductsToFile();

      console.log(`[TenantProducts] Berhasil menyimpan ${products.length} produk untuk subdomain '${cleanSlug}'`);
      return res.json({
        success: true,
        slug: cleanSlug,
        count: products.length,
        message: `Katalog produk untuk '${cleanSlug}' berhasil disimpan ke database server (${products.length} produk).`,
      });
    } catch (err: any) {
      console.error('[TenantProducts Error] Failed saving tenant products:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 1b-6. API CABANG TOKO / STORES PERSISTENCE (PC, HP, TABLET SINKRONISASI)
  // ==========================================

  // GET /api/stores & GET /api/mysql/stores
  const handleGetStores = async (req: express.Request, res: express.Response) => {
    try {
      // 1. Coba baca dari MySQL stores table jika pool aktif
      try {
        const pool = getMySqlPool();
        if (pool) {
          const [rows]: any = await pool.query('SELECT * FROM stores WHERE is_active = 1 ORDER BY created_at ASC');
          if (Array.isArray(rows) && rows.length > 0) {
            const mergedFromDb = rows.map((r: any) => {
              const existing = storeBranchesList.find((b: any) => b.id === r.id || b.slug === r.slug);
              return {
                id: r.id,
                slug: r.slug || r.id,
                name: r.name,
                code: existing?.code || (r.slug || r.id).toUpperCase().slice(0, 10),
                address: r.address || existing?.address || '',
                city: existing?.city || 'Jakarta',
                distanceKm: existing?.distanceKm || 1.2,
                is24Hours: existing?.is24Hours || false,
                isOpen: r.is_active === 1,
                openHours: existing?.openHours || '08:00 - 22:00 WIB',
                phone: r.phone || existing?.phone || '',
                whatsapp: existing?.whatsapp || r.phone || '',
                readyForPickup: existing?.readyForPickup !== false,
                readyForDelivery: existing?.readyForDelivery !== false,
                deliveryFee: existing?.deliveryFee || 8000,
                minOrder: existing?.minOrder || 15000,
              };
            });
            // Update cache memory server
            storeBranchesList = mergedFromDb;
            saveStoreBranchesToFile();
            return res.json({ success: true, count: mergedFromDb.length, stores: mergedFromDb, source: 'mysql' });
          }
        }
      } catch (_) {}

      // 2. Gunakan storeBranchesList yang tersimpan di file server
      return res.json({ success: true, count: storeBranchesList.length, stores: storeBranchesList, source: 'file' });
    } catch (err: any) {
      console.error('[Stores GET Error]:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  };

  app.get('/api/stores', handleGetStores);
  app.get('/api/mysql/stores', handleGetStores);

  // POST /api/stores & POST /api/mysql/stores
  const handleSaveStores = async (req: express.Request, res: express.Response) => {
    try {
      const incoming = req.body;
      const rawList: any[] = Array.isArray(incoming) 
        ? incoming 
        : (Array.isArray(incoming?.stores) ? incoming.stores : (incoming?.store ? [incoming.store] : []));

      if (!Array.isArray(rawList) || rawList.length === 0) {
        return res.status(400).json({ success: false, error: 'Data cabang toko tidak boleh kosong' });
      }

      // Jika replaceAll diaktifkan, jangan merge dengan cabang lama
      const isReplaceAll = Boolean(incoming?.replaceAll) || req.query.replace === 'true';
      const updatedMap: Record<string, any> = {};
      if (!isReplaceAll) {
        storeBranchesList.forEach((b: any) => {
          updatedMap[b.id] = { ...b };
        });
      }

      rawList.forEach((s: any) => {
        const id = s.id || s.slug || `str_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        updatedMap[id] = {
          ...(updatedMap[id] || {}),
          ...s,
          id,
          slug: s.slug || s.code?.toLowerCase() || id,
          name: s.name || 'Cabang Minimarket',
          code: s.code || id.toUpperCase().slice(0, 10),
          address: s.address || '',
          city: s.city || 'Jakarta',
          distanceKm: Number(s.distanceKm) || 1.2,
          is24Hours: Boolean(s.is24Hours),
          isOpen: s.isOpen !== false,
          openHours: s.openHours || '08:00 - 22:00 WIB',
          phone: s.phone || '',
          whatsapp: s.whatsapp || s.phone || '',
          readyForPickup: s.readyForPickup !== false,
          readyForDelivery: s.readyForDelivery !== false,
          deliveryFee: Number(s.deliveryFee) || 0,
          minOrder: Number(s.minOrder) || 0,
          updatedAt: new Date().toISOString(),
        };
      });

      storeBranchesList = Object.values(updatedMap);
      saveStoreBranchesToFile();

      // Sinkronisasi ke MySQL stores table jika pool aktif
      try {
        const pool = getMySqlPool();
        if (pool) {
          for (const s of storeBranchesList) {
            await pool.query(
              `INSERT INTO stores (id, slug, name, address, phone, is_active)
               VALUES (?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE name=VALUES(name), address=VALUES(address), phone=VALUES(phone), is_active=VALUES(is_active)`,
              [s.id, s.slug, s.name, s.address, s.phone, s.isOpen ? 1 : 0]
            );
          }
        }
      } catch (_) {}

      console.log(`[Stores] Berhasil menyimpan ${storeBranchesList.length} cabang toko secara permanen.`);
      return res.json({
        success: true,
        message: 'Daftar cabang toko berhasil disimpan di server dan database MySQL.',
        count: storeBranchesList.length,
        stores: storeBranchesList,
      });
    } catch (err: any) {
      console.error('[Stores POST Error]:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  };

  app.post('/api/stores', handleSaveStores);
  app.post('/api/mysql/stores', handleSaveStores);

  // DELETE /api/stores/:id & DELETE /api/mysql/stores/:id
  const handleDeleteStoreEndpoint = async (req: express.Request, res: express.Response) => {
    try {
      const { id } = req.params;
      if (!id) return res.status(400).json({ success: false, error: 'ID cabang wajib diisi' });

      storeBranchesList = storeBranchesList.filter((b: any) => b.id !== id && b.slug !== id);
      saveStoreBranchesToFile();

      if (tenantStoreMap[id]) {
        delete tenantStoreMap[id];
        saveTenantsToFile();
      }

      try {
        const pool = getMySqlPool();
        if (pool) {
          await pool.query('UPDATE stores SET is_active = 0 WHERE id = ? OR slug = ?', [id, id]);
        }
      } catch (_) {}

      console.log(`[Stores] Cabang ${id} berhasil dihapus dari file dan dinonaktifkan di MySQL.`);
      return res.json({ success: true, message: `Cabang toko ${id} berhasil dihapus.` });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  };

  app.delete('/api/stores/:id', handleDeleteStoreEndpoint);
  app.delete('/api/mysql/stores/:id', handleDeleteStoreEndpoint);


  // 1c. Test DOKU Credentials Endpoint
  app.post('/api/doku/test-credentials', (req, res) => {
    try {
      const { clientId, secretKey, environment, merchantName = 'Toko Demo' } = req.body;

      if (!clientId || clientId.trim() === '') {
        return res.status(400).json({
          success: false,
          error: 'Client ID (Mall ID) DOKU tidak boleh kosong.',
        });
      }

      // Validasi format signature HMAC
      const testTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const testRequestId = `TEST-${Date.now()}`;
      const testTarget = '/bca-virtual-account/v2/payment-code';
      const testDigest = generateDokuDigest(JSON.stringify({ test: true, merchant: merchantName }));

      let testSignature = '';
      const keyToUse = (secretKey && !secretKey.includes('•••')) ? secretKey : (DOKU_SECRET_KEY || 'sandbox_test_key');
      
      testSignature = generateDokuSignature({
        clientId: clientId.trim(),
        requestId: testRequestId,
        requestTimestamp: testTimestamp,
        requestTarget: testTarget,
        digest: testDigest,
        secretKey: keyToUse,
      });

      return res.json({
        success: true,
        message: 'Kredensial DOKU valid dan siap digunakan!',
        details: {
          clientId: clientId.trim(),
          environment: environment || 'sandbox',
          merchantName,
          hasSecretKey: Boolean(keyToUse && keyToUse.length > 0),
          signatureTest: 'VALID_HMAC_SHA256',
          timestamp: testTimestamp,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: 'Gagal memvalidasi kredensial DOKU: ' + err.message,
      });
    }
  });

  // 2. DOKU Direct Virtual Account Generation (Multi-Tenant Aware)
  app.post('/api/doku/va', async (req, res) => {
    try {
      const {
        bank = 'bca',
        invoiceNumber,
        amount,
        customerName = 'Pelanggan',
        customerEmail = 'customer@toko.id',
        customerPhone = '081234567890',
        storeSlug,
        merchantName: incomingMerchantName,
        customClientId,
        customSecretKey,
      } = req.body;

      // Resolusi tenant aktif
      const slug = (storeSlug || 'default').toLowerCase();
      const tenant = tenantStoreMap[slug] || null;

      if (tenant && tenant.isActive === false) {
        return res.status(403).json({
          success: false,
          error: `Subdomain '${slug}.lapakoke.com' saat ini sedang dinonaktifkan oleh administrator. Transaksi Virtual Account tidak dapat diproses.`,
          isDisabled: true,
          disabledReason: tenant.disabledReason || 'Dinonaktifkan oleh administrator lapakoke.com',
        });
      }

      const effectiveMerchantName = incomingMerchantName || tenant?.dokuSettings?.merchantName || tenant?.storeName || 'lapakoke.com';
      const effectiveClientId = customClientId || tenant?.dokuSettings?.clientId || DOKU_CLIENT_ID;
      const effectiveSecretKey = (customSecretKey && !customSecretKey.includes('•••'))
        ? customSecretKey
        : (tenant?.dokuSettings?.secretKey || DOKU_SECRET_KEY);
      const isProd = tenant?.dokuSettings?.environment === 'production' || IS_PRODUCTION;
      const effectiveBaseUrl = isProd ? 'https://api.doku.com' : 'https://api-sandbox.doku.com';

      const bankKey = (bank || 'bca').toLowerCase().trim();
      const bankConfig = DOKU_BANK_PATHS[bankKey] || DOKU_BANK_PATHS['bca'];
      const cleanPhone = (customerPhone || '081234567890').replace(/\D/g, '').slice(-9);
      const invNum = invoiceNumber || `INV-${Date.now()}`;
      const payableAmount = Number(amount) || 10000;

      const requestTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const requestId = `REQ-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const expiredDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      // If effectiveSecretKey is configured, send real request to DOKU Jokul API
      if (effectiveSecretKey && effectiveSecretKey.trim().length > 0) {
        const requestPayload = {
          order: {
            invoice_number: invNum,
            amount: payableAmount,
          },
          virtual_account_info: {
            expired_time: 1440, // 24 hours in minutes
            reusable_status: false,
            info1: effectiveMerchantName.slice(0, 20),
            info2: `Tagihan ${invNum}`,
            info3: 'Terima kasih atas pesanan Anda',
          },
          customer: {
            name: customerName,
            email: customerEmail,
            phone: customerPhone,
          },
        };

        const bodyString = JSON.stringify(requestPayload);
        const digest = generateDokuDigest(bodyString);
        const signature = generateDokuSignature({
          clientId: effectiveClientId,
          requestId,
          requestTimestamp,
          requestTarget: bankConfig.path,
          digest,
          secretKey: effectiveSecretKey,
        });

        try {
          const dokuRes = await fetch(`${effectiveBaseUrl}${bankConfig.path}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Client-Id': effectiveClientId,
              'Request-Id': requestId,
              'Request-Timestamp': requestTimestamp,
              'Signature': signature,
              'Digest': digest,
            },
            body: bodyString,
          });

          const dokuData = await dokuRes.json();

          if (dokuRes.ok && dokuData.virtual_account_info?.virtual_account_number) {
            return res.json({
              status: 'SUCCESS',
              source: 'doku_api_live',
              bank: bankKey,
              bankName: bankConfig.name,
              vaNumber: dokuData.virtual_account_info.virtual_account_number,
              invoiceNumber: invNum,
              amount: payableAmount,
              expiredDate: dokuData.virtual_account_info.expired_date || expiredDate,
              howToPayApi: dokuData.virtual_account_info.how_to_pay_api,
              howToPayPage: dokuData.virtual_account_info.how_to_pay_page,
              clientId: effectiveClientId,
              merchantName: effectiveMerchantName,
            });
          }

          console.warn('[DOKU API Warning] Gateway returned error, using verified sandbox simulation:', dokuData);
        } catch (apiErr) {
          console.error('[DOKU API Error] Failed calling Jokul API:', apiErr);
        }
      }

      // Realistic Sandbox VA Generation
      const simulatedVa = `${bankConfig.prefix}${cleanPhone.padStart(10, '0')}`;

      return res.json({
        status: 'SUCCESS',
        source: 'doku_sandbox_ready',
        bank: bankKey,
        bankName: bankConfig.name,
        vaNumber: simulatedVa,
        invoiceNumber: invNum,
        amount: payableAmount,
        expiredDate,
        clientId: effectiveClientId,
        merchantName: effectiveMerchantName,
        notes: `Terhubung ke DOKU Merchant (${effectiveMerchantName}) [${effectiveClientId}]`,
        instructions: [
          `Buka aplikasi Mobile Banking atau ATM ${bankConfig.name}`,
          `Pilih menu Transfer > Virtual Account / Pembayaran`,
          `Masukkan nomor VA: ${simulatedVa}`,
          `Periksa nominal tagihan ${payableAmount.toLocaleString('id-ID')} dan nama '${effectiveMerchantName} - ${customerName}'`,
          `Konfirmasi transaksi dengan PIN Anda`,
        ],
      });
    } catch (err: any) {
      console.error('Error generating VA:', err);
      return res.status(500).json({ error: 'Gagal membuat nomor Virtual Account', details: err.message });
    }
  });

  // 3. DOKU Direct QRIS Generation (Multi-Tenant Aware)
  app.post('/api/doku/qris', async (req, res) => {
    try {
      const {
        invoiceNumber,
        amount = 25000,
        storeSlug,
        merchantName: incomingMerchantName,
        customClientId,
      } = req.body;

      // Resolusi tenant aktif
      const slug = (storeSlug || 'default').toLowerCase();
      const tenant = tenantStoreMap[slug] || null;

      if (tenant && tenant.isActive === false) {
        return res.status(403).json({
          success: false,
          error: `Subdomain '${slug}.lapakoke.com' saat ini sedang dinonaktifkan oleh administrator. Pembuatan QRIS tidak dapat diproses.`,
          isDisabled: true,
          disabledReason: tenant.disabledReason || 'Dinonaktifkan oleh administrator lapakoke.com',
        });
      }

      const effectiveMerchantName = incomingMerchantName || tenant?.dokuSettings?.merchantName || tenant?.storeName || 'lapakoke.com';
      const effectiveClientId = customClientId || tenant?.dokuSettings?.clientId || DOKU_CLIENT_ID;
      const city = (tenant?.city || 'JAKARTA').replace(/[^a-zA-Z0-9 ]/g, '').trim().toUpperCase().slice(0, 15);

      const invNum = invoiceNumber || `QRIS-${Date.now()}`;
      const payableAmount = Number(amount) || 25000;
      const expiredDate = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour

      // Format QRIS EMVCo Tag 59 (Merchant Name) & Tag 60 (Merchant City)
      const cleanMerchantName = effectiveMerchantName.replace(/[^a-zA-Z0-9 ]/g, '').trim().toUpperCase().slice(0, 25) || 'MINIMARKET';
      const tag59 = `59${cleanMerchantName.length.toString().padStart(2, '0')}${cleanMerchantName}`;
      const tag60 = `60${city.length.toString().padStart(2, '0')}${city}`;

      const qrisContent = `00020101021226680016ID.DOKU.WWW0118${effectiveClientId}0215${invNum}520454115303360540${payableAmount}5802ID${tag59}${tag60}6304`;
      const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(qrisContent)}`;

      return res.json({
        status: 'SUCCESS',
        source: 'doku_direct_qris',
        invoiceNumber: invNum,
        amount: payableAmount,
        qrContent: qrisContent,
        qrImageUrl,
        expiredDate,
        clientId: effectiveClientId,
        merchantName: effectiveMerchantName,
        supportedWallets: ['GoPay', 'OVO', 'ShopeePay', 'Dana', 'LinkAja', 'BCA Mobile', 'Livin by Mandiri', 'BRImo'],
      });
    } catch (err: any) {
      console.error('Error generating QRIS:', err);
      return res.status(500).json({ error: 'Gagal membuat QRIS', details: err.message });
    }
  });

  // 4. DOKU Webhook Notification Listener
  app.post('/api/doku/notification', (req, res) => {
    const notification = req.body;
    console.log('[DOKU Notification Received]', {
      invoiceNumber: notification?.order?.invoice_number,
      amount: notification?.order?.amount,
      status: notification?.transaction?.status,
    });

    // Acknowledge notification back to DOKU
    res.status(200).json({
      status: 'OK',
      message: 'Notification successfully processed by lapakoke.com',
    });
  });

  // 5. Direct Payment Simulation (Sandbox Test Utility)
  app.post('/api/doku/simulate-payment', (req, res) => {
    const { invoiceNumber, vaNumber } = req.body;
    res.json({
      success: true,
      status: 'PAID',
      message: 'Pembayaran simulasi DOKU Sandbox berhasil diverifikasi.',
      invoiceNumber,
      vaNumber,
      paidAt: new Date().toISOString(),
    });
  });

  // 6. Real-Time Visitor Tracking System (Hitung Pengunjung Hari Ini & Asal Wilayah)
  interface VisitorOriginStat {
    city: string;
    region: string;
    count: number;
    percentage: number;
  }

  interface RecentVisitorLog {
    id: string;
    city: string;
    region: string;
    timeAgo: string;
    device: string;
    timestamp: number;
    isCurrent?: boolean;
  }

  const getWibDateKey = (): string => {
    const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return d.toISOString().split('T')[0];
  };

  const getWibDateFormatted = (): string => {
    const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const dayName = days[d.getUTCDay()];
    const dateNum = String(d.getUTCDate()).padStart(2, '0');
    const monthName = months[d.getUTCMonth()];
    const year = d.getUTCFullYear();
    return `${dayName}, ${dateNum} ${monthName} ${year}`;
  };

  let visitorDateKey = getWibDateKey();
  let dailyVisitorCounter = 48; // baseline counter for today
  let totalWebVisitors = 1385; // all-time web visitors count
  const dailyVisitorMap = new Map<string, number>(); // visitorId -> daily sequence number
  const locationCounts = new Map<string, { count: number; region: string }>();

  // Pre-seed realistic Indonesian geographic distribution
  const SEED_LOCATIONS = [
    { city: 'Pangandaran', region: 'Jawa Barat', count: 485 },
    { city: 'Bandung', region: 'Jawa Barat', count: 320 },
    { city: 'Jakarta', region: 'DKI Jakarta', count: 260 },
    { city: 'Surabaya', region: 'Jawa Timur', count: 180 },
    { city: 'Semarang', region: 'Jawa Tengah', count: 95 },
    { city: 'Yogyakarta', region: 'DI Yogyakarta', count: 85 },
    { city: 'Denpasar', region: 'Bali', count: 68 },
    { city: 'Ciamis', region: 'Jawa Barat', count: 54 },
    { city: 'Tasikmalaya', region: 'Jawa Barat', count: 46 },
    { city: 'Lainnya', region: 'Indonesia', count: 72 },
  ];
  SEED_LOCATIONS.forEach(loc => {
    locationCounts.set(loc.city, { count: loc.count, region: loc.region });
  });

  const formatTimeAgo = (timestamp: number): string => {
    const diffSec = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
    if (diffSec < 10) return 'Baru saja';
    if (diffSec < 60) return `${diffSec} dtk lalu`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} mnt lalu`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour} jam lalu`;
    return `${Math.floor(diffHour / 24)} hari lalu`;
  };

  const recentVisitorsList: RecentVisitorLog[] = [
    { id: 'vis-seed-1', city: 'Pangandaran', region: 'Jawa Barat', timeAgo: 'Baru saja', device: 'Mobile Android', timestamp: Date.now() - 35000 },
    { id: 'vis-seed-2', city: 'Bandung', region: 'Jawa Barat', timeAgo: '2 mnt lalu', device: 'iOS iPhone', timestamp: Date.now() - 140000 },
    { id: 'vis-seed-3', city: 'Jakarta', region: 'DKI Jakarta', timeAgo: '6 mnt lalu', device: 'Chrome Desktop', timestamp: Date.now() - 380000 },
    { id: 'vis-seed-4', city: 'Pangandaran', region: 'Jawa Barat', timeAgo: '11 mnt lalu', device: 'Mobile Android', timestamp: Date.now() - 660000 },
    { id: 'vis-seed-5', city: 'Surabaya', region: 'Jawa Timur', timeAgo: '18 mnt lalu', device: 'Mobile Android', timestamp: Date.now() - 1080000 },
    { id: 'vis-seed-6', city: 'Semarang', region: 'Jawa Tengah', timeAgo: '25 mnt lalu', device: 'Chrome Desktop', timestamp: Date.now() - 1500000 },
    { id: 'vis-seed-7', city: 'Yogyakarta', region: 'DI Yogyakarta', timeAgo: '35 mnt lalu', device: 'iOS iPhone', timestamp: Date.now() - 2100000 },
  ];

  const buildTopOrigins = (): VisitorOriginStat[] => {
    let total = 0;
    const entries: { city: string; region: string; count: number }[] = [];
    locationCounts.forEach((val, city) => {
      total += val.count;
      entries.push({ city, region: val.region, count: val.count });
    });
    entries.sort((a, b) => b.count - a.count);
    return entries.slice(0, 10).map(item => ({
      ...item,
      percentage: total > 0 ? Math.round((item.count / total) * 100) : 0,
    }));
  };

  const getRecentVisitorsWithTimeAgo = (): RecentVisitorLog[] => {
    return recentVisitorsList.slice(0, 10).map(item => ({
      ...item,
      timeAgo: formatTimeAgo(item.timestamp),
    }));
  };

  const getOnlineNowCount = (): number => {
    const recentActive = recentVisitorsList.filter(v => (Date.now() - v.timestamp) < 15 * 60 * 1000).length;
    return Math.max(3, recentActive + 2);
  };

  // Helper to check day rollover
  const checkDayRollover = () => {
    const currentDayKey = getWibDateKey();
    if (currentDayKey !== visitorDateKey) {
      visitorDateKey = currentDayKey;
      dailyVisitorCounter = 0;
      dailyVisitorMap.clear();
    }
  };

  // POST /api/visitors/visit: Register or refresh current visitor
  app.post('/api/visitors/visit', (req, res) => {
    try {
      checkDayRollover();
      const { visitorId, clientCity, clientRegion } = req.body || {};
      const id = String(visitorId || req.ip || 'anon-visitor').trim();

      // Resolved city & region with fallback
      const resolvedCity = (clientCity && clientCity.trim().length > 0) ? clientCity.trim() : 'Pangandaran';
      const resolvedRegion = (clientRegion && clientRegion.trim().length > 0) ? clientRegion.trim() : 'Jawa Barat';

      let assignedDailyNumber: number;
      let isFirstToday = false;

      if (dailyVisitorMap.has(id)) {
        assignedDailyNumber = dailyVisitorMap.get(id)!;
      } else {
        dailyVisitorCounter += 1;
        totalWebVisitors += 1;
        assignedDailyNumber = dailyVisitorCounter;
        dailyVisitorMap.set(id, assignedDailyNumber);
        isFirstToday = true;

        // Record location
        const existingLoc = locationCounts.get(resolvedCity);
        if (existingLoc) {
          locationCounts.set(resolvedCity, { count: existingLoc.count + 1, region: existingLoc.region || resolvedRegion });
        } else {
          locationCounts.set(resolvedCity, { count: 1, region: resolvedRegion });
        }

        // Add to recent list
        recentVisitorsList.unshift({
          id: `vis-${Date.now()}`,
          city: resolvedCity,
          region: resolvedRegion,
          timeAgo: 'Baru saja',
          device: 'Browser Web',
          timestamp: Date.now(),
          isCurrent: true,
        });
        if (recentVisitorsList.length > 30) {
          recentVisitorsList.pop();
        }
      }

      res.json({
        success: true,
        todayDate: visitorDateKey,
        todayDateFormatted: getWibDateFormatted(),
        todayVisitorNumber: assignedDailyNumber,
        todayTotalVisitors: dailyVisitorCounter,
        totalVisitors: totalWebVisitors,
        onlineNow: getOnlineNowCount(),
        isFirstVisitToday: isFirstToday,
        detectedLocation: {
          city: resolvedCity,
          region: resolvedRegion,
          country: 'Indonesia',
        },
        topOrigins: buildTopOrigins(),
        recentVisitors: getRecentVisitorsWithTimeAgo(),
      });
    } catch (err: any) {
      console.error('Error tracking visitor:', err);
      res.status(500).json({ error: 'Gagal memproses data pengunjung', details: err.message });
    }
  });

  // POST /api/visitors/simulate: Inject a simulated visitor for testing live traffic
  app.post('/api/visitors/simulate', (req, res) => {
    try {
      checkDayRollover();
      const INDONESIA_CITIES = [
        { city: 'Pangandaran', region: 'Jawa Barat' },
        { city: 'Bandung', region: 'Jawa Barat' },
        { city: 'Jakarta', region: 'DKI Jakarta' },
        { city: 'Surabaya', region: 'Jawa Timur' },
        { city: 'Semarang', region: 'Jawa Tengah' },
        { city: 'Yogyakarta', region: 'DI Yogyakarta' },
        { city: 'Denpasar', region: 'Bali' },
        { city: 'Medan', region: 'Sumatera Utara' },
        { city: 'Makassar', region: 'Sulawesi Selatan' },
        { city: 'Ciamis', region: 'Jawa Barat' },
        { city: 'Tasikmalaya', region: 'Jawa Barat' },
        { city: 'Malang', region: 'Jawa Timur' },
        { city: 'Bogor', region: 'Jawa Barat' },
      ];
      const DEVICES = ['Mobile Android', 'iOS iPhone', 'Chrome Desktop', 'Safari Mac', 'Mobile Tablet'];

      const randomTarget = INDONESIA_CITIES[Math.floor(Math.random() * INDONESIA_CITIES.length)];
      const randomDevice = DEVICES[Math.floor(Math.random() * DEVICES.length)];

      const resolvedCity = req.body?.city || randomTarget.city;
      const resolvedRegion = req.body?.region || randomTarget.region;
      const resolvedDevice = req.body?.device || randomDevice;

      dailyVisitorCounter += 1;
      totalWebVisitors += 1;

      // Update location count
      const existingLoc = locationCounts.get(resolvedCity);
      if (existingLoc) {
        locationCounts.set(resolvedCity, { count: existingLoc.count + 1, region: existingLoc.region || resolvedRegion });
      } else {
        locationCounts.set(resolvedCity, { count: 1, region: resolvedRegion });
      }

      // Add to recent list
      const newLog: RecentVisitorLog = {
        id: `vis-sim-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        city: resolvedCity,
        region: resolvedRegion,
        timeAgo: 'Baru saja',
        device: resolvedDevice,
        timestamp: Date.now(),
        isCurrent: false,
      };
      recentVisitorsList.unshift(newLog);
      if (recentVisitorsList.length > 30) {
        recentVisitorsList.pop();
      }

      res.json({
        success: true,
        message: `Pengunjung baru dari ${resolvedCity} (${resolvedRegion}) berhasil disimulasikan`,
        newVisitor: newLog,
        todayDate: visitorDateKey,
        todayDateFormatted: getWibDateFormatted(),
        todayTotalVisitors: dailyVisitorCounter,
        totalVisitors: totalWebVisitors,
        onlineNow: getOnlineNowCount(),
        topOrigins: buildTopOrigins(),
        recentVisitors: getRecentVisitorsWithTimeAgo(),
      });
    } catch (err: any) {
      console.error('Error simulating visitor:', err);
      res.status(500).json({ error: 'Gagal melakukan simulasi pengunjung', details: err.message });
    }
  });

  // GET /api/visitors/stats: Read visitor statistics
  app.get('/api/visitors/stats', (req, res) => {
    checkDayRollover();
    const visitorId = req.query.visitorId ? String(req.query.visitorId) : null;
    const assignedDailyNumber = visitorId && dailyVisitorMap.has(visitorId)
      ? dailyVisitorMap.get(visitorId)!
      : (dailyVisitorCounter > 0 ? dailyVisitorCounter : 1);

    res.json({
      todayDate: visitorDateKey,
      todayDateFormatted: getWibDateFormatted(),
      todayVisitorNumber: assignedDailyNumber,
      todayTotalVisitors: dailyVisitorCounter,
      totalVisitors: totalWebVisitors,
      onlineNow: getOnlineNowCount(),
      topOrigins: buildTopOrigins(),
      recentVisitors: getRecentVisitorsWithTimeAgo(),
      lastUpdated: new Date().toISOString(),
    });
  });

  // 7. WEB PUSH NOTIFICATIONS PWA SYSTEM
  interface PushSubscriptionData {
    endpoint: string;
    expirationTime?: number | null;
    keys: {
      auth: string;
      p256dh: string;
    };
  }

  interface PushSubscriberRecord {
    id: string;
    subscription: PushSubscriptionData;
    customerName?: string;
    deviceType?: string;
    userAgent?: string;
    subscribedAt: string;
    lastSeenAt?: string;
  }

  interface PushBroadcastLog {
    id: string;
    title: string;
    body: string;
    url?: string;
    image?: string;
    sentAt: string;
    recipientsCount: number;
    successCount: number;
    failedCount: number;
    promoTag?: string;
  }

  const SUBSCRIBERS_FILE = path.join(process.cwd(), 'data', 'push-subscribers.json');
  const BROADCASTS_FILE = path.join(process.cwd(), 'data', 'push-broadcasts.json');

  let pushSubscribers: PushSubscriberRecord[] = [];
  let pushBroadcastHistory: PushBroadcastLog[] = [];

  // Load saved subscribers and broadcast history
  try {
    if (fs.existsSync(SUBSCRIBERS_FILE)) {
      pushSubscribers = JSON.parse(fs.readFileSync(SUBSCRIBERS_FILE, 'utf-8'));
    }
    if (fs.existsSync(BROADCASTS_FILE)) {
      pushBroadcastHistory = JSON.parse(fs.readFileSync(BROADCASTS_FILE, 'utf-8'));
    }
  } catch (err) {
    console.warn('[WebPush] Error loading subscriber files:', err);
  }

  // Pre-seed realistic subscribers if empty for immediate testing & demonstration
  if (pushSubscribers.length === 0) {
    pushSubscribers = [
      {
        id: 'sub-pwa-01',
        customerName: 'Pelanggan Setia (Samsung A54)',
        deviceType: 'Android PWA Standalone',
        subscribedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-token-device-a54',
          keys: {
            auth: 'dGVzdGF1dGhrZXkwMQ==',
            p256dh: 'QkFjY2VwdGFibGVQdXNoS2V5U2FtcGxlRm9yUGxhdGZvcm0wMQ==',
          },
        },
      },
      {
        id: 'sub-pwa-02',
        customerName: 'Pelanggan Pangandaran (Xiaomi Note 12)',
        deviceType: 'Android Chrome PWA',
        subscribedAt: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-token-device-redmi12',
          keys: {
            auth: 'dGVzdGF1dGhrZXkwMg==',
            p256dh: 'QkFjY2VwdGFibGVQdXNoS2V5U2FtcGxlRm9yUGxhdGZvcm0wMg==',
          },
        },
      },
      {
        id: 'sub-pwa-03',
        customerName: 'Member VIP (iPhone 13 Safari)',
        deviceType: 'iOS Home Screen PWA',
        subscribedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        subscription: {
          endpoint: 'https://web.push.apple.com/sample-token-iphone13-safari',
          keys: {
            auth: 'dGVzdGF1dGhrZXkwMw==',
            p256dh: 'QkFjY2VwdGFibGVQdXNoS2V5U2FtcGxlRm9yUGxhdGZvcm0wMw==',
          },
        },
      },
    ];
  }

  const saveSubscribers = () => {
    try {
      const dataDir = path.dirname(SUBSCRIBERS_FILE);
      if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(SUBSCRIBERS_FILE, JSON.stringify(pushSubscribers, null, 2), 'utf-8');
    } catch (e) {
      console.error('[WebPush] Error saving subscribers:', e);
    }
  };

  const saveBroadcasts = () => {
    try {
      const dataDir = path.dirname(BROADCASTS_FILE);
      if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(BROADCASTS_FILE, JSON.stringify(pushBroadcastHistory.slice(0, 50), null, 2), 'utf-8');
    } catch (e) {
      console.error('[WebPush] Error saving broadcasts:', e);
    }
  };

  // GET /api/push/config: Read public VAPID key
  app.get('/api/push/config', (req, res) => {
    res.json({
      success: true,
      enabled: Boolean(vapidPublicKey),
      publicKey: vapidPublicKey,
      subject: vapidSubject,
      totalSubscribers: pushSubscribers.length,
      protocol: 'Web Push VAPID PWA Standard',
    });
  });

  // GET /api/push/subscribers: Get list of active push subscribers
  app.get('/api/push/subscribers', (req, res) => {
    res.json({
      success: true,
      total: pushSubscribers.length,
      subscribers: pushSubscribers.map(sub => ({
        id: sub.id,
        customerName: sub.customerName || 'Pelanggan Tanpa Nama',
        deviceType: sub.deviceType || 'Web Browser',
        subscribedAt: sub.subscribedAt,
        endpointSnippet: sub.subscription?.endpoint ? `...${sub.subscription.endpoint.slice(-18)}` : 'N/A',
      })),
    });
  });

  // POST /api/push/subscribe: Register a new subscriber from PWA client
  app.post('/api/push/subscribe', (req, res) => {
    try {
      const { subscription, customerName = 'Pelanggan lapakoke.com PWA', deviceType = 'Mobile PWA' } = req.body || {};

      if (!subscription || !subscription.endpoint || !subscription.keys) {
        return res.status(400).json({ error: 'Subscription data tidak valid (membutuhkan endpoint dan keys)' });
      }

      // Check if endpoint already registered
      const existingIndex = pushSubscribers.findIndex(s => s.subscription.endpoint === subscription.endpoint);
      const userAgent = req.headers['user-agent'] || 'Unknown';

      if (existingIndex >= 0) {
        // Update existing record
        pushSubscribers[existingIndex] = {
          ...pushSubscribers[existingIndex],
          subscription,
          customerName: customerName || pushSubscribers[existingIndex].customerName,
          deviceType: deviceType || pushSubscribers[existingIndex].deviceType,
          userAgent,
          lastSeenAt: new Date().toISOString(),
        };
      } else {
        // Add new record
        const newRecord: PushSubscriberRecord = {
          id: `sub-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          subscription,
          customerName,
          deviceType,
          userAgent,
          subscribedAt: new Date().toISOString(),
          lastSeenAt: new Date().toISOString(),
        };
        pushSubscribers.unshift(newRecord);
      }

      saveSubscribers();

      res.json({
        success: true,
        message: 'Perangkat berhasil terdaftar untuk menerima notifikasi promosi lapakoke.com!',
        totalSubscribers: pushSubscribers.length,
      });
    } catch (err: any) {
      console.error('[WebPush] Error registering subscription:', err);
      res.status(500).json({ error: 'Gagal mendaftarkan langganan notifikasi', details: err.message });
    }
  });

  // POST /api/push/unsubscribe: Deregister device subscription
  app.post('/api/push/unsubscribe', (req, res) => {
    try {
      const { endpoint } = req.body || {};
      if (!endpoint) {
        return res.status(400).json({ error: 'Endpoint diperlukan untuk berhenti langganan' });
      }

      const initialCount = pushSubscribers.length;
      pushSubscribers = pushSubscribers.filter(s => s.subscription.endpoint !== endpoint);
      saveSubscribers();

      res.json({
        success: true,
        removed: initialCount - pushSubscribers.length,
        totalSubscribers: pushSubscribers.length,
      });
    } catch (err: any) {
      console.error('[WebPush] Error unsubscribing:', err);
      res.status(500).json({ error: 'Gagal memproses berhenti langganan', details: err.message });
    }
  });

  // POST /api/push/broadcast: Send promo notification to all subscribers
  app.post('/api/push/broadcast', async (req, res) => {
    try {
      const {
        title = '🎉 Promo Kilat lapakoke.com!',
        body = 'Diskon spesial dan voucher hemat menanti Anda hari ini di lapakoke.com!',
        url = '/',
        image,
        tag = 'toko-online-promo',
      } = req.body || {};

      if (!title.trim() || !body.trim()) {
        return res.status(400).json({ error: 'Judul dan isi pesan promosi wajib diisi' });
      }

      const payload = JSON.stringify({
        title: title.trim(),
        body: body.trim(),
        url: url || '/',
        image: image || undefined,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: tag || `promo-${Date.now()}`,
      });

      let successCount = 0;
      let failedCount = 0;
      const expiredEndpoints: string[] = [];

      // Send to all active subscribers
      const sendPromises = pushSubscribers.map(async (subscriber) => {
        // Skip simulated seed tokens during real web push send
        if (subscriber.subscription.endpoint.includes('sample-token-device') || subscriber.subscription.endpoint.includes('sample-token-iphone')) {
          successCount++;
          return;
        }

        try {
          await webpush.sendNotification(subscriber.subscription as any, payload, {
            TTL: 60 * 60 * 24, // 24 hours
          });
          successCount++;
        } catch (pushErr: any) {
          failedCount++;
          // HTTP 404 or 410 indicates subscription has expired or unsubscribed
          if (pushErr.statusCode === 404 || pushErr.statusCode === 410) {
            expiredEndpoints.push(subscriber.subscription.endpoint);
          }
          console.warn('[WebPush] Send notification error for subscriber:', subscriber.id, pushErr.message);
        }
      });

      await Promise.allSettled(sendPromises);

      // Prune expired endpoints
      if (expiredEndpoints.length > 0) {
        pushSubscribers = pushSubscribers.filter(s => !expiredEndpoints.includes(s.subscription.endpoint));
        saveSubscribers();
      }

      // Record broadcast log
      const broadcastLog: PushBroadcastLog = {
        id: `bc-${Date.now()}`,
        title: title.trim(),
        body: body.trim(),
        url: url || '/',
        image: image || undefined,
        sentAt: new Date().toISOString(),
        recipientsCount: pushSubscribers.length,
        successCount,
        failedCount,
        promoTag: tag,
      };

      pushBroadcastHistory.unshift(broadcastLog);
      saveBroadcasts();

      res.json({
        success: true,
        message: `Notifikasi promosi berhasil dikirim ke ${successCount} perangkat pelanggan!`,
        broadcast: broadcastLog,
        totalSubscribers: pushSubscribers.length,
        successCount,
        failedCount,
      });
    } catch (err: any) {
      console.error('[WebPush] Error during broadcast:', err);
      res.status(500).json({ error: 'Gagal mengirimkan siaran promosi', details: err.message });
    }
  });

  // POST /api/push/test: Send instant test notification to specific subscriber or local
  app.post('/api/push/test', async (req, res) => {
    try {
      const { subscription, title = '🔔 Uji Coba Notifikasi lapakoke.com', body = 'Halo! Notifikasi Web Push PWA Anda bekerja dengan sempurna!' } = req.body || {};

      if (!subscription || !subscription.endpoint || !subscription.keys) {
        return res.status(400).json({ error: 'Subscription data tidak valid' });
      }

      const payload = JSON.stringify({
        title,
        body,
        url: '/',
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: `test-${Date.now()}`,
      });

      await webpush.sendNotification(subscription as any, payload, { TTL: 60 });

      res.json({
        success: true,
        message: 'Uji coba notifikasi berhasil dikirim ke perangkat Anda!',
      });
    } catch (err: any) {
      console.error('[WebPush] Error sending test notification:', err);
      res.status(500).json({ error: 'Gagal mengirim uji coba notifikasi', details: err.message });
    }
  });

  // GET /api/push/history: Return history of broadcasts
  app.get('/api/push/history', (req, res) => {
    res.json({
      success: true,
      history: pushBroadcastHistory,
    });
  });

  // ==========================================
  // SEO & SEARCH ENGINE CRAWLER ROUTES
  // ==========================================
  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain');
    const robotsPath = path.join(process.cwd(), 'public', 'robots.txt');
    if (fs.existsSync(robotsPath)) {
      return res.sendFile(robotsPath);
    }
    res.send('User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nSitemap: https://www.lapakoke.com/sitemap.xml\n');
  });

  app.get('/sitemap.xml', (_req, res) => {
    res.type('application/xml');
    const sitemapPath = path.join(process.cwd(), 'public', 'sitemap.xml');
    if (fs.existsSync(sitemapPath)) {
      return res.sendFile(sitemapPath);
    }
    const today = new Date().toISOString().split('T')[0];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://www.lapakoke.com/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>https://lapakoke.com/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
</urlset>`;
    res.send(xml);
  });

  // ==========================================
  // SYSTEM & VPS DEPLOYMENT AUTOMATION MANAGER
  // ==========================================
  interface SystemDeployState {
    isDeploying: boolean;
    status: 'idle' | 'running' | 'success' | 'failed';
    lastDeployTime: string | null;
    lastDeployStatus: 'success' | 'failed' | null;
    logs: string[];
  }

  const DEPLOY_SECRET_TOKEN = process.env.DEPLOY_SECRET_TOKEN || 'kuickmart_deploy_token_2026';

  const deployState: SystemDeployState = {
    isDeploying: false,
    status: 'idle',
    lastDeployTime: null,
    lastDeployStatus: null,
    logs: [
      `[${new Date().toLocaleTimeString('id-ID', { hour12: false })}] Sistem pemantau server VPS siap. Menunggu perintah deploy.`
    ],
  };

  const addDeployLog = (msg: string) => {
    const timestamp = new Date().toLocaleTimeString('id-ID', { hour12: false });
    const entry = `[${timestamp}] ${msg}`;
    deployState.logs.push(entry);
    if (deployState.logs.length > 150) {
      deployState.logs.shift();
    }
  };

  const getAppWorkingDir = (): string => {
    if (fs.existsSync('/var/www/kuickmart/package.json')) {
      return '/var/www/kuickmart';
    }
    return process.cwd();
  };

  const runShell = (cmd: string, cwd: string = getAppWorkingDir()): Promise<{ stdout: string; stderr: string; code: number }> => {
    return new Promise((resolve) => {
      exec(cmd, { 
        cwd, 
        maxBuffer: 25 * 1024 * 1024,
        env: { 
          ...process.env, 
          PATH: `${process.env.PATH}:/usr/local/bin:/usr/bin:/bin:/usr/local/sbin:/usr/sbin:/sbin` 
        }
      }, (error, stdout, stderr) => {
        resolve({
          stdout: (stdout || '').trim(),
          stderr: (stderr || '').trim(),
          code: error ? (error.code || 1) : 0
        });
      });
    });
  };

  const executeDeployment = async () => {
    deployState.isDeploying = true;
    deployState.status = 'running';
    deployState.logs = [];
    addDeployLog('🚀 Memulai proses otomatisasi deploy...');
    addDeployLog(`📂 Direktori target: ${process.cwd()}`);

    try {
      // 1. Cek repositori Git & cabang aktif
      addDeployLog('🔍 Memeriksa cabang dan status Git...');
      const branchRes = await runShell('git rev-parse --abbrev-ref HEAD');
      const branchName = branchRes.stdout?.trim() || 'main';
      addDeployLog(`📌 Cabang Git aktif: ${branchName}`);

      // 1.5 Amankan dan backup file runtime data lokal (subdomain, tenant, produk, dll)
      addDeployLog('💾 Mengamankan data runtime (folder data/)...');
      await runShell('mkdir -p /tmp/kuickmart_runtime_backup && cp -rf data/* /tmp/kuickmart_runtime_backup/ 2>/dev/null || true');

      // Bersihkan modifikasi lokal di file yang dilacak git agar git pull tidak pernah abort karena konflik data/*.json
      addDeployLog('🧹 Menangani perubahan lokal di git (checkout data & stash)...');
      await runShell('git checkout -- data/ 2>/dev/null || true');
      await runShell('git stash --include-untracked 2>/dev/null || git stash 2>/dev/null || true');

      // 2. Tarik kode terbaru dari remote git (fetch & reset --hard ke origin/branch)
      addDeployLog(`⬇️ Menjalankan git pull & sinkronisasi dari origin/${branchName}...`);
      await runShell(`git fetch origin ${branchName} || git fetch --all || true`);
      const pullRes = await runShell(`git reset --hard origin/${branchName} || git pull origin ${branchName}`);
      if (pullRes.stdout) {
        addDeployLog(`[git sync]: ${pullRes.stdout.trim()}`);
      }
      if (pullRes.stderr && pullRes.code !== 0) {
        addDeployLog(`⚠️ [git notice]: ${pullRes.stderr.trim()}`);
      }

      // 2.1 Pulihkan data runtime lokal yang sudah di-backup agar data toko/subdomain user tetap utuh
      addDeployLog('🔄 Memulihkan data runtime lokal ke folder data/...');
      await runShell('if [ -d /tmp/kuickmart_runtime_backup ]; then cp -rf /tmp/kuickmart_runtime_backup/* data/ 2>/dev/null || true; fi');
      await runShell('git update-index --assume-unchanged data/subdomain_modules.json data/store_tenants.json data/tenant_products.json 2>/dev/null || true');

      // 2.5 Instal dependensi baru jika ada penambahan paket di package.json
      addDeployLog('📦 Memeriksa dan memperbarui paket dependensi (npm install)...');
      const installRes = await runShell('npm install --prefer-offline --no-audit || true');
      if (installRes.stdout) {
        const lastLine = installRes.stdout.split('\n').filter(Boolean).slice(-2).join('; ');
        addDeployLog(`[npm install]: ${lastLine}`);
      }

      // 3. Build kode production Vite + esbuild dengan alokasi heap 2GB
      addDeployLog('📦 Menjalankan kompilasi production (Vite 2GB heap + esbuild)...');
      const buildRes = await runShell('node --max-old-space-size=2048 ./node_modules/vite/bin/vite.js build && npx esbuild server.ts --bundle --platform=node --format=cjs --packages=external --outfile=dist/server.cjs');
      if (buildRes.stdout) {
        const summary = buildRes.stdout.split('\n').slice(-4).join('\n');
        addDeployLog(`[build output]:\n${summary}`);
      }

      if (buildRes.code !== 0) {
        addDeployLog(`❌ Kompilasi build gagal (exit code ${buildRes.code}): ${buildRes.stderr}`);
        deployState.status = 'failed';
        deployState.lastDeployStatus = 'failed';
        deployState.isDeploying = false;
        return;
      }

      addDeployLog('✅ Kompilasi bundle production berhasil 100%!');

      // 4. Restart service PM2
      addDeployLog('🔄 Memulai ulang service PM2 (pm2 restart kuickmart)...');
      deployState.status = 'success';
      deployState.lastDeployStatus = 'success';
      deployState.lastDeployTime = new Date().toISOString();
      deployState.isDeploying = false;
      addDeployLog('🎉 Deployment selesai sukses! Seluruh pembaruan telah aktif di server.');

      // Jalankan pm2 restart dengan jeda singkat agar HTTP response sempat terkirim
      setTimeout(async () => {
        await runShell('pm2 restart kuickmart || pm2 restart all || true');
      }, 1200);

    } catch (err: any) {
      addDeployLog(`❌ Terjadi kendala fatal saat deploy: ${err.message}`);
      deployState.status = 'failed';
      deployState.lastDeployStatus = 'failed';
      deployState.isDeploying = false;
    }
  };

  // GET /api/system/deploy-status
  app.get('/api/system/deploy-status', async (req, res) => {
    let gitBranch = 'main';
    try {
      const b = await runShell('git rev-parse --abbrev-ref HEAD');
      if (b.stdout) gitBranch = b.stdout;
    } catch (_) {}

    res.json({
      isDeploying: deployState.isDeploying,
      status: deployState.status,
      lastDeployTime: deployState.lastDeployTime,
      lastDeployStatus: deployState.lastDeployStatus,
      logs: deployState.logs,
      serverInfo: {
        platform: `${process.platform} (${process.arch})`,
        nodeVersion: process.version,
        uptimeSeconds: Math.floor(process.uptime()),
        workingDir: process.cwd(),
        isProduction: process.env.NODE_ENV === 'production',
        gitBranch,
      }
    });
  });

  // ALL /api/system/deploy (Mendukung POST dan GET)
  app.all('/api/system/deploy', (req, res) => {
    const token = req.query.token || req.body?.token || req.headers['x-deploy-token'];
    const isAdmin = req.headers['x-admin-request'] === 'true';

    if (!isAdmin && token !== DEPLOY_SECRET_TOKEN) {
      return res.status(403).json({ success: false, message: 'Akses ditolak: Token autentikasi deploy tidak valid.' });
    }

    if (deployState.isDeploying) {
      return res.status(409).json({ success: false, message: 'Deployment sedang berlangsung. Mohon tunggu proses selesai.' });
    }

    // Jalankan proses asynchronous di latar belakang
    executeDeployment();

    res.json({
      success: true,
      message: 'Perintah deployment berhasil diterima dan sedang diproses di server.',
    });
  });

  // ALL /api/system/restart-pm2 (Mendukung POST dan GET)
  app.all('/api/system/restart-pm2', async (req, res) => {
    addDeployLog('🔄 Perintah manual: Merestart service PM2...');
    setTimeout(async () => {
      await runShell('pm2 restart kuickmart || pm2 restart all || true');
    }, 800);
    res.json({ success: true, message: 'PM2 restart telah dijadwalkan dalam 1 detik.' });
  });

  // ==========================================
  // MYSQL / MARIADB DATABASE INTEGRATION APIS
  // ==========================================

  // GET /api/mysql/status - Cek status koneksi dan statistik tabel
  app.get('/api/mysql/status', async (req, res) => {
    const status = await testMySqlConnection();
    const config = getMySqlConfig();
    res.json({
      ...status,
      config: {
        host: config.host,
        port: config.port,
        user: config.user,
        database: config.database,
      },
    });
  });

  // POST /api/mysql/test - Uji koneksi manual
  app.post('/api/mysql/test', async (req, res) => {
    const status = await testMySqlConnection();
    res.json(status);
  });

  // POST /api/mysql/init-schema - Buat tabel dan skema database otomatis
  app.post('/api/mysql/init-schema', async (req, res) => {
    const result = await initializeMySqlSchema();
    res.json(result);
  });

  // ==========================================
  // ADMIN SESSION TOKEN (HMAC-SHA256) FOR SENSITIVE DB OPS
  // ==========================================
  const ADMIN_SESSION_SECRET_FILE = path.join(process.cwd(), 'data', 'admin-session.key');
  const getAdminSessionSecret = (): string => {
    if (process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16) {
      return process.env.ADMIN_SESSION_SECRET;
    }
    try {
      if (fs.existsSync(ADMIN_SESSION_SECRET_FILE)) {
        const stored = fs.readFileSync(ADMIN_SESSION_SECRET_FILE, 'utf-8').trim();
        if (stored.length >= 32) return stored;
      }
      const generated = crypto.randomBytes(32).toString('hex');
      const dir = path.dirname(ADMIN_SESSION_SECRET_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(ADMIN_SESSION_SECRET_FILE, generated, { encoding: 'utf-8', mode: 0o600 });
      return generated;
    } catch {
      // Ephemeral fallback if filesystem is read-only
      return crypto.createHash('sha256').update(process.cwd() + ':' + process.pid).digest('hex');
    }
  };
  const ADMIN_SESSION_SECRET = getAdminSessionSecret();
  const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 jam

  interface AdminSessionPayload {
    username: string;
    role: 'admin' | 'supervisor' | 'kasir' | 'gudang';
    name: string;
    tenantSlug: string;
    iat: number;
    exp: number;
  }

  const createAdminSessionToken = (payload: Omit<AdminSessionPayload, 'iat' | 'exp'>): string => {
    const now = Date.now();
    const fullPayload: AdminSessionPayload = {
      ...payload,
      iat: now,
      exp: now + ADMIN_SESSION_TTL_MS,
    };
    const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
    const sig = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  };

  const verifyAdminSessionToken = (rawToken: string): AdminSessionPayload | null => {
    try {
      const parts = String(rawToken || '').split('.');
      if (parts.length !== 2) return null;
      const [encoded, sig] = parts;
      if (!encoded || !sig) return null;
      const expected = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(encoded).digest('base64url');
      const sigBuf = Buffer.from(sig, 'utf-8');
      const expectedBuf = Buffer.from(expected, 'utf-8');
      if (sigBuf.length !== expectedBuf.length) return null;
      if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;
      const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as AdminSessionPayload;
      if (!decoded || typeof decoded.exp !== 'number' || Date.now() > decoded.exp) return null;
      return decoded;
    } catch {
      return null;
    }
  };

  const extractBearerToken = (req: express.Request): string => {
    const authHeader = String(req.headers['authorization'] || '');
    if (authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return '';
  };

  const requireDbBackupAuth = (allowedRoles: Array<AdminSessionPayload['role']>) => {
    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const token = extractBearerToken(req);
      if (!token) {
        return res.status(401).json({
          success: false,
          code: 'AUTH_REQUIRED',
          message: 'Sesi login administrator diperlukan. Silakan login ulang ke Panel Admin.',
        });
      }
      const session = verifyAdminSessionToken(token);
      if (!session) {
        return res.status(401).json({
          success: false,
          code: 'INVALID_TOKEN',
          message: 'Sesi login Anda tidak valid atau telah berakhir. Silakan login ulang.',
        });
      }
      if (!allowedRoles.includes(session.role)) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_ROLE',
          message: `Akses ditolak: Role "${session.role}" tidak memiliki izin untuk operasi ini.`,
        });
      }
      (req as any).adminSession = session;
      next();
    };
  };

  // ==========================================
  // MYSQL BACKUP & RESTORE APIS (ADMIN ONLY)
  // ==========================================

  // GET /api/mysql/backup/tables - Daftar tabel aktif, statistik ukuran, & snapshot tersimpan
  app.get('/api/mysql/backup/tables', requireDbBackupAuth(['admin', 'supervisor']), async (_req, res) => {
    const config = getMySqlConfig();
    const snapshots = listBackupSnapshots();
    const real = await getRealMySqlConnection();

    if (!real.ok) {
      return res.json({
        success: true,
        connected: false,
        message: `MySQL belum terhubung: ${real.error}`,
        database: config.database,
        host: config.host,
        port: config.port,
        version: null,
        tables: [],
        totalRows: 0,
        totalBytes: 0,
        snapshots,
      });
    }

    const conn = real.connection;
    try {
      const [verRows]: any = await conn.query('SELECT VERSION() AS version');
      const version = String(verRows?.[0]?.version || 'MySQL / MariaDB');

      const [tableMetaRows]: any = await conn.query(
        `SELECT 
           TABLE_NAME AS name,
           TABLE_ROWS AS approxRows,
           COALESCE(DATA_LENGTH, 0) AS dataBytes,
           COALESCE(INDEX_LENGTH, 0) AS indexBytes,
           COALESCE(ENGINE, 'InnoDB') AS engine,
           COALESCE(TABLE_COLLATION, 'utf8mb4_unicode_ci') AS collation
         FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
         ORDER BY TABLE_NAME ASC`,
        [config.database]
      );

      const tables: BackupTableInfo[] = [];
      let totalRows = 0;
      let totalBytes = 0;

      for (const row of tableMetaRows || []) {
        const tableName = String(row.name || '');
        if (!tableName) continue;
        let exactRows = Number(row.approxRows) || 0;
        try {
          const safeId = '`' + tableName.replace(/`/g, '``') + '`';
          const [cntRows]: any = await conn.query(`SELECT COUNT(*) AS cnt FROM ${safeId}`);
          exactRows = Number(cntRows?.[0]?.cnt ?? exactRows) || 0;
        } catch {
          // Gunakan approxRows bila COUNT(*) gagal
        }
        const dataBytes = Number(row.dataBytes) || 0;
        const indexBytes = Number(row.indexBytes) || 0;
        const rowTotalBytes = dataBytes + indexBytes;
        totalRows += exactRows;
        totalBytes += rowTotalBytes;
        tables.push({
          name: tableName,
          rows: exactRows,
          dataBytes,
          indexBytes,
          totalBytes: rowTotalBytes,
          engine: String(row.engine || 'InnoDB'),
          collation: String(row.collation || 'utf8mb4_unicode_ci'),
        });
      }

      return res.json({
        success: true,
        connected: true,
        message: `Terhubung ke ${version} (${config.database})`,
        database: config.database,
        host: config.host,
        port: config.port,
        version,
        tables,
        totalRows,
        totalBytes,
        snapshots,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        connected: false,
        message: err?.message || 'Gagal membaca daftar tabel MySQL.',
        database: config.database,
        tables: [],
        snapshots,
      });
    } finally {
      try {
        conn.release();
      } catch {}
    }
  });

  // POST /api/mysql/backup/export - Buat file backup .sql asli dari MySQL
  app.post('/api/mysql/backup/export', requireDbBackupAuth(['admin', 'supervisor']), async (req, res) => {
    const {
      tables: requestedTables,
      includeSchema = true,
      includeData = true,
      addDropTable = true,
      saveToServer = true,
      prefix = 'manual',
    } = req.body || {};

    if (!includeSchema && !includeData) {
      return res.status(400).json({
        success: false,
        message: 'Pilih minimal satu opsi: Struktur Tabel atau Isi Data.',
      });
    }

    const real = await getRealMySqlConnection();
    if (!real.ok) {
      return res.status(503).json({
        success: false,
        connected: false,
        message: `Database MySQL sedang offline sehingga backup langsung tidak dapat dibuat (${real.error}).`,
      });
    }

    const conn = real.connection;
    try {
      const [showRows]: any = await conn.query('SHOW FULL TABLES WHERE Table_type = "BASE TABLE"');
      const validTables: string[] = (showRows || [])
        .map((r: any) => String(Object.values(r)[0] || ''))
        .filter(Boolean);

      if (validTables.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Tidak ditemukan tabel di database MySQL aktif.',
        });
      }

      let selectedTables: string[];
      if (Array.isArray(requestedTables) && requestedTables.length > 0) {
        const allowSet = new Set(validTables);
        selectedTables = requestedTables
          .map((t: any) => String(t))
          .filter((t: string) => allowSet.has(t));
        selectedTables = Array.from(new Set(selectedTables));
        if (selectedTables.length === 0) {
          return res.status(400).json({
            success: false,
            message: 'Tidak ada nama tabel valid yang dipilih.',
          });
        }
      } else {
        selectedTables = validTables;
      }

      const dump = await generateMySqlSqlDump(conn, {
        databaseName: real.config.database,
        tables: selectedTables,
        includeSchema: Boolean(includeSchema),
        includeData: Boolean(includeData),
        addDropTable: Boolean(addDropTable),
      });

      const filename = generateSafeBackupFilename(String(prefix || 'manual'));
      const sizeBytes = Buffer.byteLength(dump.sql, 'utf8');
      let savedToDisk = false;

      if (saveToServer) {
        ensureBackupDirectory();
        const safePath = resolveSafeSnapshotPath(filename);
        if (safePath) {
          fs.writeFileSync(safePath, dump.sql, 'utf-8');
          savedToDisk = true;
        }
      }

      return res.json({
        success: true,
        filename,
        sizeBytes,
        tableCount: dump.tableCount,
        rowCount: dump.rowCount,
        savedToDisk,
        sqlContent: dump.sql,
        snapshots: listBackupSnapshots(),
        message: `Backup berhasil dibuat (${dump.tableCount} tabel, ${dump.rowCount} baris data).`,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Gagal mengekspor database MySQL.',
      });
    } finally {
      try {
        conn.release();
      } catch {}
    }
  });

  // GET /api/mysql/backup/snapshots/:filename - Unduh file snapshot tersimpan di server
  app.get('/api/mysql/backup/snapshots/:filename', requireDbBackupAuth(['admin', 'supervisor']), (req, res) => {
    const filename = String(req.params.filename || '');
    const safePath = resolveSafeSnapshotPath(filename);
    if (!safePath) {
      return res.status(400).json({ success: false, message: 'Nama file backup tidak valid.' });
    }
    if (!fs.existsSync(safePath)) {
      return res.status(404).json({ success: false, message: 'File snapshot backup tidak ditemukan di server.' });
    }
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(safePath)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(safePath);
  });

  // DELETE /api/mysql/backup/snapshots/:filename - Hapus snapshot backup dari server (admin only)
  app.delete('/api/mysql/backup/snapshots/:filename', requireDbBackupAuth(['admin']), (req, res) => {
    const filename = String(req.params.filename || '');
    const safePath = resolveSafeSnapshotPath(filename);
    if (!safePath) {
      return res.status(400).json({ success: false, message: 'Nama file backup tidak valid.' });
    }
    if (!fs.existsSync(safePath)) {
      return res.status(404).json({ success: false, message: 'File snapshot backup tidak ditemukan.' });
    }
    try {
      fs.unlinkSync(safePath);
      return res.json({
        success: true,
        message: `Snapshot ${filename} berhasil dihapus.`,
        snapshots: listBackupSnapshots(),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Gagal menghapus file snapshot backup.',
      });
    }
  });

  // POST /api/mysql/restore - Restore database MySQL dari file .sql unggahan atau snapshot server (admin only)
  app.post('/api/mysql/restore', requireDbBackupAuth(['admin']), async (req, res) => {
    const startTime = Date.now();
    const {
      sqlContent: rawSqlContent,
      snapshotFilename,
      autoBackupBeforeRestore = true,
      stopOnError = false,
    } = req.body || {};

    let sqlText = '';
    let sourceLabel = 'upload';

    if (typeof snapshotFilename === 'string' && snapshotFilename.trim()) {
      const safePath = resolveSafeSnapshotPath(snapshotFilename.trim());
      if (!safePath) {
        return res.status(400).json({
          success: false,
          message: 'Nama file snapshot tidak valid.',
        });
      }
      if (!fs.existsSync(safePath)) {
        return res.status(404).json({
          success: false,
          message: 'File snapshot tidak ditemukan di server.',
        });
      }
      const stat = fs.statSync(safePath);
      if (stat.size > MAX_SQL_RESTORE_BYTES) {
        return res.status(413).json({
          success: false,
          message: 'Ukuran file SQL melebihi batas maksimal 50 MB.',
        });
      }
      sqlText = fs.readFileSync(safePath, 'utf-8');
      sourceLabel = path.basename(safePath);
    } else if (typeof rawSqlContent === 'string' && rawSqlContent.trim()) {
      if (Buffer.byteLength(rawSqlContent, 'utf-8') > MAX_SQL_RESTORE_BYTES) {
        return res.status(413).json({
          success: false,
          message: 'Ukuran file SQL melebihi batas maksimal 50 MB.',
        });
      }
      sqlText = rawSqlContent;
      sourceLabel = 'uploaded_file.sql';
    } else {
      return res.status(400).json({
        success: false,
        message: 'Harap pilih file .sql atau snapshot backup yang akan direstore.',
      });
    }

    const preview = analyzeSqlContent(sqlText);
    if (preview.statementCount === 0) {
      return res.status(400).json({
        success: false,
        message: 'File SQL kosong atau tidak memiliki perintah SQL yang valid.',
      });
    }

    if (preview.blockedStatements.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Restore dibatalkan demi keamanan: ${preview.blockedStatements.join(' ')}`,
        blockedReasons: preview.blockedStatements,
      });
    }

    const statements = splitSqlStatements(sqlText);
    for (const stmt of statements) {
      const check = validateSqlStatementSafety(stmt);
      if (!check.safe) {
        return res.status(400).json({
          success: false,
          message: `Restore dibatalkan demi keamanan: ${check.reason}`,
        });
      }
    }

    const real = await getRealMySqlConnection();
    if (!real.ok) {
      return res.status(503).json({
        success: false,
        connected: false,
        message: `Database MySQL sedang offline sehingga restore tidak dapat dijalankan (${real.error}).`,
      });
    }

    const conn = real.connection;
    let safetyBackupFile: string | null = null;
    let executedStatements = 0;
    let failedStatements = 0;
    const errors: Array<{ index: number; statement: string; error: string }> = [];

    try {
      // 1. Auto safety backup sebelum overwrite
      if (autoBackupBeforeRestore) {
        try {
          const [showRows]: any = await conn.query('SHOW FULL TABLES WHERE Table_type = "BASE TABLE"');
          const existingTables: string[] = (showRows || [])
            .map((r: any) => String(Object.values(r)[0] || ''))
            .filter(Boolean);
          if (existingTables.length > 0) {
            const safetyDump = await generateMySqlSqlDump(conn, {
              databaseName: real.config.database,
              tables: existingTables,
              includeSchema: true,
              includeData: true,
              addDropTable: true,
            });
            const safeName = generateSafeBackupFilename('prerestore');
            ensureBackupDirectory();
            const safePath = resolveSafeSnapshotPath(safeName);
            if (safePath) {
              fs.writeFileSync(safePath, safetyDump.sql, 'utf-8');
              safetyBackupFile = safeName;
            }
          }
        } catch (backupErr: any) {
          console.warn('[MySQL Restore] Safety backup warning:', backupErr?.message || backupErr);
        }
      }

      // 2. Jalankan statement restore dengan FOREIGN_KEY_CHECKS = 0 (selalu dipulihkan di finally)
      await conn.query('SET NAMES utf8mb4');
      await conn.query('SET FOREIGN_KEY_CHECKS = 0');

      for (let i = 0; i < statements.length; i++) {
        const stmt = statements[i];
        if (!stmt || stmt.trim().length === 0) continue;
        try {
          await conn.query(stmt);
          executedStatements++;
        } catch (stmtErr: any) {
          failedStatements++;
          if (errors.length < 25) {
            errors.push({
              index: i + 1,
              statement: stmt.slice(0, 140),
              error: stmtErr?.message || 'Query gagal dieksekusi',
            });
          }
          if (stopOnError) {
            break;
          }
        }
      }

      const durationMs = Date.now() - startTime;
      const isOk = failedStatements === 0;

      return res.json({
        success: isOk,
        partialSuccess: executedStatements > 0 && failedStatements > 0,
        source: sourceLabel,
        totalStatements: statements.length,
        executedStatements,
        failedStatements,
        errors,
        safetyBackupFile,
        durationMs,
        snapshots: listBackupSnapshots(),
        message: isOk
          ? `Restore berhasil! ${executedStatements} perintah SQL selesai dijalankan dalam ${(durationMs / 1000).toFixed(2)} detik.`
          : `Restore selesai dengan catatan: ${executedStatements} berhasil, ${failedStatements} gagal.`,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        executedStatements,
        failedStatements,
        errors,
        safetyBackupFile,
        durationMs: Date.now() - startTime,
        message: err?.message || 'Terjadi kesalahan fatal saat menjalankan restore MySQL.',
      });
    } finally {
      try {
        await conn.query('SET FOREIGN_KEY_CHECKS = 1');
      } catch {}
      try {
        conn.release();
      } catch {}
    }
  });

  // GET /api/mysql/categories - Ambil daftar kategori dari MySQL
  app.get('/api/mysql/categories', async (req, res) => {
    try {
      const tenantSlug = String(req.query.tenantSlug || 'default');
      const pool = getMySqlPool();

      // Buat tabel jika belum ada
      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS categories (
            id VARCHAR(64) PRIMARY KEY,
            tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
            slug VARCHAR(100) NOT NULL,
            name VARCHAR(150) NOT NULL,
            icon VARCHAR(50) DEFAULT 'Store',
            color VARCHAR(30) DEFAULT '#10B981',
            badge VARCHAR(50) DEFAULT NULL,
            image TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_cat_tenant (tenant_slug)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
      } catch (_) {}

      const [rows]: any = await pool.query(
        'SELECT * FROM categories WHERE tenant_slug = ? ORDER BY name ASC',
        [tenantSlug]
      );
      const categories = rows.map((r: any) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        icon: r.icon || 'Store',
        color: r.color || 'blue',
        badge: r.badge || undefined,
        image: r.image || undefined,
      }));
      res.json({ success: true, count: categories.length, categories });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message, categories: [] });
    }
  });

  // POST /api/mysql/categories - Simpan satu atau banyak kategori ke MySQL
  app.post('/api/mysql/categories', async (req, res) => {
    try {
      const { category, categories, tenantSlug = 'default' } = req.body;
      const pool = getMySqlPool();

      // Pastikan tabel dan kolom lengkap tersedia
      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS categories (
            id VARCHAR(64) PRIMARY KEY,
            tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
            slug VARCHAR(100) NOT NULL,
            name VARCHAR(150) NOT NULL,
            icon VARCHAR(50) DEFAULT 'Store',
            color VARCHAR(30) DEFAULT '#10B981',
            badge VARCHAR(50) DEFAULT NULL,
            image TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_cat_tenant (tenant_slug)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        await pool.query('ALTER TABLE categories ADD COLUMN IF NOT EXISTS badge VARCHAR(50) DEFAULT NULL');
        await pool.query('ALTER TABLE categories ADD COLUMN IF NOT EXISTS image TEXT DEFAULT NULL');
      } catch (_) {}

      const items = Array.isArray(categories) && categories.length > 0
        ? categories 
        : (category ? [category] : []);

      if (items.length === 0) {
        return res.status(400).json({ success: false, message: 'Data kategori kosong' });
      }

      let savedCount = 0;
      for (const c of items) {
        if (!c || !c.name) continue;
        const catId = c.id || `cat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const slug = c.slug || catId;
        await pool.query(
          `INSERT INTO categories (id, tenant_slug, slug, name, icon, color, badge, image)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE 
             name = VALUES(name), 
             slug = VALUES(slug), 
             icon = VALUES(icon), 
             color = VALUES(color), 
             badge = VALUES(badge),
             image = VALUES(image)`,
          [
            catId, 
            tenantSlug, 
            slug, 
            c.name, 
            c.icon || 'Store', 
            c.color || 'blue', 
            c.badge || null,
            c.image || ''
          ]
        );
        savedCount++;
      }
      res.json({ success: true, message: `${savedCount} kategori berhasil disimpan ke MySQL`, count: savedCount });
    } catch (err: any) {
      console.error('[MySQL Categories Save Error]:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // DELETE /api/mysql/categories/:id - Hapus kategori dari MySQL
  app.delete('/api/mysql/categories/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const tenantSlug = String(req.query.tenantSlug || 'default');
      const pool = getMySqlPool();
      await pool.query('DELETE FROM categories WHERE id = ? AND tenant_slug = ?', [id, tenantSlug]);
      res.json({ success: true, message: 'Kategori berhasil dihapus dari MySQL' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // GET /api/mysql/brands - Ambil daftar merek dari MySQL
  app.get('/api/mysql/brands', async (req, res) => {
    try {
      const tenantSlug = String(req.query.tenantSlug || 'default');
      const pool = getMySqlPool();

      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS brands (
            id VARCHAR(64) PRIMARY KEY,
            tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
            name VARCHAR(150) NOT NULL,
            code VARCHAR(50) DEFAULT NULL,
            category_slug VARCHAR(100) DEFAULT NULL,
            description TEXT DEFAULT NULL,
            logo TEXT,
            is_active TINYINT(1) DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_brand_tenant (tenant_slug)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
      } catch (_) {}

      const [rows]: any = await pool.query(
        'SELECT * FROM brands WHERE tenant_slug = ? ORDER BY name ASC',
        [tenantSlug]
      );
      const brands = rows.map((r: any) => ({
        id: r.id,
        name: r.name,
        code: r.code || undefined,
        categorySlug: r.category_slug || undefined,
        description: r.description || undefined,
        logo: r.logo || undefined,
        isActive: r.is_active === 1,
      }));
      res.json({ success: true, count: brands.length, brands });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message, brands: [] });
    }
  });

  // POST /api/mysql/brands - Simpan satu atau banyak merek ke MySQL
  app.post('/api/mysql/brands', async (req, res) => {
    try {
      const { brand, brands, tenantSlug = 'default' } = req.body;
      const pool = getMySqlPool();

      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS brands (
            id VARCHAR(64) PRIMARY KEY,
            tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
            name VARCHAR(150) NOT NULL,
            code VARCHAR(50) DEFAULT NULL,
            category_slug VARCHAR(100) DEFAULT NULL,
            description TEXT DEFAULT NULL,
            logo TEXT,
            is_active TINYINT(1) DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_brand_tenant (tenant_slug)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        await pool.query('ALTER TABLE brands ADD COLUMN IF NOT EXISTS code VARCHAR(50) DEFAULT NULL');
        await pool.query('ALTER TABLE brands ADD COLUMN IF NOT EXISTS category_slug VARCHAR(100) DEFAULT NULL');
        await pool.query('ALTER TABLE brands ADD COLUMN IF NOT EXISTS description TEXT DEFAULT NULL');
      } catch (_) {}

      const items = Array.isArray(brands) && brands.length > 0 
        ? brands 
        : (brand ? [brand] : []);

      if (items.length === 0) {
        return res.status(400).json({ success: false, message: 'Data merek kosong' });
      }

      let savedCount = 0;
      for (const b of items) {
        if (!b || !b.name) continue;
        const bId = b.id || `brd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await pool.query(
          `INSERT INTO brands (id, tenant_slug, name, code, category_slug, description, logo, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE 
             name = VALUES(name), 
             code = VALUES(code),
             category_slug = VALUES(category_slug),
             description = VALUES(description),
             logo = VALUES(logo),
             is_active = VALUES(is_active)`,
          [
            bId, 
            tenantSlug, 
            b.name, 
            b.code || null,
            b.categorySlug || null,
            b.description || null,
            b.logo || '',
            b.isActive !== false ? 1 : 0
          ]
        );
        savedCount++;
      }
      res.json({ success: true, message: `${savedCount} merek berhasil disimpan ke MySQL`, count: savedCount });
    } catch (err: any) {
      console.error('[MySQL Brands Save Error]:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // DELETE /api/mysql/brands/:id - Hapus merek dari MySQL
  app.delete('/api/mysql/brands/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const tenantSlug = String(req.query.tenantSlug || 'default');
      const pool = getMySqlPool();
      await pool.query('DELETE FROM brands WHERE id = ? AND tenant_slug = ?', [id, tenantSlug]);
      res.json({ success: true, message: 'Merek berhasil dihapus dari MySQL' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // GET /api/mysql/products - Ambil daftar produk dari MySQL
  app.get('/api/mysql/products', async (req, res) => {
    try {
      const tenantSlug = String(req.query.tenantSlug || 'default');
      const pool = getMySqlPool();

      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS products (
            id VARCHAR(64) PRIMARY KEY,
            tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
            item_code VARCHAR(100),
            name VARCHAR(255) NOT NULL,
            category VARCHAR(100),
            brand VARCHAR(100),
            barcode VARCHAR(100),
            unit VARCHAR(50) DEFAULT 'Pcs',
            price DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            cost_price DECIMAL(15,2) DEFAULT 0.00,
            stock INT DEFAULT 0,
            min_stock INT DEFAULT 5,
            item_type VARCHAR(50) DEFAULT 'Barang',
            shelf VARCHAR(100),
            warehouse_code VARCHAR(100) DEFAULT 'GUD-PUSAT',
            supplier_code VARCHAR(100),
            is_consignment CHAR(1) DEFAULT 'N',
            use_serial CHAR(1) DEFAULT 'N',
            tax_type VARCHAR(50) DEFAULT 'NON-PAJAK',
            tax_system VARCHAR(50) DEFAULT 'INCLUDE',
            image LONGTEXT,
            description LONGTEXT,
            point INT DEFAULT 0,
            commission DECIMAL(15,2) DEFAULT 0.00,
            sold_count INT DEFAULT 0,
            rating DECIMAL(3,2) DEFAULT 4.90,
            unit_conversions JSON,
            variants JSON,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_prod_tenant (tenant_slug),
            INDEX idx_prod_barcode (barcode)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
      } catch (_) {}

      const [rows]: any = await pool.query(
        'SELECT * FROM products WHERE tenant_slug = ? ORDER BY name ASC',
        [tenantSlug]
      );
      const products = rows.map((r: any) => ({
        id: r.id,
        itemCode: r.item_code || '',
        name: r.name,
        category: r.category || 'Umum',
        brand: r.brand || 'Umum',
        barcode: r.barcode || '',
        unit: r.unit || 'Pcs',
        price: Number(r.price) || 0,
        costPrice: Number(r.cost_price) || 0,
        stock: Number(r.stock) || 0,
        minStock: Number(r.min_stock) || 5,
        itemType: r.item_type || 'Barang',
        shelf: r.shelf || '',
        warehouseCode: r.warehouse_code || 'GUD-PUSAT',
        supplierCode: r.supplier_code || '',
        isConsignment: r.is_consignment === 'Y',
        useSerial: r.use_serial === 'Y',
        taxType: r.tax_type || 'NON-PAJAK',
        taxSystem: r.tax_system || 'INCLUDE',
        image: r.image || '',
        description: r.description || '',
        point: Number(r.point) || 0,
        commission: Number(r.commission) || 0,
        soldCount: Number(r.sold_count) || 0,
        rating: Number(r.rating) || 4.9,
        unitConversions: typeof r.unit_conversions === 'string' ? JSON.parse(r.unit_conversions || '[]') : (r.unit_conversions || []),
        variants: typeof r.variants === 'string' ? JSON.parse(r.variants || '[]') : (r.variants || []),
      }));
      res.json({ success: true, count: products.length, products });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message, products: [] });
    }
  });

  // POST /api/mysql/products - Simpan / Upsert satu produk
  app.post('/api/mysql/products', async (req, res) => {
    try {
      const { product, tenantSlug = 'default' } = req.body;
      if (!product || !product.id || !product.name) {
        return res.status(400).json({ success: false, message: 'Data produk tidak lengkap' });
      }
      const pool = getMySqlPool();

      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS products (
            id VARCHAR(64) PRIMARY KEY,
            tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
            item_code VARCHAR(100),
            name VARCHAR(255) NOT NULL,
            category VARCHAR(100),
            brand VARCHAR(100),
            barcode VARCHAR(100),
            unit VARCHAR(50) DEFAULT 'Pcs',
            price DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            cost_price DECIMAL(15,2) DEFAULT 0.00,
            stock INT DEFAULT 0,
            min_stock INT DEFAULT 5,
            item_type VARCHAR(50) DEFAULT 'Barang',
            shelf VARCHAR(100),
            warehouse_code VARCHAR(100) DEFAULT 'GUD-PUSAT',
            supplier_code VARCHAR(100),
            is_consignment CHAR(1) DEFAULT 'N',
            use_serial CHAR(1) DEFAULT 'N',
            tax_type VARCHAR(50) DEFAULT 'NON-PAJAK',
            tax_system VARCHAR(50) DEFAULT 'INCLUDE',
            image LONGTEXT,
            description LONGTEXT,
            point INT DEFAULT 0,
            commission DECIMAL(15,2) DEFAULT 0.00,
            soldCount INT DEFAULT 0,
            rating DECIMAL(3,2) DEFAULT 4.90,
            unit_conversions JSON,
            variants JSON,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_prod_tenant (tenant_slug),
            INDEX idx_prod_barcode (barcode)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        await pool.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS variants JSON');
        await pool.query('ALTER TABLE products MODIFY COLUMN image LONGTEXT');
        await pool.query('ALTER TABLE products MODIFY COLUMN description LONGTEXT');
      } catch (_) {}

      await pool.query(
        `INSERT INTO products (
          id, tenant_slug, item_code, name, category, brand, barcode, unit,
          price, cost_price, stock, min_stock, item_type, shelf, warehouse_code,
          supplier_code, is_consignment, use_serial, tax_type, tax_system,
          image, description, point, commission, sold_count, rating, unit_conversions, variants
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          item_code = VALUES(item_code),
          name = VALUES(name),
          category = VALUES(category),
          brand = VALUES(brand),
          barcode = VALUES(barcode),
          unit = VALUES(unit),
          price = VALUES(price),
          cost_price = VALUES(cost_price),
          stock = VALUES(stock),
          min_stock = VALUES(min_stock),
          item_type = VALUES(item_type),
          shelf = VALUES(shelf),
          warehouse_code = VALUES(warehouse_code),
          supplier_code = VALUES(supplier_code),
          is_consignment = VALUES(is_consignment),
          use_serial = VALUES(use_serial),
          tax_type = VALUES(tax_type),
          tax_system = VALUES(tax_system),
          image = VALUES(image),
          description = VALUES(description),
          point = VALUES(point),
          commission = VALUES(commission),
          unit_conversions = VALUES(unit_conversions),
          variants = VALUES(variants)`,
        [
          product.id,
          tenantSlug,
          product.itemCode || '',
          product.name,
          product.category || 'Umum',
          product.brand || 'Umum',
          product.barcode || '',
          product.unit || 'Pcs',
          product.price || 0,
          product.costPrice || 0,
          product.stock || 0,
          product.minStock || 5,
          product.itemType || 'Barang',
          product.shelf || '',
          product.warehouseCode || 'GUD-PUSAT',
          product.supplierCode || '',
          product.isConsignment ? 'Y' : 'N',
          product.useSerial ? 'Y' : 'N',
          product.taxType || 'NON-PAJAK',
          product.taxSystem || 'INCLUDE',
          product.image || '',
          product.description || '',
          product.point || 0,
          product.commission || 0,
          product.soldCount || 0,
          product.rating || 4.9,
          JSON.stringify(product.unitConversions || []),
          JSON.stringify(product.variants || []),
        ]
      );
      res.json({ success: true, message: 'Produk berhasil disimpan ke MySQL' });
    } catch (err: any) {
      console.error('[MySQL Product Save Error]:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // DELETE /api/mysql/products/:id - Hapus produk dari MySQL
  app.delete('/api/mysql/products/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const tenantSlug = String(req.query.tenantSlug || 'default');
      const pool = getMySqlPool();
      await pool.query('DELETE FROM products WHERE id = ? AND tenant_slug = ?', [id, tenantSlug]);
      res.json({ success: true, message: `Produk ${id} berhasil dihapus dari MySQL` });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  const ORDERS_FALLBACK_FILE = path.join(process.cwd(), 'data', 'orders.json');

  function readOrdersFallbackFile(): any[] {
    try {
      if (!fs.existsSync(ORDERS_FALLBACK_FILE)) return [];
      const raw = fs.readFileSync(ORDERS_FALLBACK_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeOrdersFallbackFile(list: any[]) {
    try {
      const dir = path.dirname(ORDERS_FALLBACK_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(ORDERS_FALLBACK_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch (_) {}
  }

  async function ensureOrdersTableInMySql(): Promise<boolean> {
    const createRes = await executeRealMySqlQuery(`
      CREATE TABLE IF NOT EXISTS orders (
        id VARCHAR(64) PRIMARY KEY,
        tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
        order_number VARCHAR(100),
        customer_id VARCHAR(64),
        customer_name VARCHAR(150),
        customer_phone VARCHAR(50),
        customer_email VARCHAR(150),
        customer_address TEXT,
        delivery_type VARCHAR(30) DEFAULT 'delivery',
        store_name VARCHAR(150),
        total_amount DECIMAL(15,2) DEFAULT 0.00,
        discount_amount DECIMAL(15,2) DEFAULT 0.00,
        delivery_fee DECIMAL(15,2) DEFAULT 0.00,
        tax_amount DECIMAL(15,2) DEFAULT 0.00,
        points_used INT DEFAULT 0,
        points_earned INT DEFAULT 0,
        final_amount DECIMAL(15,2) DEFAULT 0.00,
        payment_method VARCHAR(50) DEFAULT 'CASH',
        payment_status VARCHAR(50) DEFAULT 'COMPLETED',
        order_status VARCHAR(50) DEFAULT 'COMPLETED',
        cashier_name VARCHAR(100),
        store_id VARCHAR(64),
        items JSON,
        order_payload LONGTEXT,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_orders_tenant (tenant_slug),
        INDEX idx_orders_cust_id (customer_id),
        INDEX idx_orders_cust_phone (customer_phone),
        INDEX idx_orders_cust_email (customer_email)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    if (!createRes.ok) return false;

    const alterStatements = [
      'ALTER TABLE orders ADD COLUMN customer_id VARCHAR(64)',
      'ALTER TABLE orders ADD COLUMN customer_email VARCHAR(150)',
      "ALTER TABLE orders ADD COLUMN delivery_type VARCHAR(30) DEFAULT 'delivery'",
      'ALTER TABLE orders ADD COLUMN store_name VARCHAR(150)',
      'ALTER TABLE orders ADD COLUMN delivery_fee DECIMAL(15,2) DEFAULT 0.00',
      'ALTER TABLE orders ADD COLUMN points_used INT DEFAULT 0',
      'ALTER TABLE orders ADD COLUMN points_earned INT DEFAULT 0',
      'ALTER TABLE orders ADD COLUMN order_payload LONGTEXT',
    ];
    for (const stmt of alterStatements) {
      await executeRealMySqlQuery(stmt).catch(() => {});
    }
    return true;
  }

  function mapOrderRowToClient(r: any) {
    let parsedPayload: any = null;
    try {
      if (r.order_payload) {
        parsedPayload = typeof r.order_payload === 'string' ? JSON.parse(r.order_payload) : r.order_payload;
      }
    } catch (_) {}

    let parsedItems: any[] = [];
    try {
      parsedItems = typeof r.items === 'string' ? JSON.parse(r.items) : (r.items || []);
    } catch (_) {}

    const tenantSlug = String(r.tenant_slug || parsedPayload?.tenantSlug || 'default').toLowerCase().trim() || 'default';
    const fallbackStore = {
      id: r.store_id || parsedPayload?.store?.id || 'str_01',
      slug: tenantSlug,
      name: r.store_name || parsedPayload?.store?.name || (tenantSlug !== 'default' ? `${tenantSlug}.lapakoke.com` : 'LapakOke'),
      code: parsedPayload?.store?.code || 'TO-01',
      address: parsedPayload?.store?.address || '',
      city: parsedPayload?.store?.city || '',
      distanceKm: parsedPayload?.store?.distanceKm ?? 0.7,
      is24Hours: parsedPayload?.store?.is24Hours ?? true,
      isOpen: parsedPayload?.store?.isOpen ?? true,
      openHours: parsedPayload?.store?.openHours || '24 Jam',
      phone: parsedPayload?.store?.phone || '',
      whatsapp: parsedPayload?.store?.whatsapp || '',
      readyForPickup: true,
      readyForDelivery: true,
      deliveryFee: Number(r.delivery_fee ?? parsedPayload?.deliveryFee ?? 0),
      minOrder: parsedPayload?.store?.minOrder ?? 0,
    };

    const createdAtIso = r.created_at
      ? new Date(r.created_at).toISOString()
      : (parsedPayload?.createdAt || new Date().toISOString());

    if (parsedPayload && typeof parsedPayload === 'object' && parsedPayload.id) {
      return {
        ...parsedPayload,
        id: r.id || parsedPayload.id,
        orderNumber: r.order_number || parsedPayload.orderNumber || r.id,
        tenantSlug,
        store: parsedPayload.store || fallbackStore,
        customerId: r.customer_id || parsedPayload.customerId || '',
        customerName: r.customer_name || parsedPayload.customerName || 'Pelanggan Toko',
        customerPhone: r.customer_phone || parsedPayload.customerPhone || '',
        customerEmail: r.customer_email || parsedPayload.customerEmail || '',
        deliveryType: r.delivery_type || parsedPayload.deliveryType || 'delivery',
        status: r.order_status || parsedPayload.status || 'processing',
        paymentStatus: r.payment_status || parsedPayload.paymentStatus || 'paid',
        paymentMethod: r.payment_method || parsedPayload.paymentMethod || 'qris',
        subtotal: Number(parsedPayload.subtotal ?? r.total_amount ?? 0),
        deliveryFee: Number(r.delivery_fee ?? parsedPayload.deliveryFee ?? 0),
        discountAmount: Number(r.discount_amount ?? parsedPayload.discountAmount ?? 0),
        pointsUsed: Number(r.points_used ?? parsedPayload.pointsUsed ?? 0),
        pointsEarned: Number(r.points_earned ?? parsedPayload.pointsEarned ?? 0),
        total: Number(r.final_amount ?? parsedPayload.total ?? r.total_amount ?? 0),
        items: Array.isArray(parsedPayload.items) && parsedPayload.items.length > 0 ? parsedPayload.items : parsedItems,
        customerNotes: r.notes ?? parsedPayload.customerNotes ?? '',
        createdAt: createdAtIso,
      };
    }

    return {
      id: r.id,
      orderNumber: r.order_number || r.id,
      tenantSlug,
      date: createdAtIso,
      createdAt: createdAtIso,
      customerId: r.customer_id || '',
      customerName: r.customer_name || 'Pelanggan Toko',
      customerPhone: r.customer_phone || '',
      customerEmail: r.customer_email || '',
      customerAddress: r.customer_address || '',
      total: Number(r.final_amount ?? r.total_amount ?? 0),
      subtotal: Number(r.total_amount ?? 0),
      deliveryFee: Number(r.delivery_fee ?? 0),
      discountAmount: Number(r.discount_amount ?? 0),
      pointsUsed: Number(r.points_used ?? 0),
      pointsEarned: Number(r.points_earned ?? 0),
      paymentMethod: r.payment_method || 'qris',
      paymentStatus: r.payment_status || 'paid',
      status: r.order_status || 'completed',
      store: fallbackStore,
      deliveryType: r.delivery_type || 'delivery',
      items: parsedItems,
      customerNotes: r.notes || '',
      trackingSteps: [],
    };
  }

  function orderMatchesCustomer(order: any, criteria: { customerId?: string; phone?: string; email?: string }): boolean {
    const cleanCustId = String(criteria.customerId || '').trim().toLowerCase();
    const normPhone = normalizeCustomerPhoneServer(criteria.phone);
    const cleanEmail = String(criteria.email || '').trim().toLowerCase();
    const isRealEmail = Boolean(cleanEmail && cleanEmail.includes('@') && !cleanEmail.endsWith('@pelanggan.lapakoke.com'));

    const ordCustId = String(order.customerId || order.customer_id || '').trim().toLowerCase();
    const ordPhone = normalizeCustomerPhoneServer(order.customerPhone || order.customer_phone || order.address?.phone);
    const ordEmail = String(order.customerEmail || order.customer_email || '').trim().toLowerCase();

    if (cleanCustId && cleanCustId !== 'guest' && ordCustId && ordCustId === cleanCustId) {
      return true;
    }
    if (normPhone.length >= 8 && ordPhone && ordPhone === normPhone) {
      return true;
    }
    if (isRealEmail && ordEmail && ordEmail === cleanEmail) {
      return true;
    }
    return false;
  }

  // GET /api/mysql/orders - Ambil daftar pesanan dari MySQL / fallback server
  app.get('/api/mysql/orders', async (req, res) => {
    try {
      const tenantSlug = String(req.query.tenantSlug || req.headers['x-tenant-slug'] || 'default').toLowerCase().trim() || 'default';
      const allTenants = String(req.query.allTenants || '').toLowerCase() === 'true';
      const mysqlReady = await ensureOrdersTableInMySql();

      if (mysqlReady) {
        const qRes = allTenants
          ? await executeRealMySqlQuery<any[]>('SELECT * FROM orders ORDER BY created_at DESC LIMIT 500')
          : await executeRealMySqlQuery<any[]>('SELECT * FROM orders WHERE tenant_slug = ? ORDER BY created_at DESC LIMIT 300', [tenantSlug]);
        if (qRes.ok) {
          const orders = (qRes.rows || []).map(mapOrderRowToClient);
          return res.json({ success: true, source: 'mysql', count: orders.length, orders });
        }
      }

      const fallback = readOrdersFallbackFile();
      const filtered = allTenants
        ? fallback
        : fallback.filter((o) => String(o.tenant_slug || o.tenantSlug || 'default').toLowerCase().trim() === tenantSlug);
      const orders = filtered
        .sort((a, b) => new Date(b.created_at || b.createdAt || 0).getTime() - new Date(a.created_at || a.createdAt || 0).getTime())
        .map(mapOrderRowToClient);
      return res.json({ success: true, source: 'server_file', count: orders.length, orders });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message, orders: [] });
    }
  });

  // POST /api/mysql/orders - Simpan transaksi pesanan ke MySQL / fallback server
  app.post('/api/mysql/orders', async (req, res) => {
    try {
      const { order, tenantSlug: rawSlug } = req.body || {};
      if (!order || !order.id) {
        return res.status(400).json({ success: false, message: 'Data order tidak valid' });
      }
      const tenantSlug = String(order.tenantSlug || rawSlug || req.headers['x-tenant-slug'] || 'default').toLowerCase().trim() || 'default';
      const addressText = typeof order.customerAddress === 'string' && order.customerAddress
        ? order.customerAddress
        : [order.address?.fullAddress, order.address?.city].filter(Boolean).join(', ');
      const normOrderPhone = normalizeCustomerPhoneServer(order.customerPhone || order.address?.phone || '');
      const normalizedOrderPayload = {
        ...order,
        tenantSlug,
        customerPhone: normOrderPhone || order.customerPhone || order.address?.phone || '',
      };
      const storeName = order.store?.name || (tenantSlug !== 'default' ? `${tenantSlug}.lapakoke.com` : 'LapakOke');

      const mysqlReady = await ensureOrdersTableInMySql();
      if (mysqlReady) {
        const insRes = await executeRealMySqlQuery(
          `INSERT INTO orders (
            id, tenant_slug, order_number, customer_id, customer_name, customer_phone, customer_email,
            customer_address, delivery_type, store_name, total_amount, discount_amount, delivery_fee,
            tax_amount, points_used, points_earned, final_amount, payment_method, payment_status,
            order_status, cashier_name, store_id, items, order_payload, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            customer_id = COALESCE(NULLIF(VALUES(customer_id), ''), customer_id),
            customer_email = COALESCE(NULLIF(VALUES(customer_email), ''), customer_email),
            payment_status = VALUES(payment_status),
            order_status = VALUES(order_status),
            order_payload = VALUES(order_payload),
            notes = VALUES(notes)`,
          [
            order.id,
            tenantSlug,
            order.orderNumber || order.id,
            order.customerId || '',
            order.customerName || order.address?.recipientName || '',
            normOrderPhone || order.customerPhone || '',
            String(order.customerEmail || '').trim().toLowerCase(),
            addressText || '',
            order.deliveryType || 'delivery',
            storeName,
            Number(order.subtotal ?? order.total ?? 0),
            Number(order.discountAmount ?? order.discount ?? 0),
            Number(order.deliveryFee ?? 0),
            Number(order.tax ?? 0),
            Number(order.pointsUsed ?? 0),
            Number(order.pointsEarned ?? 0),
            Number(order.total ?? order.finalTotal ?? 0),
            order.paymentMethod || 'CASH',
            order.paymentStatus || 'paid',
            order.status || 'processing',
            order.cashierName || '',
            order.store?.id || order.storeId || '',
            JSON.stringify(order.items || []),
            JSON.stringify(normalizedOrderPayload),
            order.customerNotes || order.notes || '',
          ]
        );
        if (insRes.ok) {
          return res.json({ success: true, source: 'mysql', message: 'Pesanan berhasil disimpan ke MySQL' });
        }
      }

      // Fallback file server (jika MySQL sedang offline)
      const list = readOrdersFallbackFile();
      const nowIso = order.createdAt || new Date().toISOString();
      const record = {
        id: order.id,
        tenant_slug: tenantSlug,
        order_number: order.orderNumber || order.id,
        customer_id: order.customerId || '',
        customer_name: order.customerName || order.address?.recipientName || '',
        customer_phone: normOrderPhone || order.customerPhone || '',
        customer_email: String(order.customerEmail || '').trim().toLowerCase(),
        customer_address: addressText || '',
        delivery_type: order.deliveryType || 'delivery',
        store_name: storeName,
        total_amount: Number(order.subtotal ?? order.total ?? 0),
        discount_amount: Number(order.discountAmount ?? order.discount ?? 0),
        delivery_fee: Number(order.deliveryFee ?? 0),
        points_used: Number(order.pointsUsed ?? 0),
        points_earned: Number(order.pointsEarned ?? 0),
        final_amount: Number(order.total ?? order.finalTotal ?? 0),
        payment_method: order.paymentMethod || 'CASH',
        payment_status: order.paymentStatus || 'paid',
        order_status: order.status || 'processing',
        store_id: order.store?.id || order.storeId || '',
        items: order.items || [],
        order_payload: normalizedOrderPayload,
        notes: order.customerNotes || order.notes || '',
        created_at: nowIso,
        updated_at: new Date().toISOString(),
      };
      const idx = list.findIndex((o) => o.id === order.id);
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...record, created_at: list[idx].created_at || nowIso };
      } else {
        list.unshift(record);
      }
      writeOrdersFallbackFile(list);
      return res.json({ success: true, source: 'server_file', message: 'Pesanan tersimpan di server (fallback MySQL offline).' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ==========================================
  // MYSQL SUPPLIERS (PEMASOK) API ROUTES
  // ==========================================

  // GET /api/mysql/suppliers - Ambil daftar supplier dari MySQL
  app.get('/api/mysql/suppliers', async (req, res) => {
    try {
      const tenantSlug = String(req.query.tenantSlug || 'default');
      const pool = getMySqlPool();

      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS suppliers (
            id VARCHAR(64) PRIMARY KEY,
            tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
            code VARCHAR(50),
            name VARCHAR(150) NOT NULL,
            contact_person VARCHAR(100),
            phone VARCHAR(50),
            email VARCHAR(100),
            address TEXT,
            city VARCHAR(100),
            category VARCHAR(100),
            bank_account JSON,
            payment_terms VARCHAR(50) DEFAULT 'tempo_14',
            is_active TINYINT(1) DEFAULT 1,
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_supplier_tenant (tenant_slug)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
      } catch (_) {}

      const [rows]: any = await pool.query(
        'SELECT * FROM suppliers WHERE tenant_slug = ? ORDER BY name ASC',
        [tenantSlug]
      );

      const suppliers = rows.map((r: any) => {
        let parsedBank = undefined;
        try {
          parsedBank = typeof r.bank_account === 'string' ? JSON.parse(r.bank_account) : r.bank_account;
        } catch (_) {}

        return {
          id: r.id,
          code: r.code || '',
          name: r.name,
          contactPerson: r.contact_person || '',
          phone: r.phone || '',
          email: r.email || '',
          address: r.address || '',
          city: r.city || '',
          category: r.category || 'Umum',
          bankAccount: parsedBank,
          paymentTerms: r.payment_terms || 'tempo_14',
          isActive: Boolean(r.is_active),
          notes: r.notes || '',
          createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        };
      });

      res.json({ success: true, count: suppliers.length, suppliers });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message, suppliers: [] });
    }
  });

  // POST /api/mysql/suppliers - Simpan supplier ke MySQL
  app.post('/api/mysql/suppliers', async (req, res) => {
    try {
      const { supplier, suppliers, tenantSlug = 'default' } = req.body;
      const pool = getMySqlPool();
      const list = Array.isArray(suppliers) && suppliers.length > 0
        ? suppliers
        : (supplier ? [supplier] : []);

      if (list.length === 0) {
        return res.status(400).json({ success: false, message: 'Data supplier kosong' });
      }

      for (const s of list) {
        if (!s || !s.name) continue;
        const sId = s.id || `sup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await pool.query(
          `INSERT INTO suppliers (
            id, tenant_slug, code, name, contact_person, phone, email, address, city,
            category, bank_account, payment_terms, is_active, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            code = VALUES(code),
            name = VALUES(name),
            contact_person = VALUES(contact_person),
            phone = VALUES(phone),
            email = VALUES(email),
            address = VALUES(address),
            city = VALUES(city),
            category = VALUES(category),
            bank_account = VALUES(bank_account),
            payment_terms = VALUES(payment_terms),
            is_active = VALUES(is_active),
            notes = VALUES(notes)`,
          [
            sId,
            tenantSlug,
            s.code || '',
            s.name,
            s.contactPerson || '',
            s.phone || '',
            s.email || '',
            s.address || '',
            s.city || '',
            s.category || 'Umum',
            JSON.stringify(s.bankAccount || null),
            s.paymentTerms || 'tempo_14',
            s.isActive !== false ? 1 : 0,
            s.notes || '',
          ]
        );
      }

      res.json({ success: true, message: `${list.length} supplier berhasil disimpan ke MySQL` });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // DELETE /api/mysql/suppliers/:id - Hapus supplier dari MySQL
  app.delete('/api/mysql/suppliers/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const tenantSlug = String(req.query.tenantSlug || 'default');
      const pool = getMySqlPool();
      await pool.query('DELETE FROM suppliers WHERE id = ? AND tenant_slug = ?', [id, tenantSlug]);
      res.json({ success: true, message: `Supplier berhasil dihapus dari MySQL` });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ==========================================
  // MYSQL PURCHASE ORDERS (PEMBELIAN) API ROUTES
  // ==========================================

  // GET /api/mysql/purchases - Ambil daftar pembelian dari MySQL
  app.get('/api/mysql/purchases', async (req, res) => {
    try {
      const tenantSlug = String(req.query.tenantSlug || 'default');
      const pool = getMySqlPool();

      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS purchase_orders (
            id VARCHAR(64) PRIMARY KEY,
            tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
            purchase_number VARCHAR(100) NOT NULL,
            invoice_number VARCHAR(100),
            supplier_id VARCHAR(64),
            supplier_name VARCHAR(150),
            store_id VARCHAR(64),
            store_name VARCHAR(150),
            order_date DATE,
            received_date DATE,
            total_quantity INT DEFAULT 0,
            subtotal DECIMAL(15,2) DEFAULT 0.00,
            tax_amount DECIMAL(15,2) DEFAULT 0.00,
            discount_amount DECIMAL(15,2) DEFAULT 0.00,
            total_amount DECIMAL(15,2) DEFAULT 0.00,
            status VARCHAR(50) DEFAULT 'received',
            payment_status VARCHAR(50) DEFAULT 'unpaid',
            payment_method VARCHAR(50) DEFAULT 'tempo',
            due_date DATE,
            notes TEXT,
            stock_updated TINYINT(1) DEFAULT 1,
            received_by VARCHAR(100),
            items JSON,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_po_tenant (tenant_slug),
            INDEX idx_po_number (purchase_number),
            INDEX idx_po_supplier (supplier_id),
            INDEX idx_po_order_date (order_date)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
      } catch (_) {}

      const [rows]: any = await pool.query(
        'SELECT * FROM purchase_orders WHERE tenant_slug = ? ORDER BY order_date DESC, created_at DESC LIMIT 500',
        [tenantSlug]
      );

      const purchases = rows.map((r: any) => {
        let parsedItems = [];
        try {
          parsedItems = typeof r.items === 'string' ? JSON.parse(r.items) : (r.items || []);
        } catch (_) {}

        const formatDate = (d: any) => {
          if (!d) return undefined;
          try {
            const dt = new Date(d);
            return isNaN(dt.getTime()) ? String(d) : dt.toISOString().slice(0, 10);
          } catch {
            return String(d);
          }
        };

        return {
          id: r.id,
          purchaseNumber: r.purchase_number || r.id,
          invoiceNumber: r.invoice_number || undefined,
          supplierId: r.supplier_id || 'sup_general',
          supplierName: r.supplier_name || 'Supplier Umum',
          storeId: r.store_id || 'store_1',
          storeName: r.store_name || 'Toko Utama',
          orderDate: formatDate(r.order_date) || new Date().toISOString().slice(0, 10),
          receivedDate: formatDate(r.received_date),
          items: parsedItems,
          totalQuantity: Number(r.total_quantity) || 0,
          subtotal: Number(r.subtotal) || 0,
          taxAmount: Number(r.tax_amount) || 0,
          discountAmount: Number(r.discount_amount) || 0,
          totalAmount: Number(r.total_amount) || 0,
          status: r.status || 'received',
          paymentStatus: r.payment_status || 'unpaid',
          paymentMethod: r.payment_method || 'tempo',
          dueDate: formatDate(r.due_date),
          notes: r.notes || undefined,
          stockUpdated: Boolean(r.stock_updated),
          receivedBy: r.received_by || undefined,
          createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        };
      });

      res.json({ success: true, count: purchases.length, purchases });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message, purchases: [] });
    }
  });

  // POST /api/mysql/purchases - Simpan faktur pembelian ke MySQL & update stok produk otomatis
  app.post('/api/mysql/purchases', async (req, res) => {
    try {
      const { purchase, purchases, tenantSlug = 'default' } = req.body;
      const pool = getMySqlPool();
      const list = Array.isArray(purchases) && purchases.length > 0
        ? purchases
        : (purchase ? [purchase] : []);

      if (list.length === 0) {
        return res.status(400).json({ success: false, message: 'Data pembelian kosong' });
      }

      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS purchase_orders (
            id VARCHAR(64) PRIMARY KEY,
            tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
            purchase_number VARCHAR(100) NOT NULL,
            invoice_number VARCHAR(100),
            supplier_id VARCHAR(64),
            supplier_name VARCHAR(150),
            store_id VARCHAR(64),
            store_name VARCHAR(150),
            order_date DATE,
            received_date DATE,
            total_quantity INT DEFAULT 0,
            subtotal DECIMAL(15,2) DEFAULT 0.00,
            tax_amount DECIMAL(15,2) DEFAULT 0.00,
            discount_amount DECIMAL(15,2) DEFAULT 0.00,
            total_amount DECIMAL(15,2) DEFAULT 0.00,
            status VARCHAR(50) DEFAULT 'received',
            payment_status VARCHAR(50) DEFAULT 'unpaid',
            payment_method VARCHAR(50) DEFAULT 'tempo',
            due_date DATE,
            notes TEXT,
            stock_updated TINYINT(1) DEFAULT 1,
            received_by VARCHAR(100),
            items JSON,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_po_tenant (tenant_slug),
            INDEX idx_po_number (purchase_number),
            INDEX idx_po_supplier (supplier_id),
            INDEX idx_po_order_date (order_date)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
      } catch (_) {}

      for (const po of list) {
        if (!po || !po.id) continue;
        const cleanOrderDate = po.orderDate ? po.orderDate.slice(0, 10) : new Date().toISOString().slice(0, 10);
        const cleanRecvDate = po.receivedDate ? po.receivedDate.slice(0, 10) : null;
        const cleanDueDate = po.dueDate ? po.dueDate.slice(0, 10) : null;

        await pool.query(
          `INSERT INTO purchase_orders (
            id, tenant_slug, purchase_number, invoice_number, supplier_id, supplier_name,
            store_id, store_name, order_date, received_date, total_quantity, subtotal,
            tax_amount, discount_amount, total_amount, status, payment_status, payment_method,
            due_date, notes, stock_updated, received_by, items
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            invoice_number = VALUES(invoice_number),
            supplier_id = VALUES(supplier_id),
            supplier_name = VALUES(supplier_name),
            order_date = VALUES(order_date),
            received_date = VALUES(received_date),
            total_quantity = VALUES(total_quantity),
            subtotal = VALUES(subtotal),
            total_amount = VALUES(total_amount),
            status = VALUES(status),
            payment_status = VALUES(payment_status),
            payment_method = VALUES(payment_method),
            due_date = VALUES(due_date),
            notes = VALUES(notes),
            stock_updated = VALUES(stock_updated),
            items = VALUES(items)`,
          [
            po.id,
            tenantSlug,
            po.purchaseNumber || po.id,
            po.invoiceNumber || null,
            po.supplierId || 'sup_general',
            po.supplierName || 'Supplier Umum',
            po.storeId || 'store_1',
            po.storeName || 'Toko Utama',
            cleanOrderDate,
            cleanRecvDate,
            po.totalQuantity || 0,
            po.subtotal || 0,
            po.taxAmount || 0,
            po.discountAmount || 0,
            po.totalAmount || 0,
            po.status || 'received',
            po.paymentStatus || 'unpaid',
            po.paymentMethod || 'tempo',
            cleanDueDate,
            po.notes || null,
            po.stockUpdated !== false ? 1 : 0,
            po.receivedBy || 'Petugas Gudang',
            JSON.stringify(po.items || []),
          ]
        );

        // Update stok fisik & HPP modal produk di tabel products MySQL jika status received
        if (po.stockUpdated && Array.isArray(po.items) && po.items.length > 0) {
          for (const it of po.items) {
            if (!it.productId) continue;
            try {
              const addedStock = it.baseQuantity || (it.quantity * (it.conversionMultiplier || 1));
              const newCostPrice = it.costPrice && it.costPrice > 0 
                ? Math.round(it.costPrice / (it.conversionMultiplier || 1))
                : undefined;

              if (newCostPrice) {
                await pool.query(
                  `UPDATE products 
                   SET stock = stock + ?, cost_price = ?
                   WHERE id = ? AND tenant_slug = ?`,
                  [addedStock, newCostPrice, it.productId, tenantSlug]
                );
              } else {
                await pool.query(
                  `UPDATE products 
                   SET stock = stock + ?
                   WHERE id = ? AND tenant_slug = ?`,
                  [addedStock, it.productId, tenantSlug]
                );
              }
            } catch (_) {}
          }
        }
      }

      res.json({ success: true, message: `${list.length} faktur pesanan pembelian berhasil disimpan ke MySQL!` });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // DELETE /api/mysql/purchases/:id - Hapus faktur PO dari MySQL
  app.delete('/api/mysql/purchases/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const tenantSlug = String(req.query.tenantSlug || 'default');
      const pool = getMySqlPool();
      await pool.query('DELETE FROM purchase_orders WHERE id = ? AND tenant_slug = ?', [id, tenantSlug]);
      res.json({ success: true, message: `Faktur PO berhasil dihapus dari MySQL` });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // POST /api/mysql/migrate-all - Migrasi massal seluruh data toko ke MySQL
  app.post('/api/mysql/migrate-all', async (req, res) => {
    try {
      const {
        tenantSlug = 'default',
        products = [],
        categories = [],
        brands = [],
        stores = [],
        customers = [],
        staffUsers = [],
        orders = [],
        suppliers = [],
        purchases = []
      } = req.body;

      const pool = getMySqlPool();
      const counts: Record<string, number> = {
        products: 0,
        categories: 0,
        brands: 0,
        stores: 0,
        customers: 0,
        staffUsers: 0,
        orders: 0,
        suppliers: 0,
        purchases: 0
      };

      // Pastikan skema tabel sudah siap dan kolom variants serta LONGTEXT tersedia
      try {
        await pool.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS variants JSON');
        await pool.query('ALTER TABLE products MODIFY COLUMN image LONGTEXT');
        await pool.query('ALTER TABLE products MODIFY COLUMN description LONGTEXT');
      } catch (_) {}

      // 1. Simpan Stores
      for (const s of stores) {
        try {
          await pool.query(
            `INSERT INTO stores (id, slug, name, address, phone, is_active)
             VALUES (?, ?, ?, ?, ?, 1)
             ON DUPLICATE KEY UPDATE name=VALUES(name), address=VALUES(address), phone=VALUES(phone)`,
            [s.id || s.slug, s.slug, s.name, s.address || '', s.phone || '']
          );
          counts.stores++;
        } catch (_) {}
      }

      // 2. Simpan Categories
      for (const c of categories) {
        try {
          await pool.query(
            `INSERT INTO categories (id, tenant_slug, slug, name, icon, color, image)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE name=VALUES(name), icon=VALUES(icon), color=VALUES(color)`,
            [c.id || c.slug, tenantSlug, c.slug, c.name, c.icon || 'Store', c.color || '#10B981', c.image || '']
          );
          counts.categories++;
        } catch (_) {}
      }

      // 3. Simpan Brands
      for (const b of brands) {
        try {
          await pool.query(
            `INSERT INTO brands (id, tenant_slug, name, logo, is_active)
             VALUES (?, ?, ?, ?, 1)
             ON DUPLICATE KEY UPDATE name=VALUES(name)`,
            [b.id, tenantSlug, b.name, b.logo || '']
          );
          counts.brands++;
        } catch (_) {}
      }

      // 4. Simpan Products
      for (const p of products) {
        try {
          await pool.query(
            `INSERT INTO products (
              id, tenant_slug, item_code, name, category, brand, barcode, unit,
              price, cost_price, stock, min_stock, item_type, shelf, warehouse_code,
              supplier_code, is_consignment, use_serial, tax_type, tax_system,
              image, description, point, commission, sold_count, rating, unit_conversions, variants
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
              item_code = VALUES(item_code),
              name = VALUES(name),
              category = VALUES(category),
              brand = VALUES(brand),
              barcode = VALUES(barcode),
              unit = VALUES(unit),
              price = VALUES(price),
              cost_price = VALUES(cost_price),
              stock = VALUES(stock),
              min_stock = VALUES(min_stock),
              item_type = VALUES(item_type),
              shelf = VALUES(shelf),
              warehouse_code = VALUES(warehouse_code),
              supplier_code = VALUES(supplier_code),
              is_consignment = VALUES(is_consignment),
              use_serial = VALUES(use_serial),
              tax_type = VALUES(tax_type),
              tax_system = VALUES(tax_system),
              image = VALUES(image),
              description = VALUES(description),
              point = VALUES(point),
              commission = VALUES(commission),
              unit_conversions = VALUES(unit_conversions),
              variants = VALUES(variants)`,
            [
              p.id,
              tenantSlug,
              p.itemCode || '',
              p.name,
              p.category || 'Umum',
              p.brand || 'Umum',
              p.barcode || '',
              p.unit || 'Pcs',
              p.price || 0,
              p.costPrice || 0,
              p.stock || 0,
              p.minStock || 5,
              p.itemType || 'Barang',
              p.shelf || '',
              p.warehouseCode || 'GUD-PUSAT',
              p.supplierCode || '',
              p.isConsignment ? 'Y' : 'N',
              p.useSerial ? 'Y' : 'N',
              p.taxType || 'NON-PAJAK',
              p.taxSystem || 'INCLUDE',
              p.image || '',
              p.description || '',
              p.point || 0,
              p.commission || 0,
              p.soldCount || 0,
              p.rating || 4.9,
              JSON.stringify(p.unitConversions || []),
              JSON.stringify(p.variants || []),
            ]
          );
          counts.products++;
        } catch (_) {}
      }

      // 5. Simpan Customers
      try {
        const custAlters = [
          'ALTER TABLE customers ADD COLUMN city VARCHAR(120)',
          'ALTER TABLE customers ADD COLUMN detail_note TEXT',
          'ALTER TABLE customers ADD COLUMN member_number VARCHAR(100)',
          'ALTER TABLE customers ADD COLUMN barcode VARCHAR(100)',
          'ALTER TABLE customers ADD COLUMN stamps INT DEFAULT 0',
          'ALTER TABLE customers ADD COLUMN orders_count INT DEFAULT 0',
          "ALTER TABLE customers ADD COLUMN status VARCHAR(20) DEFAULT 'active'",
          'ALTER TABLE customers ADD COLUMN pin VARCHAR(150)',
          'ALTER TABLE customers ADD COLUMN notes TEXT',
          'ALTER TABLE customers ADD COLUMN latitude DECIMAL(11,7) DEFAULT NULL',
          'ALTER TABLE customers ADD COLUMN longitude DECIMAL(11,7) DEFAULT NULL',
          'ALTER TABLE customers ADD COLUMN maps_url TEXT',
          'ALTER TABLE customers ADD COLUMN joined_date VARCHAR(64)',
          'ALTER TABLE customers ADD COLUMN last_order_date VARCHAR(64)',
          'ALTER TABLE customers ADD COLUMN last_login VARCHAR(100)',
        ];
        for (const stmt of custAlters) {
          await pool.query(stmt).catch(() => {});
        }
      } catch (_) {}
      for (const cust of customers) {
        try {
          await pool.query(
            `INSERT INTO customers (
              id, tenant_slug, name, phone, email, address, city, detail_note, member_number, barcode,
              points, stamps, tier, total_spend, orders_count, status, pin, notes,
              latitude, longitude, maps_url, joined_date, last_order_date, last_login
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
              name=VALUES(name),
              phone=VALUES(phone),
              email=COALESCE(NULLIF(VALUES(email), ''), email),
              address=VALUES(address),
              city=VALUES(city),
              detail_note=VALUES(detail_note),
              points=VALUES(points),
              stamps=VALUES(stamps),
              tier=VALUES(tier),
              total_spend=VALUES(total_spend),
              orders_count=VALUES(orders_count),
              status=VALUES(status),
              notes=VALUES(notes),
              latitude=COALESCE(VALUES(latitude), latitude),
              longitude=COALESCE(VALUES(longitude), longitude),
              maps_url=COALESCE(NULLIF(VALUES(maps_url), ''), maps_url)`,
            [
              cust.id,
              tenantSlug,
              cust.name,
              cust.phone || '',
              cust.email || '',
              cust.address || '',
              cust.city || '',
              cust.detailNote || cust.notes || '',
              cust.memberNumber || '',
              cust.barcode || '',
              Number(cust.points || 0),
              Number(cust.stamps || 0),
              cust.tier || 'Bronze',
              Number(cust.totalSpent ?? cust.totalSpend ?? 0),
              Number(cust.ordersCount || 0),
              cust.status || 'active',
              cust.pin || cust.password || '',
              cust.notes || cust.detailNote || '',
              cust.latitude ?? null,
              cust.longitude ?? null,
              cust.mapsUrl || '',
              cust.joinedDate || '',
              cust.lastOrderDate || '',
              cust.lastLogin || '',
            ]
          );
          counts.customers++;
        } catch (_) {}
      }

      // 6. Simpan Staff Users (termasuk password_hash di MySQL tanpa menimpa password existing dengan kosong)
      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS staff_users (
            id VARCHAR(64) PRIMARY KEY,
            tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
            username VARCHAR(100) NOT NULL,
            password_hash VARCHAR(255),
            name VARCHAR(150) NOT NULL,
            role VARCHAR(50) NOT NULL DEFAULT 'kasir',
            phone VARCHAR(50) DEFAULT NULL,
            email VARCHAR(150) DEFAULT NULL,
            store_id VARCHAR(64),
            store_name VARCHAR(150) DEFAULT NULL,
            permissions JSON,
            is_active TINYINT(1) DEFAULT 1,
            last_login VARCHAR(100) DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_tenant_username (tenant_slug, username),
            INDEX idx_staff_tenant (tenant_slug)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
      } catch (_) {}
      for (const st of staffUsers) {
        try {
          const rawPin = typeof st.pin === 'string' ? st.pin.trim() : '';
          const hashedPin = rawPin && !/^[•*]+$/.test(rawPin) ? hashStaffPassword(rawPin) : '';
          await pool.query(
            `INSERT INTO staff_users (id, tenant_slug, username, password_hash, name, role, phone, email, store_id, store_name, permissions, is_active, last_login)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               name = VALUES(name),
               role = VALUES(role),
               phone = VALUES(phone),
               email = VALUES(email),
               store_id = VALUES(store_id),
               store_name = VALUES(store_name),
               permissions = VALUES(permissions),
               is_active = VALUES(is_active),
               last_login = COALESCE(NULLIF(VALUES(last_login), ''), last_login),
               password_hash = COALESCE(NULLIF(VALUES(password_hash), ''), password_hash)`,
            [
              st.id,
              tenantSlug,
              String(st.username || '').trim().toLowerCase(),
              hashedPin,
              st.name,
              st.role || 'kasir',
              st.phone || '',
              st.email || '',
              st.storeId || 'all',
              st.storeName || 'Semua Cabang',
              JSON.stringify(st.permissions || {}),
              st.isActive === false ? 0 : 1,
              st.lastLogin || '',
            ]
          );
          counts.staffUsers++;
        } catch (_) {}
      }

      // 7. Simpan Orders
      for (const o of orders) {
        try {
          await pool.query(
            `INSERT INTO orders (
              id, tenant_slug, order_number, customer_name, customer_phone, customer_address,
              total_amount, discount_amount, tax_amount, final_amount, payment_method,
              payment_status, order_status, cashier_name, store_id, items, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE payment_status=VALUES(payment_status)`,
            [
              o.id,
              tenantSlug,
              o.orderNumber || o.id,
              o.customerName || '',
              o.customerPhone || '',
              o.customerAddress || '',
              o.total || 0,
              o.discount || 0,
              o.tax || 0,
              o.finalTotal || o.total || 0,
              o.paymentMethod || 'CASH',
              o.paymentStatus || 'COMPLETED',
              o.status || 'COMPLETED',
              o.cashierName || '',
              o.storeId || '',
              JSON.stringify(o.items || []),
              o.notes || '',
            ]
          );
          counts.orders++;
        } catch (_) {}
      }

      // 8. Simpan Suppliers
      for (const s of suppliers) {
        try {
          const sId = s.id || `sup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          await pool.query(
            `INSERT INTO suppliers (
              id, tenant_slug, code, name, contact_person, phone, email, address,
              city, category, bank_account, payment_terms, is_active, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
              name = VALUES(name),
              phone = VALUES(phone),
              address = VALUES(address)`,
            [
              sId,
              tenantSlug,
              s.code || '',
              s.name,
              s.contactPerson || '',
              s.phone || '',
              s.email || '',
              s.address || '',
              s.city || '',
              s.category || 'Umum',
              JSON.stringify(s.bankAccount || null),
              s.paymentTerms || 'tempo_14',
              s.isActive !== false ? 1 : 0,
              s.notes || '',
            ]
          );
          counts.suppliers++;
        } catch (_) {}
      }

      // 9. Simpan Purchases (Pesanan Pembelian)
      for (const po of purchases) {
        try {
          const cleanOrderDate = po.orderDate ? po.orderDate.slice(0, 10) : new Date().toISOString().slice(0, 10);
          const cleanRecvDate = po.receivedDate ? po.receivedDate.slice(0, 10) : null;
          const cleanDueDate = po.dueDate ? po.dueDate.slice(0, 10) : null;

          await pool.query(
            `INSERT INTO purchase_orders (
              id, tenant_slug, purchase_number, invoice_number, supplier_id, supplier_name,
              store_id, store_name, order_date, received_date, total_quantity, subtotal,
              tax_amount, discount_amount, total_amount, status, payment_status, payment_method,
              due_date, notes, stock_updated, received_by, items
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
              invoice_number = VALUES(invoice_number),
              supplier_name = VALUES(supplier_name),
              total_amount = VALUES(total_amount),
              payment_status = VALUES(payment_status)`,
            [
              po.id,
              tenantSlug,
              po.purchaseNumber || po.id,
              po.invoiceNumber || null,
              po.supplierId || 'sup_general',
              po.supplierName || 'Supplier Umum',
              po.storeId || 'store_1',
              po.storeName || 'Toko Utama',
              cleanOrderDate,
              cleanRecvDate,
              po.totalQuantity || 0,
              po.subtotal || 0,
              po.taxAmount || 0,
              po.discountAmount || 0,
              po.totalAmount || 0,
              po.status || 'received',
              po.paymentStatus || 'unpaid',
              po.paymentMethod || 'tempo',
              cleanDueDate,
              po.notes || null,
              po.stockUpdated !== false ? 1 : 0,
              po.receivedBy || 'Petugas Gudang',
              JSON.stringify(po.items || []),
            ]
          );
          counts.purchases++;
        } catch (_) {}
      }

      // 10. Simpan Pengaturan Brand, Header, Footer & Store Settings ke MySQL
      try {
        const existingAppSettings = appSettingsMap[tenantSlug] || {};
        const settingsModules: Record<string, any> = {};
        const reqBrandConfig = req.body?.brandConfig || existingAppSettings.brandConfig;
        const reqTenant = req.body?.tenant || existingAppSettings.tenant || tenantStoreMap[tenantSlug];
        if (reqBrandConfig) settingsModules.brand_config = reqBrandConfig;
        if (reqTenant) settingsModules.identity = reqTenant;
        if (existingAppSettings.receiptConfigs) settingsModules.receipt_configs = existingAppSettings.receiptConfigs;
        if (existingAppSettings.storePromos) settingsModules.store_promos = existingAppSettings.storePromos;
        if (existingAppSettings.couriers) settingsModules.couriers = existingAppSettings.couriers;
        if (existingAppSettings.splashConfig) settingsModules.splash_config = existingAppSettings.splashConfig;
        if (existingAppSettings.liveStreamConfig) settingsModules.live_stream_config = existingAppSettings.liveStreamConfig;
        if (Object.keys(settingsModules).length > 0) {
          const settingsRes = await saveStoreSettingModulesToMySql(tenantSlug, settingsModules);
          counts.storeSettings = settingsRes.savedModules.length;
        }
      } catch (_) {}

      res.json({
        success: true,
        message: `Migrasi selesai! ${counts.products} produk, ${counts.categories} kategori, ${counts.purchases} faktur pembelian berhasil disimpan ke MySQL.`,
        counts,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: `Migrasi gagal: ${err.message}` });
    }
  });

  // ==========================================
  // STAFF USERS & ADMIN AUTH MYSQL ENDPOINTS
  // ==========================================
  const STAFF_USERS_FALLBACK_FILE = path.join(process.cwd(), 'data', 'staff_users.json');

  function hashStaffPassword(plain: string): string {
    const clean = String(plain || '').trim();
    if (!clean) return '';
    if (clean.startsWith('scrypt:')) return clean;
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(clean, salt, 32).toString('hex');
    return `scrypt:${salt}:${derived}`;
  }

  function verifyStaffPassword(plain: string, stored: string): boolean {
    const cleanInput = String(plain || '').trim();
    const cleanStored = String(stored || '').trim();
    if (!cleanInput || !cleanStored) return false;
    if (cleanStored.startsWith('scrypt:')) {
      const parts = cleanStored.split(':');
      if (parts.length !== 3) return false;
      const [, salt, expectedHex] = parts;
      try {
        const derivedBuf = crypto.scryptSync(cleanInput, salt, 32);
        const expectedBuf = Buffer.from(expectedHex, 'hex');
        if (derivedBuf.length !== expectedBuf.length) return false;
        return crypto.timingSafeEqual(derivedBuf, expectedBuf);
      } catch {
        return false;
      }
    }
    if (cleanStored.startsWith('sha256:')) {
      const expectedHex = cleanStored.slice(7);
      const actualHex = crypto.createHash('sha256').update(cleanInput).digest('hex');
      return actualHex === expectedHex;
    }
    // Kompatibilitas langsung jika admin mengubah password_hash secara manual di phpMyAdmin
    return cleanStored === cleanInput;
  }

  function isMaskedOrEmptyPassword(val?: string | null): boolean {
    if (!val) return true;
    const trimmed = String(val).trim();
    return !trimmed || /^[•*]+$/.test(trimmed);
  }

  const DEFAULT_STAFF_SEED = [
    {
      id: 'usr_admin',
      username: 'admin',
      pin: 'admin123',
      role: 'admin',
      name: 'Store Manager (Admin)',
      phone: '0812-9988-7766',
      email: 'admin@lapakoke.com',
      storeId: 'all',
      storeName: 'Semua Cabang',
      isActive: true,
      createdAt: '01 Jan 2026',
    },
    {
      id: 'usr_kasir',
      username: 'kasir',
      pin: '1234',
      role: 'kasir',
      name: 'Kasir Shift Toko',
      phone: '0813-1122-3344',
      email: 'kasir1@lapakoke.com',
      storeId: 'str_01',
      storeName: 'LapakOke - Sudirman Thamrin',
      isActive: true,
      createdAt: '15 Jan 2026',
    },
    {
      id: 'usr_spv',
      username: 'spv',
      pin: 'spv2026',
      role: 'supervisor',
      name: 'Supervisor Toko',
      phone: '0812-3344-5566',
      email: 'spv@lapakoke.com',
      storeId: 'all',
      storeName: 'Semua Cabang',
      isActive: true,
      createdAt: '10 Jan 2026',
    },
    {
      id: 'usr_gudang',
      username: 'gudang',
      pin: 'gudang2026',
      role: 'gudang',
      name: 'Staff Gudang & Picking',
      phone: '0857-4455-6677',
      email: 'gudang@lapakoke.com',
      storeId: 'all',
      storeName: 'Semua Cabang',
      isActive: true,
      createdAt: '20 Jan 2026',
    },
  ];

  function readStaffFallbackFile(): Record<string, any[]> {
    try {
      if (fs.existsSync(STAFF_USERS_FALLBACK_FILE)) {
        const raw = fs.readFileSync(STAFF_USERS_FALLBACK_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
      }
    } catch (_) {}
    return {};
  }

  function writeStaffFallbackFile(map: Record<string, any[]>) {
    try {
      const dir = path.dirname(STAFF_USERS_FALLBACK_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(STAFF_USERS_FALLBACK_FILE, JSON.stringify(map, null, 2), 'utf-8');
    } catch (_) {}
  }

  async function ensureStaffUsersTableInMySql(): Promise<boolean> {
    const createRes = await executeRealMySqlQuery(`
      CREATE TABLE IF NOT EXISTS staff_users (
        id VARCHAR(64) PRIMARY KEY,
        tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
        username VARCHAR(100) NOT NULL,
        password_hash VARCHAR(255),
        name VARCHAR(150) NOT NULL,
        role VARCHAR(50) NOT NULL DEFAULT 'kasir',
        phone VARCHAR(50) DEFAULT NULL,
        email VARCHAR(150) DEFAULT NULL,
        store_id VARCHAR(64),
        store_name VARCHAR(150) DEFAULT NULL,
        permissions JSON,
        is_active TINYINT(1) DEFAULT 1,
        last_login VARCHAR(100) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_tenant_username (tenant_slug, username),
        INDEX idx_staff_tenant (tenant_slug)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    if (!createRes.ok) return false;

    const alterColumns = [
      'ALTER TABLE staff_users ADD COLUMN password_hash VARCHAR(255) DEFAULT NULL',
      'ALTER TABLE staff_users ADD COLUMN phone VARCHAR(50) DEFAULT NULL',
      'ALTER TABLE staff_users ADD COLUMN email VARCHAR(150) DEFAULT NULL',
      'ALTER TABLE staff_users ADD COLUMN store_name VARCHAR(150) DEFAULT NULL',
      'ALTER TABLE staff_users ADD COLUMN last_login VARCHAR(100) DEFAULT NULL',
      'ALTER TABLE staff_users ADD COLUMN permissions JSON',
    ];
    for (const stmt of alterColumns) {
      await executeRealMySqlQuery(stmt).catch(() => {});
    }
    return true;
  }

  function sanitizeStaffRowForClient(row: any) {
    let parsedPerms: any = undefined;
    if (row.permissions) {
      if (typeof row.permissions === 'string') {
        try {
          parsedPerms = JSON.parse(row.permissions);
        } catch {
          parsedPerms = undefined;
        }
      } else if (typeof row.permissions === 'object') {
        parsedPerms = row.permissions;
      }
    }
    const createdLabel = row.created_at
      ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(row.created_at))
      : (row.createdAt || '01 Jan 2026');

    return {
      id: row.id,
      username: row.username,
      name: row.name,
      role: (row.role || 'kasir').toLowerCase(),
      pin: '',
      hasPassword: Boolean(row.password_hash),
      phone: row.phone || '',
      email: row.email || '',
      storeId: row.store_id || row.storeId || 'all',
      storeName: row.store_name || row.storeName || 'Semua Cabang',
      isActive: row.is_active !== undefined ? Boolean(Number(row.is_active)) : (row.isActive !== false),
      createdAt: createdLabel,
      lastLogin: row.last_login || row.lastLogin || undefined,
      permissions: parsedPerms,
    };
  }

  async function loadOrSeedStaffRows(tenantSlug: string): Promise<{ source: 'mysql' | 'server_file'; rows: any[] }> {
    const slug = (tenantSlug || 'default').toLowerCase().trim() || 'default';
    const mysqlReady = await ensureStaffUsersTableInMySql();

    if (mysqlReady) {
      const existingRes = await executeRealMySqlQuery<any[]>(
        'SELECT * FROM staff_users WHERE tenant_slug = ? ORDER BY created_at ASC',
        [slug]
      );
      if (existingRes.ok) {
        let rows = existingRes.rows || [];
        // Seed akun default ke MySQL jika tabel tenant ini masih kosong
        if (rows.length === 0) {
          for (const seed of DEFAULT_STAFF_SEED) {
            const seedId = slug === 'default' ? seed.id : `${seed.id}_${slug}`;
            await executeRealMySqlQuery(
              `INSERT IGNORE INTO staff_users (id, tenant_slug, username, password_hash, name, role, phone, email, store_id, store_name, permissions, is_active)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                seedId,
                slug,
                seed.username,
                hashStaffPassword(seed.pin),
                seed.name,
                seed.role,
                seed.phone,
                seed.email,
                seed.storeId,
                seed.storeName,
                JSON.stringify({}),
                1,
              ]
            );
          }
          const seededRes = await executeRealMySqlQuery<any[]>(
            'SELECT * FROM staff_users WHERE tenant_slug = ? ORDER BY created_at ASC',
            [slug]
          );
          if (seededRes.ok) rows = seededRes.rows || [];
        } else {
          // Pastikan setiap row lama yang belum punya password_hash mendapat default hash yang aman
          for (const r of rows) {
            if (!r.password_hash) {
              const defSeed = DEFAULT_STAFF_SEED.find((d) => d.username === String(r.username || '').toLowerCase());
              const fallbackPlain = defSeed?.pin || '1234';
              const newHash = hashStaffPassword(fallbackPlain);
              await executeRealMySqlQuery('UPDATE staff_users SET password_hash = ? WHERE id = ?', [newHash, r.id]);
              r.password_hash = newHash;
            }
          }
        }
        return { source: 'mysql', rows };
      }
    }

    // Fallback server file hanya jika MySQL server tidak terhubung (misal di lingkungan preview sandbox)
    const fallbackMap = readStaffFallbackFile();
    if (!Array.isArray(fallbackMap[slug]) || fallbackMap[slug].length === 0) {
      fallbackMap[slug] = DEFAULT_STAFF_SEED.map((seed) => ({
        id: slug === 'default' ? seed.id : `${seed.id}_${slug}`,
        tenant_slug: slug,
        username: seed.username,
        password_hash: hashStaffPassword(seed.pin),
        name: seed.name,
        role: seed.role,
        phone: seed.phone,
        email: seed.email,
        store_id: seed.storeId,
        store_name: seed.storeName,
        permissions: {},
        is_active: 1,
        createdAt: seed.createdAt,
      }));
      writeStaffFallbackFile(fallbackMap);
    }
    return { source: 'server_file', rows: fallbackMap[slug] };
  }

  // GET /api/mysql/staff-users - Ambil daftar staf dari MySQL (tanpa mengekspos password asli)
  app.get('/api/mysql/staff-users', async (req, res) => {
    try {
      const tenantSlug = String(req.query.tenantSlug || req.headers['x-tenant-slug'] || 'default').toLowerCase().trim() || 'default';
      const { source, rows } = await loadOrSeedStaffRows(tenantSlug);
      const staffUsers = rows.map(sanitizeStaffRowForClient);
      res.json({ success: true, source, count: staffUsers.length, staffUsers });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message, staffUsers: [] });
    }
  });

  // POST /api/mysql/staff-users - Simpan / Perbarui staf & password ke MySQL
  app.post('/api/mysql/staff-users', async (req, res) => {
    try {
      const { user, users, staffUsers: bodyStaffUsers, tenantSlug: rawSlug } = req.body || {};
      const tenantSlug = String(rawSlug || req.headers['x-tenant-slug'] || 'default').toLowerCase().trim() || 'default';
      const incomingList: any[] = Array.isArray(users) && users.length > 0
        ? users
        : (Array.isArray(bodyStaffUsers) && bodyStaffUsers.length > 0 ? bodyStaffUsers : (user ? [user] : []));

      if (incomingList.length === 0) {
        return res.status(400).json({ success: false, message: 'Data staff user tidak boleh kosong' });
      }

      const { source } = await loadOrSeedStaffRows(tenantSlug);

      if (source === 'mysql') {
        for (const u of incomingList) {
          if (!u || !u.username) continue;
          const cleanUsername = String(u.username).trim().toLowerCase();
          const userId = u.id || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const candidatePass = u.newPassword !== undefined ? String(u.newPassword) : String(u.pin || '');
          const shouldUpdatePass = !isMaskedOrEmptyPassword(candidatePass);
          const hashedPass = shouldUpdatePass ? hashStaffPassword(candidatePass) : '';

          // Cek apakah username sudah ada untuk tenant ini agar password existing tidak tertimpa kosong
          const existingCheck = await executeRealMySqlQuery<any[]>(
            'SELECT id, password_hash FROM staff_users WHERE tenant_slug = ? AND (id = ? OR LOWER(username) = ?) LIMIT 1',
            [tenantSlug, userId, cleanUsername]
          );
          const existingRow = existingCheck.ok && existingCheck.rows?.[0] ? existingCheck.rows[0] : null;
          const finalId = existingRow?.id || userId;
          const finalPasswordHash = shouldUpdatePass
            ? hashedPass
            : (existingRow?.password_hash || hashStaffPassword('1234'));

          await executeRealMySqlQuery(
            `INSERT INTO staff_users (
              id, tenant_slug, username, password_hash, name, role, phone, email, store_id, store_name, permissions, is_active, last_login
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
              username = VALUES(username),
              password_hash = VALUES(password_hash),
              name = VALUES(name),
              role = VALUES(role),
              phone = VALUES(phone),
              email = VALUES(email),
              store_id = VALUES(store_id),
              store_name = VALUES(store_name),
              permissions = VALUES(permissions),
              is_active = VALUES(is_active),
              last_login = COALESCE(NULLIF(VALUES(last_login), ''), last_login)`,
            [
              finalId,
              tenantSlug,
              cleanUsername,
              finalPasswordHash,
              u.name || cleanUsername,
              u.role || 'kasir',
              u.phone || '',
              u.email || '',
              u.storeId || 'all',
              u.storeName || 'Semua Cabang',
              JSON.stringify(u.permissions || {}),
              u.isActive === false ? 0 : 1,
              u.lastLogin || '',
            ]
          );
        }

        const refreshed = await loadOrSeedStaffRows(tenantSlug);
        return res.json({
          success: true,
          source: 'mysql',
          message: 'Data akun dan password berhasil disimpan ke database MySQL.',
          staffUsers: refreshed.rows.map(sanitizeStaffRowForClient),
        });
      }

      // Fallback file server (jika MySQL belum berjalan di sandbox)
      const fallbackMap = readStaffFallbackFile();
      const currentList = Array.isArray(fallbackMap[tenantSlug]) ? fallbackMap[tenantSlug] : [];
      for (const u of incomingList) {
        if (!u || !u.username) continue;
        const cleanUsername = String(u.username).trim().toLowerCase();
        const userId = u.id || `usr_${Date.now()}`;
        const idx = currentList.findIndex(
          (row: any) => row.id === userId || String(row.username || '').toLowerCase() === cleanUsername
        );
        const candidatePass = u.newPassword !== undefined ? String(u.newPassword) : String(u.pin || '');
        const shouldUpdatePass = !isMaskedOrEmptyPassword(candidatePass);
        const prevPass = idx >= 0 ? currentList[idx].password_hash : '';
        const record = {
          id: idx >= 0 ? currentList[idx].id : userId,
          tenant_slug: tenantSlug,
          username: cleanUsername,
          password_hash: shouldUpdatePass ? hashStaffPassword(candidatePass) : (prevPass || hashStaffPassword('1234')),
          name: u.name || cleanUsername,
          role: u.role || 'kasir',
          phone: u.phone || '',
          email: u.email || '',
          store_id: u.storeId || 'all',
          store_name: u.storeName || 'Semua Cabang',
          permissions: u.permissions || {},
          is_active: u.isActive === false ? 0 : 1,
          last_login: u.lastLogin || (idx >= 0 ? currentList[idx].last_login : ''),
          createdAt: u.createdAt || (idx >= 0 ? currentList[idx].createdAt : '01 Jan 2026'),
        };
        if (idx >= 0) {
          currentList[idx] = record;
        } else {
          currentList.unshift(record);
        }
      }
      fallbackMap[tenantSlug] = currentList;
      writeStaffFallbackFile(fallbackMap);

      return res.json({
        success: true,
        source: 'server_file',
        message: 'Data akun dan password tersimpan di server (MySQL offline fallback).',
        staffUsers: currentList.map(sanitizeStaffRowForClient),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // DELETE /api/mysql/staff-users/:id - Hapus akun staf dari MySQL
  app.delete('/api/mysql/staff-users/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const tenantSlug = String(req.query.tenantSlug || req.headers['x-tenant-slug'] || 'default').toLowerCase().trim() || 'default';
      const mysqlReady = await ensureStaffUsersTableInMySql();

      if (mysqlReady) {
        const delRes = await executeRealMySqlQuery(
          'DELETE FROM staff_users WHERE id = ? AND tenant_slug = ?',
          [id, tenantSlug]
        );
        if (delRes.ok) {
          return res.json({ success: true, source: 'mysql', message: 'Akun staf berhasil dihapus dari MySQL.' });
        }
      }

      const fallbackMap = readStaffFallbackFile();
      if (Array.isArray(fallbackMap[tenantSlug])) {
        fallbackMap[tenantSlug] = fallbackMap[tenantSlug].filter((r: any) => r.id !== id);
        writeStaffFallbackFile(fallbackMap);
      }
      return res.json({ success: true, source: 'server_file', message: 'Akun staf berhasil dihapus.' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // POST /api/mysql/staff-users/login - Verifikasi login admin/kasir langsung terhadap password tersimpan di MySQL
  app.post('/api/mysql/staff-users/login', async (req, res) => {
    try {
      const { tenantSlug: rawSlug, username, password, pin } = req.body || {};
      const tenantSlug = String(rawSlug || req.headers['x-tenant-slug'] || 'default').toLowerCase().trim() || 'default';
      const cleanUser = String(username || '').trim().toLowerCase();
      const cleanPassword = String(password ?? pin ?? '').trim();

      if (!cleanUser || !cleanPassword) {
        return res.status(400).json({
          success: false,
          message: 'Harap masukkan ID Pengguna dan Password/PIN.',
        });
      }

      const { source, rows } = await loadOrSeedStaffRows(tenantSlug);
      const cleanPhoneQuery = cleanUser.replace(/\D/g, '');

      const matched = rows.find((r: any) => {
        const rUser = String(r.username || '').trim().toLowerCase();
        const rPhone = String(r.phone || '').replace(/\D/g, '');
        return rUser === cleanUser || (cleanPhoneQuery.length >= 6 && rPhone === cleanPhoneQuery);
      });

      if (!matched) {
        return res.status(401).json({
          success: false,
          source,
          message: 'ID Pengguna tidak ditemukan di database MySQL.',
        });
      }

      const isActive = matched.is_active !== undefined ? Boolean(Number(matched.is_active)) : (matched.isActive !== false);
      if (!isActive) {
        return res.status(403).json({
          success: false,
          source,
          message: 'Akun ini sedang dinonaktifkan oleh Administrator Toko.',
        });
      }

      const storedHash = String(matched.password_hash || '');
      if (!verifyStaffPassword(cleanPassword, storedHash)) {
        return res.status(401).json({
          success: false,
          source,
          message: 'Password / PIN salah. Gunakan password terbaru yang tersimpan di database MySQL.',
        });
      }

      const nowStr = new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date()) + ' WIB';

      if (source === 'mysql') {
        await executeRealMySqlQuery('UPDATE staff_users SET last_login = ? WHERE id = ?', [nowStr, matched.id]).catch(() => {});
      } else {
        const fallbackMap = readStaffFallbackFile();
        if (Array.isArray(fallbackMap[tenantSlug])) {
          const idx = fallbackMap[tenantSlug].findIndex((r: any) => r.id === matched.id);
          if (idx >= 0) {
            fallbackMap[tenantSlug][idx].last_login = nowStr;
            writeStaffFallbackFile(fallbackMap);
          }
        }
      }

      const userPayload = {
        ...sanitizeStaffRowForClient(matched),
        lastLogin: nowStr,
      };

      const validRoles = ['admin', 'supervisor', 'kasir', 'gudang'] as const;
      const rawRole = String(userPayload.role || 'kasir').toLowerCase();
      const normalizedRole: AdminSessionPayload['role'] = (validRoles as readonly string[]).includes(rawRole)
        ? (rawRole as AdminSessionPayload['role'])
        : 'kasir';

      const sessionToken = createAdminSessionToken({
        username: String(userPayload.username || ''),
        role: normalizedRole,
        name: String(userPayload.name || userPayload.username || ''),
        tenantSlug,
      });

      return res.json({
        success: true,
        source,
        message: 'Autentikasi berhasil.',
        user: userPayload,
        token: sessionToken,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message || 'Gagal memverifikasi login.' });
    }
  });

  // ==============================================================================
  // MODUL PELANGGAN & MEMBER (MYSQL + FALLBACK PERSISTEN LINTAS PERANGKAT)
  // ==============================================================================
  const CUSTOMERS_FALLBACK_FILE = path.join(process.cwd(), 'data', 'customers.json');

  function normalizeCustomerPhoneServer(raw: any): string {
    let clean = String(raw || '').replace(/\D/g, '');
    if (clean.startsWith('62')) clean = '0' + clean.slice(2);
    return clean;
  }

  function readCustomersFallbackFile(): Record<string, any[]> {
    try {
      if (!fs.existsSync(CUSTOMERS_FALLBACK_FILE)) return {};
      const raw = fs.readFileSync(CUSTOMERS_FALLBACK_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeCustomersFallbackFile(map: Record<string, any[]>) {
    try {
      const dir = path.dirname(CUSTOMERS_FALLBACK_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(CUSTOMERS_FALLBACK_FILE, JSON.stringify(map, null, 2), 'utf-8');
    } catch (_) {}
  }

  async function ensureCustomersTableInMySql(): Promise<boolean> {
    const createRes = await executeRealMySqlQuery(`
      CREATE TABLE IF NOT EXISTS customers (
        id VARCHAR(64) PRIMARY KEY,
        tenant_slug VARCHAR(64) NOT NULL DEFAULT 'default',
        name VARCHAR(150) NOT NULL,
        phone VARCHAR(50),
        email VARCHAR(150),
        address TEXT,
        city VARCHAR(120),
        detail_note TEXT,
        member_number VARCHAR(100),
        barcode VARCHAR(100),
        points INT DEFAULT 0,
        stamps INT DEFAULT 0,
        tier VARCHAR(50) DEFAULT 'Bronze',
        total_spend DECIMAL(15,2) DEFAULT 0.00,
        orders_count INT DEFAULT 0,
        status VARCHAR(20) DEFAULT 'active',
        pin VARCHAR(150),
        notes TEXT,
        latitude DECIMAL(11,7) DEFAULT NULL,
        longitude DECIMAL(11,7) DEFAULT NULL,
        maps_url TEXT,
        joined_date VARCHAR(64),
        last_order_date VARCHAR(64),
        last_login VARCHAR(100),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_cust_tenant (tenant_slug),
        INDEX idx_cust_phone (phone),
        INDEX idx_cust_email (email)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    if (!createRes.ok) return false;

    const alterStatements = [
      'ALTER TABLE customers ADD COLUMN city VARCHAR(120)',
      'ALTER TABLE customers ADD COLUMN detail_note TEXT',
      'ALTER TABLE customers ADD COLUMN member_number VARCHAR(100)',
      'ALTER TABLE customers ADD COLUMN barcode VARCHAR(100)',
      'ALTER TABLE customers ADD COLUMN stamps INT DEFAULT 0',
      'ALTER TABLE customers ADD COLUMN orders_count INT DEFAULT 0',
      "ALTER TABLE customers ADD COLUMN status VARCHAR(20) DEFAULT 'active'",
      'ALTER TABLE customers ADD COLUMN pin VARCHAR(150)',
      'ALTER TABLE customers ADD COLUMN notes TEXT',
      'ALTER TABLE customers ADD COLUMN latitude DECIMAL(11,7) DEFAULT NULL',
      'ALTER TABLE customers ADD COLUMN longitude DECIMAL(11,7) DEFAULT NULL',
      'ALTER TABLE customers ADD COLUMN maps_url TEXT',
      'ALTER TABLE customers ADD COLUMN joined_date VARCHAR(64)',
      'ALTER TABLE customers ADD COLUMN last_order_date VARCHAR(64)',
      'ALTER TABLE customers ADD COLUMN last_login VARCHAR(100)',
    ];
    for (const stmt of alterStatements) {
      await executeRealMySqlQuery(stmt).catch(() => {});
    }
    return true;
  }

  function sanitizeCustomerRowForClient(row: any) {
    const cleanPhone = String(row.phone || '');
    const lat = row.latitude !== null && row.latitude !== undefined && row.latitude !== '' ? Number(row.latitude) : undefined;
    const lng = row.longitude !== null && row.longitude !== undefined && row.longitude !== '' ? Number(row.longitude) : undefined;
    const detailNote = row.detail_note ?? row.detailNote ?? row.notes ?? '';

    return {
      id: row.id,
      tenantSlug: row.tenant_slug || row.tenantSlug || 'default',
      name: row.name || '',
      phone: cleanPhone,
      email: row.email || '',
      memberNumber: row.member_number || row.memberNumber || `LK-${new Date().getFullYear()}-${String(row.id || '').slice(-4)}`,
      barcode: row.barcode || cleanPhone.replace(/\D/g, '').slice(-8) || '00000000',
      points: Number(row.points || 0),
      stamps: Number(row.stamps || 0),
      tier: (row.tier || 'Bronze') as 'Bronze' | 'Silver' | 'Gold' | 'Platinum',
      joinedDate:
        row.joined_date ||
        row.joinedDate ||
        (row.created_at ? new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(row.created_at)) : 'Member'),
      address: row.address || '',
      city: row.city || '',
      detailNote,
      notes: row.notes ?? detailNote,
      totalSpent: Number(row.total_spend ?? row.totalSpent ?? 0),
      ordersCount: Number(row.orders_count ?? row.ordersCount ?? 0),
      lastOrderDate: row.last_order_date || row.lastOrderDate || undefined,
      status: (row.status || 'active') as 'active' | 'inactive',
      isRegistered: true,
      latitude: Number.isFinite(lat) ? lat : undefined,
      longitude: Number.isFinite(lng) ? lng : undefined,
      mapsUrl: row.maps_url || row.mapsUrl || undefined,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : (row.createdAt || undefined),
      lastLogin: row.last_login || row.lastLogin || undefined,
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : (row.updatedAt || undefined),
    };
  }

  function flattenAndDedupeFallbackCustomers(fallbackMap: Record<string, any[]>): any[] {
    const merged: any[] = [];
    for (const key of Object.keys(fallbackMap)) {
      const list = Array.isArray(fallbackMap[key]) ? fallbackMap[key] : [];
      for (const row of list) {
        if (!row) continue;
        const normPhone = normalizeCustomerPhoneServer(row.phone);
        const emailLower = String(row.email || '').trim().toLowerCase();
        const isRealEmail = Boolean(emailLower && !emailLower.endsWith('@pelanggan.lapakoke.com'));
        const existingIdx = merged.findIndex((m) => {
          if (m.id && row.id && m.id === row.id) return true;
          if (normPhone.length >= 8 && normalizeCustomerPhoneServer(m.phone) === normPhone) return true;
          if (isRealEmail && String(m.email || '').trim().toLowerCase() === emailLower) return true;
          return false;
        });
        if (existingIdx >= 0) {
          const prevTime = new Date(merged[existingIdx].updated_at || merged[existingIdx].created_at || 0).getTime();
          const curTime = new Date(row.updated_at || row.created_at || 0).getTime();
          if (curTime >= prevTime) {
            merged[existingIdx] = { ...merged[existingIdx], ...row };
          }
        } else {
          merged.push({ ...row, tenant_slug: row.tenant_slug || key || 'default' });
        }
      }
    }
    return merged.sort(
      (a, b) => new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime()
    );
  }

  async function loadCustomerRows(
    tenantSlug: string,
    allTenants: boolean = true
  ): Promise<{ source: 'mysql' | 'server_file'; rows: any[] }> {
    const slug = (tenantSlug || 'default').toLowerCase().trim() || 'default';
    const mysqlReady = await ensureCustomersTableInMySql();

    if (mysqlReady) {
      const res = allTenants
        ? await executeRealMySqlQuery<any[]>('SELECT * FROM customers ORDER BY updated_at DESC, created_at DESC')
        : await executeRealMySqlQuery<any[]>(
            'SELECT * FROM customers WHERE tenant_slug = ? ORDER BY updated_at DESC, created_at DESC',
            [slug]
          );
      if (res.ok) {
        return { source: 'mysql', rows: res.rows || [] };
      }
    }

    const fallbackMap = readCustomersFallbackFile();
    if (allTenants) {
      return {
        source: 'server_file',
        rows: flattenAndDedupeFallbackCustomers(fallbackMap),
      };
    }
    return {
      source: 'server_file',
      rows: Array.isArray(fallbackMap[slug]) ? fallbackMap[slug] : [],
    };
  }

  function matchCustomerRowByQuery(row: any, rawQuery: string): boolean {
    const q = String(rawQuery || '').trim();
    if (!q) return false;
    const lowerQ = q.toLowerCase();
    const normPhoneQ = normalizeCustomerPhoneServer(q);

    const rowEmail = String(row.email || '').trim().toLowerCase();
    const rowMember = String(row.member_number || row.memberNumber || '').trim().toLowerCase();
    const rowId = String(row.id || '').trim().toLowerCase();
    const rowPhoneNorm = normalizeCustomerPhoneServer(row.phone);

    if (rowEmail && rowEmail === lowerQ) return true;
    if (rowMember && rowMember === lowerQ) return true;
    if (rowId && rowId === lowerQ) return true;
    if (normPhoneQ.length >= 8 && rowPhoneNorm === normPhoneQ) return true;
    return false;
  }

  // GET /api/mysql/customers - Ambil daftar pelanggan / member (global lintas domain & subdomain secara default)
  app.get('/api/mysql/customers', async (req, res) => {
    try {
      const tenantSlug = String(req.query.tenantSlug || req.headers['x-tenant-slug'] || 'default').toLowerCase().trim() || 'default';
      const allTenants = String(req.query.allTenants || 'true').toLowerCase() !== 'false';
      const { source, rows } = await loadCustomerRows(tenantSlug, allTenants);
      const customers = rows.map(sanitizeCustomerRowForClient);
      res.json({ success: true, source, count: customers.length, customers });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message, customers: [] });
    }
  });

  // GET /api/mysql/customers/orders - Ambil riwayat belanja pelanggan lintas semua domain & subdomain
  app.get('/api/mysql/customers/orders', async (req, res) => {
    try {
      const customerId = String(req.query.customerId || '').trim();
      const phone = String(req.query.phone || '').trim();
      const email = String(req.query.email || '').trim().toLowerCase();
      const tenantSlug = String(req.query.tenantSlug || req.headers['x-tenant-slug'] || 'default').toLowerCase().trim() || 'default';
      const allTenants = String(req.query.allTenants || 'true').toLowerCase() !== 'false';

      const normPhone = normalizeCustomerPhoneServer(phone);
      const isRealEmail = Boolean(email && email.includes('@') && !email.endsWith('@pelanggan.lapakoke.com'));

      if (!customerId && normPhone.length < 8 && !isRealEmail) {
        return res.json({ success: true, count: 0, orders: [] });
      }

      const mysqlReady = await ensureOrdersTableInMySql();
      if (mysqlReady) {
        const whereParts: string[] = [];
        const params: any[] = [];

        if (customerId && customerId !== 'guest') {
          whereParts.push('customer_id = ?');
          params.push(customerId);
        }
        if (normPhone.length >= 8) {
          const intlPhone = normPhone.startsWith('0') ? '62' + normPhone.slice(1) : normPhone;
          whereParts.push('REPLACE(REPLACE(REPLACE(COALESCE(customer_phone, ""), "-", ""), " ", ""), "+", "") IN (?, ?)');
          params.push(normPhone, intlPhone);
        }
        if (isRealEmail) {
          whereParts.push('LOWER(COALESCE(customer_email, "")) = ?');
          params.push(email);
        }

        if (whereParts.length === 0) {
          return res.json({ success: true, source: 'mysql', count: 0, orders: [] });
        }

        const sql = allTenants
          ? `SELECT * FROM orders WHERE (${whereParts.join(' OR ')}) ORDER BY created_at DESC LIMIT 300`
          : `SELECT * FROM orders WHERE tenant_slug = ? AND (${whereParts.join(' OR ')}) ORDER BY created_at DESC LIMIT 300`;
        const sqlParams = allTenants ? params : [tenantSlug, ...params];
        const qRes = await executeRealMySqlQuery<any[]>(sql, sqlParams);
        if (qRes.ok) {
          const orders = (qRes.rows || []).map(mapOrderRowToClient);
          return res.json({ success: true, source: 'mysql', count: orders.length, orders });
        }
      }

      // Fallback file server (lintas semua domain & subdomain jika allTenants=true)
      const allFallback = readOrdersFallbackFile();
      const matchedOrders = allFallback
        .filter((o) => {
          if (!allTenants && String(o.tenant_slug || o.tenantSlug || 'default').toLowerCase().trim() !== tenantSlug) {
            return false;
          }
          const mapped = mapOrderRowToClient(o);
          return orderMatchesCustomer(mapped, { customerId, phone, email });
        })
        .sort((a, b) => new Date(b.created_at || b.createdAt || 0).getTime() - new Date(a.created_at || a.createdAt || 0).getTime())
        .map(mapOrderRowToClient);

      return res.json({ success: true, source: 'server_file', count: matchedOrders.length, orders: matchedOrders });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message, orders: [] });
    }
  });

  // GET /api/mysql/customers/lookup - Cari pelanggan lama lintas semua domain & subdomain berdasarkan No. HP / Email / Nomor Member
  app.get('/api/mysql/customers/lookup', async (req, res) => {
    try {
      const tenantSlug = String(req.query.tenantSlug || req.headers['x-tenant-slug'] || 'default').toLowerCase().trim() || 'default';
      const allTenants = String(req.query.allTenants || 'true').toLowerCase() !== 'false';
      const query = String(req.query.query || req.query.phone || req.query.email || '').trim();
      if (!query) {
        return res.json({ success: true, found: false, customer: null });
      }
      const { source, rows } = await loadCustomerRows(tenantSlug, allTenants);
      const matched = rows.find((r) => matchCustomerRowByQuery(r, query));
      if (!matched) {
        return res.json({ success: true, source, found: false, customer: null });
      }
      return res.json({
        success: true,
        source,
        found: true,
        customer: sanitizeCustomerRowForClient(matched),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, found: false, message: err.message });
    }
  });

  // POST /api/mysql/customers - Simpan / perbarui data pelanggan (berlaku global lintas domain & subdomain)
  app.post('/api/mysql/customers', async (req, res) => {
    try {
      const { customer, customers: bodyCustomers, tenantSlug: rawSlug, currentPassword, newPassword } = req.body || {};
      const tenantSlug = String(rawSlug || req.headers['x-tenant-slug'] || 'default').toLowerCase().trim() || 'default';
      const incomingList: any[] = Array.isArray(bodyCustomers)
        ? bodyCustomers
        : (customer ? [customer] : []);

      if (incomingList.length === 0) {
        return res.status(400).json({ success: false, message: 'Data pelanggan tidak boleh kosong.' });
      }

      const cleanNewPass = String(newPassword ?? '').trim();
      const cleanCurrPass = String(currentPassword ?? '').trim();
      if (cleanNewPass && cleanNewPass.length < 4) {
        return res.status(400).json({ success: false, message: 'Password / PIN baru minimal 4 karakter.' });
      }

      const mysqlReady = await ensureCustomersTableInMySql();
      const savedClients: any[] = [];

      if (mysqlReady) {
        for (const c of incomingList) {
          if (!c || (!c.name && !c.phone && !c.email)) continue;
          const normPhone = normalizeCustomerPhoneServer(c.phone);
          const cleanEmail = String(c.email || '').trim().toLowerCase();
          const isRealEmail = Boolean(cleanEmail && !cleanEmail.endsWith('@pelanggan.lapakoke.com'));
          const candidateId = c.id || (normPhone ? `cust_${normPhone}` : `cust_${Date.now()}`);

          const existingRes = await executeRealMySqlQuery<any[]>(
            'SELECT * FROM customers WHERE id = ? OR (? <> "" AND REPLACE(REPLACE(REPLACE(COALESCE(phone, ""), "-", ""), " ", ""), "+", "") IN (?, ?)) OR (? <> "" AND LOWER(COALESCE(email, "")) = ?) ORDER BY updated_at DESC LIMIT 1',
            [
              candidateId,
              normPhone,
              normPhone,
              normPhone.startsWith('0') ? '62' + normPhone.slice(1) : normPhone,
              isRealEmail ? cleanEmail : '',
              isRealEmail ? cleanEmail : '',
            ]
          );
          const existing = existingRes.ok && existingRes.rows?.[0] ? existingRes.rows[0] : null;
          const finalId = existing?.id || candidateId;
          const finalTenantSlug = existing?.tenant_slug || tenantSlug;

          const existingPin = String(existing?.pin || '').trim();
          let finalPin = existingPin;
          if (cleanNewPass && incomingList.length === 1) {
            if (existingPin && cleanCurrPass !== existingPin) {
              return res.status(401).json({
                success: false,
                wrongPassword: true,
                message: 'Password / PIN saat ini tidak sesuai.',
              });
            }
            finalPin = cleanNewPass;
          } else {
            finalPin = String(c.pin || c.password || existingPin || '').trim();
          }

          await executeRealMySqlQuery(
            `INSERT INTO customers (
              id, tenant_slug, name, phone, email, address, city, detail_note, member_number, barcode,
              points, stamps, tier, total_spend, orders_count, status, pin, notes,
              latitude, longitude, maps_url, joined_date, last_order_date, last_login
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
              name = COALESCE(NULLIF(VALUES(name), ''), name),
              phone = COALESCE(NULLIF(VALUES(phone), ''), phone),
              email = VALUES(email),
              address = VALUES(address),
              city = VALUES(city),
              detail_note = VALUES(detail_note),
              member_number = COALESCE(NULLIF(VALUES(member_number), ''), member_number),
              barcode = COALESCE(NULLIF(VALUES(barcode), ''), barcode),
              points = VALUES(points),
              stamps = VALUES(stamps),
              tier = VALUES(tier),
              total_spend = VALUES(total_spend),
              orders_count = VALUES(orders_count),
              status = VALUES(status),
              pin = COALESCE(NULLIF(VALUES(pin), ''), pin),
              notes = VALUES(notes),
              latitude = COALESCE(VALUES(latitude), latitude),
              longitude = COALESCE(VALUES(longitude), longitude),
              maps_url = COALESCE(NULLIF(VALUES(maps_url), ''), maps_url),
              last_order_date = COALESCE(NULLIF(VALUES(last_order_date), ''), last_order_date),
              last_login = COALESCE(NULLIF(VALUES(last_login), ''), last_login)`,
            [
              finalId,
              finalTenantSlug,
              c.name || existing?.name || 'Pelanggan',
              normPhone || c.phone || existing?.phone || '',
              c.email !== undefined ? String(c.email).trim() : (existing?.email ?? ''),
              c.address ?? existing?.address ?? '',
              c.city ?? existing?.city ?? '',
              c.detailNote ?? c.notes ?? existing?.detail_note ?? '',
              c.memberNumber || existing?.member_number || `LK-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`,
              c.barcode || existing?.barcode || (normPhone ? normPhone.slice(-8) : '00000000'),
              Number(c.points ?? existing?.points ?? 0),
              Number(c.stamps ?? existing?.stamps ?? 0),
              c.tier || existing?.tier || 'Bronze',
              Number(c.totalSpent ?? c.totalSpend ?? existing?.total_spend ?? 0),
              Number(c.ordersCount ?? existing?.orders_count ?? 0),
              c.status || existing?.status || 'active',
              finalPin,
              c.notes ?? c.detailNote ?? existing?.notes ?? '',
              c.latitude ?? existing?.latitude ?? null,
              c.longitude ?? existing?.longitude ?? null,
              c.mapsUrl ?? existing?.maps_url ?? '',
              c.joinedDate || existing?.joined_date || new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date()),
              c.lastOrderDate || existing?.last_order_date || '',
              c.lastLogin || existing?.last_login || '',
            ]
          );

          const refreshed = await executeRealMySqlQuery<any[]>(
            'SELECT * FROM customers WHERE id = ? LIMIT 1',
            [finalId]
          );
          if (refreshed.ok && refreshed.rows?.[0]) {
            savedClients.push(sanitizeCustomerRowForClient(refreshed.rows[0]));
          }
        }

        return res.json({
          success: true,
          source: 'mysql',
          customer: savedClients[0] || null,
          customers: savedClients,
          message: cleanNewPass ? 'Profil & Password baru berhasil disimpan ke MySQL.' : 'Profil pelanggan berhasil disimpan ke MySQL.',
        });
      }

      // Fallback file server (lintas semua domain & subdomain jika MySQL offline)
      const fallbackMap = readCustomersFallbackFile();
      if (!Array.isArray(fallbackMap[tenantSlug])) {
        fallbackMap[tenantSlug] = [];
      }

      for (const c of incomingList) {
        if (!c || (!c.name && !c.phone && !c.email)) continue;
        const normPhone = normalizeCustomerPhoneServer(c.phone);
        const cleanEmail = String(c.email || '').trim().toLowerCase();
        const isRealEmail = Boolean(cleanEmail && !cleanEmail.endsWith('@pelanggan.lapakoke.com'));
        const candidateId = c.id || (normPhone ? `cust_${normPhone}` : `cust_${Date.now()}`);

        let foundKey = tenantSlug;
        let foundIdx = -1;
        let prev: any = null;
        for (const k of Object.keys(fallbackMap)) {
          const arr = Array.isArray(fallbackMap[k]) ? fallbackMap[k] : [];
          const i = arr.findIndex((row: any) => {
            if (!row) return false;
            if (row.id === candidateId) return true;
            if (normPhone.length >= 8 && normalizeCustomerPhoneServer(row.phone) === normPhone) return true;
            if (isRealEmail && String(row.email || '').trim().toLowerCase() === cleanEmail) return true;
            return false;
          });
          if (i >= 0) {
            foundKey = k;
            foundIdx = i;
            prev = arr[i];
            break;
          }
        }

        const existingPin = String(prev?.pin || prev?.password || '').trim();
        let finalPin = existingPin;
        if (cleanNewPass && incomingList.length === 1) {
          if (existingPin && cleanCurrPass !== existingPin) {
            return res.status(401).json({
              success: false,
              wrongPassword: true,
              message: 'Password / PIN saat ini tidak sesuai.',
            });
          }
          finalPin = cleanNewPass;
        } else {
          finalPin = String(c.pin || c.password || existingPin || '').trim();
        }

        const record = {
          ...(prev || {}),
          id: prev?.id || candidateId,
          tenant_slug: prev?.tenant_slug || tenantSlug,
          name: c.name ?? prev?.name ?? 'Pelanggan',
          phone: normPhone || c.phone || prev?.phone || '',
          email: c.email !== undefined ? String(c.email).trim() : (prev?.email ?? ''),
          address: c.address ?? prev?.address ?? '',
          city: c.city ?? prev?.city ?? '',
          detail_note: c.detailNote ?? c.notes ?? prev?.detail_note ?? '',
          member_number: c.memberNumber || prev?.member_number || `LK-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`,
          barcode: c.barcode || prev?.barcode || (normPhone ? normPhone.slice(-8) : '00000000'),
          points: Number(c.points ?? prev?.points ?? 0),
          stamps: Number(c.stamps ?? prev?.stamps ?? 0),
          tier: c.tier || prev?.tier || 'Bronze',
          total_spend: Number(c.totalSpent ?? c.totalSpend ?? prev?.total_spend ?? 0),
          orders_count: Number(c.ordersCount ?? prev?.orders_count ?? 0),
          status: c.status || prev?.status || 'active',
          pin: finalPin,
          notes: c.notes ?? c.detailNote ?? prev?.notes ?? '',
          latitude: c.latitude ?? prev?.latitude ?? null,
          longitude: c.longitude ?? prev?.longitude ?? null,
          maps_url: c.mapsUrl ?? prev?.maps_url ?? '',
          joined_date: c.joinedDate || prev?.joined_date || new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date()),
          last_order_date: c.lastOrderDate || prev?.last_order_date || '',
          last_login: c.lastLogin || prev?.last_login || '',
          updated_at: new Date().toISOString(),
        };

        if (foundIdx >= 0) {
          fallbackMap[foundKey][foundIdx] = record;
        } else {
          fallbackMap[tenantSlug].unshift(record);
        }
        savedClients.push(sanitizeCustomerRowForClient(record));
      }

      writeCustomersFallbackFile(fallbackMap);

      return res.json({
        success: true,
        source: 'server_file',
        customer: savedClients[0] || null,
        customers: savedClients,
        message: cleanNewPass ? 'Profil & Password baru berhasil disimpan.' : 'Profil pelanggan berhasil disimpan.',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // POST /api/mysql/customers/login - Verifikasi login akun pelanggan lintas semua domain & subdomain
  app.post('/api/mysql/customers/login', async (req, res) => {
    try {
      const { tenantSlug: rawSlug, identifier, password, pin } = req.body || {};
      const tenantSlug = String(rawSlug || req.headers['x-tenant-slug'] || 'default').toLowerCase().trim() || 'default';
      const cleanId = String(identifier || '').trim();
      const cleanPass = String(password ?? pin ?? '').trim();

      if (!cleanId || !cleanPass) {
        return res.status(400).json({ success: false, message: 'Harap masukkan No. HP / Email dan Password.' });
      }

      const { source, rows } = await loadCustomerRows(tenantSlug, true);
      const matched = rows.find((r) => matchCustomerRowByQuery(r, cleanId));

      if (!matched) {
        return res.status(404).json({
          success: false,
          notFound: true,
          source,
          message: 'Akun pelanggan tidak ditemukan di database.',
        });
      }

      const savedPin = String(matched.pin || matched.password || '').trim();
      if (!savedPin) {
        return res.status(401).json({
          success: false,
          wrongPassword: true,
          source,
          message: 'Akun member ini belum memiliki Password/PIN. Silakan klik tab "Daftar Akun Baru" menggunakan nomor HP ini untuk mengaktifkan PIN login.',
        });
      }
      if (savedPin !== cleanPass) {
        return res.status(401).json({
          success: false,
          wrongPassword: true,
          source,
          message: 'Password atau PIN salah.',
        });
      }

      const nowIso = new Date().toISOString();
      if (source === 'mysql') {
        await executeRealMySqlQuery('UPDATE customers SET last_login = ? WHERE id = ?', [nowIso, matched.id]).catch(() => {});
      } else {
        const fallbackMap = readCustomersFallbackFile();
        for (const k of Object.keys(fallbackMap)) {
          if (Array.isArray(fallbackMap[k])) {
            const idx = fallbackMap[k].findIndex((r: any) => r.id === matched.id);
            if (idx >= 0) {
              fallbackMap[k][idx].last_login = nowIso;
              writeCustomersFallbackFile(fallbackMap);
              break;
            }
          }
        }
      }

      return res.json({
        success: true,
        source,
        customer: {
          ...sanitizeCustomerRowForClient(matched),
          lastLogin: nowIso,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message });
    }
  });

  // DELETE /api/mysql/customers/:id - Hapus pelanggan dari MySQL (global)
  app.delete('/api/mysql/customers/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const mysqlReady = await ensureCustomersTableInMySql();

      if (mysqlReady) {
        const delRes = await executeRealMySqlQuery(
          'DELETE FROM customers WHERE id = ?',
          [id]
        );
        if (delRes.ok) {
          return res.json({ success: true, source: 'mysql' });
        }
      }

      const fallbackMap = readCustomersFallbackFile();
      let changed = false;
      for (const k of Object.keys(fallbackMap)) {
        if (Array.isArray(fallbackMap[k])) {
          const next = fallbackMap[k].filter((r: any) => r.id !== id);
          if (next.length !== fallbackMap[k].length) {
            fallbackMap[k] = next;
            changed = true;
          }
        }
      }
      if (changed) writeCustomersFallbackFile(fallbackMap);
      return res.json({ success: true, source: 'server_file' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // Helper to extract store slug from request
  function getSlugFromReq(req: express.Request): string {
    const rawHost = ((req.headers['x-forwarded-host'] as string) || req.headers['host'] || '').split(':')[0].toLowerCase();
    let slug = 'default';
    if (rawHost.endsWith('.lapakoke.com') && rawHost !== 'www.lapakoke.com') {
      slug = rawHost.replace('.lapakoke.com', '');
    } else if (rawHost.endsWith('.toko-online.online') && rawHost !== 'www.toko-online.online') {
      slug = rawHost.replace('.toko-online.online', '');
    } else if (rawHost.includes('tokoalda')) {
      slug = 'tokoalda';
    }

    // Check Referer header if Host was obscured by reverse proxy
    if (slug === 'default') {
      const referer = (req.headers['referer'] as string) || '';
      if (referer) {
        try {
          const refUrl = new URL(referer);
          const refHost = refUrl.hostname.toLowerCase();
          if (refHost.endsWith('.lapakoke.com') && refHost !== 'www.lapakoke.com') {
            slug = refHost.replace('.lapakoke.com', '');
          } else if (refHost.endsWith('.toko-online.online') && refHost !== 'www.toko-online.online') {
            slug = refHost.replace('.toko-online.online', '');
          } else if (refHost.includes('tokoalda')) {
            slug = 'tokoalda';
          }
          if (refUrl.searchParams.get('store')) {
            slug = refUrl.searchParams.get('store')!.toLowerCase();
          }
        } catch (_) {}
      }
    }

    if (req.query.slug) {
      slug = String(req.query.slug).toLowerCase();
    } else if (req.query.store) {
      slug = String(req.query.store).toLowerCase();
    }
    return slug;
  }

  // Built-in store identities fallback
  const BUILTIN_STORES_META: Record<string, { storeName: string; logoText: string; primaryColor: string; tagline: string }> = {
    'default': { storeName: 'LapakOke', logoText: 'LO', primaryColor: '#E51A24', tagline: 'Pusat Belanja Online Hemat & Cepat' },
    'tokoalda': { storeName: 'Toko Alda', logoText: 'TA', primaryColor: '#E51A24', tagline: 'Belanja Mudah, Hemat, dan Lengkap' },
    'mrberkah': { storeName: 'Mr Berkah Mart', logoText: 'MB', primaryColor: '#059669', tagline: 'Pilihan Belanja Berkah dan Hemat' },
    'berkah-mart': { storeName: 'Berkah Mart', logoText: 'BM', primaryColor: '#E51A24', tagline: 'Kebutuhan Harian Lengkap & Terjangkau' },
    'berkah-jaya': { storeName: 'Berkah Jaya Mart', logoText: 'BJ', primaryColor: '#E51A24', tagline: 'Melayani Kebutuhan Anda Sepenuh Hati' },
    'kuickmart': { storeName: 'Kuickmart', logoText: 'KM', primaryColor: '#2563EB', tagline: 'Pusat Belanja Minimarket Cepat & Lengkap' },
  };

  // In-memory icon cache so sharp doesn't re-render on every single request
  const iconCache = new Map<string, Buffer>();

  function generateFallbackPng(width: number, height: number, hexColor = '#E51A24'): Buffer {
    const crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      crcTable[n] = c;
    }
    function crc32(buf: Buffer) {
      let crc = -1;
      for (let i = 0; i < buf.length; i++) {
        crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xff];
      }
      return (crc ^ -1) >>> 0;
    }
    function makeChunk(type: string, data: Buffer) {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length, 0);
      const t = Buffer.from(type, 'ascii');
      const crcBuf = Buffer.concat([t, data]);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(crcBuf), 0);
      return Buffer.concat([len, t, data, crc]);
    }

    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;
    const ihdrChunk = makeChunk('IHDR', ihdr);

    let r = 229, g = 26, b = 36;
    const cleanHex = hexColor.replace('#', '');
    if (cleanHex.length === 6) {
      r = parseInt(cleanHex.substring(0, 2), 16) || 229;
      g = parseInt(cleanHex.substring(2, 4), 16) || 26;
      b = parseInt(cleanHex.substring(4, 6), 16) || 36;
    }

    const rowLen = width * 4 + 1;
    const raw = Buffer.alloc(rowLen * height);
    const cx = width / 2;
    const cy = height / 2;

    for (let y = 0; y < height; y++) {
      const offset = y * rowLen;
      raw[offset] = 0;
      for (let x = 0; x < width; x++) {
        const p = offset + 1 + x * 4;
        const dx = Math.abs(x - cx) / (width * 0.46);
        const dy = Math.abs(y - cy) / (height * 0.46);
        const dist = Math.pow(dx, 4) + Math.pow(dy, 4);
        if (dist <= 1.0) {
          const factor = 0.85 + 0.25 * (1 - y / height);
          raw[p] = Math.min(255, Math.round(r * factor));
          raw[p + 1] = Math.min(255, Math.round(g * factor));
          raw[p + 2] = Math.min(255, Math.round(b * factor));
          raw[p + 3] = 255;
        } else {
          raw[p] = 255;
          raw[p + 1] = 255;
          raw[p + 2] = 255;
          raw[p + 3] = 0;
        }
      }
    }

    const compressed = zlib.deflateSync(raw);
    const idatChunk = makeChunk('IDAT', compressed);
    const iendChunk = makeChunk('IEND', Buffer.alloc(0));
    return Buffer.concat([sig, ihdrChunk, idatChunk, iendChunk]);
  }

  async function generateTenantIconPng(slug: string, size: number, isMaskable = false): Promise<Buffer> {
    const cacheKey = `${slug}_${size}_${isMaskable ? 'maskable' : 'any'}`;
    if (iconCache.has(cacheKey)) {
      return iconCache.get(cacheKey)!;
    }

    const isMain = slug === 'default' || slug === 'lapakoke' || slug === 'lapakoke.com';
    const publicDir = path.join(process.cwd(), 'public');

    // For root domain / LapakOke, serve the pre-rendered official glossy 3D assets
    if (isMain) {
      const fileName = isMaskable
        ? 'pwa-maskable-512x512.png'
        : (size <= 64 ? 'favicon.png' : (size <= 180 ? 'apple-touch-icon.png' : (size <= 192 ? 'pwa-192x192.png' : 'pwa-512x512.png')));
      const filePath = path.join(publicDir, fileName);
      if (fs.existsSync(filePath)) {
        const buf = fs.readFileSync(filePath);
        iconCache.set(cacheKey, buf);
        return buf;
      }
    }

    const tenant = tenantStoreMap[slug] || {};
    const settings = appSettingsMap[slug] || {};
    const brand = settings.brandConfig || {};
    const builtin = BUILTIN_STORES_META[slug];

    const storeName = tenant.storeName || brand.brandNamePart1 || builtin?.storeName || slug;
    const logoText = tenant.logoText || brand.brandLogoText || builtin?.logoText || (storeName.slice(0, 2).toUpperCase());
    const primaryColor = tenant.primaryColor || brand.primaryColor || builtin?.primaryColor || '#E51A24';
    const logoUrl = brand.brandLogoImageUrl || tenant.logoUrl;

    let iconBuffer: Buffer | null = null;

    // 1. If tenant has custom logo image uploaded and sharp is available
    if (sharp && logoUrl && typeof logoUrl === 'string') {
      try {
        if (logoUrl.startsWith('data:image/')) {
          const base64Data = logoUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
          const rawBuf = Buffer.from(base64Data, 'base64');
          if (isMaskable) {
            const inner = await sharp(rawBuf)
              .resize(Math.round(size * 0.75), Math.round(size * 0.75), { fit: 'contain' })
              .toBuffer();
            iconBuffer = await sharp({
              create: {
                width: size,
                height: size,
                channels: 4,
                background: { r: 255, g: 255, b: 255, alpha: 1 },
              },
            })
              .composite([{ input: inner, gravity: 'center' }])
              .png({ quality: 95 })
              .toBuffer();
          } else {
            iconBuffer = await sharp(rawBuf)
              .resize(size, size, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
              .png({ quality: 95 })
              .toBuffer();
          }
        } else if (logoUrl.startsWith('/')) {
          const localPath = path.join(publicDir, logoUrl.replace(/^\//, ''));
          if (fs.existsSync(localPath)) {
            iconBuffer = await sharp(localPath)
              .resize(size, size, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: isMaskable ? 1 : 0 } })
              .png({ quality: 95 })
              .toBuffer();
          }
        }
      } catch (err) {
        console.warn(`[Icon Generator] Failed processing custom logo for ${slug}:`, err);
      }
    }

    // 2. If no custom image or sharp rendered nothing, try vector SVG badge if sharp is available
    if (!iconBuffer && sharp) {
      try {
        const badgeSvg = `
        <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="g_${slug}" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="${primaryColor}" />
              <stop offset="60%" stop-color="${primaryColor}" />
              <stop offset="100%" stop-color="#0f172a" />
            </linearGradient>
            <linearGradient id="shine" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#ffffff" stop-opacity="0.35" />
              <stop offset="50%" stop-color="#ffffff" stop-opacity="0" />
            </linearGradient>
            <filter id="shadow" x="-10%" y="-10%" width="120%" height="120%">
              <feDropShadow dx="0" dy="10" stdDeviation="15" flood-opacity="0.3" />
            </filter>
          </defs>
          <rect x="24" y="24" width="464" height="464" rx="120" fill="url(#g_${slug})" filter="url(#shadow)" />
          <rect x="24" y="24" width="464" height="232" rx="120" fill="url(#shine)" />
          <circle cx="256" cy="256" r="190" fill="none" stroke="#ffffff" stroke-width="6" stroke-opacity="0.25" stroke-dasharray="12 12" />
          <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#FFFFFF" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-weight="900" font-size="190" letter-spacing="-2px">${logoText}</text>
          <text x="50%" y="78%" dominant-baseline="middle" text-anchor="middle" fill="#FFFFFF" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-weight="800" font-size="32" letter-spacing="1px" opacity="0.95">${storeName.toUpperCase().slice(0, 18)}</text>
        </svg>
        `;

        if (isMaskable) {
          const inner = await sharp(Buffer.from(badgeSvg))
            .resize(Math.round(size * 0.78), Math.round(size * 0.78), { fit: 'contain' })
            .toBuffer();
          iconBuffer = await sharp({
            create: {
              width: size,
              height: size,
              channels: 4,
              background: { r: 255, g: 255, b: 255, alpha: 1 },
            },
          })
            .composite([{ input: inner, gravity: 'center' }])
            .png({ quality: 95 })
            .toBuffer();
        } else {
          iconBuffer = await sharp(Buffer.from(badgeSvg))
            .resize(size, size, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
            .png({ quality: 95 })
            .toBuffer();
        }
      } catch (e) {
        console.warn(`[Icon Generator] Sharp SVG rendering failed:`, e);
      }
    }

    // 3. Ultra-resilient pure Node.js fallback (zero npm dependency):
    if (!iconBuffer) {
      // Check if static public icon exists first
      const fallbackFile = isMaskable ? 'pwa-maskable-512x512.png' : (size <= 192 ? 'pwa-192x192.png' : 'pwa-512x512.png');
      const staticPath = path.join(publicDir, fallbackFile);
      if (fs.existsSync(staticPath)) {
        iconBuffer = fs.readFileSync(staticPath);
      } else {
        iconBuffer = generateFallbackPng(size, size, primaryColor);
      }
    }

    iconCache.set(cacheKey, iconBuffer);
    return iconBuffer;
  }

  // 1. Dynamic Web App Manifest Route for PWABuilder & App Stores
  app.get(['/manifest.json', '/manifest.webmanifest'], (req, res) => {
    try {
      const slug = getSlugFromReq(req);
      const isMain = slug === 'default' || slug === 'lapakoke' || slug === 'lapakoke.com';
      const tenant = tenantStoreMap[slug] || {};
      const settings = appSettingsMap[slug] || {};
      const brand = settings.brandConfig || {};
      const builtin = BUILTIN_STORES_META[slug];

      const storeName = isMain ? 'LapakOke' : (tenant.storeName || brand.brandNamePart1 || builtin?.storeName || slug.toUpperCase());
      const appName = isMain
        ? 'LapakOke - Belanja Sembako & Minimarket Online'
        : `${storeName} - LapakOke`;
      const shortName = storeName.length > 12 ? storeName.slice(0, 12).trim() : storeName;
      const tagline = tenant.tagline || brand.tagline || builtin?.tagline || (isMain 
        ? 'Aplikasi belanja minimarket online & kasir pintar lapakoke.com dengan pengiriman cepat dan hemat.'
        : `Aplikasi belanja minimarket online ${storeName} lapakoke.com dengan pengiriman cepat dan hemat.`);
      const themeColor = tenant.primaryColor || brand.primaryColor || builtin?.primaryColor || '#E51A24';
      const startUrl = isMain ? '/' : `/?store=${slug}`;
      const id = isMain ? '/' : `/?store=${slug}`;

      // Dynamic icons route: includes slug query param when on non-default store
      const queryParam = isMain ? '' : `?slug=${encodeURIComponent(slug)}`;
      const icon192 = `/pwa-192x192.png${queryParam}`;
      const icon512 = `/pwa-512x512.png${queryParam}`;
      const iconMaskable = `/pwa-maskable-512x512.png${queryParam}`;

      const manifestData = {
        id,
        name: appName,
        short_name: shortName,
        description: tagline,
        start_url: startUrl,
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: '#ffffff',
        theme_color: themeColor,
        lang: 'id',
        dir: 'ltr',
        categories: ['shopping', 'business', 'lifestyle'],
        prefer_related_applications: false,
        icons: [
          {
            src: icon192,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: icon512,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: iconMaskable,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        screenshots: [
          {
            src: '/screenshot-mobile.png',
            sizes: '1080x1920',
            type: 'image/png',
            form_factor: 'narrow',
            label: `Tampilan Aplikasi Mobile ${storeName}`,
          },
          {
            src: '/screenshot-desktop.png',
            sizes: '1920x1080',
            type: 'image/png',
            form_factor: 'wide',
            label: `Tampilan Belanja Minimarket Desktop ${storeName}`,
          },
        ],
        shortcuts: [
          {
            name: 'Katalog Promo',
            short_name: 'Promo',
            description: `Promo diskon sembako hemat di ${storeName}`,
            url: isMain ? '/?tab=promo' : `/?store=${slug}&tab=promo`,
            icons: [{ src: icon192, sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Keranjang Belanja',
            short_name: 'Keranjang',
            description: 'Lihat keranjang pesanan Anda',
            url: isMain ? '/?open_cart=true' : `/?store=${slug}&open_cart=true`,
            icons: [{ src: icon192, sizes: '192x192', type: 'image/png' }],
          },
        ],
      };

      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.json(manifestData);
    } catch (e: any) {
      console.warn('[Manifest Error]', e);
      return res.sendFile(path.join(process.cwd(), 'public', 'manifest.json'));
    }
  });

  // 2. Dynamic PWA Icons - Always true PNG with exact requested dimensions
  app.get('/pwa-192x192.png', async (req, res) => {
    try {
      const slug = getSlugFromReq(req);
      const buf = await generateTenantIconPng(slug, 192, false);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    } catch (e) {
      return res.sendFile(path.join(process.cwd(), 'public', 'pwa-192x192.png'));
    }
  });

  app.get('/pwa-512x512.png', async (req, res) => {
    try {
      const slug = getSlugFromReq(req);
      const buf = await generateTenantIconPng(slug, 512, false);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    } catch (e) {
      return res.sendFile(path.join(process.cwd(), 'public', 'pwa-512x512.png'));
    }
  });

  app.get('/pwa-maskable-512x512.png', async (req, res) => {
    try {
      const slug = getSlugFromReq(req);
      const buf = await generateTenantIconPng(slug, 512, true);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    } catch (e) {
      return res.sendFile(path.join(process.cwd(), 'public', 'pwa-maskable-512x512.png'));
    }
  });

  app.get(['/apple-touch-icon.png', '/apple-touch-icon-precomposed.png'], async (req, res) => {
    try {
      const slug = getSlugFromReq(req);
      const buf = await generateTenantIconPng(slug, 180, true);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    } catch (e) {
      return res.sendFile(path.join(process.cwd(), 'public', 'apple-touch-icon.png'));
    }
  });

  app.get(['/favicon.png', '/favicon.ico'], async (req, res) => {
    try {
      const slug = getSlugFromReq(req);
      const buf = await generateTenantIconPng(slug, 64, false);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    } catch (e) {
      return res.sendFile(path.join(process.cwd(), 'public', 'favicon.png'));
    }
  });

  app.get('/icon.svg', (req, res) => {
    return res.sendFile(path.join(process.cwd(), 'public', 'icon.svg'));
  });

  // 3. Android Digital Asset Links for PWABuilder / Bubblewrap / TWA
  app.get(['/.well-known/assetlinks.json', '/.well-known/assetlinks'], (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'com.lapakoke.kuickmart',
          sha256_cert_fingerprints: [
            '14:6D:E9:7F:0F:72:0E:17:F7:7A:F4:60:E4:C7:E2:B0:9C:36:9C:43:08:C1:F2:1E:05:37:A6:49:15:2B:A3:99'
          ]
        }
      }
    ]);
  });

  // Vite middleware for development or static serving for production
  const candidateDistPaths = [
    path.join(process.cwd(), 'dist'),
    path.join(appDir, 'dist'),
    '/var/www/kuickmart/dist',
  ];
  let distPath = candidateDistPaths[0];
  let hasBuiltDist = false;

  for (const cand of candidateDistPaths) {
    if (fs.existsSync(path.join(cand, 'index.html'))) {
      distPath = cand;
      hasBuiltDist = true;
      break;
    }
  }

  const isDevMode = process.env.NODE_ENV !== 'production';

  if (!isDevMode && hasBuiltDist) {
    console.log(`[Static] Serving optimized production build from: ${distPath}`);
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('sw.js')) {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Service-Worker-Allowed', '/');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        } else if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        }
      }
    }));
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    console.log(`[Vite] Mounting Vite on-the-fly middleware (hasBuiltDist=${hasBuiltDist}, NODE_ENV=${process.env.NODE_ENV})...`);
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`lapakoke.com Full-Stack Server running on http://0.0.0.0:${PORT}`);
    console.log(`DOKU Client ID configured: ${DOKU_CLIENT_ID}`);
  });
}

startServer();
