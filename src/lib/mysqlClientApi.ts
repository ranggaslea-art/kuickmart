import { Product, Category, BrandItem, Store, MemberProfile, StaffUser, Order } from '../types';

export interface MySqlStatusResponse {
  connected: boolean;
  message: string;
  version?: string;
  tableCounts?: Record<string, number>;
  config?: {
    host: string;
    port: number;
    user: string;
    database: string;
  };
}

/**
 * Cek status koneksi MySQL dari backend
 */
export async function fetchMySqlStatus(): Promise<MySqlStatusResponse> {
  try {
    const res = await fetch('/api/mysql/status');
    if (!res.ok) {
      return {
        connected: false,
        message: `HTTP ${res.status}: Gagal menghubungi endpoint status MySQL`,
      };
    }
    return await res.json();
  } catch (err: any) {
    return {
      connected: false,
      message: err.message || 'Koneksi jaringan terputus',
    };
  }
}

/**
 * Uji koneksi dan refresh status
 */
export async function triggerMySqlTest(): Promise<MySqlStatusResponse> {
  try {
    const res = await fetch('/api/mysql/test', { method: 'POST' });
    return await res.json();
  } catch (err: any) {
    return {
      connected: false,
      message: err.message || 'Koneksi jaringan terputus',
    };
  }
}

/**
 * Inisialisasi skema tabel otomatis di database MySQL
 */
export async function triggerMySqlInitSchema(): Promise<{ success: boolean; message: string }> {
  try {
    const res = await fetch('/api/mysql/init-schema', { method: 'POST' });
    return await res.json();
  } catch (err: any) {
    return {
      success: false,
      message: err.message || 'Koneksi jaringan terputus',
    };
  }
}

/**
 * Migrasikan seluruh data toko (Produk, Kategori, Merek, Toko, Staf, dll) ke MySQL dalam 1 kali klik
 */
export async function migrateAllDataToMySql(payload: {
  tenantSlug: string;
  products: Product[];
  categories?: Category[];
  brands?: BrandItem[];
  stores?: Store[];
  customers?: MemberProfile[];
  staffUsers?: StaffUser[];
  orders?: Order[];
}): Promise<{
  success: boolean;
  message: string;
  counts?: Record<string, number>;
}> {
  try {
    const { products = [], categories = [], brands = [], stores = [], customers = [], staffUsers = [], orders = [] } = payload;
    
    // Batching untuk menghindari batasan ukuran payload HTTP (misal Nginx 1MB / Cloudflare / Express)
    const BATCH_SIZE = 15;
    const totalBatches = Math.max(1, Math.ceil(products.length / BATCH_SIZE));
    let totalMigratedProducts = 0;
    let lastCounts: Record<string, number> = {};

    for (let i = 0; i < totalBatches; i++) {
      const sliceStart = i * BATCH_SIZE;
      const sliceEnd = sliceStart + BATCH_SIZE;
      const chunkProducts = products.slice(sliceStart, sliceEnd);

      const batchPayload = {
        tenantSlug: payload.tenantSlug || 'default',
        products: chunkProducts,
        // Kirim metadata hanya di batch pertama
        categories: i === 0 ? categories : [],
        brands: i === 0 ? brands : [],
        stores: i === 0 ? stores : [],
        customers: i === 0 ? customers : [],
        staffUsers: i === 0 ? staffUsers : [],
        orders: i === 0 ? orders : [],
      };

      const res = await fetch('/api/mysql/migrate-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(batchPayload),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        const text = await res.text();
        throw new Error(
          res.status === 413
            ? 'Ukuran data terlalu besar untuk proxy server. Mengirim data dalam batch lebih kecil...'
            : `Server merespon dengan status ${res.status}: ${text.slice(0, 100)}`
        );
      }

      const json = await res.json();
      if (!json.success) {
        throw new Error(json.message || 'Gagal menyimpan batch ke database');
      }

      totalMigratedProducts += json.counts?.products || chunkProducts.length;
      lastCounts = { ...json.counts, products: totalMigratedProducts };
    }

    return {
      success: true,
      message: `Migrasi selesai! ${totalMigratedProducts} produk, ${categories.length} kategori, dan ${orders.length} transaksi berhasil disinkronkan ke MySQL.`,
      counts: lastCounts,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || 'Gagal mengirim data migrasi ke server MySQL',
    };
  }
}

/**
 * Simpan atau perbarui produk individual ke MySQL
 */
export async function saveProductToMySql(product: Product, tenantSlug: string = 'default'): Promise<boolean> {
  try {
    const res = await fetch('/api/mysql/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product, tenantSlug }),
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch {
    return false;
  }
}

/**
 * Simpan daftar produk sekaligus ke MySQL
 */
export async function saveProductsToMySql(products: Product[], tenantSlug: string = 'default'): Promise<boolean> {
  try {
    for (const prod of products) {
      await saveProductToMySql(prod, tenantSlug);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Hapus produk dari MySQL
 */
export async function deleteProductFromMySql(productId: string, tenantSlug: string = 'default'): Promise<boolean> {
  try {
    const res = await fetch(`/api/mysql/products/${encodeURIComponent(productId)}?tenantSlug=${encodeURIComponent(tenantSlug)}`, {
      method: 'DELETE',
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch {
    return false;
  }
}

/**
 * Ambil daftar produk dari MySQL
 */
export async function fetchProductsFromMySql(tenantSlug: string = 'default'): Promise<Product[] | null> {
  try {
    const res = await fetch(`/api/mysql/products?tenantSlug=${encodeURIComponent(tenantSlug)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.products || null;
  } catch {
    return null;
  }
}

/**
 * Ambil daftar kategori dari MySQL
 */
export async function fetchCategoriesFromMySql(tenantSlug: string = 'default'): Promise<Category[] | null> {
  try {
    const res = await fetch(`/api/mysql/categories?tenantSlug=${encodeURIComponent(tenantSlug)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.categories || null;
  } catch {
    return null;
  }
}

/**
 * Simpan satu kategori ke MySQL
 */
export async function saveCategoryToMySql(category: Category, tenantSlug: string = 'default'): Promise<boolean> {
  try {
    const res = await fetch('/api/mysql/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category, tenantSlug }),
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch {
    return false;
  }
}

/**
 * Simpan daftar kategori ke MySQL
 */
export async function saveCategoriesToMySql(categories: Category[], tenantSlug: string = 'default'): Promise<boolean> {
  try {
    const res = await fetch('/api/mysql/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categories, tenantSlug }),
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch {
    return false;
  }
}

/**
 * Hapus kategori dari MySQL
 */
export async function deleteCategoryFromMySql(categoryId: string, tenantSlug: string = 'default'): Promise<boolean> {
  try {
    const res = await fetch(`/api/mysql/categories/${encodeURIComponent(categoryId)}?tenantSlug=${encodeURIComponent(tenantSlug)}`, {
      method: 'DELETE',
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch {
    return false;
  }
}

/**
 * Ambil daftar merek dari MySQL
 */
export async function fetchBrandsFromMySql(tenantSlug: string = 'default'): Promise<BrandItem[] | null> {
  try {
    const res = await fetch(`/api/mysql/brands?tenantSlug=${encodeURIComponent(tenantSlug)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.brands || null;
  } catch {
    return null;
  }
}

/**
 * Simpan daftar merek ke MySQL
 */
export async function saveBrandsToMySql(brands: BrandItem[], tenantSlug: string = 'default'): Promise<boolean> {
  try {
    const res = await fetch('/api/mysql/brands', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brands, tenantSlug }),
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch {
    return false;
  }
}

/**
 * Hapus merek dari MySQL
 */
export async function deleteBrandFromMySql(brandId: string, tenantSlug: string = 'default'): Promise<boolean> {
  try {
    const res = await fetch(`/api/mysql/brands/${encodeURIComponent(brandId)}?tenantSlug=${encodeURIComponent(tenantSlug)}`, {
      method: 'DELETE',
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch {
    return false;
  }
}

/**
 * Simpan transaksi pesanan ke MySQL
 */
export async function saveOrderToMySql(order: Order, tenantSlug: string = 'default'): Promise<boolean> {
  try {
    const res = await fetch('/api/mysql/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order, tenantSlug }),
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch {
    return false;
  }
}

/**
 * Ambil daftar transaksi pesanan dari MySQL
 */
export async function fetchOrdersFromMySql(tenantSlug: string = 'default'): Promise<Order[] | null> {
  try {
    const res = await fetch(`/api/mysql/orders?tenantSlug=${encodeURIComponent(tenantSlug)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.orders || null;
  } catch {
    return null;
  }
}

// ==========================================
// MYSQL PURCHASES (PEMBELIAN) API CLIENT
// ==========================================

import { PurchaseOrder, Supplier } from '../types';

/**
 * Simpan satu faktur pesanan pembelian ke database MySQL
 */
export async function savePurchaseToMySql(purchase: PurchaseOrder, tenantSlug: string = 'default'): Promise<boolean> {
  try {
    const res = await fetch('/api/mysql/purchases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ purchase, tenantSlug }),
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch (err) {
    console.error('Error savePurchaseToMySql:', err);
    return false;
  }
}

/**
 * Simpan daftar faktur pesanan pembelian (batch) ke database MySQL
 */
export async function savePurchasesToMySql(purchases: PurchaseOrder[], tenantSlug: string = 'default'): Promise<boolean> {
  try {
    if (!Array.isArray(purchases) || purchases.length === 0) return true;
    const res = await fetch('/api/mysql/purchases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ purchases, tenantSlug }),
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch (err) {
    console.error('Error savePurchasesToMySql:', err);
    return false;
  }
}

/**
 * Ambil daftar faktur pesanan pembelian dari database MySQL
 */
export async function fetchPurchasesFromMySql(tenantSlug: string = 'default'): Promise<PurchaseOrder[] | null> {
  try {
    const res = await fetch(`/api/mysql/purchases?tenantSlug=${encodeURIComponent(tenantSlug)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.purchases || null;
  } catch (err) {
    console.error('Error fetchPurchasesFromMySql:', err);
    return null;
  }
}

/**
 * Hapus faktur pesanan pembelian dari database MySQL
 */
export async function deletePurchaseFromMySql(purchaseId: string, tenantSlug: string = 'default'): Promise<boolean> {
  try {
    const res = await fetch(`/api/mysql/purchases/${encodeURIComponent(purchaseId)}?tenantSlug=${encodeURIComponent(tenantSlug)}`, {
      method: 'DELETE',
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch (err) {
    console.error('Error deletePurchaseFromMySql:', err);
    return false;
  }
}

// ==========================================
// MYSQL SUPPLIERS (PEMASOK) API CLIENT
// ==========================================

/**
 * Simpan satu pemasok ke database MySQL
 */
export async function saveSupplierToMySql(supplier: Supplier, tenantSlug: string = 'default'): Promise<boolean> {
  try {
    const res = await fetch('/api/mysql/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ supplier, tenantSlug }),
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch (err) {
    console.error('Error saveSupplierToMySql:', err);
    return false;
  }
}

/**
 * Simpan daftar pemasok (batch) ke database MySQL
 */
export async function saveSuppliersToMySql(suppliers: Supplier[], tenantSlug: string = 'default'): Promise<boolean> {
  try {
    if (!Array.isArray(suppliers) || suppliers.length === 0) return true;
    const res = await fetch('/api/mysql/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ suppliers, tenantSlug }),
    });
    const json = await res.json();
    return Boolean(json.success);
  } catch (err) {
    console.error('Error saveSuppliersToMySql:', err);
    return false;
  }
}

/**
 * Ambil daftar pemasok dari database MySQL
 */
export async function fetchSuppliersFromMySql(tenantSlug: string = 'default'): Promise<Supplier[] | null> {
  try {
    const res = await fetch(`/api/mysql/suppliers?tenantSlug=${encodeURIComponent(tenantSlug)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.suppliers || null;
  } catch (err) {
    console.error('Error fetchSuppliersFromMySql:', err);
    return null;
  }
}

// ==========================================
// MYSQL STORES (CABANG TOKO) API CLIENT
// ==========================================

/**
 * Simpan daftar cabang toko ke MySQL Server dan Backend
 */
export async function saveStoresToMySql(stores: Store[], tenantSlug: string = 'default'): Promise<boolean> {
  try {
    if (!Array.isArray(stores)) return false;
    const res = await fetch('/api/stores', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tenant-slug': tenantSlug,
      },
      body: JSON.stringify({ stores, tenantSlug }),
    });
    const json = await res.json().catch(() => ({}));
    return Boolean(json.success);
  } catch (err) {
    console.error('Error saveStoresToMySql:', err);
    return false;
  }
}

/**
 * Ambil seluruh cabang toko dari MySQL / Backend Server
 */
export async function fetchStoresFromMySql(tenantSlug: string = 'default'): Promise<Store[] | null> {
  try {
    const res = await fetch(`/api/stores?tenantSlug=${encodeURIComponent(tenantSlug)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.stores || null;
  } catch (err) {
    console.error('Error fetchStoresFromMySql:', err);
    return null;
  }
}

/**
 * Hapus cabang toko dari MySQL / Backend Server
 */
export async function deleteStoreFromMySql(storeId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/stores/${encodeURIComponent(storeId)}`, {
      method: 'DELETE',
    });
    const json = await res.json().catch(() => ({}));
    return Boolean(json.success);
  } catch (err) {
    console.error('Error deleteStoreFromMySql:', err);
    return false;
  }
}

// ==========================================
// MYSQL STAFF USERS & ADMIN AUTH API CLIENT
// ==========================================

/**
 * Ambil daftar staf & admin dari MySQL (tanpa ekspos password asli)
 */
export async function fetchStaffUsersFromMySql(tenantSlug: string = 'default'): Promise<StaffUser[] | null> {
  try {
    const res = await fetch(`/api/mysql/staff-users?tenantSlug=${encodeURIComponent(tenantSlug)}`, {
      cache: 'no-cache',
    });
    if (!res.ok) return null;
    const json = await res.json();
    return Array.isArray(json.staffUsers) ? json.staffUsers : null;
  } catch (err) {
    console.error('Error fetchStaffUsersFromMySql:', err);
    return null;
  }
}

/**
 * Simpan / perbarui satu akun staf & password ke database MySQL
 */
export async function saveStaffUserToMySql(
  user: StaffUser & { newPassword?: string },
  tenantSlug: string = 'default'
): Promise<{ success: boolean; staffUsers?: StaffUser[]; message?: string; source?: string }> {
  try {
    const res = await fetch('/api/mysql/staff-users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tenant-slug': tenantSlug,
      },
      body: JSON.stringify({ user, tenantSlug }),
    });
    const json = await res.json().catch(() => ({}));
    return {
      success: Boolean(json.success),
      staffUsers: Array.isArray(json.staffUsers) ? json.staffUsers : undefined,
      message: json.message,
      source: json.source,
    };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal menghubungi server MySQL' };
  }
}

/**
 * Simpan / sinkronkan daftar akun staf ke database MySQL
 */
export async function saveStaffUsersToMySql(
  users: Array<StaffUser & { newPassword?: string }>,
  tenantSlug: string = 'default'
): Promise<{ success: boolean; staffUsers?: StaffUser[]; message?: string; source?: string }> {
  try {
    if (!Array.isArray(users) || users.length === 0) return { success: true, staffUsers: [] };
    const res = await fetch('/api/mysql/staff-users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tenant-slug': tenantSlug,
      },
      body: JSON.stringify({ users, tenantSlug }),
    });
    const json = await res.json().catch(() => ({}));
    return {
      success: Boolean(json.success),
      staffUsers: Array.isArray(json.staffUsers) ? json.staffUsers : undefined,
      message: json.message,
      source: json.source,
    };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal menghubungi server MySQL' };
  }
}

/**
 * Hapus akun staf dari database MySQL
 */
export async function deleteStaffUserFromMySql(
  userId: string,
  tenantSlug: string = 'default'
): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await fetch(
      `/api/mysql/staff-users/${encodeURIComponent(userId)}?tenantSlug=${encodeURIComponent(tenantSlug)}`,
      { method: 'DELETE' }
    );
    const json = await res.json().catch(() => ({}));
    return { success: Boolean(json.success), message: json.message };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal menghapus dari MySQL' };
  }
}

const ADMIN_SESSION_TOKEN_KEY = 'lapakoke_admin_session_token';

export function getAdminSessionToken(): string {
  try {
    return sessionStorage.getItem(ADMIN_SESSION_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAdminSessionToken(token: string | null | undefined): void {
  try {
    if (token && token.trim()) {
      sessionStorage.setItem(ADMIN_SESSION_TOKEN_KEY, token.trim());
    } else {
      sessionStorage.removeItem(ADMIN_SESSION_TOKEN_KEY);
    }
  } catch {
    // Abaikan jika sessionStorage tidak tersedia
  }
}

export function clearAdminSessionToken(): void {
  setAdminSessionToken(null);
}

/**
 * Verifikasi login Admin / Kasir langsung ke database MySQL di server
 * agar bisa login dari perangkat & media mana saja menggunakan password tersimpan di MySQL.
 */
export async function loginStaffWithMySql({
  tenantSlug = 'default',
  username,
  password,
}: {
  tenantSlug?: string;
  username: string;
  password: string;
}): Promise<{
  success: boolean;
  user?: StaffUser;
  token?: string;
  message?: string;
  source?: string;
  networkError?: boolean;
}> {
  try {
    const res = await fetch('/api/mysql/staff-users/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tenant-slug': tenantSlug,
      },
      body: JSON.stringify({ tenantSlug, username, password }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success && json.token) {
      setAdminSessionToken(json.token);
    }
    return {
      success: Boolean(res.ok && json.success),
      user: json.user,
      token: json.token,
      message: json.message,
      source: json.source,
      networkError: false,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Tidak dapat terhubung ke server MySQL',
      networkError: true,
    };
  }
}

// ==========================================
// MYSQL CUSTOMERS (PELANGGAN & MEMBER) API CLIENT
// ==========================================

/**
 * Ambil seluruh data pelanggan / member dari MySQL (berlaku di semua domain & subdomain)
 */
export async function fetchCustomersFromMySql(
  tenantSlug: string = 'default',
  allTenants: boolean = true
): Promise<MemberProfile[] | null> {
  try {
    const res = await fetch(
      `/api/mysql/customers?tenantSlug=${encodeURIComponent(tenantSlug)}&allTenants=${allTenants ? 'true' : 'false'}`,
      { cache: 'no-cache' }
    );
    if (!res.ok) return null;
    const json = await res.json();
    return Array.isArray(json.customers) ? json.customers : null;
  } catch (err) {
    console.error('Error fetchCustomersFromMySql:', err);
    return null;
  }
}

/**
 * Cari pelanggan lama berdasarkan No. HP, Email, atau Nomor Member di MySQL (lintas semua domain & subdomain)
 */
export async function lookupCustomerFromMySql(
  query: string,
  tenantSlug: string = 'default',
  allTenants: boolean = true
): Promise<MemberProfile | null> {
  try {
    const clean = String(query || '').trim();
    if (!clean) return null;
    const res = await fetch(
      `/api/mysql/customers/lookup?query=${encodeURIComponent(clean)}&tenantSlug=${encodeURIComponent(tenantSlug)}&allTenants=${allTenants ? 'true' : 'false'}`,
      { cache: 'no-cache' }
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.found && json.customer ? json.customer : null;
  } catch (err) {
    console.error('Error lookupCustomerFromMySql:', err);
    return null;
  }
}

/**
 * Ambil riwayat belanja pelanggan dari MySQL lintas semua domain & subdomain
 */
export async function fetchCustomerOrderHistoryFromMySql(params: {
  customerId?: string;
  phone?: string;
  email?: string;
  tenantSlug?: string;
  allTenants?: boolean;
}): Promise<{ success: boolean; orders: Order[]; source?: string }> {
  try {
    const qs = new URLSearchParams();
    if (params.customerId) qs.set('customerId', params.customerId);
    if (params.phone) qs.set('phone', params.phone);
    if (params.email) qs.set('email', params.email);
    qs.set('tenantSlug', params.tenantSlug || 'default');
    qs.set('allTenants', params.allTenants === false ? 'false' : 'true');

    const res = await fetch(`/api/mysql/customers/orders?${qs.toString()}`, {
      cache: 'no-cache',
    });
    if (!res.ok) {
      return { success: false, orders: [] };
    }
    const json = await res.json();
    return {
      success: Boolean(json.success),
      orders: Array.isArray(json.orders) ? json.orders : [],
      source: json.source,
    };
  } catch (err) {
    console.error('Error fetchCustomerOrderHistoryFromMySql:', err);
    return { success: false, orders: [] };
  }
}

/**
 * Simpan atau perbarui 1 akun pelanggan/member ke MySQL (opsional ubah Password/PIN)
 */
export async function saveCustomerToMySql(
  customer: MemberProfile,
  tenantSlug: string = 'default',
  passwordChange?: { currentPassword?: string; newPassword?: string }
): Promise<{
  success: boolean;
  customer?: MemberProfile;
  source?: string;
  message?: string;
  wrongPassword?: boolean;
}> {
  try {
    const res = await fetch('/api/mysql/customers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tenant-slug': tenantSlug,
      },
      body: JSON.stringify({
        customer,
        tenantSlug,
        ...(passwordChange?.newPassword
          ? {
              currentPassword: passwordChange.currentPassword || '',
              newPassword: passwordChange.newPassword,
            }
          : {}),
      }),
    });
    const json = await res.json().catch(() => ({}));
    return {
      success: Boolean(res.ok && json.success),
      customer: json.customer,
      source: json.source,
      message: json.message,
      wrongPassword: Boolean(json.wrongPassword),
    };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal menghubungi server database.' };
  }
}

/**
 * Simpan / sinkronkan daftar pelanggan/member sekaligus ke MySQL
 */
export async function saveCustomersToMySql(
  customers: MemberProfile[],
  tenantSlug: string = 'default'
): Promise<boolean> {
  try {
    if (!Array.isArray(customers) || customers.length === 0) return true;
    const res = await fetch('/api/mysql/customers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tenant-slug': tenantSlug,
      },
      body: JSON.stringify({ customers, tenantSlug }),
    });
    const json = await res.json().catch(() => ({}));
    return Boolean(res.ok && json.success);
  } catch {
    return false;
  }
}

/**
 * Verifikasi login akun pelanggan/member terhadap MySQL
 */
export async function loginCustomerWithMySql({
  tenantSlug = 'default',
  identifier,
  password,
}: {
  tenantSlug?: string;
  identifier: string;
  password: string;
}): Promise<{
  success: boolean;
  customer?: MemberProfile;
  wrongPassword?: boolean;
  notFound?: boolean;
  message?: string;
}> {
  try {
    const res = await fetch('/api/mysql/customers/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tenant-slug': tenantSlug,
      },
      body: JSON.stringify({ tenantSlug, identifier, password }),
    });
    const json = await res.json().catch(() => ({}));
    return {
      success: Boolean(res.ok && json.success),
      customer: json.customer,
      wrongPassword: Boolean(json.wrongPassword),
      notFound: Boolean(json.notFound),
      message: json.message,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Gagal menghubungi server MySQL',
    };
  }
}

/**
 * Hapus data pelanggan dari MySQL
 */
export async function deleteCustomerFromMySql(
  customerId: string,
  tenantSlug: string = 'default'
): Promise<boolean> {
  try {
    const res = await fetch(
      `/api/mysql/customers/${encodeURIComponent(customerId)}?tenantSlug=${encodeURIComponent(tenantSlug)}`,
      { method: 'DELETE' }
    );
    const json = await res.json().catch(() => ({}));
    return Boolean(json.success);
  } catch {
    return false;
  }
}

// ==========================================
// MYSQL BACKUP & RESTORE API CLIENT
// ==========================================

export interface MySqlBackupTableInfo {
  name: string;
  rows: number;
  dataBytes: number;
  indexBytes: number;
  totalBytes: number;
  engine: string;
  collation: string;
}

export interface MySqlBackupSnapshotInfo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  modifiedAt: string;
}

export interface MySqlBackupTablesResponse {
  success: boolean;
  connected: boolean;
  message: string;
  database: string;
  host?: string;
  port?: number;
  version?: string | null;
  tables: MySqlBackupTableInfo[];
  totalRows: number;
  totalBytes: number;
  snapshots: MySqlBackupSnapshotInfo[];
  authError?: boolean;
}

export interface MySqlBackupExportResult {
  success: boolean;
  filename?: string;
  sizeBytes?: number;
  tableCount?: number;
  rowCount?: number;
  savedToDisk?: boolean;
  sqlContent?: string;
  snapshots?: MySqlBackupSnapshotInfo[];
  message: string;
  connected?: boolean;
  authError?: boolean;
}

export interface MySqlRestoreResult {
  success: boolean;
  partialSuccess?: boolean;
  source?: string;
  totalStatements?: number;
  executedStatements?: number;
  failedStatements?: number;
  errors?: Array<{ index: number; statement: string; error: string }>;
  safetyBackupFile?: string | null;
  durationMs?: number;
  snapshots?: MySqlBackupSnapshotInfo[];
  blockedReasons?: string[];
  message: string;
  connected?: boolean;
  authError?: boolean;
}

function getAdminAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getAdminSessionToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra || {}),
  };
}

export async function fetchMySqlBackupTables(): Promise<MySqlBackupTablesResponse> {
  try {
    const res = await fetch('/api/mysql/backup/tables', {
      cache: 'no-cache',
      headers: getAdminAuthHeaders(),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 403) {
      return {
        success: false,
        connected: false,
        authError: true,
        message: json.message || 'Akses administrator diperlukan.',
        database: '',
        tables: [],
        totalRows: 0,
        totalBytes: 0,
        snapshots: [],
      };
    }
    if (!res.ok) {
      return {
        success: false,
        connected: false,
        message: json.message || 'Gagal memuat daftar tabel MySQL.',
        database: json.database || '',
        tables: [],
        totalRows: 0,
        totalBytes: 0,
        snapshots: Array.isArray(json.snapshots) ? json.snapshots : [],
      };
    }
    return {
      success: Boolean(json.success),
      connected: Boolean(json.connected),
      message: json.message || '',
      database: json.database || '',
      host: json.host,
      port: json.port,
      version: json.version || null,
      tables: Array.isArray(json.tables) ? json.tables : [],
      totalRows: Number(json.totalRows) || 0,
      totalBytes: Number(json.totalBytes) || 0,
      snapshots: Array.isArray(json.snapshots) ? json.snapshots : [],
    };
  } catch (err: any) {
    return {
      success: false,
      connected: false,
      message: err?.message || 'Tidak dapat menghubungi server backend.',
      database: '',
      tables: [],
      totalRows: 0,
      totalBytes: 0,
      snapshots: [],
    };
  }
}

export async function createMySqlBackup(options: {
  tables?: string[];
  includeSchema: boolean;
  includeData: boolean;
  addDropTable: boolean;
  saveToServer: boolean;
  prefix?: string;
}): Promise<MySqlBackupExportResult> {
  try {
    const res = await fetch('/api/mysql/backup/export', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(options),
    });
    const json = await res.json().catch(() => ({}));
    return {
      success: Boolean(res.ok && json.success),
      filename: json.filename,
      sizeBytes: json.sizeBytes,
      tableCount: json.tableCount,
      rowCount: json.rowCount,
      savedToDisk: json.savedToDisk,
      sqlContent: json.sqlContent,
      snapshots: Array.isArray(json.snapshots) ? json.snapshots : undefined,
      message: json.message || (res.ok ? 'Backup selesai.' : 'Gagal membuat backup database.'),
      connected: json.connected,
      authError: res.status === 401 || res.status === 403,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Gagal menghubungi server untuk backup database.',
    };
  }
}

export async function downloadMySqlBackupSnapshot(
  filename: string
): Promise<{ success: boolean; message: string }> {
  try {
    const res = await fetch(`/api/mysql/backup/snapshots/${encodeURIComponent(filename)}`, {
      headers: getAdminAuthHeaders(),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      return {
        success: false,
        message: json.message || 'Gagal mengunduh snapshot backup.',
      };
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { success: true, message: `File ${filename} sedang diunduh.` };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal mengunduh snapshot.' };
  }
}

export async function deleteMySqlBackupSnapshot(
  filename: string
): Promise<{ success: boolean; message: string; snapshots?: MySqlBackupSnapshotInfo[] }> {
  try {
    const res = await fetch(`/api/mysql/backup/snapshots/${encodeURIComponent(filename)}`, {
      method: 'DELETE',
      headers: getAdminAuthHeaders(),
    });
    const json = await res.json().catch(() => ({}));
    return {
      success: Boolean(res.ok && json.success),
      message: json.message || (res.ok ? 'Snapshot dihapus.' : 'Gagal menghapus snapshot.'),
      snapshots: Array.isArray(json.snapshots) ? json.snapshots : undefined,
    };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal menghubungi server.' };
  }
}

export async function restoreMySqlDatabase(payload: {
  sqlContent?: string;
  snapshotFilename?: string;
  autoBackupBeforeRestore: boolean;
  stopOnError?: boolean;
}): Promise<MySqlRestoreResult> {
  try {
    const res = await fetch('/api/mysql/restore', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    return {
      success: Boolean(res.ok && json.success),
      partialSuccess: Boolean(json.partialSuccess),
      source: json.source,
      totalStatements: json.totalStatements,
      executedStatements: json.executedStatements,
      failedStatements: json.failedStatements,
      errors: Array.isArray(json.errors) ? json.errors : [],
      safetyBackupFile: json.safetyBackupFile || null,
      durationMs: json.durationMs,
      snapshots: Array.isArray(json.snapshots) ? json.snapshots : undefined,
      blockedReasons: Array.isArray(json.blockedReasons) ? json.blockedReasons : undefined,
      message: json.message || (res.ok ? 'Restore selesai.' : 'Restore database gagal.'),
      connected: json.connected,
      authError: res.status === 401 || res.status === 403,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Gagal menghubungi server untuk restore database.',
    };
  }
}


