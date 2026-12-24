import React, { useState } from 'react';
import {
  Receipt,
  ChevronRight,
  RotateCcw,
  MapPin,
  Clock,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  Navigation,
  MessageSquare,
  Edit3,
  RefreshCw,
  Globe,
  Store as StoreIcon,
  Loader2,
} from 'lucide-react';
import { MemberProfile, Order, OrderStatus } from '../types';
import { formatRupiah, formatDateTime } from '../utils/formatters';
import { formatImageUrl, getProductFallbackImage } from '../utils/imageHelper';
import { openStoreOrderWhatsApp } from '../utils/whatsappHelper';

interface OrderHistoryViewProps {
  orders: Order[];
  allOrders?: Order[];
  member?: MemberProfile;
  isLoadingRemote?: boolean;
  onRefreshHistory?: () => Promise<void> | void;
  onOpenProfileEdit?: () => void;
  onClaimOrder?: (orderNumberOrId: string) => boolean;
  onBackToShopping: () => void;
  onTrackOrder: (order: Order) => void;
  onReorder: (order: Order) => void;
}

export const OrderHistoryView: React.FC<OrderHistoryViewProps> = ({
  orders,
  member,
  isLoadingRemote = false,
  onRefreshHistory,
  onOpenProfileEdit,
  onClaimOrder,
  onBackToShopping,
  onTrackOrder,
  onReorder,
}) => {
  const [filter, setFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [searchOrderNumber, setSearchOrderNumber] = useState('');
  const [claimMessage, setClaimMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSearchAndClaim = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchOrderNumber.trim()) return;

    if (onClaimOrder) {
      const success = onClaimOrder(searchOrderNumber.trim());
      if (success) {
        setClaimMessage({
          type: 'success',
          text: `Pesanan ${searchOrderNumber.trim()} berhasil ditemukan dan ditambahkan ke daftar pesanan Anda!`,
        });
        setSearchOrderNumber('');
      } else {
        setClaimMessage({
          type: 'error',
          text: `Nomor pesanan "${searchOrderNumber.trim()}" tidak ditemukan. Pastikan nomor pesanan sudah sesuai.`,
        });
      }
      setTimeout(() => setClaimMessage(null), 5000);
    }
  };

  const filteredOrders = orders.filter((order) => {
    if (filter === 'active') return order.status !== 'completed' && order.status !== 'cancelled';
    if (filter === 'completed') return order.status === 'completed';
    return true;
  });

  const getStatusBadge = (status: OrderStatus) => {
    switch (status) {
      case 'completed':
        return (
          <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> Selesai
          </span>
        );
      case 'cancelled':
        return (
          <span className="bg-red-100 text-red-800 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full flex items-center gap-1">
            <XCircle className="w-3 h-3" /> Dibatalkan
          </span>
        );
      default:
        return (
          <span className="bg-amber-100 text-amber-900 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full flex items-center gap-1 animate-pulse">
            <Clock className="w-3 h-3" /> Sedang Diproses
          </span>
        );
    }
  };

  const getDeliveryLabel = (deliveryType: Order['deliveryType']) => {
    if (deliveryType === 'pickup') return 'Ambil di Toko';
    if (deliveryType === 'expedition') return 'Ekspedisi Paket';
    return 'Antar Kurir';
  };

  const getStoreOriginLabel = (order: Order) => {
    const slug = (order.tenantSlug || order.store?.slug || '').toLowerCase().trim();
    if (slug && slug !== 'default') {
      return `${slug}.lapakoke.com`;
    }
    return order.store?.name || 'Toko Utama';
  };

  return (
    <div className="w-full min-w-full px-3 sm:px-6 lg:px-8 py-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5 pb-4 border-b border-stone-200">
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToShopping}
            className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors cursor-pointer"
            title="Kembali ke Beranda Belanja"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-stone-900">Pesanan Saya</h2>
              <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                <Globe className="w-2.5 h-2.5" />
                Lintas Domain & Subdomain
              </span>
            </div>
            <p className="text-xs text-stone-500">
              Riwayat belanja Anda disinkronkan dari database MySQL toko di semua domain & subdomain
            </p>
          </div>
        </div>

        {/* Filter Pills & Refresh */}
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          {onRefreshHistory && member?.isRegistered && (
            <button
              type="button"
              onClick={() => onRefreshHistory()}
              disabled={isLoadingRemote}
              className="px-3 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingRemote ? 'animate-spin' : ''}`} />
              <span>{isLoadingRemote ? 'Memuat...' : 'Muat Ulang'}</span>
            </button>
          )}
          <div className="flex bg-stone-100 p-1 rounded-xl text-xs font-semibold">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${filter === 'all' ? 'bg-white text-stone-900 shadow-2xs font-bold' : 'text-stone-600'}`}
            >
              Semua ({orders.length})
            </button>
            <button
              onClick={() => setFilter('active')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${filter === 'active' ? 'bg-white text-stone-900 shadow-2xs font-bold' : 'text-stone-600'}`}
            >
              Aktif
            </button>
            <button
              onClick={() => setFilter('completed')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${filter === 'completed' ? 'bg-white text-stone-900 shadow-2xs font-bold' : 'text-stone-600'}`}
            >
              Selesai
            </button>
          </div>
        </div>
      </div>

      {/* Connected Account Summary Strip */}
      {member?.isRegistered && (
        <div className="mb-5 bg-gradient-to-r from-blue-50 via-white to-emerald-50 border border-blue-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-stone-900 flex flex-wrap items-center gap-2">
              <span>{member.name}</span>
              <span className="font-mono text-[11px] font-semibold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full">
                {member.phone}
              </span>
              {member.email && <span className="text-[11px] font-normal text-stone-600">{member.email}</span>}
            </div>
            <p className="text-[11px] text-stone-600">
              Alamat Utama:{' '}
              <span className="font-semibold text-stone-800">
                {member.address || member.city
                  ? `${member.address || ''}${member.city ? `, ${member.city}` : ''}`
                  : 'Belum dilengkapi'}
              </span>
            </p>
          </div>
          {onOpenProfileEdit && (
            <button
              type="button"
              onClick={onOpenProfileEdit}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Profil Akun</span>
            </button>
          )}
        </div>
      )}

      {/* Lookup / Claim order banner */}
      {onClaimOrder && (
        <div className="mb-6 bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-blue-600" />
                <span>Punya Nomor Pesanan Lain?</span>
              </h4>
              <p className="text-[11px] text-stone-500 mt-0.5">
                Masukkan nomor pesanan (misal: NM-260907-XXXXX) jika memesan sebagai tamu dari perangkat lain.
              </p>
            </div>
            <form onSubmit={handleSearchAndClaim} className="flex items-center gap-2 w-full sm:w-auto">
              <input
                type="text"
                placeholder="Contoh: NM-260907-..."
                value={searchOrderNumber}
                onChange={(e) => setSearchOrderNumber(e.target.value)}
                className="text-xs px-3 py-2 border border-stone-300 rounded-xl focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500 uppercase font-mono w-full sm:w-48"
              />
              <button
                type="submit"
                className="px-3 py-2 bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold rounded-xl transition-all shrink-0 cursor-pointer"
              >
                Cari & Lacak
              </button>
            </form>
          </div>
          {claimMessage && (
            <div
              className={`mt-3 p-2.5 rounded-xl text-xs font-medium flex items-center gap-2 ${
                claimMessage.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {claimMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{claimMessage.text}</span>
            </div>
          )}
        </div>
      )}

      {/* Orders List */}
      {isLoadingRemote && filteredOrders.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-3xl p-12 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-3" />
          <p className="text-xs font-semibold text-stone-600">Memuat riwayat belanja Anda dari database MySQL...</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-3xl p-12 text-center">
          <div className="w-16 h-16 rounded-2xl bg-stone-100 flex items-center justify-center text-stone-400 mx-auto mb-3">
            <Receipt className="w-8 h-8" />
          </div>
          <h3 className="font-bold text-base text-stone-800 mb-1">
            {filter === 'all' ? 'Belum Ada Riwayat Pesanan' : `Tidak Ada Pesanan ${filter === 'active' ? 'Aktif' : 'Selesai'}`}
          </h3>
          <p className="text-xs text-stone-500 max-w-sm mx-auto mb-4">
            {filter === 'all'
              ? 'Semua transaksi dari akun ini di domain utama maupun subdomain akan otomatis muncul di sini.'
              : `Tidak ada riwayat pesanan dengan status ${filter === 'active' ? 'aktif' : 'selesai'}.`}
          </p>
          <button
            onClick={onBackToShopping}
            className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-2.5 px-6 rounded-xl shadow-xs cursor-pointer active:scale-95 transition-all"
          >
            Mulai Belanja Sekarang
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map((order) => (
            <div
              key={order.id}
              className="bg-white border border-stone-200 hover:border-blue-200 rounded-2xl p-4 sm:p-5 shadow-2xs transition-all"
            >
              {/* Top Order Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-stone-800 bg-stone-100 px-2 py-0.5 rounded">
                    {order.orderNumber}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                    <StoreIcon className="w-2.5 h-2.5" />
                    {getStoreOriginLabel(order)}
                  </span>
                  <span className="text-xs text-stone-400">•</span>
                  <span className="text-xs text-stone-500">{formatDateTime(order.createdAt)}</span>
                </div>
                <div>{getStatusBadge(order.status)}</div>
              </div>

              {/* Middle Row: Items preview & Store */}
              <div className="py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex -space-x-3 overflow-hidden shrink-0">
                    {order.items.slice(0, 3).map((item, idx) => (
                      <img
                        key={idx}
                        src={formatImageUrl(item.product.image)}
                        alt={item.product.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = getProductFallbackImage(
                            item.product.name,
                            item.product.category
                          );
                        }}
                        className="w-12 h-12 rounded-xl object-cover border-2 border-white bg-stone-100"
                      />
                    ))}
                    {order.items.length > 3 && (
                      <div className="w-12 h-12 rounded-xl bg-stone-200 border-2 border-white flex items-center justify-center text-xs font-bold text-stone-600">
                        +{order.items.length - 3}
                      </div>
                    )}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-stone-900">
                      {order.items[0]?.product?.name || 'Produk Pesanan'}
                      {order.items.length > 1 && ` + ${order.items.length - 1} produk lainnya`}
                    </h4>
                    <p className="text-[11px] text-stone-500 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3 text-stone-400" />
                      {order.store?.name || 'Cabang Toko'} • {getDeliveryLabel(order.deliveryType)}
                    </p>
                    {(order.customerLocation || order.address?.latitude) && (
                      <div className="mt-1 flex items-center gap-1 text-[10px] text-emerald-700 font-medium">
                        <Navigation className="w-2.5 h-2.5 text-emerald-600" />
                        <span>
                          Titik Maps:{' '}
                          {(order.customerLocation?.latitude || order.address?.latitude)?.toFixed(4)},{' '}
                          {(order.customerLocation?.longitude || order.address?.longitude)?.toFixed(4)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <span className="text-[10px] text-stone-400 block">Total Pembayaran</span>
                  <span className="text-base font-black text-blue-900">{formatRupiah(order.total)}</span>
                </div>
              </div>

              {/* Bottom Actions */}
              <div className="pt-3 border-t border-stone-100 flex items-center justify-between gap-2">
                <button
                  onClick={() => onReorder(order)}
                  className="text-xs font-bold text-stone-700 hover:text-blue-700 flex items-center gap-1.5 py-1 px-2.5 rounded-lg hover:bg-stone-50 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Beli Lagi</span>
                </button>

                <div className="flex items-center gap-2 flex-wrap justify-end">
                  <button
                    type="button"
                    onClick={() => openStoreOrderWhatsApp(order)}
                    className="text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 flex items-center gap-1.5 py-2 px-3 rounded-xl transition-all cursor-pointer"
                    title={`Kirim / Teruskan Rincian Pesanan ke WhatsApp Kasir & CS: ${order.store?.name || 'Cabang Toko'}`}
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                    <span>WA Kasir & CS</span>
                  </button>

                  <button
                    onClick={() => onTrackOrder(order)}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-2 px-4 rounded-xl flex items-center gap-1 shadow-2xs transition-transform active:scale-95 cursor-pointer"
                  >
                    <span>Lacak & Lihat Struk</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
