import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Truck,
  ShieldCheck,
  Headphones,
  Play,
  Lock,
  Radio,
  Settings,
  Megaphone,
  Crown,
} from 'lucide-react';
import { StorePromoInfo } from '../types';
import { resolvePromoMediaUrl, formatImageUrl } from '../utils/imageHelper';
import { triggerOpenLiveStream } from '../utils/liveStreamHelper';
import heroShopperImg from '../assets/images/hero_lapakoke_shopper_1798711554090.jpg';

export interface PromoNavigationTarget {
  targetCategory?: string;
  targetProductId?: string;
  targetProductName?: string;
  targetTag?: string;
  targetAction?: 'category' | 'product' | 'flash_sale' | 'voucher' | 'member';
  title?: string;
  ctaText?: string;
}

interface HeroBannerProps {
  onSelectCategory: (slug: string) => void;
  onOpenMemberModal: () => void;
  storePromos?: StorePromoInfo[];
  onOpenPromoManager?: () => void;
  onNavigatePromo?: (target: PromoNavigationTarget) => void;
  isLiveActive?: boolean;
  onOpenLiveLogin?: () => void;
}

const DEFAULT_HERO_IMAGE = heroShopperImg;

export const HeroBanner: React.FC<HeroBannerProps> = ({
  onSelectCategory,
  storePromos,
  onOpenPromoManager,
  onNavigatePromo,
  isLiveActive = false,
  onOpenLiveLogin,
}) => {
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);
  const [mouseStartX, setMouseStartX] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const dynamicBanners = storePromos?.filter((p) => p.type === 'banner' && p.isActive) || [];

  const defaultBanners = [
    {
      badge: 'Kualitas Terbaik • Harga Hemat',
      titlePrefix: 'Belanja Kebutuhan',
      titleHighlight: 'Lebih Praktis',
      title: 'Belanja Kebutuhan Lebih Praktis',
      subtitle: 'Temukan ribuan produk sembako, minuman, dan kebutuhan harian dengan harga hemat serta pengiriman cepat.',
      cta: 'Belanja Sekarang',
      category: 'all',
      targetCategory: 'all',
      targetAction: 'category' as const,
      bgGradient: 'from-[#EFF6FF] via-[#F8FBFF] to-[#DBEAFE]',
      image: DEFAULT_HERO_IMAGE,
      discountValue: '50%',
      displayMode: 'standard' as const,
      isLightTheme: true,
    },
    {
      badge: 'Promo Akhir Pekan Spesial',
      titlePrefix: 'Sembako & Dapur',
      titleHighlight: 'Hemat s.d. 35%',
      title: 'Sembako & Dapur Hemat s.d. 35%',
      subtitle: 'Minyak goreng, beras, gula pasir, dan susu favorit keluarga dengan harga terbaik langsung dari toko.',
      cta: 'Lihat Promo JSM',
      category: 'sembako',
      targetCategory: 'sembako',
      targetAction: 'category' as const,
      bgGradient: 'from-[#E0F2FE] via-[#F0F9FF] to-[#DBEAFE]',
      image: DEFAULT_HERO_IMAGE,
      discountValue: '35%',
      displayMode: 'standard' as const,
      isLightTheme: true,
    },
    {
      badge: 'Pengiriman Instan & Ekspedisi',
      titlePrefix: 'Pesan Sekarang,',
      titleHighlight: 'Sampai Cepat',
      title: 'Pesan Sekarang, Sampai Cepat',
      subtitle: 'Layanan antar langsung ke alamat Anda atau ambil cepat di outlet terdekat tanpa antre.',
      cta: 'Mulai Belanja',
      category: 'minuman',
      targetCategory: 'minuman',
      targetAction: 'category' as const,
      bgGradient: 'from-[#EFF6FF] via-[#EEF4FC] to-[#DBEAFE]',
      image: DEFAULT_HERO_IMAGE,
      discountValue: 'Rp0',
      displayMode: 'standard' as const,
      isLightTheme: true,
    },
  ];

  const banners =
    dynamicBanners.length > 0
      ? dynamicBanners.map((b) => {
          const media = resolvePromoMediaUrl(b.videoUrl || b.imageUrl, b.mediaType);
          const isCustomMedia = !!(b.videoUrl || media.type === 'video' || b.displayMode === 'full_image');
          return {
            badge: b.badgeText || 'PROMO SPESIAL',
            titlePrefix: '',
            titleHighlight: '',
            title: b.title,
            subtitle: b.subtitle || '',
            cta: b.ctaText || 'Belanja Sekarang',
            category: b.targetCategory || 'all',
            targetCategory: b.targetCategory || 'all',
            targetProductId: b.targetProductId,
            targetProductName: b.targetProductName,
            targetTag: b.targetTag,
            targetAction: b.targetAction || (b.targetProductId ? 'product' : 'category'),
            bgGradient: b.bgGradient || 'from-[#EFF6FF] via-[#F8FBFF] to-[#DBEAFE]',
            image: b.imageUrl || DEFAULT_HERO_IMAGE,
            videoUrl: b.videoUrl,
            mediaType: b.mediaType || media.type,
            driveFileId: b.driveFileId,
            driveEmbedUrl: media.driveEmbedUrl,
            discountValue: b.discountValue || '50%',
            displayMode: b.displayMode || 'standard',
            isLightTheme: !isCustomMedia && !b.imageUrl,
          };
        })
      : defaultBanners.map((b) => ({
          ...b,
          targetProductId: undefined as string | undefined,
          targetProductName: undefined as string | undefined,
          targetTag: undefined as string | undefined,
          videoUrl: undefined as string | undefined,
          mediaType: 'photo' as const,
          driveFileId: undefined as string | undefined,
          driveEmbedUrl: undefined as string | undefined,
        }));

  const nextSlide = () => setActiveSlide((prev) => (prev + 1) % banners.length);
  const prevSlide = () => setActiveSlide((prev) => (prev - 1 + banners.length) % banners.length);

  useEffect(() => {
    if (activeSlide >= banners.length) setActiveSlide(0);
  }, [banners.length, activeSlide]);

  useEffect(() => {
    if (banners.length <= 1 || isPaused || isDragging) return;
    const interval = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % banners.length);
    }, 5500);
    return () => clearInterval(interval);
  }, [banners.length, isPaused, isDragging]);

  const minSwipeDistance = 40;

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchEndX(null);
    setTouchStartX(e.targetTouches[0].clientX);
    setIsPaused(true);
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEndX(e.targetTouches[0].clientX);
  };
  const handleTouchEnd = () => {
    setIsPaused(false);
    if (!touchStartX || !touchEndX) return;
    const distance = touchStartX - touchEndX;
    if (distance > minSwipeDistance) nextSlide();
    else if (distance < -minSwipeDistance) prevSlide();
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setIsDragging(true);
    setMouseStartX(e.clientX);
    setIsPaused(true);
  };
  const handleMouseUp = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setIsDragging(false);
    setIsPaused(false);
    if (mouseStartX !== null) {
      const diff = mouseStartX - e.clientX;
      if (diff > minSwipeDistance) nextSlide();
      else if (diff < -minSwipeDistance) prevSlide();
    }
    setMouseStartX(null);
  };
  const handleMouseLeave = () => {
    if (isDragging) setIsDragging(false);
    setIsPaused(false);
    setMouseStartX(null);
  };

  const currentBanner = banners[activeSlide] || banners[0];
  const isCustomVisual =
    currentBanner.mediaType === 'video' ||
    !!currentBanner.videoUrl ||
    currentBanner.displayMode === 'full_image' ||
    (dynamicBanners.length > 0 && !currentBanner.isLightTheme);

  const handleBannerAction = (banner: typeof currentBanner) => {
    if (onNavigatePromo) {
      onNavigatePromo({
        targetCategory: banner.targetCategory || banner.category,
        targetProductId: banner.targetProductId,
        targetProductName: banner.targetProductName,
        targetTag: banner.targetTag,
        targetAction: banner.targetAction,
        title: banner.title,
        ctaText: banner.cta,
      });
    } else {
      onSelectCategory(banner.category);
    }
  };

  const handleLiveClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLiveActive) {
      triggerOpenLiveStream('fullscreen');
    } else if (onOpenLiveLogin) {
      onOpenLiveLogin();
    } else {
      triggerOpenLiveStream('fullscreen');
    }
  };

  return (
    <section className="w-full px-3 sm:px-6 lg:px-8 pt-4 pb-2">
      <div className="max-w-[1400px] mx-auto">
        {/* Compact Admin Bar */}
        {onOpenPromoManager && (
          <div className="flex items-center justify-between mb-2 px-1">
            <div className="flex items-center gap-2 text-xs text-slate-600 font-medium">
              <Megaphone className="w-3.5 h-3.5 text-[#1D4ED8]" />
              <span className="hidden sm:inline">
                Banner Promo Aktif: <strong>{banners.length}</strong>
              </span>
              {isLiveActive && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full">
                  <Radio className="w-3 h-3 animate-pulse" />
                  Live Aktif
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenPromoManager}
              className="px-2.5 py-1 bg-white hover:bg-blue-50 text-[#1D4ED8] border border-blue-200/80 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Kelola Promo & Diskon Toko</span>
            </button>
          </div>
        )}

        {/* Main Airy Sky-Blue Hero Carousel */}
        <div
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={handleMouseLeave}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onClick={(e) => {
            if (isDragging) return;
            if ((e.target as HTMLElement).closest('button')) return;
            handleBannerAction(currentBanner);
          }}
          className={`relative overflow-hidden rounded-3xl border border-blue-100/90 shadow-sm min-h-[340px] sm:min-h-[390px] lg:min-h-[430px] flex items-center select-none transition-shadow ${
            isCustomVisual ? 'bg-slate-900 text-white' : 'bg-[#EAF3FF] text-[#0F172A]'
          } ${isDragging ? 'cursor-grabbing' : 'cursor-pointer hover:shadow-lg hover:shadow-blue-900/10'}`}
        >
          {/* Background Media Layer */}
          {currentBanner.mediaType === 'video' || currentBanner.videoUrl ? (
            <div className="absolute inset-0 z-0 overflow-hidden bg-slate-950">
              {currentBanner.driveFileId ? (
                <iframe
                  src={`https://drive.google.com/file/d/${currentBanner.driveFileId}/preview`}
                  className="w-full h-full border-0 pointer-events-none scale-105"
                  title={currentBanner.title}
                  allow="autoplay"
                />
              ) : (
                <video
                  src={currentBanner.videoUrl || currentBanner.image}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-cover object-center"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/45 to-transparent pointer-events-none" />
            </div>
          ) : isCustomVisual ? (
            <div className="absolute inset-0 z-0 overflow-hidden">
              <img
                src={formatImageUrl(currentBanner.image)}
                alt={currentBanner.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center transition-all duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/45 to-transparent pointer-events-none" />
            </div>
          ) : (
            <div className="absolute inset-0 z-0 overflow-hidden">
              {/* Soft Sky-Blue Atmospheric Base */}
              <div className={`absolute inset-0 bg-gradient-to-r ${currentBanner.bgGradient}`} />
              {/* Shopper Photo positioned cleanly on right half */}
              <img
                src={DEFAULT_HERO_IMAGE}
                alt="Pelanggan Belanja di LapakOke"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-[72%_20%] sm:object-[68%_22%] transition-transform duration-700"
              />
              {/* Soft Left Scrim for crisp dark navy text readability */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(235,244,255,0.97) 0%, rgba(235,244,255,0.92) 38%, rgba(235,244,255,0.45) 58%, rgba(235,244,255,0.0) 78%)',
                }}
              />
            </div>
          )}

          {/* Left Content Column */}
          <div className="relative z-10 w-full px-6 sm:px-10 lg:px-14 py-8 sm:py-10 flex items-center justify-between gap-6">
            <div className="max-w-xl space-y-4 sm:space-y-5">
              {/* Subtle Brand Badge Line */}
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full ${
                  isCustomVisual
                    ? 'bg-white/15 backdrop-blur-xs text-white border border-white/25'
                    : 'bg-white/90 text-[#1D4ED8] border border-blue-200/80 shadow-xs'
                }`}
              >
                <span>{currentBanner.badge}</span>
              </div>

              {/* Bold Display Headline */}
              <h1
                className={`font-extrabold tracking-tight leading-[1.08] ${
                  isCustomVisual ? 'text-white' : 'text-[#0F172A]'
                }`}
                style={{ fontSize: 'clamp(1.85rem, 3.6vw, 3.1rem)' }}
              >
                {currentBanner.titlePrefix && currentBanner.titleHighlight && !isCustomVisual ? (
                  <>
                    <span className="block">{currentBanner.titlePrefix}</span>
                    <span className="block text-[#1D4ED8]">{currentBanner.titleHighlight}</span>
                  </>
                ) : (
                  currentBanner.title
                )}
              </h1>

              {/* Subtitle */}
              {currentBanner.subtitle && (
                <p
                  className={`text-xs sm:text-sm lg:text-base max-w-md leading-relaxed font-medium ${
                    isCustomVisual ? 'text-slate-200' : 'text-slate-600'
                  }`}
                >
                  {currentBanner.subtitle}
                </p>
              )}

              {/* Primary + Secondary CTAs */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleBannerAction(currentBanner);
                  }}
                  className="inline-flex items-center gap-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white px-5 sm:px-6 py-2.5 sm:py-3 rounded-full text-xs sm:text-sm font-bold shadow-md shadow-blue-900/20 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  <span>{currentBanner.cta}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {/* Live CTA — MUST open login when live is offline */}
                <button
                  type="button"
                  onClick={handleLiveClick}
                  title={
                    isLiveActive
                      ? 'Tonton siaran langsung toko'
                      : 'Login terlebih dahulu untuk membuka dan menyalakan siaran live streaming'
                  }
                  className={`inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 rounded-full text-xs sm:text-sm font-bold transition-all active:scale-95 cursor-pointer whitespace-nowrap border ${
                    isLiveActive
                      ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-500 shadow-sm'
                      : isCustomVisual
                      ? 'bg-white/15 hover:bg-white/25 text-white border-white/30 backdrop-blur-xs'
                      : 'bg-white/90 hover:bg-white text-slate-800 border-blue-200/80 shadow-xs'
                  }`}
                >
                  {isLiveActive ? (
                    <Radio className="w-4 h-4 animate-pulse" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current text-[#1D4ED8]" />
                  )}
                  <span>{isLiveActive ? 'Tonton Live' : 'Buka Live'}</span>
                  {!isLiveActive && <Lock className="w-3.5 h-3.5 text-slate-400" />}
                </button>
              </div>

              {/* 3 Trust Highlights Row */}
              <div
                className={`flex flex-wrap items-center gap-4 sm:gap-6 pt-3 sm:pt-4 border-t ${
                  isCustomVisual ? 'border-white/15' : 'border-blue-200/70'
                }`}
              >
                <div className="flex items-center gap-2">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      isCustomVisual ? 'bg-white/15 text-white' : 'bg-white text-[#1D4ED8] shadow-xs'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                  </div>
                  <div className="leading-tight">
                    <div className={`text-[11px] font-bold ${isCustomVisual ? 'text-white' : 'text-slate-900'}`}>
                      Pengiriman Cepat
                    </div>
                    <div className={`text-[10px] ${isCustomVisual ? 'text-slate-300' : 'text-slate-500'}`}>
                      Antar langsung
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      isCustomVisual ? 'bg-white/15 text-white' : 'bg-white text-[#1D4ED8] shadow-xs'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="leading-tight">
                    <div className={`text-[11px] font-bold ${isCustomVisual ? 'text-white' : 'text-slate-900'}`}>
                      Pembayaran Aman
                    </div>
                    <div className={`text-[10px] ${isCustomVisual ? 'text-slate-300' : 'text-slate-500'}`}>
                      100% terenkripsi
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      isCustomVisual ? 'bg-white/15 text-white' : 'bg-white text-[#1D4ED8] shadow-xs'
                    }`}
                  >
                    <Headphones className="w-4 h-4" />
                  </div>
                  <div className="leading-tight">
                    <div className={`text-[11px] font-bold ${isCustomVisual ? 'text-white' : 'text-slate-900'}`}>
                      Layanan 24/7
                    </div>
                    <div className={`text-[10px] ${isCustomVisual ? 'text-slate-300' : 'text-slate-500'}`}>
                      Siap membantu
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Floating Royal Blue Discount Badge */}
            {currentBanner.discountValue && (
              <div className="hidden lg:flex flex-col items-center justify-center w-28 h-28 rounded-3xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white shadow-xl shadow-blue-900/25 border-2 border-white/60 shrink-0 self-start mt-2">
                <Crown className="w-5 h-5 text-amber-300 mb-0.5" />
                <span className="text-[10px] font-semibold text-blue-100 uppercase tracking-wide">
                  Hemat s.d.
                </span>
                <span className="text-2xl font-extrabold leading-tight tabular-nums">
                  {currentBanner.discountValue}
                </span>
              </div>
            )}
          </div>

          {/* Slide Navigation Chevrons */}
          {banners.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  prevSlide();
                }}
                aria-label="Promo Sebelumnya"
                className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/80 hover:bg-white text-slate-700 hover:text-[#1D4ED8] flex items-center justify-center shadow-md z-20 transition-all cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  nextSlide();
                }}
                aria-label="Promo Berikutnya"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/80 hover:bg-white text-slate-700 hover:text-[#1D4ED8] flex items-center justify-center shadow-md z-20 transition-all cursor-pointer"
              >
                <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </>
          )}

          {/* Slide Dots */}
          {banners.length > 1 && (
            <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-20">
              {banners.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveSlide(i);
                  }}
                  aria-label={`Slide ${i + 1}`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    activeSlide === i
                      ? 'w-6 bg-[#1D4ED8]'
                      : isCustomVisual
                      ? 'w-2 bg-white/50 hover:bg-white/80'
                      : 'w-2 bg-blue-300 hover:bg-blue-400'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
