import React, { useState, useEffect, useMemo } from 'react';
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
  Sparkles,
  Calendar,
  Pencil,
} from 'lucide-react';
import { Product, StorePromoInfo } from '../types';
import { resolvePromoMediaUrl, formatImageUrl } from '../utils/imageHelper';
import { formatRupiah } from '../utils/formatters';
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
  products?: Product[];
  onOpenPromoManager?: () => void;
  onNavigatePromo?: (target: PromoNavigationTarget) => void;
  isLiveActive?: boolean;
  onOpenLiveLogin?: () => void;
}

interface SpotlightSlide {
  id: string;
  badge: string;
  title: string;
  subtitle?: string;
  priceText?: string;
  discountValue?: string;
  ctaText: string;
  imageUrl?: string;
  videoUrl?: string;
  mediaType?: 'photo' | 'video' | 'gif';
  driveFileId?: string;
  bgGradient: string;
  targetCategory?: string;
  targetProductId?: string;
  targetProductName?: string;
  targetTag?: string;
  targetAction?: 'category' | 'product' | 'flash_sale' | 'voucher' | 'member';
}

interface SpotlightCarouselCardProps {
  label: string;
  accent: 'sky' | 'indigo';
  slides: SpotlightSlide[];
  intervalMs: number;
  icon: React.ReactNode;
  onAction: (slide: SpotlightSlide) => void;
  onEditClick?: () => void;
}

const SpotlightCarouselCard: React.FC<SpotlightCarouselCardProps> = ({
  label,
  accent,
  slides,
  intervalMs,
  icon,
  onAction,
  onEditClick,
}) => {
  const [index, setIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);

  useEffect(() => {
    if (index >= slides.length) setIndex(0);
  }, [slides.length, index]);

  useEffect(() => {
    if (slides.length <= 1 || isPaused) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [slides.length, isPaused, intervalMs]);

  if (slides.length === 0) return null;

  const slide = slides[index] || slides[0];
  const prev = () => setIndex((i) => (i - 1 + slides.length) % slides.length);
  const next = () => setIndex((i) => (i + 1) % slides.length);

  const badgeStyles =
    accent === 'sky'
      ? 'bg-sky-500/95 text-white border-sky-300/60'
      : 'bg-amber-400 text-slate-950 border-amber-200/80';

  const scrimGradient =
    accent === 'sky'
      ? 'linear-gradient(180deg, rgba(15,23,42,0.32) 0%, rgba(15,23,42,0.58) 52%, rgba(15,23,42,0.92) 100%)'
      : 'linear-gradient(180deg, rgba(30,27,75,0.34) 0%, rgba(30,27,75,0.58) 52%, rgba(15,23,42,0.93) 100%)';

  const ctaBtnStyles =
    accent === 'sky'
      ? 'bg-white hover:bg-sky-50 text-[#0F172A]'
      : 'bg-amber-400 hover:bg-amber-300 text-slate-950';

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
    if (touchStartX === null || touchEndX === null) return;
    const diff = touchStartX - touchEndX;
    if (diff > 35) next();
    else if (diff < -35) prev();
  };

  return (
    <div
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        onAction(slide);
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onAction(slide);
      }}
      className="relative overflow-hidden rounded-2xl border border-blue-100/90 shadow-sm min-h-[170px] sm:min-h-[195px] lg:min-h-[215px] h-full flex flex-col justify-between text-white select-none cursor-pointer group hover:shadow-lg hover:shadow-blue-900/10 transition-shadow bg-slate-900"
    >
      {/* Background Media */}
      {slide.mediaType === 'video' || slide.videoUrl ? (
        <div className="absolute inset-0 z-0 overflow-hidden bg-slate-950">
          {slide.driveFileId ? (
            <iframe
              src={`https://drive.google.com/file/d/${slide.driveFileId}/preview`}
              className="w-full h-full border-0 pointer-events-none scale-105"
              title={slide.title}
              allow="autoplay"
            />
          ) : (
            <video
              src={slide.videoUrl || slide.imageUrl}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover object-center"
            />
          )}
        </div>
      ) : slide.imageUrl ? (
        <img
          src={formatImageUrl(slide.imageUrl)}
          alt={slide.title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
        />
      ) : (
        <div className={`absolute inset-0 bg-gradient-to-br ${slide.bgGradient}`} />
      )}

      {/* Readable Scrim Overlay */}
      <div className="absolute inset-0 z-[1] pointer-events-none" style={{ background: scrimGradient }} />

      {/* Top Row: Badge & Discount/Admin Edit */}
      <div className="relative z-10 flex items-start justify-between gap-2 p-3">
        <span
          className={`inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded-full border shadow-xs ${badgeStyles}`}
        >
          {icon}
          <span className="truncate max-w-[140px]">{slide.badge || label}</span>
        </span>

        <div className="flex items-center gap-1 shrink-0">
          {slide.discountValue && (
            <span className="text-[10px] font-extrabold bg-rose-600 text-white px-2 py-0.5 rounded-full shadow-xs tabular-nums">
              {slide.discountValue}
            </span>
          )}
          {onEditClick && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEditClick();
              }}
              title={`Edit ${label} di Admin`}
              aria-label={`Edit ${label}`}
              className="w-6 h-6 rounded-full bg-white/85 hover:bg-white text-slate-800 flex items-center justify-center shadow-xs transition-colors cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Bottom Content */}
      <div className="relative z-10 px-3.5 pb-6 pt-2 space-y-1">
        <h3 className="text-sm sm:text-[15px] font-extrabold leading-tight tracking-tight line-clamp-2 drop-shadow-xs">
          {slide.title}
        </h3>
        {slide.priceText ? (
          <p className="text-xs font-extrabold text-amber-300 tabular-nums drop-shadow-xs">
            {slide.priceText}
          </p>
        ) : slide.subtitle ? (
          <p className="text-[10px] sm:text-[11px] text-slate-200/95 leading-snug line-clamp-1">
            {slide.subtitle}
          </p>
        ) : null}

        <div className="pt-1 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold shadow-xs transition-all whitespace-nowrap ${ctaBtnStyles}`}
          >
            <span>{slide.ctaText}</span>
            <ArrowRight className="w-2.5 h-2.5" />
          </span>
        </div>
      </div>

      {/* Chevrons (visible when >1 slide) */}
      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              prev();
            }}
            aria-label={`${label} sebelumnya`}
            className="absolute left-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white/80 hover:bg-white text-slate-700 hover:text-[#1D4ED8] flex items-center justify-center shadow-md z-20 transition-all cursor-pointer opacity-90 sm:opacity-0 sm:group-hover:opacity-100"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              next();
            }}
            aria-label={`${label} berikutnya`}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white/80 hover:bg-white text-slate-700 hover:text-[#1D4ED8] flex items-center justify-center shadow-md z-20 transition-all cursor-pointer opacity-90 sm:opacity-0 sm:group-hover:opacity-100"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          {/* Dots */}
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1 z-20">
            {slides.map((s, i) => (
              <button
                key={s.id || i}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIndex(i);
                }}
                aria-label={`${label} slide ${i + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  i === index
                    ? accent === 'sky'
                      ? 'w-4 bg-sky-300'
                      : 'w-4 bg-amber-300'
                    : 'w-1.5 bg-white/45 hover:bg-white/80'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
};

const DEFAULT_HERO_IMAGE = heroShopperImg;

export const HeroBanner: React.FC<HeroBannerProps> = ({
  onSelectCategory,
  storePromos,
  products = [],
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

  const dynamicBanners = (storePromos || [])
    .filter((p) => p.type === 'banner' && p.isActive)
    .sort((a, b) => (a.orderSeq || 0) - (b.orderSeq || 0));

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

  // Map promo entries (or fallback to store products / defaults) into Product of the Week slides
  const productOfWeekSlides = useMemo<SpotlightSlide[]>(() => {
    const custom = (storePromos || [])
      .filter((p) => p.type === 'product_of_week' && p.isActive)
      .sort((a, b) => (a.orderSeq || 0) - (b.orderSeq || 0));

    if (custom.length > 0) {
      return custom.map((p) => {
        const linked = p.targetProductId
          ? products.find((pr) => pr.id === p.targetProductId)
          : undefined;
        const media = resolvePromoMediaUrl(p.videoUrl || p.imageUrl, p.mediaType);
        return {
          id: p.id,
          badge: p.badgeText || 'PRODUCT OF THE WEEK',
          title: p.title || linked?.name || 'Produk Pilihan Minggu Ini',
          subtitle: p.subtitle,
          priceText: linked ? formatRupiah(linked.price) : undefined,
          discountValue: p.discountValue,
          ctaText: p.ctaText || 'Lihat Produk',
          imageUrl: p.imageUrl || linked?.image,
          videoUrl: p.videoUrl,
          mediaType: p.mediaType || media.type,
          driveFileId: p.driveFileId,
          bgGradient: p.bgGradient || 'from-[#1D4ED8] via-[#2563EB] to-[#0284C7]',
          targetCategory: p.targetCategory || linked?.category || 'all',
          targetProductId: p.targetProductId || linked?.id,
          targetProductName: p.targetProductName || linked?.name,
          targetTag: p.targetTag,
          targetAction: p.targetAction || (p.targetProductId ? 'product' : 'category'),
        };
      });
    }

    if (products.length > 0) {
      const picks = [...products]
        .filter((p) => p && p.name)
        .sort((a, b) => (b.rating || 0) - (a.rating || 0))
        .slice(0, 3);
      return picks.map((prod) => ({
        id: `auto_pow_${prod.id}`,
        badge: 'PRODUCT OF THE WEEK',
        title: prod.name,
        priceText: formatRupiah(prod.price),
        discountValue: prod.originalPrice && prod.originalPrice > prod.price
          ? `-${Math.round(((prod.originalPrice - prod.price) / prod.originalPrice) * 100)}%`
          : undefined,
        ctaText: 'Lihat Produk',
        imageUrl: prod.image,
        bgGradient: 'from-[#1D4ED8] via-[#2563EB] to-[#0284C7]',
        targetCategory: prod.category || 'all',
        targetProductId: prod.id,
        targetProductName: prod.name,
        targetAction: 'product',
      }));
    }

    return [
      {
        id: 'fallback_pow_1',
        badge: 'PRODUCT OF THE WEEK',
        title: 'Bimoli Minyak Goreng 2L',
        subtitle: 'Pilihan hemat minggu ini.',
        discountValue: '-18%',
        ctaText: 'Lihat Produk',
        imageUrl: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&auto=format&fit=crop&q=60',
        bgGradient: 'from-[#1D4ED8] via-[#2563EB] to-[#0284C7]',
        targetCategory: 'sembako',
        targetAction: 'category',
      },
      {
        id: 'fallback_pow_2',
        badge: 'PRODUCT OF THE WEEK',
        title: 'Paket Kopi & Susu Pagi',
        subtitle: 'Promo spesial mingguan.',
        discountValue: '-20%',
        ctaText: 'Cek Promo',
        imageUrl: 'https://images.unsplash.com/photo-1511920170033-f8396924c348?w=600&auto=format&fit=crop&q=60',
        bgGradient: 'from-[#0369A1] via-[#0284C7] to-[#2563EB]',
        targetCategory: 'minuman',
        targetAction: 'category',
      },
    ];
  }, [storePromos, products]);

  // Map promo entries (or fallback to store products / defaults) into Product of the Month slides
  const productOfMonthSlides = useMemo<SpotlightSlide[]>(() => {
    const custom = (storePromos || [])
      .filter((p) => p.type === 'product_of_month' && p.isActive)
      .sort((a, b) => (a.orderSeq || 0) - (b.orderSeq || 0));

    if (custom.length > 0) {
      return custom.map((p) => {
        const linked = p.targetProductId
          ? products.find((pr) => pr.id === p.targetProductId)
          : undefined;
        const media = resolvePromoMediaUrl(p.videoUrl || p.imageUrl, p.mediaType);
        return {
          id: p.id,
          badge: p.badgeText || 'PRODUCT OF THE MONTH',
          title: p.title || linked?.name || 'Produk Terbaik Bulan Ini',
          subtitle: p.subtitle,
          priceText: linked ? formatRupiah(linked.price) : undefined,
          discountValue: p.discountValue,
          ctaText: p.ctaText || 'Beli Sekarang',
          imageUrl: p.imageUrl || linked?.image,
          videoUrl: p.videoUrl,
          mediaType: p.mediaType || media.type,
          driveFileId: p.driveFileId,
          bgGradient: p.bgGradient || 'from-[#312E81] via-[#4338CA] to-[#1D4ED8]',
          targetCategory: p.targetCategory || linked?.category || 'all',
          targetProductId: p.targetProductId || linked?.id,
          targetProductName: p.targetProductName || linked?.name,
          targetTag: p.targetTag,
          targetAction: p.targetAction || (p.targetProductId ? 'product' : 'category'),
        };
      });
    }

    if (products.length > 0) {
      const picks = [...products]
        .filter((p) => p && p.name)
        .sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0))
        .slice(0, 3);
      return picks.map((prod) => ({
        id: `auto_pom_${prod.id}`,
        badge: 'PRODUCT OF THE MONTH',
        title: prod.name,
        priceText: formatRupiah(prod.price),
        discountValue: 'Best Seller',
        ctaText: 'Beli Sekarang',
        imageUrl: prod.image,
        bgGradient: 'from-[#312E81] via-[#4338CA] to-[#1D4ED8]',
        targetCategory: prod.category || 'all',
        targetProductId: prod.id,
        targetProductName: prod.name,
        targetAction: 'product',
      }));
    }

    return [
      {
        id: 'fallback_pom_1',
        badge: 'PRODUCT OF THE MONTH',
        title: 'Beras Premium Ramos 5kg',
        subtitle: 'Paling laris bulan ini.',
        discountValue: 'Best Seller',
        ctaText: 'Beli Sekarang',
        imageUrl: 'https://images.unsplash.com/photo-1536304993881-ff6e9eefa2a6?w=600&auto=format&fit=crop&q=60',
        bgGradient: 'from-[#312E81] via-[#4338CA] to-[#1D4ED8]',
        targetCategory: 'sembako',
        targetAction: 'category',
      },
      {
        id: 'fallback_pom_2',
        badge: 'PRODUCT OF THE MONTH',
        title: 'Snack & Biskuit Keluarga',
        subtitle: 'Camilan favorit sebulan penuh.',
        discountValue: '-25%',
        ctaText: 'Lihat Koleksi',
        imageUrl: 'https://images.unsplash.com/photo-1599490659213-e2b9527bd087?w=600&auto=format&fit=crop&q=60',
        bgGradient: 'from-[#1E3A8A] via-[#3730A3] to-[#4F46E5]',
        targetCategory: 'makanan-ringan',
        targetAction: 'category',
      },
    ];
  }, [storePromos, products]);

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

  const handleBannerAction = (banner: {
    targetCategory?: string;
    category?: string;
    targetProductId?: string;
    targetProductName?: string;
    targetTag?: string;
    targetAction?: 'category' | 'product' | 'flash_sale' | 'voucher' | 'member';
    title?: string;
    cta?: string;
    ctaText?: string;
  }) => {
    const cat = banner.targetCategory || banner.category || 'all';
    if (onNavigatePromo) {
      onNavigatePromo({
        targetCategory: cat,
        targetProductId: banner.targetProductId,
        targetProductName: banner.targetProductName,
        targetTag: banner.targetTag,
        targetAction: banner.targetAction,
        title: banner.title,
        ctaText: banner.cta || banner.ctaText,
      });
    } else {
      onSelectCategory(cat);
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
    <section className="w-full px-3 sm:px-6 lg:px-8 pt-3 pb-2">
      <div className="max-w-[1400px] w-full mx-auto">
        {/* Compact Admin Bar */}
        {onOpenPromoManager && (
          <div className="flex items-center justify-between mb-2 px-1">
            <div className="flex items-center gap-2 text-[11px] text-slate-600 font-medium">
              <Megaphone className="w-3.5 h-3.5 text-[#1D4ED8]" />
              <span className="hidden sm:inline">
                Banner Promo: <strong>{banners.length}</strong> · Week: <strong>{productOfWeekSlides.length}</strong> · Month: <strong>{productOfMonthSlides.length}</strong>
              </span>
              {isLiveActive && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded-full">
                  <Radio className="w-2.5 h-2.5 animate-pulse" />
                  Live Aktif
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenPromoManager}
              className="px-2.5 py-1 bg-white hover:bg-blue-50 text-[#1D4ED8] border border-blue-200/80 rounded-full text-[11px] font-semibold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
            >
              <Settings className="w-3 h-3" />
              <span>Kelola Promo & Diskon Toko</span>
            </button>
          </div>
        )}

        {/* Side-by-Side Row: Left = Banner Promo Utama, Right = Product of the Week & Product of the Month Carousels */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 items-stretch">
          {/* LEFT: Main Promo Banner Carousel */}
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
            className={`lg:col-span-6 relative overflow-hidden rounded-2xl border border-blue-100/90 shadow-sm min-h-[170px] sm:min-h-[195px] lg:min-h-[215px] flex items-center select-none transition-shadow ${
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
                <div className={`absolute inset-0 bg-gradient-to-r ${currentBanner.bgGradient}`} />
                <img
                  src={DEFAULT_HERO_IMAGE}
                  alt="Pelanggan Belanja di LapakOke"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover object-[72%_20%] sm:object-[68%_22%] transition-transform duration-700"
                />
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(90deg, rgba(235,244,255,0.97) 0%, rgba(235,244,255,0.92) 42%, rgba(235,244,255,0.45) 64%, rgba(235,244,255,0.0) 84%)',
                  }}
                />
              </div>
            )}

            {/* Left Content Column */}
            <div className="relative z-10 w-full px-8 sm:px-9 py-3.5 sm:py-4 flex items-center justify-between gap-3">
              <div className="max-w-[78%] sm:max-w-[400px] space-y-1.5 sm:space-y-2">
                <div
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full leading-tight ${
                    isCustomVisual
                      ? 'bg-white/15 backdrop-blur-xs text-white border border-white/25'
                      : 'bg-white/90 text-[#1D4ED8] border border-blue-200/80 shadow-xs'
                  }`}
                >
                  <span className="truncate max-w-[210px]">{currentBanner.badge}</span>
                </div>

                <h1
                  className={`font-extrabold tracking-tight leading-[1.1] ${
                    isCustomVisual ? 'text-white' : 'text-[#0F172A]'
                  }`}
                  style={{ fontSize: 'clamp(1.05rem, 2vw, 1.4rem)' }}
                >
                  {currentBanner.titlePrefix && currentBanner.titleHighlight && !isCustomVisual ? (
                    <>
                      <span className="block">{currentBanner.titlePrefix}</span>
                      <span className="block text-[#1D4ED8]">{currentBanner.titleHighlight}</span>
                    </>
                  ) : (
                    <span className="line-clamp-2">{currentBanner.title}</span>
                  )}
                </h1>

                {currentBanner.subtitle && (
                  <p
                    className={`text-[10px] sm:text-[11px] max-w-xs leading-snug font-medium line-clamp-2 ${
                      isCustomVisual ? 'text-slate-200' : 'text-slate-600'
                    }`}
                  >
                    {currentBanner.subtitle}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleBannerAction(currentBanner);
                    }}
                    className="inline-flex items-center gap-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white px-3 sm:px-3.5 py-1.5 rounded-full text-[11px] font-bold shadow-sm shadow-blue-900/20 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                  >
                    <span>{currentBanner.cta}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>

                  <button
                    type="button"
                    onClick={handleLiveClick}
                    title={
                      isLiveActive
                        ? 'Tonton siaran langsung toko'
                        : 'Login terlebih dahulu untuk membuka dan menyalakan siaran live streaming'
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] font-bold transition-all active:scale-95 cursor-pointer whitespace-nowrap border ${
                      isLiveActive
                        ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-500 shadow-sm'
                        : isCustomVisual
                        ? 'bg-white/15 hover:bg-white/25 text-white border-white/30 backdrop-blur-xs'
                        : 'bg-white/90 hover:bg-white text-slate-800 border-blue-200/80 shadow-xs'
                    }`}
                  >
                    {isLiveActive ? (
                      <Radio className="w-3 h-3 animate-pulse" />
                    ) : (
                      <Play className="w-2.5 h-2.5 fill-current text-[#1D4ED8]" />
                    )}
                    <span>{isLiveActive ? 'Tonton Live' : 'Buka Live'}</span>
                    {!isLiveActive && <Lock className="w-2.5 h-2.5 text-slate-400" />}
                  </button>
                </div>

                {/* Compact Trust Highlights Row */}
                <div
                  className={`hidden sm:flex items-center gap-3.5 pt-2 border-t ${
                    isCustomVisual ? 'border-white/15' : 'border-blue-200/70'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                        isCustomVisual ? 'bg-white/15 text-white' : 'bg-white text-[#1D4ED8] shadow-xs'
                      }`}
                    >
                      <Truck className="w-2.5 h-2.5" />
                    </div>
                    <span className={`text-[10px] font-semibold whitespace-nowrap ${isCustomVisual ? 'text-white' : 'text-slate-700'}`}>
                      Pengiriman Cepat
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                        isCustomVisual ? 'bg-white/15 text-white' : 'bg-white text-[#1D4ED8] shadow-xs'
                      }`}
                    >
                      <ShieldCheck className="w-2.5 h-2.5" />
                    </div>
                    <span className={`text-[10px] font-semibold whitespace-nowrap ${isCustomVisual ? 'text-white' : 'text-slate-700'}`}>
                      Pembayaran Aman
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                        isCustomVisual ? 'bg-white/15 text-white' : 'bg-white text-[#1D4ED8] shadow-xs'
                      }`}
                    >
                      <Headphones className="w-2.5 h-2.5" />
                    </div>
                    <span className={`text-[10px] font-semibold whitespace-nowrap ${isCustomVisual ? 'text-white' : 'text-slate-700'}`}>
                      Layanan 24/7
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Floating Royal Blue Discount Badge */}
              {currentBanner.discountValue && (
                <div className="hidden sm:flex flex-col items-center justify-center w-[64px] h-[64px] rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white shadow-lg shadow-blue-900/25 border border-white/60 shrink-0 self-start">
                  <Crown className="w-3.5 h-3.5 text-amber-300" />
                  <span className="text-[8px] font-semibold text-blue-100 uppercase tracking-wide leading-tight">
                    Hemat
                  </span>
                  <span className="text-xs font-extrabold leading-tight tabular-nums text-center px-1">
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
                  className="absolute left-1.5 top-1/2 -translate-y-1/2 w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white/80 hover:bg-white text-slate-700 hover:text-[#1D4ED8] flex items-center justify-center shadow-md z-20 transition-all cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    nextSlide();
                  }}
                  aria-label="Promo Berikutnya"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white/80 hover:bg-white text-slate-700 hover:text-[#1D4ED8] flex items-center justify-center shadow-md z-20 transition-all cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              </>
            )}

            {/* Slide Dots */}
            {banners.length > 1 && (
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1 z-20">
                {banners.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveSlide(i);
                    }}
                    aria-label={`Slide ${i + 1}`}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      activeSlide === i
                        ? 'w-4 bg-[#1D4ED8]'
                        : isCustomVisual
                        ? 'w-1.5 bg-white/50 hover:bg-white/80'
                        : 'w-1.5 bg-blue-300 hover:bg-blue-400'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* RIGHT: Product of the Week & Product of the Month Carousels */}
          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 items-stretch">
            <SpotlightCarouselCard
              label="Product of the Week"
              accent="sky"
              slides={productOfWeekSlides}
              intervalMs={4800}
              icon={<Calendar className="w-2.5 h-2.5 shrink-0" />}
              onAction={handleBannerAction}
              onEditClick={onOpenPromoManager}
            />
            <SpotlightCarouselCard
              label="Product of the Month"
              accent="indigo"
              slides={productOfMonthSlides}
              intervalMs={5800}
              icon={<Sparkles className="w-2.5 h-2.5 shrink-0" />}
              onAction={handleBannerAction}
              onEditClick={onOpenPromoManager}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
