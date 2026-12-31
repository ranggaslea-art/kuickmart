import React, { useState, useEffect, useRef } from 'react';
import {
  ShoppingBag,
  MapPin,
  Search,
  QrCode,
  ChevronDown,
  Store as StoreIcon,
  Bike,
  Receipt,
  X,
  Maximize,
  Minimize,
  MessageSquare,
  LogIn,
  Truck,
  Radio,
  LayoutGrid,
  ArrowRight,
} from 'lucide-react';
import { PromoNavigationTarget } from './HeroBanner';
import {
  Store,
  MemberProfile,
  CartItem,
  Product,
  Category,
  StorePromoInfo,
  BrandHeaderFooterConfig,
  CustomerAuthPromoConfig,
} from '../types';
import { formatRupiah } from '../utils/formatters';
import { formatImageUrl, getProductFallbackImage } from '../utils/imageHelper';
import { isSubdomainModuleEnabled, SUBDOMAIN_MODULE_POLICY_EVENT } from '../utils/subdomainModuleControl';
import {
  getStoreSlugFromUrl,
  isDefaultStore,
  isRootDomain,
  normalizeTenantSlug,
  BUILTIN_REGISTERED_SUBDOMAINS,
} from '../utils/tenantHelper';

interface HeaderProps {
  currentStore: Store;
  deliveryType: 'delivery' | 'pickup' | 'expedition';
  onToggleDeliveryType: (type: 'delivery' | 'pickup' | 'expedition') => void;
  onOpenStoreSelector: () => void;
  member: MemberProfile;
  onOpenMemberModal: () => void;
  onOpenCustomerAuth?: (mode?: 'signin' | 'signup') => void;
  cartItems: CartItem[];
  onOpenCart: () => void;
  onOpenAdminPanel: () => void;
  onOpenSubdomains?: () => void;
  onOpenPosCashier?: () => void;
  onOpenLiveTrafficModal?: () => void;
  onOpenDatabaseManager?: () => void;
  isDatabaseConnected?: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenOrderHistory: () => void;
  activeOrdersCount: number;
  allProducts: Product[];
  onSelectProduct: (p: Product) => void;
  storePromos?: StorePromoInfo[];
  brandConfig?: BrandHeaderFooterConfig;
  isSyncing?: boolean;
  onRefreshData?: () => void;
  onGoHome?: () => void;
  onNavigatePromo?: (target: PromoNavigationTarget) => void;
  onOpenSplashScreenEditor?: () => void;
  onOpenPromoEditor?: () => void;
  promoConfig?: CustomerAuthPromoConfig;
  onOpenChat?: () => void;
  unreadChatCount?: number;
  isChatOpen?: boolean;
  onOpenLiveStream?: () => void;
  isLiveActive?: boolean;
  categories?: Category[];
  selectedCategory?: string;
  onSelectCategory?: (slug: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentStore,
  deliveryType,
  onToggleDeliveryType,
  onOpenStoreSelector,
  member,
  onOpenMemberModal,
  onOpenCustomerAuth,
  cartItems,
  onOpenCart,
  searchQuery,
  onSearchChange,
  onOpenOrderHistory,
  activeOrdersCount,
  allProducts,
  onSelectProduct,
  storePromos,
  brandConfig,
  onGoHome,
  onNavigatePromo,
  promoConfig,
  onOpenChat,
  unreadChatCount = 0,
  isChatOpen = false,
  onOpenLiveStream,
  isLiveActive = false,
  categories = [],
  selectedCategory = 'all',
  onSelectCategory,
}) => {
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isCatMenuOpen, setIsCatMenuOpen] = useState(false);
  const catMenuRef = useRef<HTMLDivElement | null>(null);

  const effectiveStoreSlug = React.useMemo(() => {
    const fromUrl = normalizeTenantSlug(getStoreSlugFromUrl());
    if (fromUrl !== 'default') return fromUrl;
    if (currentStore) {
      const match = BUILTIN_REGISTERED_SUBDOMAINS.find(
        (s) =>
          s.storeName.toLowerCase().trim() === currentStore.name.toLowerCase().trim() ||
          s.storeSlug.toLowerCase().trim() === currentStore.name.toLowerCase().trim() ||
          s.storeId.toLowerCase().trim() === currentStore.id?.toLowerCase().trim()
      );
      if (match && match.storeSlug !== 'default') return normalizeTenantSlug(match.storeSlug);
      if (currentStore.id && !currentStore.id.startsWith('str_')) {
        const fromId = normalizeTenantSlug(currentStore.id);
        if (fromId !== 'default') return fromId;
      }
    }
    return 'default';
  }, [currentStore]);

  const isMainStore = isDefaultStore(effectiveStoreSlug) && isRootDomain(undefined, effectiveStoreSlug);
  const [, setPolicyVersion] = useState(0);

  useEffect(() => {
    const handlePolicyChange = () => setPolicyVersion((v) => v + 1);
    window.addEventListener(SUBDOMAIN_MODULE_POLICY_EVENT, handlePolicyChange);
    window.addEventListener('storage', handlePolicyChange);
    return () => {
      window.removeEventListener(SUBDOMAIN_MODULE_POLICY_EVENT, handlePolicyChange);
      window.removeEventListener('storage', handlePolicyChange);
    };
  }, []);

  // Kept for policy parity
  void isSubdomainModuleEnabled('pos_cashier', effectiveStoreSlug);
  void isMainStore;

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  useEffect(() => {
    if (!isCatMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (catMenuRef.current && !catMenuRef.current.contains(e.target as Node)) {
        setIsCatMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isCatMenuOpen]);

  const toggleFullscreen = () => {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    } catch {}
  };

  const totalCartCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const totalCartPrice = cartItems.reduce((acc, item) => acc + item.product.price * item.quantity, 0);

  const activeAnnouncement = storePromos?.find((p) => p.type === 'announcement_bar' && p.isActive);

  // Resolved brand identity
  const logoText = brandConfig?.brandLogoText || 'LO';
  const logoImageUrl = brandConfig?.brandLogoImageUrl || '/logo.png';
  const logoGradient = brandConfig?.brandLogoBgGradient || 'from-[#2563EB] to-[#1D4ED8]';
  const namePart1 = brandConfig?.brandNamePart1 || 'lapakoke';
  const namePart2 = brandConfig?.brandNamePart2 || '.com';
  const badgeText = brandConfig?.brandBadgeText || '';
  const badgeColor = brandConfig?.brandBadgeColor || 'bg-[#1D4ED8]';
  const showBadge = brandConfig ? brandConfig.showBrandBadge : false;
  const tagline = brandConfig?.tagline || 'Belanja Hemat, Cepat & Terpercaya';
  const showTagline = brandConfig ? brandConfig.showTagline : true;

  const navCategories = categories.filter((c) => c && c.slug && c.slug !== 'all').slice(0, 5);
  const dropdownCategories = categories.filter((c) => c && c.slug);

  const searchResults = searchQuery.trim()
    ? allProducts
        .filter(
          (p) =>
            p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            p.brand.toLowerCase().includes(searchQuery.toLowerCase()) ||
            p.barcode.includes(searchQuery)
        )
        .slice(0, 6)
    : [];

  const handleCatSelect = (slug: string) => {
    setIsCatMenuOpen(false);
    if (onSelectCategory) {
      onSelectCategory(slug);
    }
  };

  return (
    <header className="sticky top-0 z-30 w-full bg-white/95 backdrop-blur-md border-b border-blue-100/90 shadow-xs">
      {/* Slim Top Promo Announcement Strip */}
      <div
        onClick={() => {
          if (onNavigatePromo) {
            onNavigatePromo({
              targetCategory: activeAnnouncement?.targetCategory || 'jsm-promo',
              targetAction: activeAnnouncement?.targetAction || 'category',
              targetTag: activeAnnouncement?.targetTag,
              title: activeAnnouncement?.title,
              ctaText: activeAnnouncement?.ctaText || 'Lihat Promo',
            });
          }
        }}
        className={`w-full bg-[#EEF4FC] border-b border-blue-100/80 text-slate-700 text-[11px] py-1.5 px-3 sm:px-6 lg:px-8 font-medium transition-colors ${
          onNavigatePromo ? 'cursor-pointer hover:bg-[#E4EEFB]' : ''
        }`}
        title="Klik untuk langsung melihat promo ini di katalog"
      >
        <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-4">
          <div className="hidden lg:flex items-center gap-1.5 text-slate-600 whitespace-nowrap shrink-0">
            <Truck className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>Gratis ongkir untuk belanja minimum Rp 30.000</span>
          </div>

          <div className="flex items-center justify-center gap-2 overflow-hidden min-w-0 flex-1 lg:flex-initial">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1D4ED8] text-white whitespace-nowrap shrink-0">
              {activeAnnouncement?.badgeText || 'PROMO SPESIAL'}
            </span>
            <span className="truncate font-semibold text-slate-800">
              {activeAnnouncement?.title || 'Promo Hemat Mingguan: Diskon Sembako, Minuman & Susu s.d 35%'}
              {activeAnnouncement?.discountValue ? ` • ${activeAnnouncement.discountValue}` : ''}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-3 whitespace-nowrap shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenOrderHistory();
              }}
              className="hover:text-[#1D4ED8] transition-colors cursor-pointer"
            >
              Lacak Pesanan
            </button>
            <span className="text-blue-200">|</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenMemberModal();
              }}
              className="hover:text-[#1D4ED8] flex items-center gap-1 font-semibold text-[#1D4ED8] transition-colors cursor-pointer"
            >
              <QrCode className="w-3 h-3" />
              <span className="tabular-nums">{member.points.toLocaleString('id-ID')} Poin</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Header Bar */}
      <div className="w-full px-3 sm:px-6 lg:px-8 py-3">
        <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-3 sm:gap-5">
          {/* Logo Brand */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              onClick={onGoHome}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  onGoHome?.();
                }
              }}
              title="Klik untuk kembali ke Beranda"
              className="flex items-center gap-2.5 cursor-pointer select-none group hover:opacity-95 active:scale-98 transition-all"
            >
              {logoImageUrl ? (
                <img
                  src={logoImageUrl}
                  alt={namePart1 + ' ' + namePart2}
                  className="w-10 h-10 rounded-xl object-cover border border-blue-100 shadow-xs"
                />
              ) : (
                <div
                  className={`w-10 h-10 rounded-xl bg-gradient-to-tr ${logoGradient} flex items-center justify-center text-white shadow-xs font-extrabold text-base tracking-wide`}
                >
                  {logoText}
                </div>
              )}
              <div className="leading-tight min-w-0">
                <div className="flex items-center gap-0.5">
                  <span className="font-extrabold text-sm sm:text-lg text-[#0F172A] tracking-tight truncate max-w-[90px] sm:max-w-none">
                    {namePart1}
                  </span>
                  <span className="font-extrabold text-sm sm:text-lg text-[#1D4ED8] tracking-tight truncate max-w-[85px] sm:max-w-none">
                    {namePart2}
                  </span>
                  {showBadge && badgeText && (
                    <span
                      className={`text-[9px] font-bold uppercase tracking-wider ${badgeColor} text-white px-1.5 py-0.5 rounded ml-1 shrink-0`}
                    >
                      {badgeText}
                    </span>
                  )}
                </div>
                {showTagline && tagline && (
                  <p className="text-[10px] font-medium text-slate-500 hidden xl:block truncate max-w-[200px]">
                    {tagline}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Rounded Pill Search Bar with Royal Blue Circular Button */}
          <div className="flex-1 relative min-w-0 max-w-2xl">
            <div className="relative flex items-center">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onFocus={() => setIsSearchFocused(true)}
                placeholder="Cari minyak goreng, beras, susu, snack, kebutuhan harian..."
                className="w-full pl-4 sm:pl-5 pr-20 py-2.5 bg-[#F4F8FD] hover:bg-[#EDF4FC] focus:bg-white border border-blue-100 focus:border-[#2563EB] rounded-full text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:ring-4 focus:ring-blue-100 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute right-12 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('product-catalog-section');
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  setIsSearchFocused(false);
                }}
                aria-label="Cari produk"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#1D4ED8] hover:bg-[#1E40AF] text-white flex items-center justify-center shadow-xs transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Autocomplete dropdown */}
            {isSearchFocused && searchResults.length > 0 && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsSearchFocused(false)} />
                <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl shadow-xl border border-blue-100 z-50 overflow-hidden py-1">
                  <div className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100 flex items-center justify-between">
                    <span>Hasil Pencarian Cepat</span>
                    <span className="text-[10px] text-[#1D4ED8] font-bold">{searchResults.length} barang</span>
                  </div>
                  {searchResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onSelectProduct(p);
                        setIsSearchFocused(false);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#F4F8FD] flex items-center justify-between gap-3 border-b border-slate-50 last:border-0 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 overflow-hidden">
                        <img
                          src={formatImageUrl(p.image)}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = getProductFallbackImage(p.name, p.category);
                          }}
                          className="w-10 h-10 object-cover rounded-lg bg-slate-100 shrink-0"
                        />
                        <div className="truncate">
                          <p className="text-xs font-semibold text-slate-800 truncate">{p.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {p.unit} • <span className="text-[#1D4ED8] font-bold tabular-nums">{formatRupiah(p.price)}</span>
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] bg-blue-50 text-[#1D4ED8] px-2 py-0.5 rounded-full font-semibold shrink-0">
                        {p.brand}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 md:gap-2 shrink-0">
            {/* Fullscreen Toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Keluar Mode Layar Penuh' : 'Mode Layar Penuh'}
              className="hidden md:flex p-2 rounded-full border border-blue-100 hover:bg-[#F4F8FD] text-slate-600 items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {isFullscreen ? (
                <Minimize className="w-4 h-4 text-[#1D4ED8]" />
              ) : (
                <Maximize className="w-4 h-4 text-slate-600" />
              )}
            </button>

            {/* Account / Member */}
            {member.isRegistered ? (
              <button
                type="button"
                onClick={onOpenMemberModal}
                title={`Member ${member.tier} - ${member.points.toLocaleString('id-ID')} Poin (${member.name})`}
                className="p-1.5 sm:px-3 sm:py-2 rounded-full bg-[#F4F8FD] border border-blue-100 hover:border-blue-300 text-slate-800 flex items-center gap-2 transition-all shrink-0 cursor-pointer"
              >
                <div className="w-6 h-6 rounded-full bg-[#1D4ED8] text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                  {member.name ? member.name.slice(0, 1).toUpperCase() : 'M'}
                </div>
                <div className="text-left hidden 2xl:block leading-tight">
                  <div className="text-[10px] font-semibold text-[#1D4ED8]">Member {member.tier}</div>
                  <div className="text-xs font-bold text-slate-900 truncate max-w-[96px]">{member.name}</div>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => (onOpenCustomerAuth ? onOpenCustomerAuth('signin') : onOpenMemberModal())}
                title={`Masuk atau Daftar Akun Member${promoConfig?.bonusPoints ? ` (Bonus ${promoConfig.bonusPoints.toLocaleString('id-ID')} Poin)` : ''}`}
                className="p-2 sm:px-3.5 sm:py-2 rounded-full bg-[#F4F8FD] hover:bg-blue-50 border border-blue-100 text-slate-800 font-bold text-xs flex items-center gap-1.5 transition-all shrink-0 cursor-pointer whitespace-nowrap"
              >
                <LogIn className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                <span className="hidden sm:inline">Akun Saya</span>
              </button>
            )}

            {/* Orders */}
            <button
              type="button"
              onClick={onOpenOrderHistory}
              title="Daftar Pesanan & Riwayat Belanja"
              className="p-2 sm:px-3 sm:py-2 rounded-full border border-blue-100 bg-white hover:bg-[#F4F8FD] text-slate-700 flex items-center gap-1.5 relative transition-all shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Receipt className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              <span className="text-xs font-semibold hidden xl:inline">Pesanan</span>
              {activeOrdersCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-rose-500 text-white font-bold text-[10px] min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center shadow-xs tabular-nums">
                  {activeOrdersCount}
                </span>
              )}
            </button>

            {/* Live Stream */}
            {onOpenLiveStream && (
              <button
                type="button"
                onClick={onOpenLiveStream}
                title={
                  isLiveActive
                    ? 'Tonton Siaran Langsung Toko'
                    : 'Login terlebih dahulu untuk membuka dan menyalakan siaran live streaming'
                }
                className={`p-2 sm:px-3 sm:py-2 rounded-full border font-bold text-xs flex items-center gap-1.5 relative transition-all shrink-0 cursor-pointer whitespace-nowrap ${
                  isLiveActive
                    ? 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-500'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <Radio className={`w-4 h-4 shrink-0 ${isLiveActive ? 'text-rose-600 animate-pulse' : 'text-slate-400'}`} />
                  {isLiveActive && (
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                  )}
                </div>
                <span className="hidden lg:inline">{isLiveActive ? 'Live Toko' : 'Live Off'}</span>
              </button>
            )}

            {/* Chat */}
            {onOpenChat && (
              <button
                id="btn-header-chat"
                type="button"
                onClick={onOpenChat}
                title={isChatOpen ? 'Tutup Chat Toko' : 'Chat Real-time dengan Toko'}
                className={`p-2 sm:px-3 sm:py-2 rounded-full border font-bold text-xs flex items-center gap-1.5 relative transition-all shrink-0 cursor-pointer whitespace-nowrap ${
                  isChatOpen
                    ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                    : 'bg-white hover:bg-[#F4F8FD] text-slate-700 border-blue-100'
                }`}
              >
                {isChatOpen ? (
                  <X className="w-4 h-4 text-white" />
                ) : (
                  <MessageSquare className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                )}
                <span className="hidden xl:inline">{isChatOpen ? 'Tutup' : 'Chat'}</span>
                {!isChatOpen && unreadChatCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-rose-500 text-white font-bold text-[10px] min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center shadow-xs tabular-nums">
                    {unreadChatCount}
                  </span>
                )}
              </button>
            )}

            {/* Cart Button */}
            <button
              type="button"
              onClick={onOpenCart}
              title="Buka Keranjang Belanja"
              className="p-2 sm:px-4 sm:py-2 rounded-full bg-[#1D4ED8] hover:bg-[#1E40AF] active:scale-95 text-white flex items-center gap-2 shadow-sm shadow-blue-900/15 font-semibold text-xs transition-all relative shrink-0 cursor-pointer whitespace-nowrap"
            >
              <div className="relative flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4" />
                {totalCartCount > 0 && (
                  <span className="sm:hidden absolute -top-1.5 -right-2 bg-amber-400 text-slate-950 font-extrabold text-[10px] w-4 h-4 rounded-full flex items-center justify-center border border-white tabular-nums">
                    {totalCartCount}
                  </span>
                )}
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <div className="text-[10px] font-medium text-blue-100 tabular-nums">
                  Keranjang ({totalCartCount})
                </div>
                <div className="font-bold tabular-nums">{formatRupiah(totalCartPrice)}</div>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Sub-Navigation Bar: All Categories Dropdown + Quick Links + Delivery/Outlet */}
      <div className="w-full border-t border-blue-100/80 bg-white px-3 sm:px-6 lg:px-8">
        <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-3 py-2">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            {/* Solid Royal Blue Semua Kategori Dropdown */}
            <div ref={catMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setIsCatMenuOpen((prev) => !prev)}
                className="px-3.5 sm:px-4 py-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-bold flex items-center gap-2 shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Semua Kategori</span>
                <ArrowRight className={`w-3.5 h-3.5 transition-transform ${isCatMenuOpen ? 'rotate-90' : ''}`} />
              </button>

              {isCatMenuOpen && (
                <div className="absolute left-0 top-full mt-2 w-60 bg-white rounded-2xl shadow-xl border border-blue-100 py-2 z-50 max-h-80 overflow-y-auto">
                  {dropdownCategories.length > 0 ? (
                    dropdownCategories.map((cat) => (
                      <button
                        key={cat.id || cat.slug}
                        type="button"
                        onClick={() => handleCatSelect(cat.slug)}
                        className={`w-full px-4 py-2 text-left text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                          selectedCategory === cat.slug
                            ? 'bg-blue-50 text-[#1D4ED8]'
                            : 'text-slate-700 hover:bg-[#F4F8FD] hover:text-[#1D4ED8]'
                        }`}
                      >
                        <span className="truncate">{cat.name}</span>
                        {cat.badge && (
                          <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded-full">
                            {cat.badge}
                          </span>
                        )}
                      </button>
                    ))
                  ) : (
                    <div className="px-4 py-2 text-xs text-slate-400">Belum ada kategori</div>
                  )}
                </div>
              )}
            </div>

            {/* Quick Category Nav Links */}
            <nav className="hidden md:flex items-center gap-1 lg:gap-2 overflow-x-auto no-scrollbar min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (onGoHome) onGoHome();
                  else handleCatSelect('all');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer relative ${
                  selectedCategory === 'all'
                    ? 'text-[#1D4ED8] bg-blue-50/70'
                    : 'text-slate-600 hover:text-[#1D4ED8] hover:bg-[#F4F8FD]'
                }`}
              >
                Beranda
              </button>
              {navCategories.map((cat) => (
                <button
                  key={cat.id || cat.slug}
                  type="button"
                  onClick={() => handleCatSelect(cat.slug)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selectedCategory === cat.slug
                      ? 'text-[#1D4ED8] bg-blue-50/70 font-bold'
                      : 'text-slate-600 hover:text-[#1D4ED8] hover:bg-[#F4F8FD]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </nav>
          </div>

          {/* Right Delivery Mode & Outlet Selector */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              id="btn-delivery-toggle"
              type="button"
              onClick={() => onToggleDeliveryType(deliveryType === 'delivery' ? 'pickup' : 'delivery')}
              className="px-2.5 py-1 rounded-full bg-[#F4F8FD] hover:bg-blue-100/70 border border-blue-100 font-semibold text-slate-700 flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer text-[11px] whitespace-nowrap"
            >
              {deliveryType === 'delivery' ? (
                <Bike className="w-3.5 h-3.5 text-[#1D4ED8]" />
              ) : deliveryType === 'expedition' ? (
                <Truck className="w-3.5 h-3.5 text-amber-600" />
              ) : (
                <StoreIcon className="w-3.5 h-3.5 text-rose-600" />
              )}
              <span>{deliveryType === 'delivery' ? 'Antar' : deliveryType === 'expedition' ? 'Ekspedisi' : 'Ambil'}</span>
            </button>
            <button
              id="btn-outlet-selector"
              type="button"
              onClick={onOpenStoreSelector}
              className="flex items-center gap-1 text-slate-700 hover:text-[#1D4ED8] truncate max-w-[140px] sm:max-w-[240px] font-semibold transition-colors cursor-pointer text-[11px]"
              title={currentStore.name}
            >
              <MapPin className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
              <span className="truncate">{currentStore.name}</span>
              <span className="text-[10px] text-slate-400 hidden sm:inline tabular-nums">
                ({currentStore.distanceKm} km)
              </span>
              <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
