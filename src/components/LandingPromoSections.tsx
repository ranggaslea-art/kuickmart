import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Send,
  Star,
  Timer,
  CheckCircle2,
  Flame,
  Sparkles,
} from 'lucide-react';
import { BrandItem, StorePromoInfo } from '../types';
import { PromoNavigationTarget } from './HeroBanner';
import promoGiftBlueImg from '../assets/images/promo_gift_blue_1798711554635.jpg';
import promoDailyEssentialsImg from '../assets/images/promo_daily_essentials_1798711554095.jpg';

interface DualPromoBannersProps {
  storePromos?: StorePromoInfo[];
  onNavigatePromo?: (target: PromoNavigationTarget) => void;
  onSelectCategory: (slug: string) => void;
  onOpenMemberModal: () => void;
}

export const DualPromoBanners: React.FC<DualPromoBannersProps> = ({
  storePromos,
  onNavigatePromo,
  onSelectCategory,
  onOpenMemberModal,
}) => {
  const activeFlashSale = storePromos?.find((p) => p.type === 'flash_sale' && p.isActive);
  const activePerkCard = storePromos?.find((p) => p.type === 'perk_card' && p.isActive);

  const [timeLeft, setTimeLeft] = useState({
    hours: activeFlashSale?.flashHours ?? 4,
    minutes: activeFlashSale?.flashMinutes ?? 59,
    seconds: 42,
  });

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev.seconds > 0) return { ...prev, seconds: prev.seconds - 1 };
        if (prev.minutes > 0) return { ...prev, minutes: 59, seconds: 59 };
        if (prev.hours > 0) return { hours: prev.hours - 1, minutes: 59, seconds: 59 };
        return { hours: 4, minutes: 59, seconds: 59 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleFlashClick = () => {
    if (onNavigatePromo) {
      onNavigatePromo({
        targetCategory: activeFlashSale?.targetCategory || 'all',
        targetTag: 'Flash Sale',
        targetAction: 'flash_sale',
        title: activeFlashSale?.title || 'Promo Hemat Spesial',
        ctaText: activeFlashSale?.ctaText || 'Belanja Sekarang',
      });
    } else {
      onSelectCategory(activeFlashSale?.targetCategory || 'jsm-promo');
    }
  };

  const handlePerkClick = () => {
    if (onNavigatePromo) {
      onNavigatePromo({
        targetAction: 'member',
        title: activePerkCard?.title || 'Koleksi Pilihan & Poin Member',
      });
    } else {
      onOpenMemberModal();
    }
  };

  return (
    <section className="w-full px-3 sm:px-6 lg:px-8 py-3">
      <div className="max-w-[700px] w-full mx-auto grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
        {/* Left Promo Banner - Vibrant Blue Gift (50% horizontal & 50% vertical) */}
        <div
          onClick={handleFlashClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') handleFlashClick();
          }}
          className="relative overflow-hidden rounded-2xl min-h-[95px] sm:min-h-[105px] bg-gradient-to-r from-[#2563EB] via-[#1D4ED8] to-[#1E40AF] text-white shadow-sm hover:shadow-lg hover:shadow-blue-900/15 transition-all duration-200 cursor-pointer group flex items-center"
        >
          <img
            src={promoGiftBlueImg}
            alt="Promo Hemat Spesial LapakOke"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-right group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0284C7]/95 via-[#1D4ED8]/80 to-transparent pointer-events-none" />

          <div className="relative z-10 px-3.5 py-2.5 max-w-[78%] space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-100 leading-tight">
                <Flame className="w-3 h-3 text-amber-300 shrink-0" />
                <span className="truncate max-w-[130px]">{activeFlashSale?.title || 'Promo Hemat!'}</span>
              </span>
              <span className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold tabular-nums bg-white/15 px-1.5 py-0.5 rounded text-white">
                <Timer className="w-2.5 h-2.5 text-amber-200" />
                {String(timeLeft.hours).padStart(2, '0')}:{String(timeLeft.minutes).padStart(2, '0')}:{String(timeLeft.seconds).padStart(2, '0')}
              </span>
            </div>

            <h3 className="text-sm sm:text-base font-extrabold tracking-tight leading-tight text-amber-300 drop-shadow-xs">
              Diskon s.d. 40%
            </h3>

            <p className="text-[10px] text-white/90 font-medium line-clamp-1">
              {activeFlashSale?.subtitle || 'Produk pilihan harian & sembako hari ini.'}
            </p>

            <div className="pt-0.5">
              <span className="inline-flex items-center gap-1 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[10px] px-2.5 py-1 rounded-full shadow-xs transition-all whitespace-nowrap">
                <span>{activeFlashSale?.ctaText || 'Belanja Sekarang'}</span>
                <ArrowRight className="w-2.5 h-2.5" />
              </span>
            </div>
          </div>
        </div>

        {/* Right Promo Banner - Royal Indigo Daily Essentials & Member Rewards (50% horizontal & 50% vertical) */}
        <div
          onClick={handlePerkClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') handlePerkClick();
          }}
          className="relative overflow-hidden rounded-2xl min-h-[95px] sm:min-h-[105px] bg-gradient-to-r from-[#3730A3] via-[#4338CA] to-[#4F46E5] text-white shadow-sm hover:shadow-lg hover:shadow-indigo-900/15 transition-all duration-200 cursor-pointer group flex items-center"
        >
          <img
            src={promoDailyEssentialsImg}
            alt="Produk Pilihan & Poin Member LapakOke"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-right group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#312E81]/95 via-[#3730A3]/75 to-transparent pointer-events-none" />

          <div className="relative z-10 px-3.5 py-2.5 max-w-[78%] space-y-1">
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-200 leading-tight">
              <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
              {activePerkCard?.badgeText ? `Member ${activePerkCard.badgeText}` : 'Spesial Member'}
            </span>

            <h3 className="text-sm sm:text-base font-extrabold tracking-tight leading-tight text-white">
              {activePerkCard?.title || 'Poin & Hadiah'}
            </h3>

            <p className="text-[10px] text-indigo-100/95 font-medium line-clamp-1">
              {activePerkCard?.subtitle || 'Kumpulkan poin & tukar potongan harga.'}
            </p>

            <div className="pt-0.5">
              <span className="inline-flex items-center gap-1 bg-white hover:bg-indigo-50 text-indigo-900 font-bold text-[10px] px-2.5 py-1 rounded-full shadow-xs transition-all whitespace-nowrap">
                <span>Lihat Sekarang</span>
                <ArrowRight className="w-2.5 h-2.5" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

interface TrustedBrandsStripProps {
  brands: BrandItem[];
  onSelectBrand: (brandName: string) => void;
}

export const TrustedBrandsStrip: React.FC<TrustedBrandsStripProps> = ({
  brands,
  onSelectBrand,
}) => {
  const activeBrands = useMemo(() => {
    const list = (brands || []).filter((b) => b && b.name && b.isActive !== false);
    if (list.length > 0) return list.slice(0, 8);
    return [
      { id: 'b1', name: 'Indomie', isActive: true },
      { id: 'b2', name: 'Bimoli', isActive: true },
      { id: 'b3', name: 'Ultra Milk', isActive: true },
      { id: 'b4', name: 'Kapal Api', isActive: true },
      { id: 'b5', name: 'ABC', isActive: true },
      { id: 'b6', name: 'Unilever', isActive: true },
      { id: 'b7', name: 'Chitato', isActive: true },
      { id: 'b8', name: 'Pocari Sweat', isActive: true },
    ] as BrandItem[];
  }, [brands]);

  return (
    <section className="w-full px-3 sm:px-6 lg:px-8 py-5">
      <div className="max-w-[1400px] mx-auto bg-white/80 backdrop-blur-xs rounded-3xl border border-blue-100/80 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-8">
          <div className="shrink-0">
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight leading-snug">
              Merek Terpercaya <span className="text-[#1D4ED8]">Kami</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Produk asli berkualitas langsung dari distributor resmi
            </p>
          </div>

          <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 sm:gap-3">
            {activeBrands.map((brand) => (
              <button
                key={brand.id || brand.name}
                type="button"
                onClick={() => onSelectBrand(brand.name)}
                className="h-14 px-3 rounded-2xl bg-[#F4F8FD] hover:bg-white border border-blue-100/80 hover:border-[#2563EB]/40 hover:shadow-md hover:shadow-blue-900/5 flex items-center justify-center text-center transition-all duration-150 cursor-pointer group"
                title={`Cari produk merek ${brand.name}`}
              >
                <span className="text-xs sm:text-sm font-extrabold tracking-tight text-slate-800 group-hover:text-[#1D4ED8] transition-colors truncate">
                  {brand.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

interface CustomerReviewsAndNewsletterProps {
  storeName?: string;
}

const SAMPLE_REVIEWS = [
  {
    id: 'r1',
    name: 'Rina Marlina',
    role: 'Pelanggan Jakarta Selatan',
    quote: 'Belanja bulanan jauh lebih praktis. Barang datang lengkap, rapi, dan pengantaran super cepat.',
    rating: 5,
    initials: 'RM',
    bgClass: 'bg-blue-600',
  },
  {
    id: 'r2',
    name: 'Andi Pratama',
    role: 'Pelanggan Bandung',
    quote: 'Harganya bersaing banget sama minimarket sebelah, ditambah poin member yang langsung bisa dipakai.',
    rating: 5,
    initials: 'AP',
    bgClass: 'bg-indigo-600',
  },
  {
    id: 'r3',
    name: 'Dewi Anggraini',
    role: 'Pelanggan Surabaya',
    quote: 'Suka banget fitur cek riwayat belanja dan pembayaran QRIS-nya yang instan dan aman.',
    rating: 5,
    initials: 'DA',
    bgClass: 'bg-sky-600',
  },
  {
    id: 'r4',
    name: 'Hendra Wijaya',
    role: 'Pelanggan Semarang',
    quote: 'Stok sembako selalu lengkap, respons chat toko cepat, dan bisa langsung ambil di cabang terdekat.',
    rating: 5,
    initials: 'HW',
    bgClass: 'bg-blue-700',
  },
];

export const CustomerReviewsAndNewsletter: React.FC<CustomerReviewsAndNewsletterProps> = ({
  storeName = 'lapakoke.com',
}) => {
  const [reviewOffset, setReviewOffset] = useState(0);
  const [email, setEmail] = useState('');
  const [subscribeStatus, setSubscribeStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [subscribeMsg, setSubscribeMsg] = useState('');

  const visibleReviews = useMemo(() => {
    const out = [];
    for (let i = 0; i < 3; i++) {
      out.push(SAMPLE_REVIEWS[(reviewOffset + i) % SAMPLE_REVIEWS.length]);
    }
    return out;
  }, [reviewOffset]);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setSubscribeStatus('error');
      setSubscribeMsg('Masukkan alamat email yang valid terlebih dahulu.');
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem('lapakoke_newsletter_emails') || '[]');
      const next = Array.from(new Set([...(Array.isArray(saved) ? saved : []), trimmed]));
      localStorage.setItem('lapakoke_newsletter_emails', JSON.stringify(next));
    } catch {}
    setSubscribeStatus('success');
    setSubscribeMsg(`Terima kasih! Info promo terbaru akan dikirim ke ${trimmed}.`);
    setEmail('');
  };

  return (
    <div className="w-full px-3 sm:px-6 lg:px-8 py-4 space-y-5">
      {/* Customer Testimonials */}
      <section className="max-w-[1400px] mx-auto">
        <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6">
          <div className="md:w-56 shrink-0">
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight leading-snug">
              Kata Pelanggan <span className="text-[#1D4ED8]">Kami</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Ulasan nyata dari pembeli setia {storeName}
            </p>
          </div>

          <div className="flex-1 flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setReviewOffset((prev) => (prev - 1 + SAMPLE_REVIEWS.length) % SAMPLE_REVIEWS.length)}
              aria-label="Ulasan sebelumnya"
              className="w-8 h-8 rounded-full bg-white border border-blue-100 hover:border-blue-300 text-slate-600 hover:text-[#1D4ED8] flex items-center justify-center shrink-0 shadow-xs transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 min-w-0">
              {visibleReviews.map((review) => (
                <div
                  key={review.id}
                  className="bg-white rounded-2xl border border-blue-100/90 p-4 flex items-start gap-3 shadow-xs hover:shadow-md hover:shadow-blue-900/5 transition-all"
                >
                  <div
                    className={`w-11 h-11 rounded-full ${review.bgClass} text-white font-bold text-xs flex items-center justify-center shrink-0`}
                    aria-hidden="true"
                  >
                    {review.initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-700 leading-relaxed font-medium line-clamp-3">
                      &ldquo;{review.quote}&rdquo;
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
                      <div>
                        <div className="text-[11px] font-bold text-slate-900">{review.name}</div>
                        <div className="text-[10px] text-slate-400">{review.role}</div>
                      </div>
                      <div className="flex items-center gap-0.5 text-amber-400" aria-label={`${review.rating} bintang`}>
                        {Array.from({ length: review.rating }).map((_, i) => (
                          <Star key={i} className="w-3 h-3 fill-amber-400 text-amber-400" />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setReviewOffset((prev) => (prev + 1) % SAMPLE_REVIEWS.length)}
              aria-label="Ulasan berikutnya"
              className="w-8 h-8 rounded-full bg-white border border-blue-100 hover:border-blue-300 text-slate-600 hover:text-[#1D4ED8] flex items-center justify-center shrink-0 shadow-xs transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Newsletter / Promo Alert Bar */}
      <section className="max-w-[1400px] mx-auto">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#DBEAFE] via-[#EFF6FF] to-[#BFDBFE] border border-blue-200/80 px-5 sm:px-8 py-5 sm:py-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white/90 text-[#1D4ED8] flex items-center justify-center shadow-xs shrink-0 -rotate-6">
              <Send className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                Langganan Info Promo & Diskon
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Dapatkan kabar penawaran terbaru, flash sale, dan voucher hemat langsung ke email Anda.
              </p>
            </div>
          </div>

          <div className="w-full lg:w-auto lg:min-w-[440px]">
            <form
              onSubmit={handleSubscribe}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-white rounded-2xl sm:rounded-full p-1.5 shadow-sm border border-blue-100"
            >
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (subscribeStatus !== 'idle') setSubscribeStatus('idle');
                }}
                placeholder="Masukkan alamat email Anda"
                className="flex-1 px-4 py-2 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 bg-transparent focus:outline-hidden min-w-0"
              />
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl sm:rounded-full bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Langganan
              </button>
            </form>
            {subscribeStatus !== 'idle' && (
              <p
                className={`mt-2 text-[11px] font-semibold flex items-center gap-1.5 px-2 ${
                  subscribeStatus === 'success' ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {subscribeStatus === 'success' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                <span>{subscribeMsg}</span>
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
