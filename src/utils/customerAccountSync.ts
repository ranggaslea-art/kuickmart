import { collection, doc, getDoc, getDocs, limit, query, setDoc, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Address, MemberProfile } from '../types';
import {
  lookupCustomerFromMySql,
  saveCustomerToMySql,
  saveCustomersToMySql,
} from '../lib/mysqlClientApi';
import { getTenantStorageKey } from './tenantHelper';

export const CUSTOMER_SESSION_STORAGE_KEY = 'lapakoke_customer_session';
export const CUSTOMER_ACCOUNTS_STORAGE_KEY = 'lapakoke_customer_accounts';
export const TENANT_CUSTOMERS_STORAGE_PREFIX = 'toko_online_customers';
export const TENANT_MEMBER_STORAGE_PREFIX = 'nusamart_member';

/**
 * Normalisasi nomor HP / WhatsApp Indonesia ke format 08...
 */
export function normalizeCustomerPhone(raw?: string | null): string {
  let clean = String(raw || '').replace(/\D/g, '');
  if (clean.startsWith('62')) {
    clean = '0' + clean.slice(2);
  }
  return clean;
}

/**
 * Cek apakah Address masih berisi placeholder dummy INITIAL_ADDRESSES[0]
 */
export function isDummyPlaceholderAddress(addr?: Partial<Address> | null): boolean {
  if (!addr) return true;
  const recipient = String(addr.recipientName || '').trim();
  const phone = String(addr.phone || '').trim();
  const full = String(addr.fullAddress || '').trim();
  const city = String(addr.city || '').trim();
  const detail = String(addr.detailNote || addr.notes || '').trim();

  if (!recipient && !phone && !full) return true;
  if (
    !recipient &&
    !phone &&
    full === 'Jl. Sudirman Indah No. 42, Menteng' &&
    city === 'Jakarta Pusat' &&
    detail === 'Dekat pos satpam'
  ) {
    return true;
  }
  return false;
}

/**
 * Membuat Address kosong yang bersih untuk pelanggan tamu (tanpa data dummy Menteng)
 */
export function createBlankGuestAddress(): Address {
  return {
    id: 'addr_guest',
    label: 'Alamat Pengiriman',
    recipientName: '',
    phone: '',
    fullAddress: '',
    city: '',
    detailNote: '',
    notes: '',
    isDefault: true,
  };
}

/**
 * Konversi data MemberProfile (Akun Pelanggan) ke Address (Checkout & Pembayaran)
 * Selalu memastikan seluruh field identik dengan data akun pelanggan.
 */
export function memberToAddress(member: MemberProfile, existingAddress?: Address | null): Address {
  const preserveGps =
    member.latitude !== undefined && member.longitude !== undefined
      ? {
          latitude: member.latitude,
          longitude: member.longitude,
          mapsUrl: member.mapsUrl || `https://www.google.com/maps?q=${member.latitude},${member.longitude}`,
          accuracy: member.accuracy,
          recordedAt: member.recordedAt,
        }
      : existingAddress &&
        !isDummyPlaceholderAddress(existingAddress) &&
        existingAddress.latitude !== undefined &&
        existingAddress.longitude !== undefined
      ? {
          latitude: existingAddress.latitude,
          longitude: existingAddress.longitude,
          mapsUrl:
            existingAddress.mapsUrl ||
            `https://www.google.com/maps?q=${existingAddress.latitude},${existingAddress.longitude}`,
          accuracy: existingAddress.accuracy,
          recordedAt: existingAddress.recordedAt,
        }
      : {};

  const detail = member.detailNote ?? member.notes ?? '';

  return {
    id: `addr_member_${member.id}`,
    label: 'Alamat Akun Member',
    recipientName: member.name || '',
    phone: member.phone || '',
    fullAddress: member.address || '',
    city: member.city || '',
    detailNote: detail,
    notes: detail,
    isDefault: true,
    ...preserveGps,
  };
}

/**
 * Ekstrak perubahan data alamat/penerima di Checkout kembali ke patch MemberProfile
 */
export function addressToMemberPatch(address: Address): Partial<MemberProfile> {
  const detail = address.detailNote ?? address.notes ?? '';
  return {
    name: address.recipientName?.trim() || undefined,
    phone: address.phone?.trim() ? normalizeCustomerPhone(address.phone) : undefined,
    address: address.fullAddress ?? '',
    city: address.city ?? '',
    detailNote: detail,
    notes: detail,
    latitude: address.latitude,
    longitude: address.longitude,
    mapsUrl: address.mapsUrl,
    accuracy: address.accuracy,
    recordedAt: address.recordedAt,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Gabungkan 2 objek MemberProfile dengan mempertahankan data paling lengkap & terbaru
 */
export function mergeMemberProfile(primary: MemberProfile, incoming: Partial<MemberProfile>): MemberProfile {
  const mergedDetail =
    incoming.detailNote !== undefined
      ? incoming.detailNote
      : primary.detailNote ?? incoming.notes ?? primary.notes ?? '';

  return {
    ...primary,
    ...incoming,
    name: incoming.name !== undefined && incoming.name.trim() !== '' ? incoming.name : primary.name,
    phone: incoming.phone !== undefined && incoming.phone.trim() !== '' ? normalizeCustomerPhone(incoming.phone) : primary.phone,
    email: incoming.email !== undefined && incoming.email.trim() !== '' ? incoming.email : primary.email,
    address: incoming.address !== undefined ? incoming.address : (primary.address || ''),
    city: incoming.city !== undefined ? incoming.city : (primary.city || ''),
    detailNote: mergedDetail,
    notes: mergedDetail,
    points: incoming.points ?? primary.points ?? 0,
    stamps: incoming.stamps ?? primary.stamps ?? 0,
    tier: incoming.tier || primary.tier || 'Bronze',
    pin: incoming.pin || primary.pin || incoming.password || primary.password,
    password: incoming.password || primary.password || incoming.pin || primary.pin,
    isRegistered: incoming.isRegistered ?? primary.isRegistered ?? true,
    updatedAt: incoming.updatedAt || new Date().toISOString(),
  };
}

/**
 * Gabungkan dan deduplikasi daftar pelanggan berdasarkan id atau nomor HP ternormalisasi
 */
export function mergeCustomerLists(
  baseList: MemberProfile[] = [],
  incomingList: MemberProfile[] = []
): MemberProfile[] {
  const map = new Map<string, MemberProfile>();

  const upsert = (item: MemberProfile) => {
    if (!item || (!item.name && !item.phone && !item.email)) return;
    const normPhone = normalizeCustomerPhone(item.phone);
    let existingKey: string | null = null;
    for (const [k, existing] of map.entries()) {
      if (
        existing.id === item.id ||
        (normPhone.length >= 8 && normalizeCustomerPhone(existing.phone) === normPhone) ||
        (item.email &&
          existing.email &&
          !item.email.endsWith('@pelanggan.lapakoke.com') &&
          existing.email.toLowerCase() === item.email.toLowerCase())
      ) {
        existingKey = k;
        break;
      }
    }
    if (existingKey) {
      const prev = map.get(existingKey)!;
      map.set(existingKey, mergeMemberProfile(prev, item));
    } else {
      map.set(item.id, item);
    }
  };

  baseList.forEach(upsert);
  incomingList.forEach(upsert);

  return Array.from(map.values());
}

/**
 * Simpan akun pelanggan secara menyeluruh ke localStorage, Firestore, dan MySQL
 */
export async function syncCustomerProfileWithResult(
  member: MemberProfile,
  tenantSlug: string = 'default',
  options?: {
    updateActiveSession?: boolean;
    syncBackend?: boolean;
    passwordChange?: { currentPassword?: string; newPassword?: string };
  }
): Promise<{
  success: boolean;
  member: MemberProfile;
  source?: string;
  message?: string;
  wrongPassword?: boolean;
}> {
  const updateSession = options?.updateActiveSession ?? true;
  const syncBackend = options?.syncBackend ?? true;

  const normalizedMember: MemberProfile = {
    ...member,
    phone: normalizeCustomerPhone(member.phone) || member.phone,
    detailNote: member.detailNote ?? member.notes ?? '',
    notes: member.notes ?? member.detailNote ?? '',
    isRegistered: true,
    updatedAt: member.updatedAt || new Date().toISOString(),
  };

  let finalMember: MemberProfile = normalizedMember;
  let mysqlResult: {
    success: boolean;
    customer?: MemberProfile;
    source?: string;
    message?: string;
    wrongPassword?: boolean;
  } = { success: true };

  // Jika sedang mengganti password/PIN, verifikasi & simpan ke MySQL lebih dulu sebelum memperbarui sesi/cache lokal
  if (syncBackend && options?.passwordChange?.newPassword) {
    mysqlResult = await saveCustomerToMySql(normalizedMember, tenantSlug, options.passwordChange);
    if (!mysqlResult.success) {
      return {
        success: false,
        member,
        source: mysqlResult.source,
        message: mysqlResult.message || 'Gagal memperbarui Password / PIN di database.',
        wrongPassword: mysqlResult.wrongPassword,
      };
    }
    if (mysqlResult.customer) {
      finalMember = {
        ...normalizedMember,
        ...mysqlResult.customer,
        isRegistered: true,
      };
    }
  }

  // Strip password/pin sebelum disimpan ke cache sesi browser
  const safeClientMember: MemberProfile = { ...finalMember };
  delete safeClientMember.pin;
  delete safeClientMember.password;

  // 1. Update localStorage lapakoke_customer_accounts
  try {
    const raw = localStorage.getItem(CUSTOMER_ACCOUNTS_STORAGE_KEY);
    const list: MemberProfile[] = raw ? JSON.parse(raw) : [];
    const merged = mergeCustomerLists(Array.isArray(list) ? list : [], [safeClientMember]);
    localStorage.setItem(CUSTOMER_ACCOUNTS_STORAGE_KEY, JSON.stringify(merged));
  } catch {}

  // 2. Update localStorage toko_online_customers_${tenantSlug}
  try {
    const tenantCustKey = getTenantStorageKey(TENANT_CUSTOMERS_STORAGE_PREFIX, tenantSlug);
    const raw = localStorage.getItem(tenantCustKey);
    const list: MemberProfile[] = raw ? JSON.parse(raw) : [];
    const merged = mergeCustomerLists(Array.isArray(list) ? list : [], [safeClientMember]);
    localStorage.setItem(tenantCustKey, JSON.stringify(merged));
  } catch {}

  // 3. Update active session storage
  if (updateSession) {
    try {
      localStorage.setItem(CUSTOMER_SESSION_STORAGE_KEY, JSON.stringify(safeClientMember));
      const memberKey = getTenantStorageKey(TENANT_MEMBER_STORAGE_PREFIX, tenantSlug);
      localStorage.setItem(memberKey, JSON.stringify(safeClientMember));
    } catch {}
  }

  if (syncBackend) {
    // 4. Sync ke Firestore (tanpa menyimpan password plaintext di dokumen publik)
    try {
      const firestorePayload: Record<string, any> = { ...safeClientMember };
      Object.keys(firestorePayload).forEach((k) => {
        if (firestorePayload[k] === undefined) {
          delete firestorePayload[k];
        }
      });
      await setDoc(doc(db, 'customer_accounts', safeClientMember.id), firestorePayload, { merge: true });
    } catch (err) {
      console.warn('Firestore customer sync fallback:', err);
    }

    // 5. Sync ke MySQL / server fallback (jika belum dijalankan oleh blok passwordChange di atas)
    if (!options?.passwordChange?.newPassword) {
      try {
        mysqlResult = await saveCustomerToMySql(normalizedMember, tenantSlug);
        if (mysqlResult.success && mysqlResult.customer) {
          finalMember = {
            ...safeClientMember,
            ...mysqlResult.customer,
            isRegistered: true,
          };
          if (updateSession) {
            try {
              localStorage.setItem(CUSTOMER_SESSION_STORAGE_KEY, JSON.stringify(finalMember));
              const memberKey = getTenantStorageKey(TENANT_MEMBER_STORAGE_PREFIX, tenantSlug);
              localStorage.setItem(memberKey, JSON.stringify(finalMember));
            } catch {}
          }
        }
      } catch (err) {
        console.warn('MySQL customer sync fallback:', err);
        mysqlResult = { success: false, message: 'Gagal terhubung ke database MySQL.' };
      }
    }
  }

  return {
    success: mysqlResult.success,
    member: finalMember,
    source: mysqlResult.source,
    message: mysqlResult.message,
    wrongPassword: mysqlResult.wrongPassword,
  };
}

export async function syncCustomerEverywhere(
  member: MemberProfile,
  tenantSlug: string = 'default',
  options?: { updateActiveSession?: boolean; syncBackend?: boolean }
): Promise<MemberProfile> {
  const res = await syncCustomerProfileWithResult(member, tenantSlug, options);
  return res.member;
}

/**
 * Sinkronkan daftar pelanggan batch ke localStorage & MySQL
 */
export async function syncCustomerListToStorageAndMySql(
  customers: MemberProfile[],
  tenantSlug: string = 'default'
): Promise<void> {
  try {
    const tenantCustKey = getTenantStorageKey(TENANT_CUSTOMERS_STORAGE_PREFIX, tenantSlug);
    localStorage.setItem(tenantCustKey, JSON.stringify(customers));
  } catch {}
  try {
    await saveCustomersToMySql(customers, tenantSlug);
  } catch {}
}

/**
 * Cari data pelanggan lama dari localStorage, list in-memory, Firestore, dan MySQL
 * berdasarkan No. HP, Email, ID, atau Nomor Member.
 */
export async function findExistingCustomerAccount(
  identifier: string,
  tenantSlug: string = 'default',
  inMemoryList: MemberProfile[] = []
): Promise<MemberProfile | null> {
  const cleanId = String(identifier || '').trim();
  if (!cleanId) return null;

  const lowerId = cleanId.toLowerCase();
  const normPhone = normalizeCustomerPhone(cleanId);

  const matchesMember = (c: MemberProfile) => {
    if (!c) return false;
    if (c.id && c.id.toLowerCase() === lowerId) return true;
    if (c.memberNumber && c.memberNumber.toLowerCase() === lowerId) return true;
    if (c.email && c.email.toLowerCase() === lowerId) return true;
    if (normPhone.length >= 8 && normalizeCustomerPhone(c.phone) === normPhone) return true;
    return false;
  };

  // 1. Check MySQL / server API first (paling otoritatif antar perangkat)
  try {
    const mysqlMatch = await lookupCustomerFromMySql(cleanId, tenantSlug);
    if (mysqlMatch) {
      return { ...mysqlMatch, isRegistered: true };
    }
  } catch {}

  // 2. Check Firestore (by doc ID or query phone/email)
  try {
    if (normPhone.length >= 8) {
      const docRef = doc(db, 'customer_accounts', `cust_${normPhone}`);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return { ...(docSnap.data() as MemberProfile), isRegistered: true };
      }

      const qPhone = query(
        collection(db, 'customer_accounts'),
        where('phone', '==', normPhone),
        limit(1)
      );
      const qSnap = await getDocs(qPhone);
      if (!qSnap.empty) {
        return { ...(qSnap.docs[0].data() as MemberProfile), isRegistered: true };
      }
    }

    if (cleanId.includes('@')) {
      const qEmail = query(
        collection(db, 'customer_accounts'),
        where('email', '==', cleanId),
        limit(1)
      );
      const qSnap = await getDocs(qEmail);
      if (!qSnap.empty) {
        return { ...(qSnap.docs[0].data() as MemberProfile), isRegistered: true };
      }
    }
  } catch (err) {
    console.warn('Firestore customer lookup fallback:', err);
  }

  // 3. Check in-memory customers list
  const fromMemory = inMemoryList.find(matchesMember);
  if (fromMemory) {
    return { ...fromMemory, isRegistered: true };
  }

  // 4. Check localStorage global & tenant customer lists
  try {
    const rawGlobal = localStorage.getItem(CUSTOMER_ACCOUNTS_STORAGE_KEY);
    if (rawGlobal) {
      const parsed: MemberProfile[] = JSON.parse(rawGlobal);
      const found = Array.isArray(parsed) ? parsed.find(matchesMember) : undefined;
      if (found) return { ...found, isRegistered: true };
    }
  } catch {}

  try {
    const rawTenant = localStorage.getItem(getTenantStorageKey(TENANT_CUSTOMERS_STORAGE_PREFIX, tenantSlug));
    if (rawTenant) {
      const parsed: MemberProfile[] = JSON.parse(rawTenant);
      const found = Array.isArray(parsed) ? parsed.find(matchesMember) : undefined;
      if (found) return { ...found, isRegistered: true };
    }
  } catch {}

  return null;
}
