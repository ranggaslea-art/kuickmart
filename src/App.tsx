import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  Header 
} from './components/Header';
import { 
  HeroBanner,
  PromoNavigationTarget
} from './components/HeroBanner';
import { 
  CategoryBar 
} from './components/CategoryBar';
import { 
  ProductCard 
} from './components/ProductCard';
import {
  CategoryProductSections
} from './components/CategoryProductSections';
import {
  DualPromoBanners,
  TrustedBrandsStrip,
  CustomerReviewsAndNewsletter,
} from './components/LandingPromoSections';
import { 
  ProductDetailModal 
} from './components/ProductDetailModal';
import { 
  CartDrawer 
} from './components/CartDrawer';
import { 
  CheckoutModal 
} from './components/CheckoutModal';
import { 
  OrderTrackerModal 
} from './components/OrderTrackerModal';
import { 
  OrderHistoryView 
} from './components/OrderHistoryView';
import { 
  MemberCardModal,
  MemberModalTab,
  MemberProfileUpdateResult,
} from './components/MemberCardModal';
import { 
  CustomerAuthModal 
} from './components/CustomerAuthModal';
import { 
  StoreSelectorModal 
} from './components/StoreSelectorModal';
import { 
  AdminPanelModal 
} from './components/AdminPanelModal';
import { 
  SplashScreen 
} from './components/SplashScreen';
import { 
  SplashScreenEditorModal 
} from './components/SplashScreenEditorModal';
import { 
  CustomerAuthPromoEditorModal 
} from './components/CustomerAuthPromoEditorModal';
import { 
  AdminAuthPromptModal 
} from './components/AdminAuthPromptModal';
import { 
  ErrorBoundary 
} from './components/ErrorBoundary';
import { 
  VisitorCounterWidget 
} from './components/VisitorCounterWidget';
import { 
  LiveTrafficModal 
} from './components/LiveTrafficModal';
import { 
  PushNotificationPrompt 
} from './components/PushNotificationPrompt';
import { 
  SubdomainBanner 
} from './components/SubdomainBanner';
import { 
  Chat 
} from './components/Chat';
import { LiveStreamPlayer } from './components/LiveStreamPlayer';
import { FloatingHostBroadcastBar } from './components/FloatingHostBroadcastBar';
import { 
  triggerOpenLiveStream,
  loadLiveStreamConfig,
  LiveStreamConfig,
  LIVE_STREAM_UPDATED_EVENT,
} from './utils/liveStreamHelper';
import { cleanReceiptText } from './utils/sanitizeReceipt';
import { DEFAULT_ROLE_PERMISSIONS } from './utils/permissions';
import { 
  Product, 
  Store, 
  Category,
  CartItem, 
  Voucher, 
  Address, 
  Order, 
  MemberProfile, 
  OrderStatus,
  ReceiptInfo,
  StorePromoInfo,
  CourierInfo,
  BrandHeaderFooterConfig,
  StaffUser,
  StoreTenantIdentity,
  BrandItem,
  CustomerAuthPromoConfig,
  ExpeditionServiceOption
} from './types';
import { 
  PRODUCTS, 
  CATEGORIES, 
  INITIAL_STORES, 
  VOUCHERS, 
  INITIAL_ADDRESSES, 
  INITIAL_MEMBER,
  GUEST_MEMBER,
  INITIAL_RECEIPT_CONFIGS,
  INITIAL_STORE_PROMOS,
  INITIAL_COURIERS,
  INITIAL_BRAND_CONFIG,
  INITIAL_STAFF_USERS,
  INITIAL_BRANDS,
  INITIAL_EXPEDITION_SERVICES
} from './data/mockData';
import { INITIAL_SAMPLE_ORDERS } from './data/mockOrders';
import { 
  fetchMySqlStatus,
  fetchProductsFromMySql,
  fetchCategoriesFromMySql,
  fetchBrandsFromMySql,
  fetchOrdersFromMySql,
  saveOrderToMySql,
  saveProductToMySql,
  deleteProductFromMySql,
  saveCategoriesToMySql,
  saveBrandsToMySql,
  fetchStoresFromMySql,
  saveStoresToMySql,
  deleteStoreFromMySql,
  fetchStaffUsersFromMySql,
  saveStaffUsersToMySql,
  fetchCustomersFromMySql,
  fetchCustomerOrderHistoryFromMySql,
} from './lib/mysqlClientApi';
import {
  CUSTOMER_ACCOUNTS_STORAGE_KEY,
  CUSTOMER_SESSION_STORAGE_KEY,
  TENANT_CUSTOMERS_STORAGE_PREFIX,
  createBlankGuestAddress,
  findExistingCustomerAccount,
  isDummyPlaceholderAddress,
  memberToAddress,
  mergeCustomerLists,
  normalizeCustomerPhone,
  syncCustomerEverywhere,
  syncCustomerListToStorageAndMySql,
  syncCustomerProfileWithResult,
} from './utils/customerAccountSync';
import { INITIAL_CUSTOMERS } from './data/mockSupplyAndLoyalty';
import { db } from './lib/firebase';
import { collection, doc, setDoc, onSnapshot, getDocs, deleteDoc } from 'firebase/firestore';
import { 
  Zap, 
  Sparkles, 
  SlidersHorizontal, 
  Search, 
  ShoppingBag, 
  Flame, 
  RefreshCw, 
  HelpCircle, 
  ShieldCheck, 
  Truck,
  Layers,
  Clock,
  CheckCircle2,
  MapPin,
  Phone,
  Heart,
  Star,
  CreditCard,
  Store as StoreIcon,
  Headphones,
  BadgePercent,
  ChevronRight,
  Package,
  Plus,
  AlertTriangle,
  MessageSquare,
  X,
  LayoutGrid,
  ChevronLeft,
  ArrowRight
} from 'lucide-react';
import { formatRupiah } from './utils/formatters';
import { formatImageUrl, getProductFallbackImage } from './utils/imageHelper';
import { 
  autoProvisionStoreTenant, 
  getStoreSlugFromUrl, 
  syncBrandConfigFromTenant,
  loadStoreTenantConfig,
  isDefaultStore,
  getTenantStorageKey,
  getTenantStore,
  STORAGE_TENANT_PREFIX,
  fetchRegisteredSubdomains
} from './utils/tenantHelper';
import { 
  saveTenantDataToCloud, 
  fetchTenantDataFromCloud, 
  subscribeToTenantCloudChanges,
  subscribeToStoresCloudChanges
} from './utils/tenantCloudSync';
import { updateAddressBarFavicon } from './utils/faviconHelper';
import { loadAppSettingsFromDatabase, saveAppSettingsToDatabase } from './utils/appSettingsDatabase';
import { 
  loadCustomerAuthPromoConfig, 
  fetchOnlineCustomerAuthPromoConfig 
} from './utils/customerAuthPromoHelper';

const STORAGE_CART_KEY = 'nusamart_cart';
const STORAGE_ORDERS_KEY = 'nusamart_orders';
const STORAGE_MEMBER_KEY = 'nusamart_member';
const STORAGE_VOUCHERS_KEY = 'toko_online_vouchers';
const STORAGE_PRODUCTS_KEY = 'toko_online_products_v2';
const STORAGE_STORES_KEY = 'toko_online_stores';
const STORAGE_RECEIPT_CONFIGS_KEY = 'nusamart_receipt_configs';
const STORAGE_STORE_PROMOS_KEY = 'nusamart_store_promos';
const STORAGE_COURIERS_KEY = 'toko_online_couriers';
const STORAGE_EXPEDITIONS_KEY = 'toko_online_expeditions';
const STORAGE_BRAND_CONFIG_KEY = 'toko_online_brand_config';
const STORAGE_STAFF_USERS_KEY = 'toko_online_staff_users';
const STORAGE_MY_ORDER_IDS_KEY = 'nusamart_my_order_ids';
const STORAGE_VISITOR_ID_KEY = 'nusamart_visitor_id';

const sanitizeReceiptConfigs = (configs: ReceiptInfo[]): ReceiptInfo[] => {
  return configs.map((c) => ({
    ...c,
    address: cleanReceiptText(c.address),
    city: cleanReceiptText(c.city),
    profileName: cleanReceiptText(c.profileName),
    storeName: cleanReceiptText(c.storeName),
  }));
};

const sanitizeStores = (list: Store[]): Store[] => {
  return list.map((s) => ({
    ...s,
    address: cleanReceiptText(s.address),
    city: cleanReceiptText(s.city),
  }));
};

const normalizeOrder = (ord: any, fallbackStore?: Store): Order => {
  if (!ord) return {} as Order;
  const store: Store = (ord.store && ord.store.name)
    ? ord.store
    : (fallbackStore || INITIAL_STORES[0] || {
        id: ord.storeId || 'str_01',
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
      });

  return {
    ...ord,
    id: ord.id || `ord_${Date.now()}`,
    orderNumber: ord.orderNumber || ord.id || `KM-${Date.now()}`,
    createdAt: ord.createdAt || ord.date || new Date().toISOString(),
    store,
    deliveryType: ord.deliveryType === 'pickup' ? 'pickup' : (ord.deliveryType === 'expedition' ? 'expedition' : 'delivery'),
    expeditionService: ord.expeditionService,
    status: ord.status || 'processing',
    subtotal: Number(ord.subtotal) || Number(ord.total) || 0,
    total: Number(ord.total) || Number(ord.finalTotal) || 0,
    items: Array.isArray(ord.items) ? ord.items : [],
    trackingSteps: Array.isArray(ord.trackingSteps) ? ord.trackingSteps : [],
  };
};

export default function App() {
  const currentSlug = getStoreSlugFromUrl();
  const isNewStore = !isDefaultStore(currentSlug);

  // Visitor ID & Visitor-specific Orders
  const [visitorId] = useState<string>(() => {
    try {
      let id = localStorage.getItem(STORAGE_VISITOR_ID_KEY);
      if (!id) {
        id = 'vis_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 9);
        localStorage.setItem(STORAGE_VISITOR_ID_KEY, id);
      }
      return id;
    } catch {
      return 'vis_' + Date.now().toString(36);
    }
  });

  const [myOrderIds, setMyOrderIds] = useState<string[]>(() => {
    try {
      const key = getTenantStorageKey(STORAGE_MY_ORDER_IDS_KEY, currentSlug);
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const key = getTenantStorageKey(STORAGE_MY_ORDER_IDS_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(myOrderIds));
    } catch (e) {
      console.warn('Gagal menyimpan myOrderIds:', e);
    }
  }, [myOrderIds, currentSlug]);

  // Products & Catalogs - Konsisten antara HP dan Tablet via Server Persistence
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const key = getTenantStorageKey(STORAGE_PRODUCTS_KEY, currentSlug);
      const saved = localStorage.getItem(key) || localStorage.getItem(key.replace('toko_online', 'kuickmart'));
      if (saved) {
        const rawList = JSON.parse(saved);
        if (Array.isArray(rawList) && rawList.length > 0) {
          return rawList.map(p => ({
            ...p,
            image: formatImageUrl(p?.image),
          }));
        }
      }
      return PRODUCTS;
    } catch {
      return PRODUCTS;
    }
  });

  const [stores, setStores] = useState<Store[]>(() => {
    try {
      const key = getTenantStorageKey(STORAGE_STORES_KEY, currentSlug);
      const saved = localStorage.getItem(key) || localStorage.getItem(key.replace('toko_online', 'kuickmart'));
      if (saved) {
        const list = JSON.parse(saved);
        return sanitizeStores(list);
      }
      if (isNewStore) {
        return [getTenantStore(currentSlug)];
      }
      return sanitizeStores(INITIAL_STORES);
    } catch {
      return isNewStore ? [getTenantStore(currentSlug)] : sanitizeStores(INITIAL_STORES);
    }
  });

  const [currentStore, setCurrentStore] = useState<Store>(() => {
    return getTenantStore(currentSlug);
  });

  const [categories, setCategories] = useState<Category[]>(() => {
    try {
      const key = getTenantStorageKey('toko_online_categories', currentSlug);
      const saved = localStorage.getItem(key) || localStorage.getItem(key.replace('toko_online', 'kuickmart'));
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      return CATEGORIES;
    } catch {
      return CATEGORIES;
    }
  });

  const [brands, setBrands] = useState<BrandItem[]>(() => {
    try {
      const key = getTenantStorageKey('toko_online_brands', currentSlug);
      const saved = localStorage.getItem(key) || localStorage.getItem(key.replace('toko_online', 'kuickmart'));
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      return INITIAL_BRANDS;
    } catch {
      return INITIAL_BRANDS;
    }
  });
  const [vouchers, setVouchers] = useState<Voucher[]>(() => {
    try {
      const key = getTenantStorageKey(STORAGE_VOUCHERS_KEY, currentSlug);
      const saved = localStorage.getItem(key) || localStorage.getItem(key.replace('toko_online', 'kuickmart'));
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return isNewStore ? [] : VOUCHERS;
  });
  // Member & Loyalty (Guest by default until customer signs in or registers)
  const [member, setMember] = useState<MemberProfile>(() => {
    try {
      // 1. Check active customer session first
      const globalSession = localStorage.getItem(CUSTOMER_SESSION_STORAGE_KEY);
      if (globalSession) {
        const parsed = JSON.parse(globalSession);
        if (parsed && typeof parsed === 'object' && parsed.id && parsed.name && parsed.name !== 'Budi Pratama') {
          return { ...parsed, isRegistered: true };
        }
      }
      // 2. Check tenant storage
      const key = getTenantStorageKey(STORAGE_MEMBER_KEY, currentSlug);
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && parsed.id && parsed.isRegistered && parsed.name !== 'Budi Pratama') {
          return parsed;
        }
      }
    } catch {}
    return GUEST_MEMBER;
  });

  // Master Data Pelanggan & Member (sinkron dengan Akun Pelanggan, Checkout, Admin & MySQL)
  const [customers, setCustomers] = useState<MemberProfile[]>(() => {
    try {
      const tenantCustKey = getTenantStorageKey(TENANT_CUSTOMERS_STORAGE_PREFIX, currentSlug);
      const saved = localStorage.getItem(tenantCustKey) || localStorage.getItem(getTenantStorageKey('kuickmart_customers', currentSlug));
      const baseList: MemberProfile[] = saved ? JSON.parse(saved) : (isNewStore ? [] : INITIAL_CUSTOMERS);
      const regRaw = localStorage.getItem(CUSTOMER_ACCOUNTS_STORAGE_KEY);
      const regList: MemberProfile[] = regRaw ? JSON.parse(regRaw) : [];
      return mergeCustomerLists(Array.isArray(baseList) ? baseList : [], Array.isArray(regList) ? regList : []);
    } catch {
      return isNewStore ? [] : INITIAL_CUSTOMERS;
    }
  });

  const [addresses, setAddresses] = useState<Address[]>(() => {
    if (member?.isRegistered) {
      return [memberToAddress(member)];
    }
    return [createBlankGuestAddress()];
  });
  const [currentAddress, setCurrentAddress] = useState<Address>(() => {
    if (member?.isRegistered) {
      return memberToAddress(member);
    }
    return createBlankGuestAddress();
  });
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup' | 'expedition'>('delivery');

  // Cart State
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const key = getTenantStorageKey(STORAGE_CART_KEY, currentSlug);
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  // Orders State - Toko baru TERISOLASI dari riwayat order toko lain (0 order awal)
  const [orders, setOrders] = useState<Order[]>(() => {
    const key = getTenantStorageKey(STORAGE_ORDERS_KEY, currentSlug);
    const saved = localStorage.getItem(key);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.map((o: any) => normalizeOrder(o));
      } catch (e) {
        console.error('Failed to parse saved orders:', e);
      }
    }
    // Jika toko baru, isolasi data: Toko baru mulai dengan kosong (0 pesanan)
    if (isNewStore) {
      return [];
    }
    return INITIAL_SAMPLE_ORDERS.map(o => normalizeOrder(o));
  });

  // Filters & Search
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'popular' | 'price-asc' | 'price-desc' | 'discount'>('popular');
  const [catalogViewMode, setCatalogViewMode] = useState<'grouped' | 'grid'>('grouped');

  // Checkout discounts & points
  const [appliedVoucher, setAppliedVoucher] = useState<Voucher | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_VOUCHERS_KEY);
      const initialList = saved ? JSON.parse(saved) : VOUCHERS;
      return Array.isArray(initialList) && initialList.length > 0 ? initialList[0] : null;
    } catch {
      return null;
    }
  });
  const [usePoints, setUsePoints] = useState<boolean>(false);

  // Modals & Navigation
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [memberModalInitialTab, setMemberModalInitialTab] = useState<MemberModalTab>('card');
  const [remoteCustomerOrders, setRemoteCustomerOrders] = useState<Order[]>([]);
  const [isLoadingCustomerOrders, setIsLoadingCustomerOrders] = useState(false);
  const [isStoreSelectorOpen, setIsStoreSelectorOpen] = useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [isSplashScreenEditorOpen, setIsSplashScreenEditorOpen] = useState(false);
  const [adminPanelInitialTab, setAdminPanelInitialTab] = useState<'products' | 'orders' | 'purchases' | 'purchase_orders' | 'suppliers' | 'customers' | 'points_rewards' | 'stores' | 'subdomains' | 'subdomain_modules' | 'vouchers' | 'users' | 'permissions' | 'bulk_import' | 'receipts' | 'promos' | 'couriers' | 'brand_info' | 'store_doku_settings' | 'push_notifications' | 'reports' | 'pos_cashier' | 'stock_opname' | 'returns' | 'stock_mutations' | 'stock_card' | 'categories_brands' | 'vps_deploy' | 'seo_google' | 'mysql_db' | 'splash_screen' | 'live_stream'>('products');
  const [selectedProductDetail, setSelectedProductDetail] = useState<Product | null>(null);
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [isViewingOrderHistory, setIsViewingOrderHistory] = useState(false);
  const [isLiveTrafficModalOpen, setIsLiveTrafficModalOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  // Customer Authentication Modal & Loyalty Promo Config State
  const [isCustomerAuthOpen, setIsCustomerAuthOpen] = useState(false);
  const [customerAuthInitialMode, setCustomerAuthInitialMode] = useState<'signin' | 'signup'>('signin');
  const [isCustomerPromoEditorOpen, setIsCustomerPromoEditorOpen] = useState(false);
  const [isAdminAuthPromptOpen, setIsAdminAuthPromptOpen] = useState(false);
  const [currentAdminUser, setCurrentAdminUser] = useState<StaffUser | null>(() => {
    try {
      const saved = sessionStorage.getItem('toko_online_admin_active_user') || sessionStorage.getItem('lapakoke_admin_session');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [customerPromoConfig, setCustomerPromoConfig] = useState<CustomerAuthPromoConfig>(() =>
    loadCustomerAuthPromoConfig(currentSlug)
  );

  // Wajib verifikasi login Admin/Supervisor untuk membuka Editor Iklan
  const handleOpenPromoEditorWithAuth = () => {
    let activeAdmin = currentAdminUser;
    if (!activeAdmin) {
      try {
        const raw = sessionStorage.getItem('toko_online_admin_active_user') || sessionStorage.getItem('lapakoke_admin_session');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.role === 'admin' || parsed.role === 'supervisor' || parsed.permissions?.promos?.canEdit)) {
            activeAdmin = parsed;
            setCurrentAdminUser(parsed);
          }
        }
      } catch {}
    }

    if (activeAdmin && (activeAdmin.role === 'admin' || activeAdmin.role === 'supervisor' || activeAdmin.permissions?.promos?.canEdit)) {
      setIsCustomerPromoEditorOpen(true);
    } else {
      setIsAdminAuthPromptOpen(true);
    }
  };

  const handleAdminLogoutFromPromo = () => {
    setCurrentAdminUser(null);
    try {
      sessionStorage.removeItem('toko_online_admin_active_user');
      sessionStorage.removeItem('lapakoke_admin_session');
    } catch {}
  };

  // Sync latest promo config from cloud whenever tenant slug changes
  useEffect(() => {
    let isMounted = true;
    fetchOnlineCustomerAuthPromoConfig(currentSlug).then((onlineCfg) => {
      if (isMounted && onlineCfg) {
        setCustomerPromoConfig(onlineCfg);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [currentSlug]);

  const handleOpenCustomerAuth = (mode: 'signin' | 'signup' = 'signin') => {
    setCustomerAuthInitialMode(mode);
    setIsCustomerAuthOpen(true);
  };

  const applyMemberToAddressState = (targetMember: MemberProfile) => {
    setCurrentAddress((prev) => {
      const basePrev = isDummyPlaceholderAddress(prev) ? null : prev;
      const syncedAddr = memberToAddress(targetMember, basePrev);
      setAddresses([syncedAddr]);
      return syncedAddr;
    });
  };

  const handleUpdateCustomers = (newCustomers: MemberProfile[]) => {
    setCustomers(newCustomers);
    syncCustomerListToStorageAndMySql(newCustomers, currentSlug).catch(() => {});

    // Jika pelanggan yang sedang login ikut diubah dari Master Pelanggan, sinkronkan ke session & checkout
    if (member?.isRegistered) {
      const normCurrent = normalizeCustomerPhone(member.phone);
      const updatedCurrent = newCustomers.find(
        (c) => c.id === member.id || (normCurrent.length >= 8 && normalizeCustomerPhone(c.phone) === normCurrent)
      );
      if (updatedCurrent) {
        const nextMember: MemberProfile = { ...member, ...updatedCurrent, isRegistered: true };
        setMember(nextMember);
        try {
          localStorage.setItem(CUSTOMER_SESSION_STORAGE_KEY, JSON.stringify(nextMember));
          localStorage.setItem(getTenantStorageKey(STORAGE_MEMBER_KEY, currentSlug), JSON.stringify(nextMember));
        } catch {}
        applyMemberToAddressState(nextMember);
      }
    }
  };

  const refreshCustomerOrders = useCallback(async (targetMember?: MemberProfile) => {
    const activeMember = targetMember || member;
    if (!activeMember?.isRegistered) {
      setRemoteCustomerOrders([]);
      return;
    }
    const cleanEmail = activeMember.email && !activeMember.email.endsWith('@pelanggan.lapakoke.com')
      ? activeMember.email
      : '';
    if (!activeMember.id && !activeMember.phone && !cleanEmail) return;

    setIsLoadingCustomerOrders(true);
    try {
      const res = await fetchCustomerOrderHistoryFromMySql({
        customerId: activeMember.id,
        phone: activeMember.phone,
        email: cleanEmail,
        tenantSlug: currentSlug,
        allTenants: true,
      });
      if (res.success && Array.isArray(res.orders)) {
        setRemoteCustomerOrders(res.orders);
      }
    } catch (err) {
      console.warn('Gagal memuat riwayat belanja pelanggan:', err);
    } finally {
      setIsLoadingCustomerOrders(false);
    }
  }, [member?.id, member?.phone, member?.email, member?.isRegistered, currentSlug]);

  const handleSyncMemberProfile = async (
    updatedMember: MemberProfile,
    options?: { updateActiveSession?: boolean },
    passwordChange?: { currentPassword?: string; newPassword?: string }
  ): Promise<MemberProfileUpdateResult> => {
    const updateSession = options?.updateActiveSession ?? true;
    const normalized: MemberProfile = {
      ...updatedMember,
      phone: normalizeCustomerPhone(updatedMember.phone) || updatedMember.phone,
      isRegistered: true,
      updatedAt: new Date().toISOString(),
    };

    const result = await syncCustomerProfileWithResult(normalized, currentSlug, {
      updateActiveSession: updateSession,
      syncBackend: true,
      passwordChange,
    });

    if (!result.success) {
      return {
        success: false,
        message: result.message || 'Gagal menyimpan perubahan ke database MySQL.',
        wrongPassword: result.wrongPassword,
      };
    }

    const persistedMember = result.member;
    if (updateSession) {
      setMember(persistedMember);
      applyMemberToAddressState(persistedMember);
    }

    setCustomers((prev) => {
      const merged = mergeCustomerLists(prev, [persistedMember]);
      try {
        localStorage.setItem(getTenantStorageKey(TENANT_CUSTOMERS_STORAGE_PREFIX, currentSlug), JSON.stringify(merged));
      } catch {}
      return merged;
    });

    if (updateSession) {
      refreshCustomerOrders(persistedMember).catch(() => {});
    }

    return {
      success: true,
      member: persistedMember,
      message: result.message,
    };
  };

  const handleCustomerAuthSuccess = (authenticatedMember: MemberProfile) => {
    const registeredMember: MemberProfile = {
      ...authenticatedMember,
      isRegistered: true,
    };
    setMember(registeredMember);
    try {
      localStorage.setItem(CUSTOMER_SESSION_STORAGE_KEY, JSON.stringify(registeredMember));
      localStorage.setItem(getTenantStorageKey(STORAGE_MEMBER_KEY, currentSlug), JSON.stringify(registeredMember));
    } catch {}
    applyMemberToAddressState(registeredMember);
    setCustomers((prev) => {
      const merged = mergeCustomerLists(prev, [registeredMember]);
      try {
        localStorage.setItem(getTenantStorageKey(TENANT_CUSTOMERS_STORAGE_PREFIX, currentSlug), JSON.stringify(merged));
      } catch {}
      return merged;
    });
    syncCustomerEverywhere(registeredMember, currentSlug, {
      updateActiveSession: true,
      syncBackend: true,
    }).catch(() => {});
    refreshCustomerOrders(registeredMember).catch(() => {});
  };

  const handleCustomerLogout = () => {
    localStorage.removeItem(CUSTOMER_SESSION_STORAGE_KEY);
    const key = getTenantStorageKey(STORAGE_MEMBER_KEY, currentSlug);
    localStorage.removeItem(key);
    setMember(GUEST_MEMBER);
    setRemoteCustomerOrders([]);
    const blank = createBlankGuestAddress();
    setCurrentAddress(blank);
    setAddresses([blank]);
  };

  // Refresh data akun pelanggan aktif dari Firestore / MySQL pada mount agar lintas perangkat selalu sama
  useEffect(() => {
    if (!member?.isRegistered) return;
    const identifier = member.phone || member.email || member.id;
    if (!identifier) return;
    let active = true;
    findExistingCustomerAccount(identifier, currentSlug, customers).then((fresh) => {
      if (!active || !fresh) return;
      const merged: MemberProfile = {
        ...member,
        ...fresh,
        name: fresh.name || member.name,
        phone: fresh.phone || member.phone,
        email: fresh.email || member.email,
        address: fresh.address !== undefined ? fresh.address : member.address,
        city: fresh.city !== undefined ? fresh.city : member.city,
        detailNote: fresh.detailNote ?? fresh.notes ?? member.detailNote ?? member.notes,
        notes: fresh.notes ?? fresh.detailNote ?? member.notes ?? member.detailNote,
        isRegistered: true,
      };
      setMember(merged);
      try {
        localStorage.setItem(CUSTOMER_SESSION_STORAGE_KEY, JSON.stringify(merged));
        localStorage.setItem(getTenantStorageKey(STORAGE_MEMBER_KEY, currentSlug), JSON.stringify(merged));
      } catch {}
      applyMemberToAddressState(merged);
      refreshCustomerOrders(merged).catch(() => {});
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [member?.id, member?.isRegistered, currentSlug]);

  // Sinkronkan riwayat belanja pelanggan lintas domain/subdomain saat membuka riwayat pesanan atau login
  useEffect(() => {
    if (!member?.isRegistered) return;
    if (isViewingOrderHistory || isMemberModalOpen) {
      refreshCustomerOrders().catch(() => {});
    }
  }, [isViewingOrderHistory, isMemberModalOpen, member?.id, member?.phone, member?.email, member?.isRegistered]);

  // Cek parameter ?admin=true atau hash #admin untuk membuka panel admin bagi staf / owner
  useEffect(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      if (searchParams.get('admin') === 'true' || searchParams.get('admin') === '1' || window.location.hash === '#admin') {
        setIsAdminPanelOpen(true);
      }
    } catch {}
  }, []);

  // Brand, Header & Footer Configurations State (Add, Edit, Delete Info Brand & Footer)
  const hasSavedBrandConfigRef = useRef(false);
  const brandSaveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [brandConfig, setBrandConfig] = useState<BrandHeaderFooterConfig>(() => {
    try {
      const tenantKey = getTenantStorageKey(STORAGE_BRAND_CONFIG_KEY, currentSlug);
      const saved = localStorage.getItem(tenantKey) || (currentSlug === 'default' ? localStorage.getItem(STORAGE_BRAND_CONFIG_KEY) || localStorage.getItem('kuickmart_brand_config') : null);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.updatedAt) {
          hasSavedBrandConfigRef.current = true;
        }
        return {
          ...INITIAL_BRAND_CONFIG,
          ...parsed,
          sections: Array.isArray(parsed.sections)
            ? parsed.sections
            : INITIAL_BRAND_CONFIG.sections,
          bottomLinks: Array.isArray(parsed.bottomLinks)
            ? parsed.bottomLinks
            : INITIAL_BRAND_CONFIG.bottomLinks,
        };
      }
      const tenant = loadStoreTenantConfig(currentSlug);
      return syncBrandConfigFromTenant(tenant, INITIAL_BRAND_CONFIG);
    } catch {
      return INITIAL_BRAND_CONFIG;
    }
  });

  // Live Stream Configuration & Active Status (Toko Sedang Live / Offline)
  const [liveStreamConfig, setLiveStreamConfig] = useState<LiveStreamConfig>(() =>
    loadLiveStreamConfig(currentSlug, currentStore.name, brandConfig.brandLogoImageUrl, products)
  );

  // Sync config saat tenant, toko, atau data cloud berubah
  useEffect(() => {
    let isMounted = true;
    const initialConfig = loadLiveStreamConfig(currentSlug, currentStore.name, brandConfig.brandLogoImageUrl, products);
    if (isMounted) setLiveStreamConfig(initialConfig);

    fetch(`/api/live-stream-config?slug=${encodeURIComponent(currentSlug)}`)
      .then((res) => res.json())
      .then((data) => {
        if (isMounted && data?.success && data?.liveStreamConfig) {
          setLiveStreamConfig(data.liveStreamConfig);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [currentSlug, currentStore.name, brandConfig.brandLogoImageUrl]);

  // Listener event real-time pembaruan siaran live dari admin tools
  useEffect(() => {
    const handleLiveConfigUpdated = (e: any) => {
      if (e.detail?.config) {
        setLiveStreamConfig(e.detail.config);
      }
    };
    window.addEventListener(LIVE_STREAM_UPDATED_EVENT, handleLiveConfigUpdated);
    return () => {
      window.removeEventListener(LIVE_STREAM_UPDATED_EVENT, handleLiveConfigUpdated);
    };
  }, []);

  const isLiveActive = Boolean(liveStreamConfig?.enabled);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isLiveTrafficModalOpen) {
          setIsLiveTrafficModalOpen(false);
        } else if (isStoreSelectorOpen) {
          setIsStoreSelectorOpen(false);
        } else if (isMemberModalOpen) {
          setIsMemberModalOpen(false);
        } else if (selectedProductDetail) {
          setSelectedProductDetail(null);
        } else if (trackedOrder) {
          setTrackedOrder(null);
        } else if (isCheckoutOpen) {
          setIsCheckoutOpen(false);
        } else if (isCartOpen) {
          setIsCartOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    isLiveTrafficModalOpen,
    isStoreSelectorOpen,
    isMemberModalOpen,
    selectedProductDetail,
    trackedOrder,
    isCheckoutOpen,
    isCartOpen,
  ]);

  useEffect(() => {
    try {
      const tenantKey = getTenantStorageKey(STORAGE_BRAND_CONFIG_KEY, currentSlug);
      localStorage.setItem(tenantKey, JSON.stringify(brandConfig));
      if (currentSlug === 'default') {
        localStorage.setItem(STORAGE_BRAND_CONFIG_KEY, JSON.stringify(brandConfig));
      }
    } catch (e) {
      console.warn('[Storage] brandConfig save error (safe in Firefox private):', e);
    }
  }, [brandConfig, currentSlug]);

  useEffect(() => {
    const tenantKey = getTenantStorageKey(STORAGE_BRAND_CONFIG_KEY, currentSlug);
    const handleStorage = (e: StorageEvent) => {
      if ((e.key === tenantKey || (currentSlug === 'default' && e.key === STORAGE_BRAND_CONFIG_KEY)) && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setBrandConfig((prev) => ({ ...prev, ...parsed }));
        } catch (err) {
          console.error(err);
        }
      }
    };
    const handleCustom = (e: CustomEvent<BrandHeaderFooterConfig>) => {
      if (e.detail) {
        setBrandConfig(e.detail);
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('brand_config_updated', handleCustom as EventListener);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('brand_config_updated', handleCustom as EventListener);
    };
  }, [currentSlug]);

  // Multi-Tenant Auto-Provisioning & Dynamic Store Branding Sync
  const [currentTenant, setCurrentTenant] = useState<StoreTenantIdentity | null>(() => {
    try {
      return loadStoreTenantConfig(getStoreSlugFromUrl());
    } catch {
      return null;
    }
  });

  // 1. Patokan Utama: Load settingan aplikasi & footer dari Database MySQL (store_settings)
  useEffect(() => {
    let isMounted = true;
    loadAppSettingsFromDatabase(currentSlug).then((dbData) => {
      if (!isMounted || !dbData) return;

      if (dbData.hasSavedBrandConfig && dbData.brandConfig) {
        hasSavedBrandConfigRef.current = true;
        setBrandConfig(dbData.brandConfig);
      } else if (dbData.brandConfig && !hasSavedBrandConfigRef.current) {
        setBrandConfig(dbData.brandConfig);
      }
      if (dbData.tenant) {
        setCurrentTenant(dbData.tenant);
        setCurrentStore((prev) => ({
          ...prev,
          name: dbData.tenant?.storeName || prev.name,
          address: dbData.tenant?.address || prev.address,
          city: dbData.tenant?.city || prev.city,
          phone: dbData.tenant?.whatsapp || dbData.tenant?.phone || prev.phone,
          whatsapp: dbData.tenant?.whatsapp || dbData.tenant?.phone || prev.whatsapp,
        }));
        if (typeof document !== 'undefined') {
          document.title = `${dbData.tenant.storeName} - Belanja & Kasir Online`;
        }
      }
      if (dbData.receiptConfigs && Array.isArray(dbData.receiptConfigs) && dbData.receiptConfigs.length > 0) {
        setReceiptConfigs(dbData.receiptConfigs);
      }
      if (dbData.storePromos && Array.isArray(dbData.storePromos) && dbData.storePromos.length > 0) {
        setStorePromos(dbData.storePromos);
      }

      // Update addressbar logo langsung dari database
      updateAddressBarFavicon({
        imageUrl: dbData.brandConfig?.brandLogoImageUrl || dbData.tenant?.logoUrl,
        text: dbData.brandConfig?.brandLogoText || dbData.tenant?.logoText,
        storeName: dbData.tenant?.storeName || dbData.brandConfig?.brandNamePart1,
        primaryColor: dbData.tenant?.primaryColor,
      });
    });

    const handleAppSettingsDbSynced = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail && isMounted) {
        const { brandConfig: b, tenant: t, receiptConfigs: r, storePromos: p } = customEvent.detail;
        if (b) setBrandConfig(b);
        if (t) {
          setCurrentTenant(t);
          setCurrentStore((prev) => ({
            ...prev,
            name: t.storeName || prev.name,
            address: t.address || prev.address,
            city: t.city || prev.city,
            phone: t.whatsapp || t.phone || prev.phone,
            whatsapp: t.whatsapp || t.phone || prev.whatsapp,
          }));
        }
        if (r && Array.isArray(r)) setReceiptConfigs(r);
        if (p && Array.isArray(p)) setStorePromos(p);
      }
    };

    window.addEventListener('app_settings_database_synced', handleAppSettingsDbSynced);
    return () => {
      isMounted = false;
      window.removeEventListener('app_settings_database_synced', handleAppSettingsDbSynced);
    };
  }, [currentSlug]);

  // 2. Logo di address bar / browser tab selalu mengikuti settingan modul Header & Identitas Toko
  useEffect(() => {
    updateAddressBarFavicon({
      imageUrl: brandConfig.brandLogoImageUrl || currentTenant?.logoUrl,
      text: brandConfig.brandLogoText || currentTenant?.logoText,
      storeName: currentTenant?.storeName || brandConfig.brandNamePart1,
      primaryColor: currentTenant?.primaryColor,
    });
  }, [
    brandConfig.brandLogoImageUrl,
    brandConfig.brandLogoText,
    brandConfig.brandNamePart1,
    currentTenant?.logoUrl,
    currentTenant?.logoText,
    currentTenant?.primaryColor,
    currentTenant?.storeName,
  ]);

  useEffect(() => {
    const slug = getStoreSlugFromUrl();
    autoProvisionStoreTenant(slug).then((tenant) => {
      if (tenant) {
        setCurrentTenant(tenant);
        if (!hasSavedBrandConfigRef.current) {
          setBrandConfig((prev) => syncBrandConfigFromTenant(tenant, prev));
        }
        setCurrentStore((prev) => ({
          ...prev,
          name: tenant.storeName,
          address: tenant.address || prev.address,
          city: tenant.city || prev.city,
          phone: tenant.whatsapp || tenant.phone || prev.phone,
          whatsapp: tenant.whatsapp || tenant.phone || prev.whatsapp,
        }));
        if (typeof document !== 'undefined') {
          document.title = `${tenant.storeName} - Belanja & Kasir Online`;
        }
      }
    });

    const handleTenantUpdated = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        const detailTenant = customEvent.detail;
        setCurrentTenant(detailTenant);
        setBrandConfig((prev) => syncBrandConfigFromTenant(detailTenant, prev));
        setCurrentStore((prev) => ({
          ...prev,
          name: detailTenant.storeName,
          address: detailTenant.address || prev.address,
          city: detailTenant.city || prev.city,
          phone: detailTenant.whatsapp || detailTenant.phone || prev.phone,
          whatsapp: detailTenant.whatsapp || detailTenant.phone || prev.whatsapp,
        }));
        if (typeof document !== 'undefined') {
          document.title = `${detailTenant.storeName} - Belanja & Kasir Online`;
        }
      }
    };

    const handleSubdomainStatusChanged = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail && customEvent.detail.storeSlug === getStoreSlugFromUrl()) {
        setCurrentTenant((prev) =>
          prev
            ? {
                ...prev,
                isActive: customEvent.detail.isActive,
                disabledReason: customEvent.detail.reason,
                disabledAt: customEvent.detail.isActive ? undefined : new Date().toISOString(),
              }
            : prev
        );
      }
    };

    const handleTenantCloudSynced = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        const { moduleKey, slug, data } = customEvent.detail;
        if (slug === currentSlug) {
          if (moduleKey === 'identity' && data) {
            setCurrentTenant(data);
            setBrandConfig((prev) => syncBrandConfigFromTenant(data, prev));
            setCurrentStore((prev) => ({
              ...prev,
              name: data.storeName,
              address: data.address || prev.address,
              city: data.city || prev.city,
              phone: data.phone || data.whatsapp || prev.phone,
            }));
            if (typeof document !== 'undefined') {
              document.title = `${data.storeName} - Belanja & Kasir Online`;
            }
          } else if (moduleKey === 'brand' && data) {
            setBrandConfig(data);
          }
        }
      }
    };

    window.addEventListener('store_tenant_updated', handleTenantUpdated);
    window.addEventListener('subdomain_status_changed', handleSubdomainStatusChanged);
    window.addEventListener('tenant_cloud_synced', handleTenantCloudSynced);
    return () => {
      window.removeEventListener('store_tenant_updated', handleTenantUpdated);
      window.removeEventListener('subdomain_status_changed', handleSubdomainStatusChanged);
      window.removeEventListener('tenant_cloud_synced', handleTenantCloudSynced);
    };
  }, []);

  // Store Receipt Configurations State (Add, Edit, Delete Struk Info Toko)
  const [receiptConfigs, setReceiptConfigs] = useState<ReceiptInfo[]>(() => {
    try {
      const key = getTenantStorageKey(STORAGE_RECEIPT_CONFIGS_KEY, currentSlug);
      const saved = localStorage.getItem(key);
      if (saved) return sanitizeReceiptConfigs(JSON.parse(saved));
      if (isNewStore) {
        const tenant = loadStoreTenantConfig(currentSlug);
        const newStoreReceipt: ReceiptInfo = {
          id: `rcpt_${currentSlug}`,
          storeId: currentSlug,
          profileName: `Struk Utama ${tenant.storeName}`,
          headerBrand: tenant.storeName.toUpperCase(),
          subHeader: tenant.tagline || 'Pusat Belanja & Kasir',
          storeName: tenant.storeName,
          address: tenant.address || 'Alamat Toko',
          city: tenant.city || 'Kota',
          phone: tenant.phone || tenant.whatsapp || '08123456789',
          cashierName: 'Kasir',
          footerMessage1: 'Terima kasih atas kunjungan Anda!',
          footerMessage2: 'Barang yang sudah dibeli tidak dapat ditukar',
          csHotline: tenant.whatsapp || tenant.phone,
          showBarcode: true,
          showStoreLogo: false,
          paperWidth: '58mm',
          isDefault: true,
        };
        return [newStoreReceipt];
      }
      return sanitizeReceiptConfigs(INITIAL_RECEIPT_CONFIGS);
    } catch {
      return sanitizeReceiptConfigs(INITIAL_RECEIPT_CONFIGS);
    }
  });

  useEffect(() => {
    const key = getTenantStorageKey(STORAGE_RECEIPT_CONFIGS_KEY, currentSlug);
    localStorage.setItem(key, JSON.stringify(receiptConfigs));
  }, [receiptConfigs, currentSlug]);

  // Store Promo & Discount Configurations State (Add, Edit, Delete Info Diskon / Promo Apapun)
  const [storePromos, setStorePromos] = useState<StorePromoInfo[]>(() => {
    try {
      const key = getTenantStorageKey(STORAGE_STORE_PROMOS_KEY, currentSlug);
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
      return isNewStore ? [] : INITIAL_STORE_PROMOS;
    } catch {
      return isNewStore ? [] : INITIAL_STORE_PROMOS;
    }
  });

  useEffect(() => {
    const key = getTenantStorageKey(STORAGE_STORE_PROMOS_KEY, currentSlug);
    localStorage.setItem(key, JSON.stringify(storePromos));
  }, [storePromos, currentSlug]);

  // Couriers Management State (Add, Edit, Delete Info Kurir Pengiriman)
  const [couriers, setCouriers] = useState<CourierInfo[]>(() => {
    try {
      const key = getTenantStorageKey(STORAGE_COURIERS_KEY, currentSlug);
      const saved = localStorage.getItem(key) || localStorage.getItem(key.replace('toko_online', 'kuickmart'));
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
      return isNewStore ? [] : INITIAL_COURIERS;
    } catch {
      return isNewStore ? [] : INITIAL_COURIERS;
    }
  });

  useEffect(() => {
    const key = getTenantStorageKey(STORAGE_COURIERS_KEY, currentSlug);
    localStorage.setItem(key, JSON.stringify(couriers));
  }, [couriers, currentSlug]);

  // Ekspedisi Management State (Add, Edit, Delete Macam Pengiriman Ekspedisi & Tarif Ongkir)
  const [expeditionServices, setExpeditionServices] = useState<ExpeditionServiceOption[]>(() => {
    try {
      const key = getTenantStorageKey(STORAGE_EXPEDITIONS_KEY, currentSlug);
      const saved = localStorage.getItem(key) || localStorage.getItem(key.replace('toko_online', 'kuickmart'));
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      return INITIAL_EXPEDITION_SERVICES;
    } catch {
      return INITIAL_EXPEDITION_SERVICES;
    }
  });

  useEffect(() => {
    const key = getTenantStorageKey(STORAGE_EXPEDITIONS_KEY, currentSlug);
    localStorage.setItem(key, JSON.stringify(expeditionServices));
  }, [expeditionServices, currentSlug]);

  const handleUpdateExpeditionServices = (newServices: ExpeditionServiceOption[]) => {
    setExpeditionServices(newServices);
    try {
      const key = getTenantStorageKey(STORAGE_EXPEDITIONS_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(newServices));
      saveTenantDataToCloud('expeditions', newServices, currentSlug);
    } catch {}
  };

  // Staff Users Management State (Admin, Supervisor, Kasir, Gudang)
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>(() => {
    try {
      const key = getTenantStorageKey(STORAGE_STAFF_USERS_KEY, currentSlug);
      const saved = localStorage.getItem(key) || localStorage.getItem(key.replace('toko_online', 'kuickmart'));
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      if (isNewStore) {
        const tenant = loadStoreTenantConfig(currentSlug);
        const newStoreStaff: StaffUser[] = [
          {
            id: `usr_${currentSlug}_admin`,
            username: `admin_${currentSlug}`,
            name: `Pemilik ${tenant.storeName}`,
            role: 'admin',
            pin: '1234',
            phone: tenant.phone || tenant.whatsapp,
            storeId: currentSlug,
            storeName: tenant.storeName,
            isActive: true,
            createdAt: '01 Jan 2026',
            permissions: DEFAULT_ROLE_PERMISSIONS.admin,
          },
          {
            id: `usr_${currentSlug}_kasir`,
            username: `kasir_${currentSlug}`,
            name: `Kasir ${tenant.storeName}`,
            role: 'kasir',
            pin: '1234',
            storeId: currentSlug,
            storeName: tenant.storeName,
            isActive: true,
            createdAt: '01 Jan 2026',
            permissions: DEFAULT_ROLE_PERMISSIONS.kasir,
          }
        ];
        return newStoreStaff;
      }
      return INITIAL_STAFF_USERS;
    } catch {
      return INITIAL_STAFF_USERS;
    }
  });

  useEffect(() => {
    try {
      const key = getTenantStorageKey(STORAGE_STAFF_USERS_KEY, currentSlug);
      const sanitized = (staffUsers || []).map((u) => ({
        ...u,
        pin: u?.hasPassword ? '' : u?.pin || '',
      }));
      localStorage.setItem(key, JSON.stringify(sanitized));
    } catch {}
  }, [staffUsers, currentSlug]);

  // MySQL Database Connection State
  const [isDatabaseConnected, setIsDatabaseConnected] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const isSyncingRef = useRef(false);

  // Load all live catalog & system data from MySQL Database Server
  const loadAllFromMySql = async () => {
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;
    setIsSyncing(true);
    try {
      const statusRes = await fetchMySqlStatus();
      setIsDatabaseConnected(Boolean(statusRes.connected));

      const [dbProducts, dbCategories, dbBrands, dbOrders, dbStores, dbStaffUsers, dbCustomers, onlineSubdomains, dbAppSettings] = await Promise.all([
        fetchProductsFromMySql(currentSlug).catch(() => null),
        fetchCategoriesFromMySql(currentSlug).catch(() => null),
        fetchBrandsFromMySql(currentSlug).catch(() => null),
        fetchOrdersFromMySql(currentSlug).catch(() => null),
        fetchStoresFromMySql(currentSlug).catch(() => null),
        fetchStaffUsersFromMySql(currentSlug).catch(() => null),
        fetchCustomersFromMySql(currentSlug).catch(() => null),
        fetchRegisteredSubdomains().catch(() => []),
        loadAppSettingsFromDatabase(currentSlug).catch(() => null),
      ]);

      if (dbAppSettings?.hasSavedBrandConfig && dbAppSettings.brandConfig) {
        hasSavedBrandConfigRef.current = true;
        setBrandConfig(dbAppSettings.brandConfig);
      }

      if (dbProducts && dbProducts.length > 0) {
        const formattedDb = dbProducts.map((p) => ({
          ...p,
          image: formatImageUrl(p.image),
        }));
        setProducts(formattedDb);
        try {
          const key = getTenantStorageKey(STORAGE_PRODUCTS_KEY, currentSlug);
          localStorage.setItem(key, JSON.stringify(formattedDb));
        } catch (e) {
          console.warn('Gagal cache produk MySQL ke localStorage:', e);
        }
      }

      if (dbCategories && dbCategories.length > 0) {
        setCategories((prevCategories) => {
          const map = new Map<string, Category>();
          dbCategories.forEach(c => map.set(c.slug || c.id, c));
          prevCategories.forEach(c => {
            if (!map.has(c.slug || c.id)) {
              map.set(c.slug || c.id, c);
            }
          });
          return Array.from(map.values());
        });
      }

      if (dbBrands && dbBrands.length > 0) {
        setBrands(dbBrands);
      }

      if (dbOrders && dbOrders.length > 0) {
        const normalized = dbOrders.map((o: any) => normalizeOrder(o, currentStore));
        setOrders(normalized);
        try {
          localStorage.setItem(getTenantStorageKey(STORAGE_ORDERS_KEY, currentSlug), JSON.stringify(normalized));
        } catch {}
      }

      if (dbStaffUsers && dbStaffUsers.length > 0) {
        setStaffUsers(dbStaffUsers);
      }

      if (dbCustomers && dbCustomers.length > 0) {
        setCustomers((prevCust) => {
          const mergedCust = mergeCustomerLists(prevCust, dbCustomers);
          try {
            localStorage.setItem(
              getTenantStorageKey(TENANT_CUSTOMERS_STORAGE_PREFIX, currentSlug),
              JSON.stringify(mergedCust)
            );
          } catch {}
          return mergedCust;
        });

        // Sinkronkan juga session member aktif jika cocok dengan record terbaru di MySQL
        if (member?.isRegistered) {
          const normCurrentPhone = normalizeCustomerPhone(member.phone);
          const freshMember = dbCustomers.find(
            (c) =>
              c.id === member.id ||
              (normCurrentPhone.length >= 8 && normalizeCustomerPhone(c.phone) === normCurrentPhone)
          );
          if (freshMember) {
            const updatedSession: MemberProfile = { ...member, ...freshMember, isRegistered: true };
            setMember(updatedSession);
            applyMemberToAddressState(updatedSession);
            try {
              localStorage.setItem(CUSTOMER_SESSION_STORAGE_KEY, JSON.stringify(updatedSession));
              localStorage.setItem(getTenantStorageKey(STORAGE_MEMBER_KEY, currentSlug), JSON.stringify(updatedSession));
            } catch {}
          }
        }
      }

      // Sinkronisasi Cabang Toko (Stores) & Subdomain Terdaftar ke seluruh media (PC, Tablet, HP)
      setStores((prevStores) => {
        let deletedSet = new Set<string>();
        try {
          const rawDel = localStorage.getItem('lapakoke_deleted_store_ids');
          if (rawDel) {
            const arr = JSON.parse(rawDel);
            if (Array.isArray(arr)) arr.forEach((x: string) => deletedSet.add(x));
          }
        } catch {}

        const storeMap = new Map<string, Store>();

        if (dbStores && Array.isArray(dbStores) && dbStores.length > 0) {
          // Jika MySQL / Backend memiliki data cabang aktif, gunakan sebagai sumber utama
          dbStores.forEach(s => {
            if (s && s.id && !deletedSet.has(s.id) && !deletedSet.has(s.slug || '')) {
              storeMap.set(s.id, s);
            }
          });
        } else {
          // Fallback ke store saat ini yang belum dihapus
          prevStores.forEach(s => {
            if (s && s.id && !deletedSet.has(s.id) && !deletedSet.has(s.slug || '')) {
              storeMap.set(s.id, s);
            }
          });
        }

        // Subdomain cabang aktif terdaftar jika ada
        if (onlineSubdomains && Array.isArray(onlineSubdomains)) {
          onlineSubdomains.forEach((t: any) => {
            if (t && t.storeSlug && t.storeSlug !== 'default' && t.isActive !== false && !deletedSet.has(t.storeSlug)) {
              const slug = t.storeSlug;
              if (!storeMap.has(slug)) {
                storeMap.set(slug, {
                  id: slug,
                  name: t.storeName || slug,
                  code: (slug || 'TO').toUpperCase().slice(0, 10),
                  address: t.address || `Cabang ${t.storeName || slug}`,
                  city: t.city || 'Pangandaran',
                  distanceKm: 1.5,
                  is24Hours: false,
                  isOpen: true,
                  openHours: '08:00 - 22:00 WIB',
                  phone: t.phone || t.whatsapp || '0812-3456-7890',
                  whatsapp: t.whatsapp || t.phone || '6281234567890',
                  readyForPickup: true,
                  readyForDelivery: true,
                  deliveryFee: 8000,
                  minOrder: 20000,
                });
              }
            }
          });
        }

        const mergedStores = sanitizeStores(Array.from(storeMap.values()));
        try {
          const key = getTenantStorageKey(STORAGE_STORES_KEY, currentSlug);
          localStorage.setItem(key, JSON.stringify(mergedStores));
        } catch {}
        return mergedStores;
      });

      // Sinkronisasi Identitas Tenant
      const cloudTenant = await fetchTenantDataFromCloud<StoreTenantIdentity>('identity', currentSlug);
      if (cloudTenant && cloudTenant.storeSlug) {
        setCurrentTenant(cloudTenant);
        setCurrentStore((prev) => ({
          ...prev,
          name: cloudTenant.storeName,
          address: cloudTenant.address || prev.address,
          city: cloudTenant.city || prev.city,
          phone: cloudTenant.phone || cloudTenant.whatsapp || prev.phone,
        }));
        if (typeof document !== 'undefined') {
          document.title = `${cloudTenant.storeName} - Belanja & Kasir Online`;
        }
        try {
          localStorage.setItem(`${STORAGE_TENANT_PREFIX}${currentSlug}`, JSON.stringify(cloudTenant));
        } catch {}
      }
    } catch (e) {
      console.warn('Gagal memuat data dari MySQL:', e);
    } finally {
      setIsSyncing(false);
      isSyncingRef.current = false;
    }
  };

  // Inisialisasi data dan koneksi MySQL pada mount
  useEffect(() => {
    // 1. Muat data live seketika dari MySQL
    loadAllFromMySql();

    // 2. Ping status kesehatan koneksi MySQL
    fetchMySqlStatus().then((res) => {
      setIsDatabaseConnected(Boolean(res.connected));
    }).catch(() => {
      setIsDatabaseConnected(false);
    });

    // 3b. Subscribe to Real-time Tenant Cloud changes (brand_configs) across devices
    const unsubscribeTenant = subscribeToTenantCloudChanges(currentSlug, (moduleKey, data) => {
      if (moduleKey === 'products' && Array.isArray(data)) {
        const formatted = data.map(p => ({ ...p, image: formatImageUrl(p.image) }));
        setProducts(formatted);
      } else if (moduleKey === 'categories' && Array.isArray(data)) {
        setCategories(data);
      } else if (moduleKey === 'brands' && Array.isArray(data)) {
        setBrands(data);
      } else if (moduleKey === 'brand' && data) {
        setBrandConfig(data);
      } else if (moduleKey === 'identity' && data) {
        setCurrentTenant(data);
        setBrandConfig((prev) => syncBrandConfigFromTenant(data, prev));
        setCurrentStore((prev) => ({
          ...prev,
          name: data.storeName,
          address: data.address || prev.address,
          city: data.city || prev.city,
          phone: data.phone || data.whatsapp || prev.phone,
        }));
        if (typeof document !== 'undefined') {
          document.title = `${data.storeName} - Belanja & Kasir Online`;
        }
        try {
          localStorage.setItem(`${STORAGE_TENANT_PREFIX}${currentSlug}`, JSON.stringify(data));
        } catch {}
      } else if (moduleKey === 'vouchers' && Array.isArray(data)) {
        setVouchers(data);
      } else if (moduleKey === 'receipts' && Array.isArray(data)) {
        setReceiptConfigs(data);
      } else if (moduleKey === 'promos' && Array.isArray(data)) {
        setStorePromos(data);
      } else if (moduleKey === 'couriers' && Array.isArray(data)) {
        setCouriers(data);
      } else if (moduleKey === 'staff' && Array.isArray(data)) {
        setStaffUsers(data);
      } else if (moduleKey === 'stores' && Array.isArray(data)) {
        setStores((prevStores) => {
          const map = new Map<string, Store>();
          prevStores.forEach(s => map.set(s.id, s));
          data.forEach(s => map.set(s.id, s));
          const merged = sanitizeStores(Array.from(map.values()));
          try {
            const key = getTenantStorageKey(STORAGE_STORES_KEY, currentSlug);
            localStorage.setItem(key, JSON.stringify(merged));
          } catch {}
          return merged;
        });
      }
      loadAllFromMySql();
    });

    // 3c. Real-time Firestore Cloud Stores Listener (Sinkronisasi Antar PC, Tablet, HP)
    const unsubscribeStores = subscribeToStoresCloudChanges((cloudStores) => {
      if (Array.isArray(cloudStores) && cloudStores.length > 0) {
        setStores((prevStores) => {
          const map = new Map<string, Store>();
          prevStores.forEach(s => map.set(s.id, s));
          cloudStores.forEach(s => map.set(s.id, s));
          const merged = sanitizeStores(Array.from(map.values()));
          try {
            const key = getTenantStorageKey(STORAGE_STORES_KEY, currentSlug);
            localStorage.setItem(key, JSON.stringify(merged));
          } catch {}
          return merged;
        });
      }
    });

    // 3d. Real-time Firestore Subdomain Tenants Listener (Subdomain Baru Langsung Muncul Jadi Cabang)
    const unsubscribeTenants = onSnapshot(collection(db, 'store_tenants'), (snapshot) => {
      if (!snapshot.empty) {
        setStores((prevStores) => {
          const map = new Map<string, Store>();
          prevStores.forEach(s => map.set(s.id, s));
          snapshot.forEach((docSnap) => {
            const t = docSnap.data();
            const slug = t.storeSlug || docSnap.id;
            if (slug && slug !== 'default' && t.isActive !== false) {
              if (!map.has(slug)) {
                map.set(slug, {
                  id: slug,
                  name: t.storeName || slug,
                  code: (slug || 'TO').toUpperCase().slice(0, 10),
                  address: t.address || `Cabang ${t.storeName || slug}`,
                  city: t.city || 'Pangandaran',
                  distanceKm: 1.5,
                  is24Hours: false,
                  isOpen: true,
                  openHours: '08:00 - 22:00 WIB',
                  phone: t.phone || t.whatsapp || '0812-3456-7890',
                  whatsapp: t.whatsapp || t.phone || '6281234567890',
                  readyForPickup: true,
                  readyForDelivery: true,
                  deliveryFee: 8000,
                  minOrder: 20000,
                });
              }
            }
          });
          const merged = sanitizeStores(Array.from(map.values()));
          try {
            const key = getTenantStorageKey(STORAGE_STORES_KEY, currentSlug);
            localStorage.setItem(key, JSON.stringify(merged));
          } catch {}
          return merged;
        });
      }
    }, (err) => console.warn('Firestore store_tenants listener notice:', err));

    // 4. Auto sync when tab is focused / phone screen unlocked
    const handleFocus = () => {
      loadAllFromMySql();
    };
    window.addEventListener('focus', handleFocus);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadAllFromMySql();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // 5. Lightweight background polling (45s, active tab only) to keep memory & CPU smooth
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        loadAllFromMySql();
      }
    }, 45000);

    return () => {
      unsubscribeTenant();
      unsubscribeStores();
      unsubscribeTenants();
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(interval);
    };
  }, [currentSlug, isNewStore]);

  // Sinkronisasi Katalog Produk Subdomain antara HP dan Tablet via Server Persistence
  useEffect(() => {
    let isCancelled = false;
    const fetchTenantProductsFromServer = async () => {
      try {
        const resp = await fetch(`/api/tenant/products?slug=${encodeURIComponent(currentSlug)}`);
        if (!resp.ok) return;
        const data = await resp.json();
        if (!isCancelled && data.success && Array.isArray(data.products) && data.products.length > 0) {
          const formatted = data.products.map((p: Product) => ({
            ...p,
            image: formatImageUrl(p.image),
          }));
          setProducts(formatted);
          const key = getTenantStorageKey(STORAGE_PRODUCTS_KEY, currentSlug);
          localStorage.setItem(key, JSON.stringify(formatted));
        }
      } catch (err) {
        console.warn('[TenantProducts] Sinkronisasi katalog server gagal:', err);
      }
    };

    fetchTenantProductsFromServer();
    return () => {
      isCancelled = true;
    };
  }, [currentSlug]);

  // Sinkronisasi data dari database MySQL / MariaDB lokal VPS
  useEffect(() => {
    let isCancelled = false;
    import('./lib/mysqlClientApi').then(({ fetchProductsFromMySql, fetchCategoriesFromMySql, fetchBrandsFromMySql }) => {
      fetchProductsFromMySql(currentSlug).then((mysqlProds) => {
        if (!isCancelled && Array.isArray(mysqlProds) && mysqlProds.length > 0) {
          const formatted = mysqlProds.map(p => ({ ...p, image: formatImageUrl(p.image) }));
          setProducts(formatted);
          try {
            const key = getTenantStorageKey(STORAGE_PRODUCTS_KEY, currentSlug);
            localStorage.setItem(key, JSON.stringify(formatted));
          } catch {}
        }
      }).catch(() => {});

      fetchCategoriesFromMySql(currentSlug).then((mysqlCats) => {
        if (!isCancelled && Array.isArray(mysqlCats) && mysqlCats.length > 0) {
          setCategories(mysqlCats);
          try {
            const key = getTenantStorageKey('toko_online_categories', currentSlug);
            localStorage.setItem(key, JSON.stringify(mysqlCats));
          } catch {}
        }
      }).catch(() => {});

      fetchBrandsFromMySql(currentSlug).then((mysqlBrands) => {
        if (!isCancelled && Array.isArray(mysqlBrands) && mysqlBrands.length > 0) {
          setBrands(mysqlBrands);
          try {
            const key = getTenantStorageKey('toko_online_brands', currentSlug);
            localStorage.setItem(key, JSON.stringify(mysqlBrands));
          } catch {}
        }
      }).catch(() => {});
    });

    return () => {
      isCancelled = true;
    };
  }, [currentSlug]);

  // Salin 30 Katalog Contoh Minimarket (Opsional jika toko baru ingin mengisi etalase cepat)
  const handleCopySampleCatalog = () => {
    const sample = PRODUCTS.map((p, idx) => ({
      ...p,
      id: `prod_${currentSlug}_${idx + 1}`,
      storeId: currentSlug,
      image: formatImageUrl(p.image),
    }));
    setProducts(sample);
    try {
      const key = getTenantStorageKey(STORAGE_PRODUCTS_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(sample));
      saveTenantDataToCloud('products', sample, currentSlug);
      fetch('/api/tenant/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: currentSlug, products: sample }),
      }).catch(() => {});
    } catch (e) {
      console.warn('Gagal simpan salinan sample produk:', e);
    }
    sample.forEach((p) => {
      saveProductToMySql(p, currentSlug).catch(() => {});
    });
  };

  // CRUD Produk Terjamin Persistensinya
  const handleAddProduct = async (newProd: Product): Promise<{ success: boolean; error?: string }> => {
    const prodWithStore: Product = {
      ...newProd,
      storeId: (newProd as any).storeId || currentSlug,
    };

    // 1. Simpan langsung ke state produk lokal
    setProducts((prev) => [prodWithStore, ...prev.filter(p => p.id !== prodWithStore.id)]);

    // 2. Langsung simpan ke localStorage secara sinkron dengan kunci tenant
    try {
      const key = getTenantStorageKey(STORAGE_PRODUCTS_KEY, currentSlug);
      const saved = localStorage.getItem(key);
      const list: Product[] = saved ? JSON.parse(saved) : products;
      const updatedList = [prodWithStore, ...list.filter(p => p.id !== prodWithStore.id)];
      localStorage.setItem(key, JSON.stringify(updatedList));
      saveTenantDataToCloud('products', updatedList, currentSlug);
      fetch('/api/tenant/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: currentSlug, products: updatedList }),
      }).catch(() => {});
    } catch (err) {
      console.warn('Gagal simpan produk baru ke localStorage:', err);
    }

    // 3. Simpan ke database MySQL / MariaDB server
    import('./lib/mysqlClientApi').then(({ saveProductToMySql }) => {
      saveProductToMySql(prodWithStore, currentSlug).catch(console.error);
    });

    return { success: true };
  };

  const handleEditProduct = async (updatedProd: Product): Promise<{ success: boolean; error?: string }> => {
    const prodWithStore: Product = {
      ...updatedProd,
      storeId: (updatedProd as any).storeId || currentSlug,
    };

    setProducts((prev) => prev.map((p) => (p.id === prodWithStore.id ? prodWithStore : p)));

    try {
      const key = getTenantStorageKey(STORAGE_PRODUCTS_KEY, currentSlug);
      const saved = localStorage.getItem(key);
      const list: Product[] = saved ? JSON.parse(saved) : products;
      const updatedList = list.map(p => p.id === prodWithStore.id ? prodWithStore : p);
      localStorage.setItem(key, JSON.stringify(updatedList));
      saveTenantDataToCloud('products', updatedList, currentSlug);
      fetch('/api/tenant/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: currentSlug, products: updatedList }),
      }).catch(() => {});
    } catch (err) {
      console.warn('Gagal update produk di localStorage:', err);
    }

    // Simpan ke database MySQL server
    import('./lib/mysqlClientApi').then(({ saveProductToMySql }) => {
      saveProductToMySql(prodWithStore, currentSlug).catch(console.error);
    });

    return { success: true };
  };

  const handleDeleteProduct = async (productId: string): Promise<{ success: boolean; error?: string }> => {
    setProducts((prev) => prev.filter((p) => p.id !== productId));

    try {
      const key = getTenantStorageKey(STORAGE_PRODUCTS_KEY, currentSlug);
      const saved = localStorage.getItem(key);
      const list: Product[] = saved ? JSON.parse(saved) : products;
      const updatedList = list.filter(p => p.id !== productId);
      localStorage.setItem(key, JSON.stringify(updatedList));
      saveTenantDataToCloud('products', updatedList, currentSlug);
      fetch('/api/tenant/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: currentSlug, products: updatedList }),
      }).catch(() => {});
    } catch (err) {
      console.warn('Gagal hapus produk di localStorage:', err);
    }

    // Hapus dari database MySQL server
    import('./lib/mysqlClientApi').then(({ deleteProductFromMySql }) => {
      deleteProductFromMySql(productId, currentSlug).catch(console.error);
    });

    return { success: true };
  };

  const handleUpdateProducts = (newProducts: Product[]) => {
    setProducts(newProducts);
    try {
      const key = getTenantStorageKey(STORAGE_PRODUCTS_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(newProducts));
      saveTenantDataToCloud('products', newProducts, currentSlug);
      fetch('/api/tenant/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: currentSlug, products: newProducts }),
      }).catch(() => {});
    } catch {}

    // Simpan ke database MySQL server
    import('./lib/mysqlClientApi').then(({ saveProductToMySql }) => {
      newProducts.forEach((p) => saveProductToMySql(p, currentSlug).catch(() => {}));
    });
  };

  const handleUpdateCategories = (newCategories: Category[]) => {
    setCategories(newCategories);
    try {
      const key = getTenantStorageKey('toko_online_categories', currentSlug);
      localStorage.setItem(key, JSON.stringify(newCategories));
      saveTenantDataToCloud('categories', newCategories, currentSlug);
      saveCategoriesToMySql(newCategories, currentSlug).catch(() => {});
    } catch {}
  };

  const handleUpdateBrands = (newBrands: BrandItem[]) => {
    setBrands(newBrands);
    try {
      const key = getTenantStorageKey('toko_online_brands', currentSlug);
      localStorage.setItem(key, JSON.stringify(newBrands));
      saveTenantDataToCloud('brands', newBrands, currentSlug);
      saveBrandsToMySql(newBrands, currentSlug).catch(() => {});
    } catch {}
  };

  const handleUpdateStores = (newStores: Store[]) => {
    setStores(newStores);
    try {
      const key = getTenantStorageKey(STORAGE_STORES_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(newStores));
      saveTenantDataToCloud('stores', newStores, currentSlug);
      saveStoresToMySql(newStores, currentSlug).catch(() => {});
      // Simpan langsung ke Firestore stores collection
      newStores.forEach((st) => {
        if (st && st.id) {
          setDoc(doc(db, 'stores', st.id), {
            ...st,
            updatedAt: new Date().toISOString(),
          }, { merge: true }).catch(() => {});
        }
      });
    } catch {}
  };

  const handleDeleteStore = async (storeId: string) => {
    try {
      // 1. Simpan ke blacklist deletedStoreIds di localStorage
      try {
        const raw = localStorage.getItem('lapakoke_deleted_store_ids');
        const list: string[] = raw ? JSON.parse(raw) : [];
        if (!list.includes(storeId)) {
          list.push(storeId);
          localStorage.setItem('lapakoke_deleted_store_ids', JSON.stringify(list));
        }
      } catch {}

      // 2. Filter dari state React & localStorage
      const remaining = stores.filter((s) => s.id !== storeId && s.slug !== storeId);
      setStores(remaining);

      // Jika toko yang sedang aktif dihapus, beralih ke toko pertama yang tersisa
      if (currentStore.id === storeId || currentStore.slug === storeId) {
        if (remaining.length > 0) {
          setCurrentStore(remaining[0]);
        }
      }

      const key = getTenantStorageKey(STORAGE_STORES_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(remaining));
      saveTenantDataToCloud('stores', remaining, currentSlug);

      // 3. Panggil API MySQL & Server Backend DELETE /api/stores/:id
      await deleteStoreFromMySql(storeId);

      // 4. Hapus dokumen di Cloud Firestore jika aktif
      try {
        await deleteDoc(doc(db, 'stores', storeId));
      } catch (fsErr) {
        console.warn('Gagal menghapus store dari Firestore:', fsErr);
      }

      // Hapus juga dari store_tenants di Firestore jika ada
      try {
        await deleteDoc(doc(db, 'store_tenants', storeId));
      } catch {}
    } catch (err) {
      console.error('Error saat menghapus cabang toko:', err);
      throw err;
    }
  };

  const handleUpdateVouchers = (newVouchers: Voucher[]) => {
    setVouchers(newVouchers);
    try {
      const key = getTenantStorageKey(STORAGE_VOUCHERS_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(newVouchers));
      saveTenantDataToCloud('vouchers', newVouchers, currentSlug);
    } catch {}
  };

  const handleUpdateBrandConfig = (newConfig: BrandHeaderFooterConfig | ((prev: BrandHeaderFooterConfig) => BrandHeaderFooterConfig)) => {
    setBrandConfig((prev) => {
      const rawNext = typeof newConfig === 'function' ? newConfig(prev) : newConfig;
      const next: BrandHeaderFooterConfig = {
        ...rawNext,
        updatedAt: rawNext.updatedAt || new Date().toISOString(),
      };
      hasSavedBrandConfigRef.current = true;

      try {
        const tenantKey = getTenantStorageKey(STORAGE_BRAND_CONFIG_KEY, currentSlug);
        localStorage.setItem(tenantKey, JSON.stringify(next));
        if (currentSlug === 'default') {
          localStorage.setItem(STORAGE_BRAND_CONFIG_KEY, JSON.stringify(next));
        }
      } catch {}

      updateAddressBarFavicon({
        imageUrl: next.brandLogoImageUrl || currentTenant?.logoUrl,
        text: next.brandLogoText || currentTenant?.logoText,
        storeName: currentTenant?.storeName || next.brandNamePart1,
        primaryColor: currentTenant?.primaryColor,
      });

      if (brandSaveDebounceRef.current) {
        clearTimeout(brandSaveDebounceRef.current);
      }
      brandSaveDebounceRef.current = setTimeout(() => {
        saveAppSettingsToDatabase({ brandConfig: next }, currentSlug);
      }, 450);

      return next;
    });
  };

  const handleUpdateReceiptConfigs = (newConfigs: ReceiptInfo[]) => {
    setReceiptConfigs(newConfigs);
    try {
      const key = getTenantStorageKey(STORAGE_RECEIPT_CONFIGS_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(newConfigs));
      saveTenantDataToCloud('receipts', newConfigs, currentSlug);
    } catch {}
  };

  const handleUpdateStorePromos = (newPromos: StorePromoInfo[]) => {
    setStorePromos(newPromos);
    try {
      const key = getTenantStorageKey(STORAGE_STORE_PROMOS_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(newPromos));
      saveTenantDataToCloud('promos', newPromos, currentSlug);
    } catch {}
  };

  const handleUpdateCouriers = (newCouriers: CourierInfo[]) => {
    setCouriers(newCouriers);
    try {
      const key = getTenantStorageKey(STORAGE_COURIERS_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(newCouriers));
      saveTenantDataToCloud('couriers', newCouriers, currentSlug);
    } catch {}
  };

  const handleUpdateStaffUsers = (newUsers: StaffUser[]) => {
    const sanitized = (newUsers || []).map((u) => ({
      ...u,
      pin: u?.hasPassword ? '' : u?.pin || '',
    }));
    try {
      const key = getTenantStorageKey(STORAGE_STAFF_USERS_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(sanitized));
      saveTenantDataToCloud('staff', newUsers, currentSlug);
    } catch {}
    setStaffUsers(sanitized);
    saveStaffUsersToMySql(newUsers, currentSlug)
      .then((res) => {
        if (res.success && Array.isArray(res.staffUsers) && res.staffUsers.length > 0) {
          setStaffUsers(res.staffUsers);
        }
      })
      .catch(() => {});
  };

  // Save Cart to LocalStorage
  useEffect(() => {
    try {
      const key = getTenantStorageKey(STORAGE_CART_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(cartItems));
    } catch (e) {
      console.warn('[Storage] cart save error:', e);
    }
  }, [cartItems, currentSlug]);

  // Save Orders to LocalStorage
  useEffect(() => {
    try {
      const key = getTenantStorageKey(STORAGE_ORDERS_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(orders));
    } catch (e) {
      console.warn('[Storage] orders save error:', e);
    }
  }, [orders, currentSlug]);

  // Save Member to LocalStorage
  useEffect(() => {
    try {
      const key = getTenantStorageKey(STORAGE_MEMBER_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(member));
    } catch (e) {
      console.warn('[Storage] member save error:', e);
    }
  }, [member, currentSlug]);

  // Save Vouchers to LocalStorage & Keep appliedVoucher in sync
  useEffect(() => {
    try {
      const key = getTenantStorageKey(STORAGE_VOUCHERS_KEY, currentSlug);
      localStorage.setItem(key, JSON.stringify(vouchers));
    } catch (e) {
      console.warn('[Storage] vouchers save error:', e);
    }
    if (appliedVoucher) {
      const existing = vouchers.find(v => v.id === appliedVoucher.id);
      if (!existing) {
        setAppliedVoucher(null);
      } else if (existing !== appliedVoucher) {
        setAppliedVoucher(existing);
      }
    }
  }, [vouchers, currentSlug]);

  // Save Products to LocalStorage with Quota Safe Guard
  useEffect(() => {
    const key = getTenantStorageKey(STORAGE_PRODUCTS_KEY, currentSlug);
    try {
      localStorage.setItem(key, JSON.stringify(products));
    } catch (e) {
      console.warn('Storage quota warning on saving products:', e);
      try {
        // Fallback jika foto upload Base64 terlalu besar untuk batas 5MB localStorage
        const lean = products.map(p => ({
          ...p,
          image: p.image && p.image.length > 3000 ? getProductFallbackImage(p.category) : p.image
        }));
        localStorage.setItem(key, JSON.stringify(lean));
      } catch (err) {
        console.error('Failed to save products to localStorage:', err);
      }
    }
  }, [products, currentSlug]);

  // Helper normalisasi slug kategori agar produk import Excel & kategori toko cocok konsisten
  const normCatSlug = (val: string) =>
    (val || '')
      .toString()
      .toLowerCase()
      .trim()
      .replace(/^cat_/, '')
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_]+/g, '-')
      .replace(/^-+|-+$/g, '');

  // Gabungkan kategori terdaftar dengan kategori tambahan dari produk (misal hasil import Excel)
  const storefrontCategories = useMemo(() => {
    const base = [...(categories || [])];
    const knownSlugs = new Set(base.map((c) => normCatSlug(c.slug)));
    (products || []).forEach((p) => {
      if (!p || !p.category) return;
      const slug = normCatSlug(p.category);
      if (!slug || slug === 'all' || slug === 'jsm-promo' || knownSlugs.has(slug)) return;
      knownSlugs.add(slug);
      base.push({
        id: slug,
        name: p.category.replace(/^cat_/i, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()),
        slug,
        icon: 'Tag',
        color: 'blue',
      });
    });
    return base;
  }, [categories, products]);

  // Count products by category
  const productCountByCategory = (storefrontCategories || []).reduce((acc, cat) => {
    if (!cat || !cat.slug) return acc;
    if (cat.slug === 'all') {
      acc[cat.slug] = (products || []).length;
    } else if (cat.slug === 'jsm-promo') {
      acc[cat.slug] = (products || []).filter((p) => p && (p.tags?.includes('JSM') || ((p.discountPercent || 0) > 0))).length;
    } else {
      const targetNorm = normCatSlug(cat.slug);
      const idNorm = normCatSlug(cat.id);
      acc[cat.slug] = (products || []).filter((p) => {
        if (!p) return false;
        const pNorm = normCatSlug(p.category);
        return (
          p.category === cat.slug ||
          p.category === cat.id ||
          p.category === `cat_${cat.slug}` ||
          pNorm === targetNorm ||
          (idNorm && pNorm === idNorm)
        );
      }).length;
    }
    return acc;
  }, {} as Record<string, number>);

  // Filter & Sort Products
  const filteredProducts = (products || []).filter((p) => {
    if (!p) return false;

    // 1. Search Query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchSearch =
        (p.name || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.barcode || '').includes(searchQuery);
      if (!matchSearch) return false;
    }

    // 2. Category Filter
    if (selectedCategory === 'jsm-promo') {
      const isJsm = p.tags?.includes('JSM') || ((p.discountPercent || 0) > 0);
      if (!isJsm) return false;
    } else if (selectedCategory !== 'all') {
      const matchedCatObj = (storefrontCategories || []).find(c => c && (c.slug === selectedCategory || c.id === selectedCategory || normCatSlug(c.slug) === normCatSlug(selectedCategory)));
      const targetSlug = matchedCatObj?.slug || selectedCategory;
      const targetNorm = normCatSlug(targetSlug);
      const targetId = matchedCatObj?.id;
      const pNorm = normCatSlug(p.category);
      const matchCat =
        p.category === selectedCategory ||
        p.category === targetSlug ||
        (targetId && p.category === targetId) ||
        p.category === `cat_${targetSlug}` ||
        pNorm === targetNorm;
      if (!matchCat) return false;
    }

    // 3. Tag Filter
    if (activeTagFilter) {
      if (activeTagFilter === 'Flash Sale' && !p.tags?.includes('Flash Sale')) return false;
      if (activeTagFilter === 'Beli 1 Gratis 1' && !p.tags?.includes('Beli 1 Gratis 1')) return false;
      if (activeTagFilter === 'Fresh' && !p.tags?.includes('Fresh')) return false;
      if (activeTagFilter === 'Diskon' && (!p.discountPercent || p.discountPercent <= 0)) return false;
    }

    return true;
  }).sort((a, b) => {
    if (sortBy === 'price-asc') return a.price - b.price;
    if (sortBy === 'price-desc') return b.price - a.price;
    if (sortBy === 'discount') return (b.discountPercent || 0) - (a.discountPercent || 0);
    return b.soldCount - a.soldCount; // popular default
  });

  // Cart Operations
  const handleAddToCart = (
    product: Product, 
    quantity = 1, 
    notes?: string,
    unitOption?: { unitName: string; price: number; multiplier: number; breakdownText: string }
  ) => {
    const selectedUnit = unitOption ? unitOption.unitName : product.unit;
    const unitPrice = unitOption ? unitOption.price : product.price;
    const conversionMultiplier = unitOption ? unitOption.multiplier : 1;
    const conversionDescription = unitOption ? unitOption.breakdownText : undefined;
    const cartItemId = `${product.id}_${selectedUnit}`;

    setCartItems((prev) => {
      const existingIndex = prev.findIndex(
        (item) => (item.cartItemId || `${item.product.id}_${item.selectedUnit || item.product.unit}`) === cartItemId
      );
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + quantity,
          notes: notes || updated[existingIndex].notes,
        };
        return updated;
      }
      return [
        ...prev,
        {
          cartItemId,
          product,
          quantity,
          notes,
          selectedUnit,
          unitPrice,
          conversionMultiplier,
          conversionDescription,
        },
      ];
    });
  };

  const handleUpdateQuantity = (itemIdentifier: string, quantity: number) => {
    if (quantity <= 0) {
      handleRemoveFromCart(itemIdentifier);
      return;
    }
    setCartItems((prev) =>
      prev.map((item) => {
        const key = item.cartItemId || item.product.id;
        return key === itemIdentifier || item.product.id === itemIdentifier
          ? { ...item, quantity }
          : item;
      })
    );
  };

  const handleRemoveFromCart = (itemIdentifier: string) => {
    setCartItems((prev) =>
      prev.filter((item) => {
        const key = item.cartItemId || item.product.id;
        return key !== itemIdentifier && item.product.id !== itemIdentifier;
      })
    );
  };

  const handleClearCart = () => {
    setCartItems([]);
  };

  // Order Operations
  const handleOrderCreated = (newOrder: Order) => {
    // Tambahkan ID dan nomor pesanan ke daftar pesanan pribadi milik pengunjung ini
    setMyOrderIds((prev) => {
      const updated = Array.from(new Set([newOrder.id, newOrder.orderNumber, ...prev]));
      try {
        localStorage.setItem(STORAGE_MY_ORDER_IDS_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    setOrders((prev) => [newOrder, ...prev]);
    setCartItems([]);

    // Deduct stock in base units based on items and conversion multipliers
    const updatedProducts: Product[] = [];
    setProducts((prevProducts) =>
      prevProducts.map((p) => {
        const matchingItems = newOrder.items.filter((item) => item.product.id === p.id);
        if (matchingItems.length > 0) {
          const totalDeduction = matchingItems.reduce(
            (sum, item) => sum + item.quantity * (item.conversionMultiplier || 1),
            0
          );
          const updated = {
            ...p,
            stock: Math.max(0, p.stock - totalDeduction),
            soldCount: (p.soldCount || 0) + totalDeduction,
          };
          updatedProducts.push(updated);
          return updated;
        }
        return p;
      })
    );

    // Update Member Points, Stamps, Total Spend & Alamat Terakhir + Sinkron ke Akun/Firestore/MySQL
    const orderPhoneNorm = normalizeCustomerPhone(newOrder.customerPhone || newOrder.address?.phone);
    const todayLabel = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    const nextAddressFields = newOrder.address
      ? {
          address: newOrder.address.fullAddress ?? undefined,
          city: newOrder.address.city ?? undefined,
          detailNote: newOrder.address.detailNote ?? newOrder.address.notes ?? undefined,
          notes: newOrder.address.notes ?? newOrder.address.detailNote ?? undefined,
          latitude: newOrder.address.latitude ?? undefined,
          longitude: newOrder.address.longitude ?? undefined,
          mapsUrl: newOrder.address.mapsUrl ?? undefined,
        }
      : {};

    if (member?.isRegistered) {
      const updatedMember: MemberProfile = {
        ...member,
        ...nextAddressFields,
        name: newOrder.address?.recipientName?.trim() || member.name,
        phone: orderPhoneNorm || member.phone,
        points: Math.max(0, (member.points || 0) - newOrder.pointsUsed + newOrder.pointsEarned),
        stamps: Math.min(5, (member.stamps || 0) + (newOrder.subtotal >= 50000 ? 1 : 0)),
        totalSpent: (member.totalSpent || 0) + newOrder.total,
        ordersCount: (member.ordersCount || 0) + 1,
        lastOrderDate: todayLabel,
        updatedAt: new Date().toISOString(),
      };
      setMember(updatedMember);
      setCustomers((prevCust) => mergeCustomerLists(prevCust, [updatedMember]));
      syncCustomerEverywhere(updatedMember, currentSlug, {
        updateActiveSession: true,
        syncBackend: true,
      }).catch(() => {});
    } else if (newOrder.customerId || orderPhoneNorm.length >= 8) {
      // Pelanggan lama yang checkout memakai data akun atau pelanggan baru yang mengisi alamat checkout
      const existingMatch = customers.find(
        (c) =>
          (newOrder.customerId && c.id === newOrder.customerId) ||
          (orderPhoneNorm.length >= 8 && normalizeCustomerPhone(c.phone) === orderPhoneNorm)
      );
      if (existingMatch) {
        const updatedExisting: MemberProfile = {
          ...existingMatch,
          ...nextAddressFields,
          name: newOrder.customerName || newOrder.address?.recipientName || existingMatch.name,
          phone: orderPhoneNorm || existingMatch.phone,
          points: Math.max(0, (existingMatch.points || 0) - newOrder.pointsUsed + newOrder.pointsEarned),
          stamps: Math.min(5, (existingMatch.stamps || 0) + (newOrder.subtotal >= 50000 ? 1 : 0)),
          totalSpent: (existingMatch.totalSpent || 0) + newOrder.total,
          ordersCount: (existingMatch.ordersCount || 0) + 1,
          lastOrderDate: todayLabel,
          updatedAt: new Date().toISOString(),
        };
        setCustomers((prevCust) => mergeCustomerLists(prevCust, [updatedExisting]));
        syncCustomerEverywhere(updatedExisting, currentSlug, {
          updateActiveSession: false,
          syncBackend: true,
        }).catch(() => {});
      }
    }

    // Simpan pengurangan stok & penambahan barang terjual ke database MySQL
    if (updatedProducts.length > 0) {
      import('./lib/mysqlClientApi').then(({ saveProductToMySql }) => {
        updatedProducts.forEach((p) => {
          saveProductToMySql(p, currentSlug).catch((err) => {
            console.warn(`Gagal memperbarui stok/terjual ${p.name} ke database MySQL:`, err);
          });
        });
      }).catch(() => {});
    }

    // Sync order beserta rincian barang terjual & email pelanggan ke MySQL lintas domain/subdomain
    const enrichedOrder: Order = {
      ...newOrder,
      tenantSlug: newOrder.tenantSlug || currentSlug || 'default',
      customerEmail:
        newOrder.customerEmail ||
        (member?.isRegistered && member.email && !member.email.endsWith('@pelanggan.lapakoke.com')
          ? member.email
          : ''),
    };
    if (member?.isRegistered) {
      setRemoteCustomerOrders((prev) => {
        const exists = prev.some((o) => o.id === enrichedOrder.id || o.orderNumber === enrichedOrder.orderNumber);
        return exists ? prev : [enrichedOrder, ...prev];
      });
    }
    import('./lib/mysqlClientApi').then(({ saveOrderToMySql }) => {
      saveOrderToMySql(enrichedOrder, currentSlug).catch((err) => {
        console.warn('Gagal sinkronisasi transaksi pesanan ke MySQL:', err);
      });
    }).catch(() => {});

    // Open live tracker immediately
    setTrackedOrder(enrichedOrder);
  };

  const handleAddOrder = (newOrder: Order) => {
    setOrders((prev) => [newOrder, ...prev]);
    // Simpan langsung ke database MySQL Server
    import('./lib/mysqlClientApi').then(({ saveOrderToMySql }) => {
      saveOrderToMySql(newOrder, currentSlug).catch((err) => {
        console.warn('Gagal sinkronisasi transaksi kasir ke MySQL:', err);
      });
    }).catch(() => {});
  };

  const handleUpdateOrderStatus = (orderId: string, newStatus: OrderStatus) => {
    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id === orderId) {
          const updated = { ...ord, status: newStatus };
          if (trackedOrder?.id === orderId) {
            setTrackedOrder(updated);
          }
          // Sync update ke MySQL
          saveOrderToMySql(updated, currentSlug).catch((err) => {
            console.warn('Gagal sinkronisasi status pesanan ke MySQL:', err);
          });
          return updated;
        }
        return ord;
      })
    );
  };

  const handleUpdateOrder = (updatedOrder: Order) => {
    setOrders((prev) =>
      prev.map((ord) => (ord.id === updatedOrder.id ? updatedOrder : ord))
    );
    if (trackedOrder?.id === updatedOrder.id) {
      setTrackedOrder(updatedOrder);
    }
    saveOrderToMySql(updatedOrder, currentSlug).catch((err) => {
      console.warn('Gagal sinkronisasi update pesanan ke MySQL:', err);
    });
  };

  const handleReorder = (order: Order) => {
    order.items.forEach((item) => {
      handleAddToCart(item.product, item.quantity, item.notes);
    });
    setIsViewingOrderHistory(false);
    setIsCartOpen(true);
  };

  const handleClaimVoucher = (voucherId: string) => {
    setVouchers((prev) =>
      prev.map((v) => (v.id === voucherId ? { ...v, isClaimed: true } : v))
    );
  };

  // Filter pesanan: Gabungkan riwayat lokal & riwayat MySQL pelanggan lintas semua domain & subdomain
  const myOrders = useMemo(() => {
    const memberPhoneNorm = member?.isRegistered ? normalizeCustomerPhone(member.phone) : '';
    const memberEmailLower =
      member?.isRegistered && member.email && !member.email.endsWith('@pelanggan.lapakoke.com')
        ? member.email.trim().toLowerCase()
        : '';

    const combinedMap = new Map<string, Order>();

    const matchesCurrentUser = (order: Order) => {
      if (myOrderIds.includes(order.id) || myOrderIds.includes(order.orderNumber)) return true;
      if (order.deviceSessionId && order.deviceSessionId === visitorId) return true;
      if (order.customerId && order.customerId === visitorId) return true;
      if (member?.isRegistered) {
        if (order.customerId && member.id && order.customerId === member.id) return true;
        const ordPhone = normalizeCustomerPhone(order.customerPhone || order.address?.phone);
        if (memberPhoneNorm.length >= 8 && ordPhone && ordPhone === memberPhoneNorm) return true;
        const ordEmail = String(order.customerEmail || '').trim().toLowerCase();
        if (memberEmailLower && ordEmail && ordEmail === memberEmailLower) return true;
      }
      return false;
    };

    remoteCustomerOrders.forEach((order) => {
      if (order && (order.id || order.orderNumber)) {
        combinedMap.set(order.id || order.orderNumber, order);
      }
    });

    orders.forEach((order) => {
      if (matchesCurrentUser(order)) {
        const key = order.id || order.orderNumber;
        if (!combinedMap.has(key)) {
          combinedMap.set(key, order);
        }
      }
    });

    return Array.from(combinedMap.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
  }, [orders, remoteCustomerOrders, myOrderIds, visitorId, member?.id, member?.phone, member?.email, member?.isRegistered]);

  // Pesanan aktif milik pengunjung ini saja (untuk badge tombol Pesanan & banner aktif)
  const myActiveOrders = useMemo(() => {
    return myOrders.filter(
      (o) => o.status !== 'completed' && o.status !== 'cancelled'
    );
  }, [myOrders]);

  const totalCartCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const totalCartPrice = cartItems.reduce((acc, item) => acc + item.product.price * item.quantity, 0);

  // Kembali ke halaman index / beranda utama saat logo diklik
  const handleGoHome = () => {
    setIsViewingOrderHistory(false);
    setSearchQuery('');
    setSelectedCategory('all');
    setActiveTagFilter(null);
    setSelectedProductDetail(null);
    setIsCartOpen(false);
    setIsCheckoutOpen(false);
    setTrackedOrder(null);
    setIsAdminPanelOpen(false);
    setIsMemberModalOpen(false);
    setIsStoreSelectorOpen(false);
    setIsLiveTrafficModalOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Handler navigasi langsung ketika pengunjung mengklik tombol/banner di Info Promosi & Diskon
  const handleNavigatePromo = (target: PromoNavigationTarget) => {
    setIsViewingOrderHistory(false);
    setSearchQuery('');

    // Aksi Kartu Member & Poin Loyalty
    if (target.targetAction === 'member') {
      setIsMemberModalOpen(true);
      return;
    }

    // Aksi Flash Sale
    if (target.targetAction === 'flash_sale' || target.targetTag === 'Flash Sale') {
      setSelectedCategory('all');
      setActiveTagFilter('Flash Sale');
      setTimeout(() => {
        const el = document.getElementById('product-catalog-section');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return;
    }

    // Aksi Voucher
    if (target.targetAction === 'voucher') {
      setIsMemberModalOpen(true);
      return;
    }

    // Cek apakah aksi adalah belanja umum (seperti "Belanja Sekarang", "Mulai Belanja", dll)
    const isGeneralShopping = !target.targetAction || target.targetAction === 'category' || 
      (target.ctaText && (
        target.ctaText.toLowerCase().includes('belanja') || 
        target.ctaText.toLowerCase().includes('sekarang')
      )) || target.targetCategory === 'all';

    // Jika aksi adalah melihat produk spesifik
    if (target.targetAction === 'product' && target.targetProductId && !isGeneralShopping) {
      const foundProduct = products.find(p => p.id === target.targetProductId || p.barcode === target.targetProductId);
      if (foundProduct) {
        setSelectedProductDetail(foundProduct);
        if (foundProduct.category) {
          setSelectedCategory(foundProduct.category);
        }
        setTimeout(() => {
          const el = document.getElementById('product-catalog-section');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
        return;
      }
    }

    // Atur filter tag jika ada (misal "Beli 1 Gratis 1", "Diskon", dll)
    if (target.targetTag) {
      setActiveTagFilter(target.targetTag);
    } else {
      setActiveTagFilter(null);
    }

    // Atur kategori target (misal 'sembako', 'minuman', 'jsm-promo', atau 'all')
    const targetCat = target.targetCategory || 'all';
    setSelectedCategory(targetCat);

    // Gulir layar pengunjung secara mulus ke katalog produk belanja
    setTimeout(() => {
      const el = document.getElementById('product-catalog-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  const trendingProducts = useMemo(() => {
    if (!products || products.length === 0) return [];
    return [...products]
      .sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0) || (b.rating || 0) - (a.rating || 0))
      .slice(0, 5);
  }, [products]);

  const isHomeLanding = selectedCategory === 'all' && !searchQuery.trim() && !activeTagFilter;

  return (
    <div className="min-h-screen w-full min-w-full flex-1 bg-[#F4F8FD] text-[#0F172A] flex flex-col font-sans selection:bg-blue-100 selection:text-blue-900 overflow-x-hidden">
      {/* NOTIFIKASI SUBDOMAIN DINONAKTIFKAN */}
      {currentTenant && currentTenant.isActive === false && !isDefaultStore(currentTenant.storeSlug) && (
        <div className="bg-rose-700 text-white px-4 py-3 shadow-md sticky top-0 z-50 border-b border-rose-900">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-start sm:items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 text-amber-300 mt-0.5 sm:mt-0" />
              <div>
                <div className="font-extrabold tracking-wide">
                  PEMBERITAHUAN SUBDOMAIN DINONAKTIFKAN
                </div>
                <div className="text-rose-100 text-xs mt-0.5">
                  Subdomain <strong className="font-mono text-white">{currentTenant.storeSlug}.lapakoke.com</strong> sedang dinonaktifkan oleh administrator platform. Transaksi pembayaran dan belanja di subdomain ini dinonaktifkan sementara.
                  {currentTenant.disabledReason && (
                    <span className="block italic text-[11px] text-rose-200 mt-0.5">
                      Alasan: {currentTenant.disabledReason}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                window.location.href = window.location.origin + window.location.pathname;
              }}
              className="w-full sm:w-auto px-4 py-2 bg-white text-rose-800 hover:bg-rose-50 font-bold rounded-xl text-xs shrink-0 shadow-xs cursor-pointer transition active:scale-95 flex items-center justify-center gap-1.5"
            >
              <span>Kembali ke Domain Utama</span>
            </button>
          </div>
        </div>
      )}

      {/* 0. Layar Pembuka / Splash Screen Awal Loading Index */}
      <SplashScreen
        activeTenantSlug={currentSlug}
        currentStoreName={currentStore.name}
        storeLogoUrl={brandConfig.brandLogoImageUrl}
      />

      {/* Sticky Header */}
      <Header
        currentStore={currentStore}
        deliveryType={deliveryType}
        onToggleDeliveryType={setDeliveryType}
        onOpenStoreSelector={() => setIsStoreSelectorOpen(true)}
        member={member}
        onOpenMemberModal={() => setIsMemberModalOpen(true)}
        onOpenCustomerAuth={handleOpenCustomerAuth}
        cartItems={cartItems}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenDatabaseManager={() => {
          setAdminPanelInitialTab('mysql_db');
          setIsAdminPanelOpen(true);
        }}
        onOpenAdminPanel={() => setIsAdminPanelOpen(true)}
        onOpenSplashScreenEditor={() => setIsSplashScreenEditorOpen(true)}
        onOpenPromoEditor={handleOpenPromoEditorWithAuth}
        promoConfig={customerPromoConfig}
        onOpenSubdomains={() => {
          setAdminPanelInitialTab('subdomains');
          setIsAdminPanelOpen(true);
        }}
        onOpenPosCashier={() => {
          setAdminPanelInitialTab('pos_cashier');
          setIsAdminPanelOpen(true);
        }}
        onOpenLiveTrafficModal={() => setIsLiveTrafficModalOpen(true)}
        isDatabaseConnected={isDatabaseConnected}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenOrderHistory={() => setIsViewingOrderHistory(true)}
        activeOrdersCount={myActiveOrders.length}
        allProducts={products}
        onSelectProduct={(p) => setSelectedProductDetail(p)}
        storePromos={storePromos}
        brandConfig={brandConfig}
        isSyncing={isSyncing}
        onRefreshData={loadAllFromMySql}
        onGoHome={handleGoHome}
        onNavigatePromo={handleNavigatePromo}
        onOpenChat={() => setIsChatOpen(prev => !prev)}
        unreadChatCount={unreadChatCount}
        isChatOpen={isChatOpen}
        onOpenLiveStream={() => {
          if (isLiveActive) {
            triggerOpenLiveStream('fullscreen');
          } else {
            setAdminPanelInitialTab('live_stream');
            setIsAdminPanelOpen(true);
          }
        }}
        isLiveActive={isLiveActive}
        categories={storefrontCategories}
        selectedCategory={selectedCategory}
        onSelectCategory={(slug) => {
          setSelectedCategory(slug);
          setActiveTagFilter(null);
          setSearchQuery('');
          setTimeout(() => {
            const el = document.getElementById('product-catalog-section');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 60);
        }}
      />

      {/* Main View Container */}
      {isViewingOrderHistory ? (
        <main className="flex-1 w-full min-w-full">
          <OrderHistoryView
            orders={myOrders}
            allOrders={orders}
            member={member}
            isLoadingRemote={isLoadingCustomerOrders}
            onRefreshHistory={() => refreshCustomerOrders()}
            onOpenProfileEdit={() => {
              setMemberModalInitialTab('profile');
              setIsMemberModalOpen(true);
            }}
            onClaimOrder={(orderIdOrNumber) => {
              const query = orderIdOrNumber.trim().toUpperCase();
              const found = orders.find(
                (o) => o.id === orderIdOrNumber.trim() || o.orderNumber.toUpperCase() === query
              );
              if (found) {
                setMyOrderIds((prev) => {
                  const updated = Array.from(new Set([found.id, found.orderNumber, ...prev]));
                  try {
                    localStorage.setItem(STORAGE_MY_ORDER_IDS_KEY, JSON.stringify(updated));
                  } catch {}
                  return updated;
                });
                return true;
              }
              return false;
            }}
            onBackToShopping={() => setIsViewingOrderHistory(false)}
            onTrackOrder={(order) => setTrackedOrder(order)}
            onReorder={handleReorder}
          />
        </main>
      ) : (
        <main className="flex-1 w-full min-w-full">
          {/* Subdomain Storefront Banner (Hadir saat mengunjungi Subdomain Toko) */}
          <SubdomainBanner
            currentSlug={currentSlug}
            tenantConfig={currentTenant}
            onOpenSubdomainsModal={() => {
              setAdminPanelInitialTab('subdomains');
              setIsAdminPanelOpen(true);
            }}
            onOpenAdminPanel={() => {
              setAdminPanelInitialTab('store_doku_settings');
              setIsAdminPanelOpen(true);
            }}
            onBackToMainStore={() => {
              handleGoHome();
              window.location.href = window.location.origin + window.location.pathname;
            }}
          />

          {/* Hero Promotional Banner & Flash Deals */}
          <HeroBanner
            onSelectCategory={(slug) => {
              setSelectedCategory(slug);
              setActiveTagFilter(null);
              setSearchQuery('');
              setTimeout(() => {
                const el = document.getElementById('product-catalog-section');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 60);
            }}
            onOpenMemberModal={() => setIsMemberModalOpen(true)}
            storePromos={storePromos}
            products={products}
            onOpenPromoManager={() => {
              setAdminPanelInitialTab('promos');
              setIsAdminPanelOpen(true);
            }}
            onNavigatePromo={handleNavigatePromo}
            isLiveActive={isLiveActive}
            onOpenLiveLogin={() => {
              setAdminPanelInitialTab('live_stream');
              setIsAdminPanelOpen(true);
            }}
          />

          {/* Quick Category Bar (Belanja per Kategori) */}
          <CategoryBar
            categories={storefrontCategories}
            selectedCategory={selectedCategory}
            onSelectCategory={(slug) => {
              setSelectedCategory(slug);
              setActiveTagFilter(null);
              setSearchQuery('');
              setTimeout(() => {
                const el = document.getElementById('product-catalog-section');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 60);
            }}
            productCountByCategory={productCountByCategory}
            products={products}
          />

          {/* Produk Terlaris (Trending Products - 5 Column Row) */}
          {isHomeLanding && trendingProducts.length > 0 && (
            <section className="w-full px-3 sm:px-6 lg:px-8 py-4">
              <div className="max-w-[1400px] mx-auto">
                <div className="flex items-end justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] tracking-tight flex items-center gap-2">
                      <Flame className="w-5 h-5 text-rose-500 fill-rose-500 shrink-0" />
                      <span>
                        Produk <span className="text-[#1D4ED8]">Terlaris</span>
                      </span>
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                      Pilihan favorit pelanggan minggu ini
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setCatalogViewMode('grid');
                      const el = document.getElementById('product-catalog-section');
                      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-blue-50 border border-blue-200/80 text-xs font-bold text-[#0F172A] hover:text-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                  >
                    <span>Lihat Semua</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
                  {trendingProducts.map((product) => {
                    const inCart = cartItems.find((item) => item.product.id === product.id);
                    const qty = inCart ? inCart.quantity : 0;
                    return (
                      <ProductCard
                        key={`trending-${product.id}`}
                        product={product}
                        quantityInCart={qty}
                        onAddToCart={(p, q = 1, n, opt) => handleAddToCart(p, q, n, opt)}
                        onUpdateQuantity={handleUpdateQuantity}
                        onOpenDetail={(p) => setSelectedProductDetail(p)}
                      />
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Dual Promo Banners (Flash Sale + Member Rewards) */}
          {isHomeLanding && (
            <DualPromoBanners
              storePromos={storePromos}
              onNavigatePromo={handleNavigatePromo}
              onSelectCategory={(slug) => {
                setSelectedCategory(slug);
                setActiveTagFilter(null);
                setSearchQuery('');
                setTimeout(() => {
                  const el = document.getElementById('product-catalog-section');
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 60);
              }}
              onOpenMemberModal={() => setIsMemberModalOpen(true)}
            />
          )}

          {/* Tag Filters & Sort Section */}
          <div className="w-full px-3 sm:px-6 lg:px-8 py-2">
            <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-blue-100/90 shadow-xs">
              {/* Quick Tag Filters */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
                <button
                  onClick={() => setActiveTagFilter(null)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                    activeTagFilter === null
                      ? 'bg-[#1D4ED8] text-white shadow-xs'
                      : 'bg-[#F4F8FD] text-slate-600 hover:bg-blue-50 hover:text-[#1D4ED8]'
                  }`}
                >
                  Semua Promo
                </button>
                <button
                  onClick={() => setActiveTagFilter(activeTagFilter === 'Flash Sale' ? null : 'Flash Sale')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 transition-all whitespace-nowrap cursor-pointer ${
                    activeTagFilter === 'Flash Sale'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-200'
                  }`}
                >
                  <Flame className="w-3 h-3 text-amber-600" />
                  <span>Flash Sale</span>
                </button>
                <button
                  onClick={() => setActiveTagFilter(activeTagFilter === 'Beli 1 Gratis 1' ? null : 'Beli 1 Gratis 1')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                    activeTagFilter === 'Beli 1 Gratis 1'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                  }`}
                >
                  Beli 2 Dpt 3
                </button>
                <button
                  onClick={() => setActiveTagFilter(activeTagFilter === 'Fresh' ? null : 'Fresh')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                    activeTagFilter === 'Fresh'
                      ? 'bg-teal-600 text-white'
                      : 'bg-teal-50 text-teal-800 hover:bg-teal-100 border border-teal-200'
                  }`}
                >
                  Produk Fresh
                </button>
                <button
                  onClick={() => setActiveTagFilter(activeTagFilter === 'Diskon' ? null : 'Diskon')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                    activeTagFilter === 'Diskon'
                      ? 'bg-rose-500 text-white'
                      : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                  }`}
                >
                  Diskon Spesial
                </button>
              </div>

              {/* Sort Selector */}
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span className="font-semibold hidden sm:inline">Urutkan:</span>
                <select
                  value={sortBy}
                  onChange={(e: any) => setSortBy(e.target.value)}
                  className="bg-[#F4F8FD] border border-blue-100 rounded-full px-3 py-1.5 font-semibold text-slate-800 focus:outline-hidden text-xs cursor-pointer"
                >
                  <option value="popular">Paling Populer & Terlaris</option>
                  <option value="discount">Diskon Tertinggi</option>
                  <option value="price-asc">Harga: Termurah</option>
                  <option value="price-desc">Harga: Termahal</option>
                </select>
              </div>
            </div>
          </div>

          {/* Active Orders Quick Alert (if any active of THIS visitor) */}
          {myActiveOrders.length > 0 && (
            <div className="w-full px-3 sm:px-6 lg:px-8 mt-2">
              <div
                onClick={() => setTrackedOrder(myActiveOrders[0])}
                className="max-w-[1400px] mx-auto bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] text-white p-3.5 rounded-2xl flex items-center justify-between shadow-md cursor-pointer hover:opacity-95 transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center animate-pulse">
                    <Truck className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                      <span>Pesanan Aktif ({myActiveOrders[0].orderNumber})</span>
                      <span className="bg-amber-400 text-slate-950 text-[9px] px-1.5 py-0.2 rounded font-extrabold">
                        {myActiveOrders[0].deliveryType === 'delivery'
                          ? 'Sedang Diantar'
                          : myActiveOrders[0].deliveryType === 'expedition'
                          ? `Ekspedisi (${myActiveOrders[0].expeditionService?.courierName || 'Paket'})`
                          : 'Siap Diambil'}
                      </span>
                    </div>
                    <p className="text-[11px] text-blue-100 mt-0.5">
                      {myActiveOrders[0]?.store?.name || currentStore?.name || 'Cabang Toko'} • Klik untuk lihat live status & struk
                    </p>
                  </div>
                </div>
                <button className="bg-white text-[#1D4ED8] text-xs font-bold px-3.5 py-1.5 rounded-full shadow-xs whitespace-nowrap">
                  Lacak Sekarang
                </button>
              </div>
            </div>
          )}

          {/* Product Catalog Section */}
          <div id="product-catalog-section" className="w-full px-3 sm:px-6 lg:px-8 py-5 scroll-mt-24">
            <div className="max-w-[1400px] mx-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedCategory !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('all')}
                      className="px-2.5 py-1 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Semua Kategori</span>
                    </button>
                  )}
                  <h3 className="text-lg font-black text-stone-900 tracking-tight">
                    {selectedCategory === 'all'
                      ? (catalogViewMode === 'grouped' && !searchQuery.trim() && !activeTagFilter
                          ? 'Etalase Produk per Kategori'
                          : 'Semua Produk Minimarket')
                      : selectedCategory === 'jsm-promo'
                      ? 'Promo JSM & Hemat Akhir Pekan'
                      : storefrontCategories.find((c) => c.slug === selectedCategory || normCatSlug(c.slug) === normCatSlug(selectedCategory))?.name || 'Katalog Produk'}
                  </h3>
                  {activeTagFilter && (
                    <span className="text-[11px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded-full flex items-center gap-1 shadow-2xs">
                      <Flame className="w-3 h-3 text-amber-600 fill-amber-500" />
                      <span>Filter Promo: {activeTagFilter}</span>
                      <button 
                        type="button"
                        onClick={() => setActiveTagFilter(null)}
                        className="ml-1 text-amber-800 hover:text-amber-950 font-black cursor-pointer"
                        title="Hapus filter promo"
                      >
                        ✕
                      </button>
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  Menampilkan {filteredProducts.length} produk siap antar langsung dari {currentStore?.name || 'Cabang Toko'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {selectedCategory === 'all' && !searchQuery.trim() && !activeTagFilter && products.length > 0 && (
                  <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-xl border border-stone-200">
                    <button
                      type="button"
                      onClick={() => setCatalogViewMode('grouped')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        catalogViewMode === 'grouped'
                          ? 'bg-white text-blue-700 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Per Kategori</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatalogViewMode('grid')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        catalogViewMode === 'grid'
                          ? 'bg-white text-blue-700 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>Semua Grid</span>
                    </button>
                  </div>
                )}

                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="text-xs text-blue-600 font-bold hover:underline"
                  >
                    Reset Pencarian
                  </button>
                )}
              </div>
            </div>

            {products.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-3xl p-8 sm:p-12 text-center my-6 max-w-xl mx-auto shadow-sm">
                <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mx-auto mb-3.5 shadow-xs">
                  <Package className="w-8 h-8" />
                </div>
                <h4 className="font-bold text-stone-900 text-lg mb-1.5">Katalog Toko Masih Kosong (0 Produk)</h4>
                <p className="text-xs text-stone-500 max-w-md mx-auto mb-6 leading-relaxed">
                  Toko <strong>{brandConfig.brandNamePart1} {brandConfig.brandNamePart2}</strong> terisolasi secara mandiri dengan database bersih. Anda dapat menginput produk baru di Panel Admin, atau menyalin 30 template produk minimarket untuk pengujian cepat.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    onClick={() => {
                      setAdminPanelInitialTab('products');
                      setIsAdminPanelOpen(true);
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-sm transition-all inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Buka Panel Admin (Tambah Produk)
                  </button>
                  <button
                    onClick={handleCopySampleCatalog}
                    className="bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold px-4 py-2.5 rounded-xl border border-stone-300 transition-all inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4 text-amber-600" /> Salin 30 Katalog Contoh
                  </button>
                </div>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-3xl p-12 text-center my-6">
                <div className="w-16 h-16 rounded-2xl bg-stone-100 flex items-center justify-center text-stone-400 mx-auto mb-3">
                  <Search className="w-8 h-8" />
                </div>
                <h4 className="font-bold text-stone-800 text-base mb-1">Produk Tidak Ditemukan</h4>
                <p className="text-xs text-stone-500 max-w-sm mx-auto mb-4">
                  Coba kata kunci pencarian lain atau pilih kategori sembako, minuman, dan snack lainnya.
                </p>
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                    setActiveTagFilter(null);
                  }}
                  className="bg-blue-600 text-white text-xs font-bold px-5 py-2.5 rounded-xl"
                >
                  Lihat Semua Produk
                </button>
              </div>
            ) : selectedCategory === 'all' && !searchQuery.trim() && !activeTagFilter && catalogViewMode === 'grouped' ? (
              <CategoryProductSections
                products={filteredProducts}
                categories={storefrontCategories}
                cartItems={cartItems}
                onAddToCart={(p, q = 1, n, opt) => handleAddToCart(p, q, n, opt)}
                onUpdateQuantity={handleUpdateQuantity}
                onOpenDetail={(p) => setSelectedProductDetail(p)}
                onSelectCategory={(slug) => {
                  setSelectedCategory(slug);
                  setTimeout(() => {
                    const el = document.getElementById('product-catalog-section');
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 60);
                }}
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3 sm:gap-4 lg:gap-5">
                {filteredProducts.map((product) => {
                  const inCart = cartItems.find((item) => item.product.id === product.id);
                  const qty = inCart ? inCart.quantity : 0;

                  return (
                    <ProductCard
                      key={product.id}
                      product={product}
                      quantityInCart={qty}
                      onAddToCart={(p, q = 1, n, opt) => handleAddToCart(p, q, n, opt)}
                      onUpdateQuantity={handleUpdateQuantity}
                      onOpenDetail={(p) => setSelectedProductDetail(p)}
                    />
                  );
                })}
              </div>
            )}
            </div>
          </div>

          {/* Trusted Brands Strip & Customer Testimonials + Newsletter */}
          <TrustedBrandsStrip
            brands={brands}
            onSelectBrand={(brandName) => {
              setSearchQuery(brandName);
              setSelectedCategory('all');
              setActiveTagFilter(null);
              setTimeout(() => {
                const el = document.getElementById('product-catalog-section');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 60);
            }}
          />

          <CustomerReviewsAndNewsletter
            storeName={brandConfig.footerBrandName || `${brandConfig.brandNamePart1 || 'lapakoke'}${brandConfig.brandNamePart2 || '.com'}`}
          />

          {/* Real-Time Visitor Counter & Origin Stats Widget (Di Bawah Halaman Indeks, Ukuran 1/4) */}
          <VisitorCounterWidget 
            visitorId={visitorId} 
            staffUsers={staffUsers}
            onOpenLiveTrafficModal={() => setIsLiveTrafficModalOpen(true)}
          />

          {/* Floating Cart Button on Mobile */}
          {cartItems.length > 0 && (
            <div className="fixed bottom-4 left-4 right-4 z-20 sm:hidden">
              <button
                onClick={() => setIsCartOpen(true)}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white p-3.5 rounded-2xl shadow-xl flex items-center justify-between font-bold text-xs active:scale-98 transition-all"
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-white text-blue-700 flex items-center justify-center text-xs font-black">
                    {cartItems.reduce((a, b) => a + b.quantity, 0)}
                  </div>
                  <span>Keranjang Belanja</span>
                </div>
                <div className="font-black text-sm">
                  {formatRupiah(
                    cartItems.reduce((a, b) => a + (b.unitPrice || b.product.price) * b.quantity, 0)
                  )}
                </div>
              </button>
            </div>
          )}
        </main>
      )}

      {/* Footer (Soft Ice-Blue Marketplace Footer) */}
      <footer className="w-full min-w-full border-t border-blue-200/80 bg-[#EAF2FD] py-10 px-3 sm:px-6 lg:px-8 text-slate-600 mt-8">
        <div className="max-w-[1400px] mx-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-6 text-xs">
          {/* Brand Info Col */}
          <div>
            <div className="flex items-center gap-2 mb-2 font-black text-blue-900 text-base">
              {(brandConfig.brandLogoImageUrl || '/logo.png') ? (
                <img
                  src={brandConfig.brandLogoImageUrl || '/logo.png'}
                  alt={brandConfig.footerBrandName || (brandConfig.brandNamePart1 + ' ' + brandConfig.brandNamePart2)}
                  className="w-7 h-7 rounded-lg object-cover border border-stone-200 shadow-2xs"
                />
              ) : (
                <div className={`w-7 h-7 rounded-lg bg-gradient-to-tr ${brandConfig.brandLogoBgGradient || 'from-blue-700 via-blue-600 to-amber-500'} text-white flex items-center justify-center text-xs font-black shadow-2xs`}>
                  {brandConfig.brandLogoText || 'KM'}
                </div>
              )}
              <div className="flex items-center gap-1 font-black text-base">
                {brandConfig.footerBrandName ? (
                  <span className="text-blue-900">{brandConfig.footerBrandName}</span>
                ) : (
                  <>
                    <span className="text-blue-900">{brandConfig.brandNamePart1}</span>
                    <span className="text-amber-500">{brandConfig.brandNamePart2}</span>
                  </>
                )}
                {brandConfig.showBrandBadge && brandConfig.brandBadgeText && (
                  <span className={`text-[9px] font-bold uppercase tracking-wider ${brandConfig.brandBadgeColor || 'bg-red-600'} text-white px-1 py-0.5 rounded ml-1`}>
                    {brandConfig.brandBadgeText}
                  </span>
                )}
              </div>
            </div>
            <p className="text-stone-500 leading-relaxed">
              {brandConfig.footerDescription || 'Platform belanja minimarket online modern seperti Klik Indomaret & Alfagift dengan integrasi MySQL database server, pengiriman instan 30 menit, dan promo JSM hemat.'}
            </p>
          </div>

          {/* Dynamic Footer Sections */}
          {(brandConfig.sections || [])
            .filter((section) => section.isVisible)
            .map((section) => {
              const iconMap: Record<string, React.ReactNode> = {
                truck: <Truck className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />,
                'shield-check': <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />,
                sparkles: <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />,
                clock: <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />,
                'credit-card': <CreditCard className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />,
                store: <StoreIcon className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />,
                headphones: <Headphones className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />,
                'badge-percent': <BadgePercent className="w-3.5 h-3.5 text-orange-600 shrink-0 mt-0.5" />,
                'map-pin': <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />,
                'check-circle': <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />,
                heart: <Heart className="w-3.5 h-3.5 text-pink-600 shrink-0 mt-0.5" />,
                star: <Star className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
              };

              return (
                <div key={section.id}>
                  <h4 className="font-bold text-stone-900 mb-2">{section.title}</h4>
                  
                  {/* 1. Features list (Keunggulan Layanan / Poin Berikon) */}
                  {section.type === 'features_list' && section.items && (
                    <ul className="space-y-2 text-stone-500">
                      {section.items.map((item) => (
                        <li key={item.id} className="flex items-start gap-1.5">
                          {iconMap[item.icon] || <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />}
                          <div className="min-w-0">
                            <span className="font-medium text-stone-700 leading-snug block">{item.text}</span>
                            {item.subtext && (
                              <p className="text-[11px] text-stone-400 leading-tight mt-0.5">
                                {item.subtext}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* 2. Payment Methods */}
                  {section.type === 'payment_methods' && (
                    <div>
                      {section.content && (
                        <p className="text-stone-500 leading-relaxed mb-2">{section.content}</p>
                      )}
                      {section.paymentTags && section.paymentTags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {section.paymentTags.map((tag, tIdx) => (
                            <span
                              key={tIdx}
                              className="bg-stone-100 text-stone-700 text-[10px] font-medium px-2 py-0.5 rounded border border-stone-200 shadow-2xs"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 3. Contact Hours & Hotline CS */}
                  {section.type === 'contact_hours' && (
                    <div>
                      {section.content && (
                        <p className="text-stone-500 leading-relaxed mb-1.5">{section.content}</p>
                      )}
                      {section.subContent && (
                        <p className="text-stone-400 text-[11px] leading-relaxed">{section.subContent}</p>
                      )}
                    </div>
                  )}

                  {/* 4. Text Block */}
                  {section.type === 'text_block' && (
                    <div>
                      {section.content && (
                        <p className="text-stone-500 leading-relaxed mb-1.5">{section.content}</p>
                      )}
                      {section.subContent && (
                        <p className="text-stone-400 text-[11px] leading-relaxed">{section.subContent}</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>

        {/* Footer Bottom Bar */}
        <div className="max-w-[1400px] mx-auto mt-8 pt-4 border-t border-blue-200/70 flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-500">
          <div>{brandConfig.copyrightText || '© 2026 lapakoke.com. All rights reserved.'}</div>
          <div className="flex items-center gap-4 mt-2 sm:mt-0 flex-wrap justify-center sm:justify-end">
            <button
              onClick={() => {
                setAdminPanelInitialTab('products');
                setIsAdminPanelOpen(true);
              }}
              className="text-stone-500 hover:text-stone-800 font-bold transition-colors cursor-pointer flex items-center gap-1 hover:underline"
              title="Portal Khusus Pengelola & Kasir Toko (Login Admin)"
            >
              <span>🔒 Portal Admin & Kasir</span>
            </button>
            <button
              onClick={() => {
                setAdminPanelInitialTab('store_doku_settings');
                setIsAdminPanelOpen(true);
              }}
              className="text-red-600 hover:text-red-800 font-bold transition-colors cursor-pointer flex items-center gap-1 hover:underline"
              title="Konfigurasi Nama Toko Bebas & Client ID / Secret Key DOKU"
            >
              <span>💳 Nama Toko & DOKU</span>
            </button>
            <button
              onClick={() => {
                setAdminPanelInitialTab('brand_info');
                setIsAdminPanelOpen(true);
              }}
              className="text-blue-600 hover:text-blue-800 font-bold transition-colors cursor-pointer flex items-center gap-1 hover:underline"
            >
              <span>⚙️ Kelola Info Brand</span>
            </button>
            {brandConfig.bottomLinks && brandConfig.bottomLinks.length > 0 ? (
              brandConfig.bottomLinks.map((item) => (
                <a key={item.id} href={item.url || '#'} className="hover:text-stone-600 transition-colors">
                  {item.label}
                </a>
              ))
            ) : (
              <>
                <span>Syarat & Ketentuan</span>
                <span>Kebijakan Privasi</span>
                <span>Pusat Bantuan 24/7</span>
              </>
            )}
          </div>
        </div>
      </footer>

      {/* ALL MODAL OVERLAYS */}
      {/* 1. Product Detail Modal */}
      <ProductDetailModal
        product={selectedProductDetail}
        onClose={() => setSelectedProductDetail(null)}
        quantityInCart={
          selectedProductDetail
            ? cartItems.find((i) => i.product.id === selectedProductDetail.id)?.quantity || 0
            : 0
        }
        onAddToCart={handleAddToCart}
      />

      {/* 2. Cart Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        cartItems={cartItems}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveFromCart}
        onClearCart={handleClearCart}
        member={member}
        appliedVoucher={appliedVoucher}
        onApplyVoucher={setAppliedVoucher}
        availableVouchers={vouchers}
        usePoints={usePoints}
        onToggleUsePoints={setUsePoints}
        onProceedToCheckout={() => {
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
        }}
        store={currentStore}
        deliveryType={deliveryType}
      />

      {/* 3. Checkout Modal */}
      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        cartItems={cartItems}
        store={currentStore}
        addresses={addresses}
        currentAddress={currentAddress}
        onSelectAddress={setCurrentAddress}
        deliveryType={deliveryType}
        onSelectDeliveryType={setDeliveryType}
        appliedVoucher={appliedVoucher}
        usePoints={usePoints}
        member={member}
        customers={customers}
        onSyncMemberProfile={(updatedMember) => handleSyncMemberProfile(updatedMember, { updateActiveSession: true })}
        onOrderCreated={handleOrderCreated}
        couriers={couriers}
        expeditionServices={expeditionServices}
        visitorId={visitorId}
        onOpenCustomerAuth={handleOpenCustomerAuth}
      />

      {/* 4. Live Order Tracker Modal */}
      <OrderTrackerModal
        order={trackedOrder}
        onClose={() => setTrackedOrder(null)}
        onUpdateOrderStatus={handleUpdateOrderStatus}
        receiptConfigs={receiptConfigs}
        onOpenReceiptManager={() => {
          setAdminPanelInitialTab('receipts');
          setIsAdminPanelOpen(true);
        }}
        onOpenCourierManager={() => {
          setAdminPanelInitialTab('couriers');
          setIsAdminPanelOpen(true);
        }}
        couriers={couriers}
      />

      {/* 5. Member Card Modal */}
      <MemberCardModal
        isOpen={isMemberModalOpen}
        onClose={() => {
          setIsMemberModalOpen(false);
          setMemberModalInitialTab('card');
        }}
        member={member}
        vouchers={vouchers}
        onClaimVoucher={handleClaimVoucher}
        onOpenAuth={handleOpenCustomerAuth}
        onLogout={handleCustomerLogout}
        onUpdateMember={(updated, passwordChange) =>
          handleSyncMemberProfile(updated, { updateActiveSession: true }, passwordChange)
        }
        initialTab={memberModalInitialTab}
        orders={myOrders}
        isLoadingOrders={isLoadingCustomerOrders}
        onRefreshOrders={() => refreshCustomerOrders()}
        onTrackOrder={(order) => setTrackedOrder(order)}
        onReorder={handleReorder}
        onOpenOrderHistory={() => {
          setIsMemberModalOpen(false);
          setIsViewingOrderHistory(true);
        }}
      />

      {/* 5b. Customer Sign In & Sign Up Modal */}
      <CustomerAuthModal
        isOpen={isCustomerAuthOpen}
        onClose={() => setIsCustomerAuthOpen(false)}
        onSuccess={handleCustomerAuthSuccess}
        initialMode={customerAuthInitialMode}
        storeName={currentStore.name}
        currentSlug={currentSlug}
        promoConfig={customerPromoConfig}
        onOpenPromoEditor={handleOpenPromoEditorWithAuth}
      />

      {/* 5c. Customer Sign In / Sign Up Promo & Loyalty Bonus Editor Modal */}
      <CustomerAuthPromoEditorModal
        isOpen={isCustomerPromoEditorOpen}
        onClose={() => setIsCustomerPromoEditorOpen(false)}
        currentSlug={currentSlug}
        storeName={currentStore.name}
        adminUser={currentAdminUser}
        onAdminLogout={handleAdminLogoutFromPromo}
        onSaved={(newCfg) => setCustomerPromoConfig(newCfg)}
        onOpenCustomerAuthModal={() => {
          setIsCustomerPromoEditorOpen(false);
          handleOpenCustomerAuth('signup');
        }}
      />

      {/* 5d. Admin Login Gate Modal (Khusus Hak Akses Editor Iklan & Bonus Loyalitas) */}
      <AdminAuthPromptModal
        isOpen={isAdminAuthPromptOpen}
        onClose={() => setIsAdminAuthPromptOpen(false)}
        onSuccess={(authenticatedUser) => {
          setCurrentAdminUser(authenticatedUser);
          setIsAdminAuthPromptOpen(false);
          setIsCustomerPromoEditorOpen(true);
        }}
        storeName={currentStore.name}
        currentSlug={currentSlug}
        staffUsers={staffUsers}
      />

      {/* 6. Store Selector Modal */}
      <StoreSelectorModal
        isOpen={isStoreSelectorOpen}
        onClose={() => setIsStoreSelectorOpen(false)}
        stores={stores}
        currentStore={currentStore}
        onSelectStore={setCurrentStore}
      />

      {/* 8. Admin & POS Store Management Panel Modal */}
      <ErrorBoundary fallbackTitle="Kendala Memuat Panel Admin & Kasir">
        <AdminPanelModal
          isOpen={isAdminPanelOpen}
          onClose={() => setIsAdminPanelOpen(false)}
          products={products}
          onUpdateProducts={handleUpdateProducts}
          onAddProduct={handleAddProduct}
          onEditProduct={handleEditProduct}
          onDeleteProduct={handleDeleteProduct}
          orders={orders}
          onUpdateOrderStatus={handleUpdateOrderStatus}
          onUpdateOrder={handleUpdateOrder}
          onAddOrder={handleAddOrder}
          stores={stores}
          currentStore={currentStore}
          onSelectStore={setCurrentStore}
          onUpdateStores={handleUpdateStores}
          onDeleteStore={handleDeleteStore}
          vouchers={vouchers}
          onUpdateVouchers={handleUpdateVouchers}
          isDatabaseConnected={isDatabaseConnected}
          receiptConfigs={receiptConfigs}
          onUpdateReceiptConfigs={handleUpdateReceiptConfigs}
          storePromos={storePromos}
          onUpdateStorePromos={handleUpdateStorePromos}
          couriers={couriers}
          onUpdateCouriers={handleUpdateCouriers}
          expeditionServices={expeditionServices}
          onUpdateExpeditionServices={handleUpdateExpeditionServices}
          brandConfig={brandConfig}
          onUpdateBrandConfig={handleUpdateBrandConfig}
          staffUsers={staffUsers}
          onUpdateStaffUsers={handleUpdateStaffUsers}
          customers={customers}
          onUpdateCustomers={handleUpdateCustomers}
          categories={categories}
          onUpdateCategories={handleUpdateCategories}
          brands={brands}
          onUpdateBrands={handleUpdateBrands}
          initialTab={adminPanelInitialTab}
          onOpenChat={() => setIsChatOpen(true)}
          onOpenPromoEditor={handleOpenPromoEditorWithAuth}
        />
      </ErrorBoundary>

      {/* 9. Live Traffic Analytics Modal (Wajib Login) */}
      <ErrorBoundary fallbackTitle="Kendala Memuat Modul Live Traffic">
        <LiveTrafficModal
          isOpen={isLiveTrafficModalOpen}
          onClose={() => setIsLiveTrafficModalOpen(false)}
          staffUsers={staffUsers}
        />
      </ErrorBoundary>

      {/* 10. Modul Editor Splash Screen LapakOke */}
      <SplashScreenEditorModal
        isOpen={isSplashScreenEditorOpen}
        onClose={() => setIsSplashScreenEditorOpen(false)}
        activeTenantSlug={currentSlug}
        currentStoreName={currentStore.name}
        storeLogoUrl={brandConfig.brandLogoImageUrl}
      />

      {/* 11. Web Push PWA Notification Prompt Banner */}
      <PushNotificationPrompt />

      {/* 12. Real-time Customer & Store Admin Chat Window (Firestore) */}
      <Chat
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
        currentStore={currentStore}
        currentSlug={currentSlug}
        member={member}
        visitorId={visitorId}
        onUnreadChange={setUnreadChatCount}
        onOpenCustomerAuth={handleOpenCustomerAuth}
      />

      {/* 13. Floating Toko Online Live Streaming Jualan (TikTok & Shopee Live Style) */}
      <FloatingHostBroadcastBar />
      <LiveStreamPlayer
        currentStore={currentStore}
        activeTenantSlug={currentSlug}
        storeLogoUrl={brandConfig.brandLogoImageUrl}
        products={products}
        member={member}
        visitorId={visitorId}
        onAddToCart={handleAddToCart}
        onOpenProductDetail={(p) => setSelectedProductDetail(p)}
        onOpenCart={() => setIsCartOpen(true)}
      />

      {/* Floating Action Button (FAB) on Main Layout - Toggles Chat Window & Dynamic Icon State */}
      <div 
        className={`fixed z-40 transition-all duration-300 ${
          cartItems.length > 0 && !isCartOpen && !isCheckoutOpen
            ? 'bottom-20 right-4 sm:bottom-24 sm:right-6'
            : 'bottom-5 right-4 sm:bottom-6 sm:right-6'
        }`}
      >
        <button
          id="btn-floating-chat"
          type="button"
          onClick={() => setIsChatOpen((prev) => !prev)}
          className={`group flex items-center gap-2.5 px-4 py-3.5 rounded-full shadow-2xl transition-all duration-300 active:scale-95 border cursor-pointer select-none ${
            isChatOpen
              ? 'bg-stone-900 hover:bg-stone-800 text-white border-white/20 ring-4 ring-blue-500/20 shadow-stone-900/50'
              : 'bg-gradient-to-r from-blue-600 via-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white border-blue-400/30 shadow-blue-600/40 hover:shadow-blue-600/60 hover:scale-105'
          }`}
          aria-label={isChatOpen ? 'Tutup Chat Toko' : 'Buka Chat dengan Admin Toko'}
          title={isChatOpen ? 'Tutup Chat Toko' : 'Buka Chat dengan Admin Toko'}
        >
          <div className="relative flex items-center justify-center">
            {isChatOpen ? (
              <X className="w-5 h-5 text-white animate-in spin-in-90 duration-200" />
            ) : (
              <>
                <MessageSquare className="w-5 h-5 text-white animate-in zoom-in-50 duration-200" />
                {unreadChatCount > 0 && (
                  <span className="absolute -top-2 -right-2.5 bg-red-500 text-white font-black text-[10px] min-w-4 h-4 px-1 rounded-full flex items-center justify-center border-2 border-white animate-bounce shadow-xs">
                    {unreadChatCount}
                  </span>
                )}
              </>
            )}
          </div>
          
          <span className="text-xs font-bold tracking-tight pr-0.5">
            {isChatOpen ? 'Tutup Chat' : 'Chat Toko'}
          </span>
          
          {!isChatOpen && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse hidden sm:inline-block shadow-xs" title="Admin Online" />
          )}
        </button>
      </div>

      {/* 9. Floating Bottom Cart Bar (Akses Cepat Keranjang Belanja) */}
      {cartItems.length > 0 && !isCartOpen && !isCheckoutOpen && (
        <div className="fixed bottom-4 left-3 right-3 sm:left-auto sm:right-6 sm:w-auto sm:max-w-md z-40 animate-in slide-in-from-bottom-5 duration-200">
          <div
            onClick={() => setIsCartOpen(true)}
            className="bg-stone-950/95 hover:bg-stone-900 text-white px-4 py-3 rounded-2xl shadow-2xl backdrop-blur-md flex items-center justify-between gap-3 sm:gap-6 cursor-pointer border border-white/10 transition-all hover:scale-[1.02] active:scale-95"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white relative shadow-sm shrink-0">
                <ShoppingBag className="w-5 h-5" />
                <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-white font-black text-[10px] min-w-4 h-4 px-1 rounded-full flex items-center justify-center border border-stone-950">
                  {totalCartCount}
                </span>
              </div>
              <div>
                <p className="text-[11px] text-stone-300 font-medium">Total ({totalCartCount} item)</p>
                <p className="text-sm font-extrabold text-amber-400">{formatRupiah(totalCartPrice)}</p>
              </div>
            </div>
            <button className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-xs shrink-0">
              <span>Buka Keranjang</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
