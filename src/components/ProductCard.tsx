import React, { useState, useMemo, useEffect } from 'react';
import { Plus, Minus, Star, Heart, ShoppingCart, Sparkles, Boxes } from 'lucide-react';
import { Product } from '../types';
import { formatRupiah } from '../utils/formatters';
import { getProductUnitOptions } from '../utils/unitConversion';
import { formatImageUrl, getProductFallbackImage } from '../utils/imageHelper';

interface ProductCardProps {
  product: Product;
  quantityInCart: number;
  isHighlighted?: boolean;
  onAddToCart: (
    product: Product,
    quantity?: number,
    notes?: string,
    unitOption?: { unitName: string; price: number; multiplier: number; breakdownText: string }
  ) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onOpenDetail: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  quantityInCart,
  isHighlighted = false,
  onAddToCart,
  onUpdateQuantity,
  onOpenDetail,
}) => {
  const unitOptions = useMemo(() => getProductUnitOptions(product), [product]);
  const [selectedUnitIdx, setSelectedUnitIdx] = useState(0);
  const [isWishlisted, setIsWishlisted] = useState(false);

  const selectedOption = unitOptions[selectedUnitIdx] || unitOptions[0] || {
    unitName: product.unit || 'Pcs',
    price: product.price || 0,
    originalPrice: product.originalPrice,
    multiplier: 1,
    breakdownText: '',
    isBase: true,
    barcode: product.barcode,
  };

  const currentPrice = selectedOption.price || product.price || 0;
  const currentOriginalPrice = selectedOption.originalPrice || product.originalPrice;
  const computedDiscount =
    product.discountPercent && product.discountPercent > 0
      ? product.discountPercent
      : currentOriginalPrice && currentOriginalPrice > currentPrice
      ? Math.round(((currentOriginalPrice - currentPrice) / currentOriginalPrice) * 100)
      : 0;

  const [imgSrc, setImgSrc] = useState<string>(() => formatImageUrl(product.image));
  const [hasFallback, setHasFallback] = useState(false);

  useEffect(() => {
    setImgSrc(formatImageUrl(product.image));
    setHasFallback(false);
  }, [product.image]);

  const handleImgError = () => {
    if (!hasFallback) {
      setHasFallback(true);
      setImgSrc(getProductFallbackImage(product.name, product.category));
    }
  };

  return (
    <div
      id={`product-card-${product.id}`}
      className={`bg-white rounded-2xl border transition-all duration-200 flex flex-col justify-between overflow-hidden group ${
        isHighlighted
          ? 'border-amber-500 ring-4 ring-amber-300/70 shadow-xl z-10'
          : 'border-blue-100/90 hover:border-blue-300 hover:shadow-lg hover:shadow-blue-900/8 hover:-translate-y-0.5'
      }`}
    >
      {/* Highlight Banner if targeted by promo */}
      {isHighlighted && (
        <div className="bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] text-white text-[10px] font-bold uppercase tracking-wider py-1 px-2.5 text-center flex items-center justify-center gap-1">
          <Sparkles className="w-3 h-3 text-amber-300 fill-amber-300" />
          <span>Produk Promo Pilihan</span>
        </div>
      )}

      {/* Product Image & Corner Badges */}
      <div
        onClick={() => onOpenDetail(product)}
        className="relative bg-[#F8FAFC] cursor-pointer aspect-square overflow-hidden flex items-center justify-center p-3"
      >
        <img
          src={imgSrc}
          alt={product.name}
          onError={handleImgError}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain rounded-xl group-hover:scale-105 transition-transform duration-300"
          loading="lazy"
        />

        {/* Top-Left Crisp Discount Badge */}
        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 z-10">
          {computedDiscount > 0 ? (
            <span className="bg-rose-500 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-md shadow-xs tabular-nums">
              -{computedDiscount}%
            </span>
          ) : product.unitConversions && product.unitConversions.length > 0 ? (
            <span className="bg-[#1D4ED8] text-white text-[9px] font-bold px-2 py-0.5 rounded-md shadow-xs inline-flex items-center gap-1">
              <Boxes className="w-2.5 h-2.5" /> Multi-Satuan
            </span>
          ) : null}

          {product.tags?.includes('Beli 1 Gratis 1') && (
            <span className="bg-emerald-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-md shadow-xs">
              Beli 2 Dpt 3
            </span>
          )}
        </div>

        {/* Top-Right Wishlist Heart Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsWishlisted((prev) => !prev);
          }}
          aria-label={isWishlisted ? 'Hapus dari favorit' : 'Simpan ke favorit'}
          className={`absolute top-2.5 right-2.5 w-7 h-7 rounded-full border flex items-center justify-center transition-all z-10 cursor-pointer shadow-xs ${
            isWishlisted
              ? 'bg-rose-50 border-rose-200 text-rose-500'
              : 'bg-white/95 border-slate-200 text-slate-400 hover:text-rose-500 hover:border-rose-200'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${isWishlisted ? 'fill-rose-500' : ''}`} />
        </button>

        {/* Low Stock Indicator */}
        {product.stock < 10 && (
          <span className="absolute bottom-2 right-2 bg-slate-900/80 backdrop-blur-xs text-white text-[9px] font-semibold px-1.5 py-0.5 rounded tabular-nums">
            Sisa {product.stock}
          </span>
        )}
      </div>

      {/* Product Details */}
      <div className="p-3 sm:p-3.5 flex flex-col justify-between flex-1">
        <div>
          <div onClick={() => onOpenDetail(product)} className="cursor-pointer">
            {product.brand && (
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate mb-0.5">
                {product.brand}
              </div>
            )}

            <h4 className="text-xs sm:text-sm font-bold text-[#0F172A] line-clamp-2 min-h-[2.45rem] leading-snug group-hover:text-[#1D4ED8] transition-colors">
              {product.name}
            </h4>

            {/* Star Rating Row */}
            <div className="flex items-center gap-1 mt-1 mb-1.5">
              <div className="flex items-center gap-0.5 text-amber-400">
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              </div>
              <span className="text-[11px] font-semibold text-slate-700 tabular-nums">
                {product.rating || '5.0'}
              </span>
              <span className="text-[10px] text-slate-400 tabular-nums">
                ({product.soldCount || 0})
              </span>
            </div>
          </div>

          {/* Unit selector badges (if multiple units available) */}
          {unitOptions.length > 1 ? (
            <div className="flex flex-wrap gap-1 mb-2">
              {unitOptions.map((opt, oIdx) => (
                <button
                  key={oIdx}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedUnitIdx(oIdx);
                  }}
                  className={`text-[10px] px-2 py-0.5 rounded-md font-semibold border transition-all cursor-pointer ${
                    selectedUnitIdx === oIdx
                      ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                      : 'bg-[#F4F8FD] text-slate-600 border-blue-100 hover:bg-blue-50'
                  }`}
                >
                  {opt.unitName}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[10px] text-slate-400 mb-2">{product.unit}</p>
          )}

          {/* Formula subtext if conversion tier selected */}
          {selectedOption.breakdownText && !selectedOption.isBase && (
            <p className="text-[10px] text-[#1D4ED8] bg-blue-50 px-1.5 py-0.5 rounded mb-2 line-clamp-1">
              {selectedOption.breakdownText}
            </p>
          )}
        </div>

        {/* Price & Full-Width Royal Blue Cart Button */}
        <div className="pt-1.5 mt-auto">
          <div className="flex items-baseline flex-wrap gap-1.5 mb-2.5">
            <span className="font-extrabold text-sm sm:text-base text-[#1D4ED8] leading-tight tabular-nums">
              {formatRupiah(currentPrice)}
            </span>
            {currentOriginalPrice && currentOriginalPrice > currentPrice && (
              <span className="text-[11px] text-slate-400 line-through leading-none tabular-nums">
                {formatRupiah(currentOriginalPrice)}
              </span>
            )}
          </div>

          {quantityInCart === 0 ? (
            <button
              type="button"
              onClick={() => onAddToCart(product, 1, undefined, selectedOption)}
              className="w-full bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-xs py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {unitOptions.length > 1 ? `Keranjang (${selectedOption.unitName})` : 'Tambah Keranjang'}
              </span>
            </button>
          ) : (
            <div className="flex items-center justify-between bg-[#1D4ED8] text-white rounded-xl p-1 shadow-xs">
              <button
                type="button"
                onClick={() => onUpdateQuantity(product.id, quantityInCart - 1)}
                className="w-7 h-7 rounded-lg bg-[#1E40AF] hover:bg-[#1E3A8A] text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Kurangi"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="font-bold text-xs px-2 tabular-nums">{quantityInCart}</span>
              <button
                type="button"
                onClick={() => onUpdateQuantity(product.id, quantityInCart + 1)}
                disabled={quantityInCart >= product.stock}
                className="w-7 h-7 rounded-lg bg-[#1E40AF] hover:bg-[#1E3A8A] disabled:opacity-50 text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Tambah"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
