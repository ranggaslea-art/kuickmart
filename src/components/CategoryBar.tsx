import React, { useMemo, useState } from 'react';
import {
  Store,
  Zap,
  Wheat,
  Coffee,
  Cookie,
  Apple,
  Sparkles,
  Home,
  Baby,
  Tag,
  Cigarette,
  Pill,
  Utensils,
  ShoppingBag,
  Truck,
  Gift,
  ShieldCheck,
  Flame,
  Heart,
  Star,
  ArrowRight,
} from 'lucide-react';
import { Category, Product } from '../types';
import { formatImageUrl } from '../utils/imageHelper';

interface CategoryBarProps {
  categories: Category[];
  selectedCategory: string;
  onSelectCategory: (slug: string) => void;
  productCountByCategory: Record<string, number>;
  products?: Product[];
}

function normalizeCat(val: string): string {
  return (val || '')
    .toString()
    .toLowerCase()
    .trim()
    .replace(/^cat_/, '')
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const getIcon = (iconName: string, className = 'w-7 h-7') => {
  switch (iconName) {
    case 'Zap':
      return <Zap className={`${className} text-amber-500`} />;
    case 'Wheat':
      return <Wheat className={`${className} text-amber-600`} />;
    case 'Coffee':
      return <Coffee className={`${className} text-[#1D4ED8]`} />;
    case 'Cookie':
      return <Cookie className={`${className} text-orange-500`} />;
    case 'Apple':
      return <Apple className={`${className} text-emerald-500`} />;
    case 'Sparkles':
      return <Sparkles className={`${className} text-pink-500`} />;
    case 'Home':
      return <Home className={`${className} text-indigo-500`} />;
    case 'Baby':
      return <Baby className={`${className} text-purple-500`} />;
    case 'Cigarette':
      return <Cigarette className={`${className} text-slate-500`} />;
    case 'Pill':
      return <Pill className={`${className} text-teal-500`} />;
    case 'Utensils':
      return <Utensils className={`${className} text-amber-500`} />;
    case 'ShoppingBag':
      return <ShoppingBag className={`${className} text-[#1D4ED8]`} />;
    case 'Truck':
      return <Truck className={`${className} text-[#2563EB]`} />;
    case 'Gift':
      return <Gift className={`${className} text-rose-500`} />;
    case 'ShieldCheck':
      return <ShieldCheck className={`${className} text-teal-600`} />;
    case 'Flame':
      return <Flame className={`${className} text-rose-500`} />;
    case 'Heart':
      return <Heart className={`${className} text-rose-500`} />;
    case 'Star':
      return <Star className={`${className} text-amber-500`} />;
    case 'Tag':
      return <Tag className={`${className} text-[#1D4ED8]`} />;
    default:
      return <Store className={`${className} text-[#1D4ED8]`} />;
  }
};

export const CategoryBar: React.FC<CategoryBarProps> = ({
  categories,
  selectedCategory,
  onSelectCategory,
  productCountByCategory,
  products = [],
}) => {
  const [showAll, setShowAll] = useState(false);

  const visibleCategories = useMemo(() => {
    const clean = (categories || []).filter((c) => c && c.slug && c.slug !== 'all');
    if (clean.length === 0) return [];
    return showAll ? clean : clean.slice(0, 8);
  }, [categories, showAll]);

  const totalCategoryCount = useMemo(
    () => (categories || []).filter((c) => c && c.slug && c.slug !== 'all').length,
    [categories]
  );

  const thumbnailBySlug = useMemo(() => {
    const map: Record<string, string> = {};
    (categories || []).forEach((cat) => {
      if (!cat || !cat.slug || cat.slug === 'all') return;
      const catNorm = normalizeCat(cat.slug);
      const idNorm = normalizeCat(cat.id);
      const match = products.find((p) => {
        if (!p || !p.image) return false;
        const pNorm = normalizeCat(p.category);
        return (
          p.category === cat.slug ||
          p.category === cat.id ||
          p.category === `cat_${cat.slug}` ||
          pNorm === catNorm ||
          (idNorm && pNorm === idNorm)
        );
      });
      if (match?.image) {
        map[cat.slug] = formatImageUrl(match.image);
      }
    });
    return map;
  }, [categories, products]);

  return (
    <section className="w-full px-3 sm:px-6 lg:px-8 py-5">
      <div className="max-w-[1400px] mx-auto">
        <div className="flex items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] tracking-tight leading-tight">
              Belanja per <span className="text-[#1D4ED8]">Kategori</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Jelajahi berbagai kategori kebutuhan harian pilihan
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (totalCategoryCount > 8) {
                setShowAll((prev) => !prev);
              } else {
                onSelectCategory('all');
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-blue-50 border border-blue-200/80 text-xs font-bold text-[#0F172A] hover:text-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            <span>{showAll ? 'Tampilkan Ringkas' : 'Lihat Semua'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 sm:gap-4">
          {visibleCategories.map((cat) => {
            const isActive = selectedCategory === cat.slug;
            const thumb = thumbnailBySlug[cat.slug];
            const count = productCountByCategory[cat.slug] || 0;

            return (
              <button
                key={cat.id || cat.slug}
                type="button"
                onClick={() => onSelectCategory(isActive ? 'all' : cat.slug)}
                className={`group rounded-2xl p-3 bg-white border transition-all duration-150 flex flex-col items-center text-center cursor-pointer ${
                  isActive
                    ? 'border-[#1D4ED8] ring-2 ring-blue-100 shadow-md shadow-blue-900/10'
                    : 'border-blue-100/80 hover:border-blue-300 hover:shadow-md hover:shadow-blue-900/5 hover:-translate-y-0.5'
                }`}
              >
                <div className="w-full aspect-square rounded-xl bg-[#F4F8FD] group-hover:bg-[#EBF3FE] flex items-center justify-center overflow-hidden mb-2.5 p-2 transition-colors">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={cat.name}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300 rounded-lg"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    getIcon(cat.icon, 'w-8 h-8')
                  )}
                </div>
                <span
                  className={`text-xs font-bold leading-snug line-clamp-2 ${
                    isActive ? 'text-[#1D4ED8]' : 'text-slate-800 group-hover:text-[#1D4ED8]'
                  }`}
                >
                  {cat.name}
                </span>
                {count > 0 && (
                  <span className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                    {count} produk
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
