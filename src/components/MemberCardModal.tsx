import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Award,
  Gift,
  Sparkles,
  CheckCircle2,
  Copy,
  LogIn,
  LogOut,
  MapPin,
  Edit3,
  Save,
  User,
  Phone,
  Mail,
  Receipt,
  RefreshCw,
  ChevronRight,
  RotateCcw,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Clock,
  XCircle,
  Store as StoreIcon,
  Globe,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { MemberProfile, Order, OrderStatus, Voucher } from '../types';
import { formatDateTime, formatRupiah } from '../utils/formatters';
import { formatImageUrl, getProductFallbackImage } from '../utils/imageHelper';
import { normalizeCustomerPhone } from '../utils/customerAccountSync';

export type MemberModalTab = 'card' | 'profile' | 'history';

export interface MemberProfileUpdateResult {
  success: boolean;
  message?: string;
  member?: MemberProfile;
  wrongPassword?: boolean;
}

interface MemberCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: MemberProfile;
  vouchers: Voucher[];
  onClaimVoucher: (voucherId: string) => void;
  onOpenAuth?: (initialMode?: 'signin' | 'signup') => void;
  onLogout?: () => void;
  onUpdateMember?: (
    updatedMember: MemberProfile,
    passwordChange?: { currentPassword?: string; newPassword?: string }
  ) => Promise<MemberProfileUpdateResult | void> | MemberProfileUpdateResult | void;
  initialTab?: MemberModalTab;
  orders?: Order[];
  isLoadingOrders?: boolean;
  onRefreshOrders?: () => Promise<void> | void;
  onTrackOrder?: (order: Order) => void;
  onReorder?: (order: Order) => void;
  onOpenOrderHistory?: () => void;
}

export const MemberCardModal: React.FC<MemberCardModalProps> = ({
  isOpen,
  onClose,
  member,
  vouchers,
  onClaimVoucher,
  onOpenAuth,
  onLogout,
  onUpdateMember,
  initialTab = 'card',
  orders = [],
  isLoadingOrders = false,
  onRefreshOrders,
  onTrackOrder,
  onReorder,
  onOpenOrderHistory,
}) => {
  const [activeTab, setActiveTab] = useState<MemberModalTab>(initialTab);
  const [copiedMemberId, setCopiedMemberId] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  // Profile Edit State
  const [editName, setEditName] = useState(member.name || '');
  const [editPhone, setEditPhone] = useState(member.phone || '');
  const [editEmail, setEditEmail] = useState(member.email || '');
  const [editCity, setEditCity] = useState(member.city || '');
  const [editAddress, setEditAddress] = useState(member.address || '');
  const [editDetailNote, setEditDetailNote] = useState(member.detailNote || member.notes || '');

  // Password Change State (optional)
  const [showPasswordSection, setShowPasswordSection] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  // Save Feedback State
  const [isSaving, setIsSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // History Filter State
  const [historyFilter, setHistoryFilter] = useState<'all' | 'active' | 'completed'>('all');

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab || 'card');
      setEditName(member.name || '');
      setEditPhone(member.phone || '');
      setEditEmail(member.email || '');
      setEditCity(member.city || '');
      setEditAddress(member.address || '');
      setEditDetailNote(member.detailNote || member.notes || '');
      setShowPasswordSection(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSaveFeedback(null);
      setConfirmLogout(false);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    setEditName(member.name || '');
    setEditPhone(member.phone || '');
    setEditEmail(member.email || '');
    setEditCity(member.city || '');
    setEditAddress(member.address || '');
    setEditDetailNote(member.detailNote || member.notes || '');
  }, [
    isOpen,
    member.id,
    member.name,
    member.phone,
    member.email,
    member.city,
    member.address,
    member.detailNote,
    member.notes,
  ]);

  useEffect(() => {
    if (isOpen && activeTab === 'history' && member.isRegistered && onRefreshOrders) {
      onRefreshOrders();
    }
  }, [isOpen, activeTab, member.isRegistered]);

  const filteredOrders = useMemo(() => {
    const list = Array.isArray(orders) ? orders : [];
    return list.filter((ord) => {
      if (historyFilter === 'active') return ord.status !== 'completed' && ord.status !== 'cancelled';
      if (historyFilter === 'completed') return ord.status === 'completed';
      return true;
    });
  }, [orders, historyFilter]);

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(member.barcode);
    setCopiedMemberId(true);
    setTimeout(() => setCopiedMemberId(false), 2000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveFeedback(null);

    if (!editName.trim()) {
      setSaveFeedback({ type: 'error', text: 'Nama lengkap wajib diisi.' });
      return;
    }
    const cleanPhone = normalizeCustomerPhone(editPhone.trim()) || editPhone.trim();
    if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 8) {
      setSaveFeedback({ type: 'error', text: 'Nomor WhatsApp / HP aktif tidak valid (minimal 8 digit).' });
      return;
    }
    const trimmedEmail = editEmail.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setSaveFeedback({ type: 'error', text: 'Format alamat email tidak valid.' });
      return;
    }

    let passwordChangePayload: { currentPassword?: string; newPassword?: string } | undefined;
    if (showPasswordSection && (currentPassword || newPassword || confirmPassword)) {
      if (newPassword.trim().length < 4) {
        setSaveFeedback({ type: 'error', text: 'Password / PIN baru minimal 4 karakter.' });
        return;
      }
      if (newPassword.trim() !== confirmPassword.trim()) {
        setSaveFeedback({ type: 'error', text: 'Konfirmasi Password / PIN baru tidak cocok.' });
        return;
      }
      passwordChangePayload = {
        currentPassword: currentPassword.trim(),
        newPassword: newPassword.trim(),
      };
    }

    const updated: MemberProfile = {
      ...member,
      name: editName.trim(),
      phone: cleanPhone,
      email: trimmedEmail,
      city: editCity.trim(),
      address: editAddress.trim(),
      detailNote: editDetailNote.trim(),
      notes: editDetailNote.trim(),
      updatedAt: new Date().toISOString(),
    };

    setIsSaving(true);
    try {
      const result = onUpdateMember ? await onUpdateMember(updated, passwordChangePayload) : undefined;
      if (result && result.success === false) {
        setSaveFeedback({
          type: 'error',
          text: result.message || 'Gagal menyimpan perubahan profil ke database MySQL.',
        });
        return;
      }

      if (passwordChangePayload) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setShowPasswordSection(false);
      }

      setSaveFeedback({
        type: 'success',
        text:
          (result && typeof result === 'object' && result.message) ||
          'Profil akun berhasil disimpan ke database MySQL & otomatis berlaku di semua domain, subdomain, dan Checkout!',
      });
    } catch (err: any) {
      setSaveFeedback({
        type: 'error',
        text: err?.message || 'Terjadi kendala saat menyimpan profil ke server.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const getStatusBadge = (status: OrderStatus) => {
    switch (status) {
      case 'completed':
        return (
          <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> Selesai
          </span>
        );
      case 'cancelled':
        return (
          <span className="bg-red-100 text-red-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
            <XCircle className="w-3 h-3" /> Dibatalkan
          </span>
        );
      default:
        return (
          <span className="bg-amber-100 text-amber-900 text-[10px] font-extrabold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
            <Clock className="w-3 h-3" /> Diproses
          </span>
        );
    }
  };

  const getStoreOriginLabel = (order: Order) => {
    const slug = (order.tenantSlug || order.store?.slug || '').toLowerCase().trim();
    if (slug && slug !== 'default') {
      return `${slug}.lapakoke.com`;
    }
    return order.store?.name || 'lapakoke.com';
  };

  const getDeliveryLabel = (deliveryType: Order['deliveryType']) => {
    if (deliveryType === 'pickup') return 'Ambil di Toko';
    if (deliveryType === 'expedition') return 'Ekspedisi Paket';
    return 'Antar Kurir';
  };

  const stampTargets = [1, 2, 3, 4, 5];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl max-w-xl w-full overflow-hidden shadow-2xl border border-stone-200 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-4 border-b border-stone-100 flex items-center justify-between bg-white">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-600" />
            <div>
              <h3 className="font-bold text-base text-stone-900 leading-tight">Akun Member & Riwayat Belanja</h3>
              {member.isRegistered && (
                <p className="text-[10px] text-stone-500 flex items-center gap-1 mt-0.5">
                  <Globe className="w-3 h-3 text-emerald-600" />
                  <span>Tersimpan di database MySQL & berlaku di semua domain/subdomain</span>
                </p>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 pt-3 pb-2 bg-stone-50 border-b border-stone-200">
          <div className="grid grid-cols-3 gap-1.5 bg-stone-200/70 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => setActiveTab('card')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'card'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Award className="w-3.5 h-3.5 text-amber-600" />
              <span>Kartu Member</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'profile'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5 text-blue-600" />
              <span>Edit Profil</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Receipt className="w-3.5 h-3.5 text-emerald-600" />
              <span>Riwayat ({orders.length})</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 max-h-[68vh] overflow-y-auto space-y-5">
          {/* Guest Notice & Auth Prompt */}
          {!member.isRegistered && (
            <div className="p-4 bg-gradient-to-r from-amber-500/10 via-amber-400/10 to-orange-500/10 border border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-black text-amber-950">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span>Anda Belum Masuk Akun Member</span>
                </div>
                <p className="text-[11px] text-stone-600 mt-0.5">
                  Masuk atau daftar akun gratis untuk mengedit profil, menyimpan alamat pengiriman, dan mengakses riwayat belanja di semua domain & subdomain.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => {
                    onClose();
                    if (onOpenAuth) onOpenAuth('signin');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-800 text-xs font-bold cursor-pointer transition-all"
                >
                  Masuk
                </button>
                <button
                  onClick={() => {
                    onClose();
                    if (onOpenAuth) onOpenAuth('signup');
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 text-xs font-black cursor-pointer transition-all shadow-xs"
                >
                  Daftar Baru
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: KARTU MEMBER */}
          {activeTab === 'card' && (
            <div className="space-y-5">
              {/* Virtual Digital Member Card */}
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-tr from-amber-600 via-amber-700 to-yellow-500 text-white p-5 shadow-lg flex flex-col justify-between min-h-[185px]">
                <div className="absolute right-0 top-0 translate-x-4 -translate-y-4 w-40 h-40 bg-white/10 rounded-full blur-xl pointer-events-none" />

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center font-black text-sm">
                      TO
                    </div>
                    <div className="leading-tight">
                      <div className="font-extrabold text-sm tracking-tight">MEMBER TOKO-ONLINE</div>
                      <div className="text-[10px] text-amber-200 font-medium">Lintas Semua Domain & Subdomain</div>
                    </div>
                  </div>
                  <span className="text-xs font-black uppercase tracking-widest bg-white/20 backdrop-blur-xs px-2.5 py-1 rounded-full border border-white/30">
                    {member.tier} TIER
                  </span>
                </div>

                <div className="my-3">
                  <div className="text-[10px] uppercase text-amber-200 font-bold tracking-wider">Nama Anggota</div>
                  <div className="font-black text-lg tracking-wide">{member.name}</div>
                  <div className="text-xs font-mono opacity-90">{member.memberNumber}</div>
                </div>

                <div className="flex items-end justify-between pt-2 border-t border-white/20">
                  <div>
                    <div className="text-[9px] uppercase tracking-wider text-amber-200 font-bold">Saldo Poin Anda</div>
                    <div className="text-xl font-black text-white">{member.points.toLocaleString('id-ID')} Poin</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[9px] uppercase tracking-wider text-amber-200 font-bold">Koleksi Stamp</div>
                    <div className="text-lg font-black text-white">{member.stamps} / 5 Stamp</div>
                  </div>
                </div>
              </div>

              {/* Ringkasan Profil + Tombol Cepat Edit / Riwayat */}
              {member.isRegistered && (
                <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-emerald-600" />
                      <h4 className="text-xs font-bold text-stone-900">Info Akun & Alamat Pengiriman</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('profile')}
                      className="text-[11px] font-bold text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-xl flex items-center gap-1 transition-all cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Edit Profil</span>
                    </button>
                  </div>

                  <div className="bg-white border border-stone-200 rounded-xl p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-stone-900 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-stone-400" />
                        {member.name}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-stone-700 flex items-center gap-1">
                        <Phone className="w-3 h-3 text-emerald-600" />
                        {member.phone || '-'}
                      </span>
                    </div>
                    {member.email && (
                      <div className="text-[11px] text-stone-600 flex items-center gap-1.5">
                        <Mail className="w-3 h-3 text-stone-400" />
                        <span>{member.email}</span>
                      </div>
                    )}
                    <div className="text-[11px] text-stone-700 pt-1 border-t border-stone-100">
                      <span className="font-semibold text-stone-800">Alamat: </span>
                      {member.address || member.city ? (
                        <>
                          {member.address || '-'}
                          {member.city ? `, ${member.city}` : ''}
                        </>
                      ) : (
                        <span className="text-amber-700 italic">
                          Belum diisi — buka tab Edit Profil agar otomatis terisi saat Checkout
                        </span>
                      )}
                    </div>
                    {(member.detailNote || member.notes) && (
                      <div className="text-[11px] text-stone-500 italic">
                        Patokan: {member.detailNote || member.notes}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className="w-full py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between transition-all cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Receipt className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Lihat Riwayat Belanja Saya ({orders.length} Pesanan)</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-emerald-600" />
                  </button>
                </div>
              )}

              {/* Barcode Scanner Box for Cashier */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 text-center space-y-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-stone-700">Tunjukkan Barcode ke Kasir Toko:</span>
                  <button
                    onClick={handleCopy}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedMemberId ? 'Disalin!' : 'Salin Nomor'}</span>
                  </button>
                </div>

                <div className="bg-white p-3 rounded-xl border border-stone-200 flex flex-col items-center">
                  <div className="h-12 w-full max-w-[280px] bg-stone-900 flex items-center justify-center text-white text-xs font-mono tracking-widest rounded">
                    ||| | |||| | ||| || |||| | | |||
                  </div>
                  <span className="text-xs font-mono font-bold text-stone-800 tracking-wider mt-1.5">
                    {member.barcode}
                  </span>
                </div>
                <p className="text-[10px] text-stone-500">
                  Berlaku di seluruh cabang & subdomain jaringan toko.
                </p>
              </div>

              {/* Stamp Card Game */}
              <div className="bg-gradient-to-br from-indigo-50 to-blue-50 border border-blue-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Gift className="w-4 h-4 text-blue-600" />
                    <h4 className="text-xs font-bold text-blue-950">Stamp Hadiah Spesial Bulan Ini</h4>
                  </div>
                  <span className="text-[10px] bg-blue-200/80 text-blue-900 font-extrabold px-2 py-0.5 rounded">
                    Koleksi {member.stamps}/5
                  </span>
                </div>

                <p className="text-[11px] text-blue-800">
                  Kumpulkan 5 stamp belanja (1 stamp tiap min. belanja Rp 50.000) untuk klaim hadiah spesial gratis!
                </p>

                <div className="grid grid-cols-5 gap-2 pt-1">
                  {stampTargets.map((num) => {
                    const isAchieved = num <= member.stamps;
                    return (
                      <div
                        key={num}
                        className={`aspect-square rounded-2xl border-2 flex flex-col items-center justify-center text-xs font-bold transition-all ${
                          isAchieved
                            ? 'border-blue-600 bg-blue-600 text-white shadow-2xs'
                            : 'border-dashed border-stone-300 bg-white text-stone-400'
                        }`}
                      >
                        {isAchieved ? <CheckCircle2 className="w-5 h-5" /> : <span>#{num}</span>}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Member Exclusive Vouchers */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  Voucher & Kupon Belanja Member
                </h4>

                <div className="space-y-2">
                  {vouchers.map((v) => (
                    <div
                      key={v.id}
                      className="bg-white border border-stone-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 shadow-2xs hover:border-blue-200"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                            {v.code}
                          </span>
                          <span className="text-[10px] text-stone-500">s.d. {v.validUntil}</span>
                        </div>
                        <h5 className="font-bold text-xs text-stone-900 mt-1">{v.title}</h5>
                        <p className="text-[11px] text-stone-500 mt-0.5">{v.description}</p>
                      </div>

                      <button
                        onClick={() => onClaimVoucher(v.id)}
                        className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          v.isClaimed
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-blue-600 hover:bg-blue-700 text-white shadow-2xs'
                        }`}
                      >
                        {v.isClaimed ? 'Tersimpan' : 'Klaim'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: EDIT PROFIL */}
          {activeTab === 'profile' && (
            <div className="space-y-4">
              {!member.isRegistered ? (
                <div className="bg-stone-50 border border-stone-200 rounded-2xl p-8 text-center space-y-3">
                  <User className="w-10 h-10 text-stone-300 mx-auto" />
                  <h4 className="font-bold text-sm text-stone-800">Silakan Masuk Akun Terlebih Dahulu</h4>
                  <p className="text-xs text-stone-500 max-w-xs mx-auto">
                    Setelah masuk atau mendaftar, Anda dapat mengedit nama, email, alamat pengiriman, serta password akun Anda.
                  </p>
                  <button
                    onClick={() => {
                      onClose();
                      if (onOpenAuth) onOpenAuth('signin');
                    }}
                    className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs cursor-pointer"
                  >
                    Masuk / Daftar Sekarang
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSaveProfile} className="space-y-3.5 text-xs">
                  <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-[11px] flex items-start gap-2">
                    <Globe className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span>
                      Semua perubahan disimpan langsung ke <strong>database MySQL toko</strong> dan otomatis sinkron ke <strong>Checkout & seluruh domain/subdomain</strong>.
                    </span>
                  </div>

                  {saveFeedback && (
                    <div
                      className={`p-3 rounded-xl text-xs font-semibold flex items-start gap-2 border ${
                        saveFeedback.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {saveFeedback.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <span>{saveFeedback.text}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">Nama Lengkap *</label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Nama lengkap Anda"
                        className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">Nomor WhatsApp / HP *</label>
                      <input
                        type="tel"
                        required
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="08xxxxxxxxxx"
                        className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white text-xs font-mono font-semibold focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">Alamat Email</label>
                      <input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        placeholder="nama@email.com"
                        className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white text-xs focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">Kota / Kabupaten & Kecamatan</label>
                      <input
                        type="text"
                        value={editCity}
                        onChange={(e) => setEditCity(e.target.value)}
                        placeholder="Contoh: Bandung, Sukajadi"
                        className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white text-xs focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Alamat Lengkap Pengiriman (Jalan, No. Rumah, RT/RW, Kelurahan)
                    </label>
                    <textarea
                      rows={3}
                      value={editAddress}
                      onChange={(e) => setEditAddress(e.target.value)}
                      placeholder="Contoh: Jl. Anggrek No. 15, RT 02 / RW 04, Kel. Sukamaju"
                      className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white text-xs resize-none focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Patokan Lokasi / Catatan untuk Kurir (Opsional)
                    </label>
                    <input
                      type="text"
                      value={editDetailNote}
                      onChange={(e) => setEditDetailNote(e.target.value)}
                      placeholder="Contoh: Sebelah masjid / Pagar warna hitam"
                      className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white text-xs focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    />
                  </div>

                  {/* Collapsible Password / PIN Update */}
                  <div className="border border-stone-200 rounded-2xl bg-stone-50 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowPasswordSection((prev) => !prev)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-stone-100 transition-colors cursor-pointer"
                    >
                      <span className="font-bold text-xs text-stone-800 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-stone-500" />
                        <span>Ganti Password / PIN Login (Opsional)</span>
                      </span>
                      <span className="text-[11px] font-bold text-blue-600">
                        {showPasswordSection ? 'Tutup' : 'Ubah'}
                      </span>
                    </button>

                    {showPasswordSection && (
                      <div className="px-3.5 pb-3.5 pt-2 border-t border-stone-200 space-y-2.5 bg-white">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-stone-500">
                            Minimal 4 karakter. Kosongkan bila tidak ingin mengubah password.
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowPasswords((p) => !p)}
                            className="text-[10px] font-bold text-stone-600 hover:text-stone-900 flex items-center gap-1 cursor-pointer"
                          >
                            {showPasswords ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            <span>{showPasswords ? 'Sembunyikan' : 'Lihat'}</span>
                          </button>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-stone-600 mb-1">Password / PIN Saat Ini</label>
                          <input
                            type={showPasswords ? 'text' : 'password'}
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            placeholder="Masukkan password saat ini"
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[10px] font-bold text-stone-600 mb-1">Password / PIN Baru</label>
                            <input
                              type={showPasswords ? 'text' : 'password'}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="Minimal 4 karakter"
                              className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-stone-600 mb-1">Ulangi Password Baru</label>
                            <input
                              type={showPasswords ? 'text' : 'password'}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder="Ulangi password baru"
                              className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('card')}
                      className="px-4 py-2 rounded-xl border border-stone-300 text-stone-600 font-bold text-xs hover:bg-stone-100 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-400 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                    >
                      {isSaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>{isSaving ? 'Menyimpan ke MySQL...' : 'Simpan Perubahan'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 3: RIWAYAT BELANJA */}
          {activeTab === 'history' && (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex bg-stone-100 p-1 rounded-xl text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setHistoryFilter('all')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                      historyFilter === 'all' ? 'bg-white text-stone-900 shadow-2xs font-bold' : 'text-stone-600'
                    }`}
                  >
                    Semua ({orders.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryFilter('active')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                      historyFilter === 'active' ? 'bg-white text-stone-900 shadow-2xs font-bold' : 'text-stone-600'
                    }`}
                  >
                    Aktif
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryFilter('completed')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                      historyFilter === 'completed' ? 'bg-white text-stone-900 shadow-2xs font-bold' : 'text-stone-600'
                    }`}
                  >
                    Selesai
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {onRefreshOrders && member.isRegistered && (
                    <button
                      type="button"
                      onClick={() => onRefreshOrders()}
                      disabled={isLoadingOrders}
                      className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3 h-3 ${isLoadingOrders ? 'animate-spin' : ''}`} />
                      <span>Muat Ulang</span>
                    </button>
                  )}
                  {onOpenOrderHistory && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenOrderHistory();
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Lihat Penuh</span>
                    </button>
                  )}
                </div>
              </div>

              {isLoadingOrders && filteredOrders.length === 0 ? (
                <div className="py-10 text-center text-xs text-stone-500 flex flex-col items-center gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  <span>Memuat riwayat belanja dari database MySQL...</span>
                </div>
              ) : filteredOrders.length === 0 ? (
                <div className="bg-stone-50 border border-stone-200 rounded-2xl p-8 text-center space-y-2">
                  <Receipt className="w-10 h-10 text-stone-300 mx-auto" />
                  <h4 className="font-bold text-sm text-stone-800">Belum Ada Riwayat Belanja</h4>
                  <p className="text-[11px] text-stone-500 max-w-xs mx-auto">
                    {member.isRegistered
                      ? 'Transaksi yang Anda lakukan di domain utama maupun semua subdomain toko akan tampil otomatis di sini.'
                      : 'Masuk akun member untuk menampilkan riwayat belanja dari semua perangkat & subdomain.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOrders.map((order) => (
                    <div
                      key={order.id}
                      className="bg-white border border-stone-200 hover:border-blue-200 rounded-2xl p-3.5 space-y-2.5 shadow-2xs transition-all"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-bold text-stone-800 bg-stone-100 px-2 py-0.5 rounded">
                            {order.orderNumber}
                          </span>
                          <span className="text-[10px] text-stone-500">{formatDateTime(order.createdAt)}</span>
                        </div>
                        {getStatusBadge(order.status)}
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {order.items[0]?.product && (
                            <img
                              src={formatImageUrl(order.items[0].product.image)}
                              alt={order.items[0].product.name}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).src = getProductFallbackImage(
                                  order.items[0].product.name,
                                  order.items[0].product.category
                                );
                              }}
                              className="w-11 h-11 rounded-xl object-cover border border-stone-200 bg-stone-100 shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-stone-900 truncate">
                              {order.items[0]?.product?.name || 'Pesanan Toko'}
                              {order.items.length > 1 ? ` + ${order.items.length - 1} lainnya` : ''}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-stone-500">
                              <span className="inline-flex items-center gap-1 font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                                <StoreIcon className="w-2.5 h-2.5" />
                                {getStoreOriginLabel(order)}
                              </span>
                              <span>• {getDeliveryLabel(order.deliveryType)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[10px] text-stone-400 block">Total</span>
                          <span className="text-sm font-black text-blue-900">{formatRupiah(order.total)}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100">
                        {onReorder ? (
                          <button
                            type="button"
                            onClick={() => {
                              onReorder(order);
                              onClose();
                            }}
                            className="text-[11px] font-bold text-stone-700 hover:text-blue-700 flex items-center gap-1 py-1 px-2 rounded-lg hover:bg-stone-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Beli Lagi</span>
                          </button>
                        ) : (
                          <span />
                        )}
                        {onTrackOrder && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onTrackOrder(order);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <span>Lacak & Struk</span>
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-stone-100 bg-stone-50 flex items-center justify-between gap-2">
          {member.isRegistered ? (
            confirmLogout ? (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-stone-700">Keluar akun?</span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmLogout(false);
                    if (onLogout) onLogout();
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs cursor-pointer"
                >
                  Ya, Keluar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLogout(false)}
                  className="px-2.5 py-1.5 rounded-xl border border-stone-300 text-stone-600 font-bold text-xs hover:bg-stone-100 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmLogout(true)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 hover:text-red-700 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Akun</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onOpenAuth) onOpenAuth('signin');
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 text-amber-700" />
              <span>Masuk / Daftar Akun</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-stone-900 text-white font-bold text-xs hover:bg-black transition-all cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
