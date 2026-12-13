import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  Clock3,
  CloudUpload,
  ExternalLink,
  Eye,
  FileImage,
  GraduationCap,
  ImagePlus,
  Loader2,
  LogOut,
  Monitor,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  Users,
  UserX,
  Wallet,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BrandLogo } from '../components/BrandLogo';
import { ConfirmModal } from '../components/ConfirmModal';
import { ImageModal, type ReceiptMeta } from '../components/ImageModal';
import { StatusBadge } from '../components/StatusBadge';
import { AdminCharts } from '../components/admin/AdminCharts';
import { AdminLoginGate } from '../components/admin/AdminLoginGate';
import { dataSourceConfig, kasConfig } from '../config/kasConfig';
import {
  ApiUnauthorizedError,
  adminCreateExpense,
  adminDeleteExpense,
  adminDeletePayment,
  adminTriggerSheetsSync,
  adminUpdatePaymentStatus,
  adminUpdateTarif,
  adminUpdateUserStatus,
  adminVerify,
  fetchAdminDashboard,
  resolveMediaUrl,
} from '../services/kasApi';
import type {
  AccountStatus,
  AdminDashboardData,
  AdminPayment,
  ExpenseItem,
  PaymentStatus,
} from '../types/kas';
import { compressImageClientSide, type CompressedImageResult } from '../utils/compressImage';
import { formatDateOnly, formatDateTime, formatRupiah, formatTimeOnly } from '../utils/format';

const ADMIN_TOKEN_KEY = 'kas_ti26_admin_token';

type AdminTab = 'akun' | 'verifikasi' | 'pengeluaran' | 'analitik';
type PaymentFilter = 'semua' | PaymentStatus;
type UserFilter = 'semua' | AccountStatus;

type PendingConfirmAction =
  | { kind: 'cancel_approval'; payment: AdminPayment }
  | { kind: 'delete_payment'; payment: AdminPayment }
  | { kind: 'delete_expense'; expense: ExpenseItem };

export function AdminPage() {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(ADMIN_TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [verifyingAuth, setVerifyingAuth] = useState(Boolean(token));
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('akun');
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Tab 1: Users verification state
  const [userFilter, setUserFilter] = useState<UserFilter>('semua');
  const [userSearch, setUserSearch] = useState('');
  const [userBusyEmail, setUserBusyEmail] = useState<string | null>(null);

  // Tab 2: Payments verification state
  const [payFilter, setPayFilter] = useState<PaymentFilter>('semua');
  const [paySearch, setPaySearch] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Tab 3: Expense form & settings state
  const [keperluan, setKeperluan] = useState('');
  const [expNominal, setExpNominal] = useState('');
  const [expTanggal, setExpTanggal] = useState(() => new Date().toISOString().slice(0, 10));
  const [compressedNota, setCompressedNota] = useState<CompressedImageResult | null>(null);
  const [notaPreview, setNotaPreview] = useState<string | null>(null);
  const [notaCompressing, setNotaCompressing] = useState(false);
  const [expSubmitting, setExpSubmitting] = useState(false);
  const [expError, setExpError] = useState<string | null>(null);

  const [tarifInput, setTarifInput] = useState('');
  const [savingTarif, setSavingTarif] = useState(false);
  const [tarifMsg, setTarifMsg] = useState<string | null>(null);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [sheetsMsg, setSheetsMsg] = useState<string | null>(null);

  const [modalImage, setModalImage] = useState<{
    src: string;
    title: string;
    subtitle?: string;
    receiptMeta?: ReceiptMeta;
  } | null>(null);

  const handleLogout = useCallback(() => {
    try {
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch {
      // Ignore storage error
    }
    setToken(null);
    setDashboard(null);
  }, []);

  const handleLoginSuccess = (newToken: string) => {
    try {
      sessionStorage.setItem(ADMIN_TOKEN_KEY, newToken);
    } catch {
      // Ignore storage error
    }
    setToken(newToken);
  };

  const fetchDashboard = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setLoadingData(true);
      try {
        const data = await fetchAdminDashboard(token);
        setDashboard(data);
        setLastSyncedAt(new Date().toISOString());
        setTarifInput((prev) => (prev === '' ? String(data.settings.tarifDasar) : prev));
        setBannerError(null);
      } catch (err) {
        if (err instanceof ApiUnauthorizedError) {
          handleLogout();
        } else if (!silent) {
          setBannerError(err instanceof Error ? err.message : 'Gagal memuat dashboard.');
        }
      } finally {
        if (!silent) setLoadingData(false);
      }
    },
    [token, handleLogout]
  );

  useEffect(() => {
    if (!token) {
      setVerifyingAuth(false);
      return;
    }

    const currentToken = token;
    let active = true;

    async function verifySession() {
      setVerifyingAuth(true);
      try {
        const ok = await adminVerify(currentToken);
        if (!active) return;
        if (!ok) handleLogout();
      } catch {
        // Allow dashboard fetch to show error banner if offline
      } finally {
        if (active) setVerifyingAuth(false);
      }
    }

    void verifySession();

    return () => {
      active = false;
    };
  }, [token, handleLogout]);

  useEffect(() => {
    if (!token || verifyingAuth) return;
    void fetchDashboard(false);
    const pollInterval = dataSourceConfig.mode === 'sheets' ? 10000 : 4000;
    const id = window.setInterval(() => {
      void fetchDashboard(true);
    }, pollInterval);
    return () => window.clearInterval(id);
  }, [token, verifyingAuth, fetchDashboard]);

  useEffect(() => {
    return () => {
      if (notaPreview) URL.revokeObjectURL(notaPreview);
    };
  }, [notaPreview]);

  const filteredUsers = useMemo(() => {
    const list = dashboard?.users ?? [];
    const q = userSearch.trim().toLowerCase();
    return list.filter((u) => {
      if (userFilter !== 'semua' && u.accountStatus !== userFilter) return false;
      if (!q) return true;
      return (
        u.googleName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.nim || '').toLowerCase().includes(q)
      );
    });
  }, [dashboard?.users, userFilter, userSearch]);

  const filteredPayments = useMemo(() => {
    if (!dashboard) return [];
    const q = paySearch.trim().toLowerCase();
    return dashboard.payments.filter((p) => {
      if (payFilter !== 'semua' && p.status !== payFilter) return false;
      if (!q) return true;
      return (
        p.nama.toLowerCase().includes(q) ||
        p.nim.toLowerCase().includes(q) ||
        p.keterangan.toLowerCase().includes(q) ||
        (p.userEmail || '').toLowerCase().includes(q)
      );
    });
  }, [dashboard, payFilter, paySearch]);

  const handleUpdateUserStatus = async (email: string, status: AccountStatus) => {
    if (!token) return;
    setUserBusyEmail(email);
    setBannerError(null);
    try {
      await adminUpdateUserStatus(token, email, status);
      await fetchDashboard(true);
    } catch (err) {
      if (err instanceof ApiUnauthorizedError) handleLogout();
      else setBannerError(err instanceof Error ? err.message : 'Gagal mengubah status akun.');
    } finally {
      setUserBusyEmail(null);
    }
  };

  const updatePaymentStatus = async (id: string, status: PaymentStatus) => {
    if (!token) return;
    setActionBusyId(id);
    setBannerError(null);
    try {
      await adminUpdatePaymentStatus(token, id, status);
      await fetchDashboard(true);
    } catch (err) {
      if (err instanceof ApiUnauthorizedError) handleLogout();
      else setBannerError(err instanceof Error ? err.message : 'Gagal mengubah status.');
    } finally {
      setActionBusyId(null);
    }
  };

  const executeConfirmAction = async () => {
    if (!token || !confirmAction) return;
    setConfirmBusy(true);
    setBannerError(null);
    try {
      if (confirmAction.kind === 'cancel_approval') {
        await adminUpdatePaymentStatus(token, confirmAction.payment.id, 'cancelled');
      } else if (confirmAction.kind === 'delete_payment') {
        await adminDeletePayment(token, confirmAction.payment.id);
      } else if (confirmAction.kind === 'delete_expense') {
        await adminDeleteExpense(token, confirmAction.expense.id);
      }
      setConfirmAction(null);
      await fetchDashboard(true);
    } catch (err) {
      if (err instanceof ApiUnauthorizedError) handleLogout();
      else setBannerError(err instanceof Error ? err.message : 'Gagal memproses aksi.');
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleNotaChange = async (e: ChangeEvent<HTMLInputElement>) => {
    setExpError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setExpError('Foto nota harus berformat JPG, PNG, atau WEBP.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setExpError('Ukuran foto nota maksimal 15MB sebelum kompresi.');
      return;
    }

    setNotaCompressing(true);
    try {
      const compressed = await compressImageClientSide(file);
      if (notaPreview) URL.revokeObjectURL(notaPreview);
      setCompressedNota(compressed);
      setNotaPreview(URL.createObjectURL(compressed.file));
    } catch (err) {
      setExpError(err instanceof Error ? err.message : 'Gagal mengompresi foto nota.');
    } finally {
      setNotaCompressing(false);
    }
  };

  const handleCreateExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setExpError(null);

    const nominalVal = Number(expNominal.replace(/\D/g, ''));
    if (keperluan.trim().length < 2) {
      setExpError('Keperluan pengeluaran wajib diisi.');
      return;
    }
    if (!Number.isFinite(nominalVal) || nominalVal <= 0) {
      setExpError('Nominal pengeluaran harus lebih dari 0.');
      return;
    }

    setExpSubmitting(true);
    try {
      await adminCreateExpense(token, {
        keperluan: keperluan.trim(),
        nominal: nominalVal,
        tanggal: expTanggal,
        compressedNota,
      });

      setKeperluan('');
      setExpNominal('');
      if (notaPreview) URL.revokeObjectURL(notaPreview);
      setCompressedNota(null);
      setNotaPreview(null);
      await fetchDashboard(true);
    } catch (err) {
      if (err instanceof ApiUnauthorizedError) handleLogout();
      else setExpError(err instanceof Error ? err.message : 'Gagal menyimpan pengeluaran.');
    } finally {
      setExpSubmitting(false);
    }
  };

  const handleUpdateTarif = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setTarifMsg(null);
    const val = Number(tarifInput.replace(/\D/g, ''));
    if (!Number.isFinite(val) || val < 1000) {
      setTarifMsg('Tarif minimal Rp 1.000.');
      return;
    }

    setSavingTarif(true);
    try {
      await adminUpdateTarif(token, val);
      setTarifMsg('Tarif kas berhasil diperbarui.');
      await fetchDashboard(true);
    } catch (err) {
      if (err instanceof ApiUnauthorizedError) handleLogout();
      else setTarifMsg(err instanceof Error ? err.message : 'Gagal memperbarui tarif.');
    } finally {
      setSavingTarif(false);
    }
  };

  const handleManualSheetsSync = async () => {
    if (!token) return;
    setSyncingSheets(true);
    setSheetsMsg(null);
    try {
      await adminTriggerSheetsSync(token);
      setSheetsMsg('Sinkronisasi penuh ke Google Sheets berhasil.');
      await fetchDashboard(true);
    } catch (err) {
      if (err instanceof ApiUnauthorizedError) handleLogout();
      else setSheetsMsg(err instanceof Error ? err.message : 'Sinkronisasi gagal.');
    } finally {
      setSyncingSheets(false);
    }
  };

  if (verifyingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center font-mono text-sm font-semibold text-[#64748B]">
        Memeriksa sesi bendahara...
      </div>
    );
  }

  if (!token) {
    return <AdminLoginGate onSuccess={handleLoginSuccess} />;
  }

  const summary = dashboard?.summary;
  const learningStats = dashboard?.learningStats;

  return (
    <div className="min-h-screen text-[#0F172A]">
      {/* Floating Header Dashboard */}
      <div className="sticky top-3 z-30 px-4 sm:px-6">
        <header className="mx-auto mt-3 flex max-w-7xl flex-col gap-3 rounded-2xl border border-[#E2E8F0] bg-white/95 px-4 py-3 shadow-sm backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <BrandLogo size={38} />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-heading text-base font-extrabold text-[#0F172A]">
                  Ruang Bendahara {kasConfig.singkatanLogo}
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#047857]">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#10B981]" />
                  {dataSourceConfig.mode === 'sheets' ? 'Mode Google Sheets' : 'Live Sync Aktif'}
                </span>
              </div>
              <p className="font-numeric text-[11px] text-[#64748B]">
                Bendahara: {kasConfig.bendaharaNama}
                {lastSyncedAt ? ` • Update ${formatTimeOnly(lastSyncedAt)}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link to="/" className="tech-btn-secondary px-3 py-1.5 text-xs">
              <ExternalLink className="h-3.5 w-3.5 text-[#2563EB]" />
              Halaman Publik
            </Link>
            <button
              type="button"
              onClick={() => void fetchDashboard(false)}
              disabled={loadingData}
              className="tech-btn-secondary px-3 py-1.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#06B6D4] ${loadingData ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </header>
      </div>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {bannerError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            {bannerError}
          </div>
        )}

        {/* 4 Kartu Statistik Utama */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#1E293B] bg-[#0F172A] p-5 text-white shadow-md">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#38BDF8]">
                Sisa Saldo Kas
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-[#38BDF8]">
                <Wallet className="h-4 w-4" />
              </span>
            </div>
            <p className="font-numeric mt-3 text-2xl font-extrabold text-white">
              {summary ? formatRupiah(summary.sisaSaldo) : '...'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Tarif aktif: {summary ? `${formatRupiah(summary.tarifDasar)} / bulan` : '...'}
            </p>
          </div>

          <div className="tech-card bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                Pemasukan Terverifikasi
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#10B981]">
                <ArrowDownLeft className="h-4 w-4" />
              </span>
            </div>
            <p className="font-numeric mt-3 text-2xl font-extrabold text-[#0F172A]">
              {summary ? formatRupiah(summary.totalPemasukanVerified) : '...'}
            </p>
            <p className="mt-1 text-xs font-medium text-[#64748B]">
              {summary?.pendingCount ?? 0} menunggu &bull; {summary?.cancelledCount ?? 0} dibatalkan
            </p>
          </div>

          <div className="tech-card bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                Total Pengeluaran
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </div>
            <p className="font-numeric mt-3 text-2xl font-extrabold text-[#0F172A]">
              {summary ? formatRupiah(summary.totalPengeluaran) : '...'}
            </p>
            <p className="mt-1 text-xs font-medium text-[#64748B]">
              {dashboard?.expenses.length ?? 0} transaksi keluar
            </p>
          </div>

          <div className="tech-card bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                Akun Mahasiswa Google
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <p className="font-numeric mt-3 text-2xl font-extrabold text-[#0F172A]">
              {summary ? `${summary.verifiedUsersCount} / ${summary.totalUsersCount}` : '...'}
            </p>
            <p className="mt-1 text-xs font-medium text-[#64748B]">
              {summary?.pendingUsersCount ?? 0} menunggu verifikasi akun
            </p>
          </div>
        </section>

        {/* 4 Tabs Navigation */}
        <section className="tech-card overflow-hidden bg-white">
          <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={() => setActiveTab('akun')}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === 'akun'
                  ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                  : 'border-transparent bg-white text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
              }`}
            >
              <UserCheck className="h-4 w-4" />
              Verifikasi Akun Mahasiswa
              {(summary?.pendingUsersCount ?? 0) > 0 && (
                <span className="font-numeric rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-[#0F172A]">
                  {summary?.pendingUsersCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('verifikasi')}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === 'verifikasi'
                  ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                  : 'border-transparent bg-white text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              Verifikasi Pembayaran Kas
              {(summary?.pendingCount ?? 0) > 0 && (
                <span className="font-numeric rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-[#0F172A]">
                  {summary?.pendingCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('pengeluaran')}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === 'pengeluaran'
                  ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                  : 'border-transparent bg-white text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
              }`}
            >
              <Settings className="h-4 w-4" />
              Pengeluaran &amp; Nota
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('analitik')}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === 'analitik'
                  ? 'border-[#0F172A] bg-[#0F172A] text-[#38BDF8] shadow-sm'
                  : 'border-transparent bg-white text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
              }`}
            >
              <Activity className="h-4 w-4" />
              Analitik &amp; Grafik Real-Time
            </button>
          </div>

          {/* TAB 1: VERIFIKASI AKUN MAHASISWA (USERS) */}
          {activeTab === 'akun' && (
            <div className="p-4 sm:p-6">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'semua', label: 'Semua' },
                      { id: 'pending', label: 'Menunggu Verifikasi' },
                      { id: 'verified', label: 'Terverifikasi' },
                      { id: 'rejected', label: 'Ditolak / Dicabut' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setUserFilter(item.id)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        userFilter === item.id
                          ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Cari nama Google, email, NIM..."
                  className="tech-input w-full bg-[#F8FAFC] px-3.5 py-2 text-sm focus:bg-white sm:w-64"
                />
              </div>

              {filteredUsers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center text-sm text-[#64748B]">
                  Belum ada pendaftar Google Sign-In yang sesuai filter.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                        <th className="px-4 py-3">Mahasiswa (Google)</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">NIM</th>
                        <th className="px-4 py-3">Waktu Daftar</th>
                        <th className="px-4 py-3">Belajar</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Hak Akses</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {filteredUsers.map((u) => {
                        const busy = userBusyEmail === u.email;
                        return (
                          <tr key={u.email} className="hover:bg-[#F8FAFC]">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                {u.avatarUrl ? (
                                  <img
                                    src={u.avatarUrl}
                                    alt={u.googleName}
                                    referrerPolicy="no-referrer"
                                    className="h-8 w-8 rounded-lg border border-[#E2E8F0] object-cover"
                                  />
                                ) : (
                                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] font-heading text-xs font-bold text-white">
                                    {u.googleName.charAt(0).toUpperCase()}
                                  </div>
                                )}
                                <span className="font-semibold text-[#0F172A]">{u.googleName}</span>
                              </div>
                            </td>
                            <td className="font-mono px-4 py-3 text-xs text-[#475569]">
                              {u.email}
                            </td>
                            <td className="font-numeric px-4 py-3 text-xs font-semibold text-[#0F172A]">
                              {u.nim || <span className="text-[#94A3B8]">Belum diisi</span>}
                            </td>
                            <td className="font-numeric whitespace-nowrap px-4 py-3 text-xs text-[#64748B]">
                              {formatDateTime(u.createdAt)}
                            </td>
                            <td className="font-numeric whitespace-nowrap px-4 py-3 text-xs text-[#475569]">
                              {u.xp} XP &bull; {u.gamesPlayed}x
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              {u.accountStatus === 'verified' ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#047857]">
                                  <CheckCircle2 className="h-3 w-3 text-[#10B981]" />
                                  Terverifikasi
                                </span>
                              ) : u.accountStatus === 'rejected' ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-700">
                                  <UserX className="h-3 w-3" />
                                  Ditolak / Dicabut
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-800">
                                  <Clock3 className="h-3 w-3" />
                                  Pending
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {u.accountStatus !== 'verified' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleUpdateUserStatus(u.email, 'verified')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#10B981] px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#059669] disabled:opacity-50"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    Verifikasi Akun
                                  </button>
                                )}
                                {u.accountStatus !== 'rejected' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleUpdateUserStatus(u.email, 'rejected')}
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                    {u.accountStatus === 'verified' ? 'Cabut Akses' : 'Tolak'}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: VERIFIKASI & KELOLA PEMBAYARAN KAS */}
          {activeTab === 'verifikasi' && (
            <div className="p-4 sm:p-6">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'semua', label: 'Semua' },
                      { id: 'pending', label: 'Menunggu Dicek' },
                      { id: 'verified', label: 'Terverifikasi' },
                      { id: 'cancelled', label: 'Dibatalkan' },
                      { id: 'rejected', label: 'Ditolak' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPayFilter(item.id)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        payFilter === item.id
                          ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={paySearch}
                  onChange={(e) => setPaySearch(e.target.value)}
                  placeholder="Cari nama, NIM, email, keterangan..."
                  className="tech-input w-full bg-[#F8FAFC] px-3.5 py-2 text-sm focus:bg-white sm:w-64"
                />
              </div>

              {filteredPayments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center text-sm text-[#64748B]">
                  Belum ada data pembayaran yang sesuai.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                        <th className="px-4 py-3">Waktu</th>
                        <th className="px-4 py-3">Mahasiswa</th>
                        <th className="px-4 py-3">Keterangan</th>
                        <th className="px-4 py-3 text-right">Nominal</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Bukti</th>
                        <th className="px-4 py-3 text-right">Kontrol Admin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {filteredPayments.map((p) => {
                        const busy = actionBusyId === p.id;
                        return (
                          <tr key={p.id} className="hover:bg-[#F8FAFC]">
                            <td className="font-numeric whitespace-nowrap px-4 py-3 text-xs text-[#64748B]">
                              {formatDateTime(p.createdAt)}
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-bold text-[#0F172A]">{p.nama}</p>
                              <p className="font-numeric text-xs text-[#475569]">{p.nim}</p>
                              {p.userEmail && (
                                <p className="font-mono text-[10px] text-[#2563EB]">
                                  {p.userEmail}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-[#475569]">{p.keterangan}</td>
                            <td className="font-numeric whitespace-nowrap px-4 py-3 text-right font-extrabold text-[#0F172A]">
                              {formatRupiah(p.nominal)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <StatusBadge status={p.status} />
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              {p.buktiUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setModalImage({
                                      src: resolveMediaUrl(p.buktiUrl),
                                      title: `Bukti Transfer — ${p.nama}`,
                                      subtitle: `NIM ${p.nim} • ${formatRupiah(p.nominal)} • ${p.keterangan}`,
                                      receiptMeta: {
                                        badge: 'BUKTI TRANSFER MAHASISWA',
                                        tanggal: formatDateTime(p.createdAt),
                                        keperluan: `${p.nama} (${p.nim}) — ${p.keterangan}`,
                                        nominal: `+ ${formatRupiah(p.nominal)}`,
                                      },
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#0F172A] shadow-sm transition hover:border-[#2563EB]/40 hover:bg-[#EFF6FF] hover:text-[#2563EB]"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  Lihat Bukti
                                </button>
                              ) : (
                                <span className="font-mono text-xs text-[#94A3B8]">-</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {p.status !== 'verified' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void updatePaymentStatus(p.id, 'verified')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#10B981] px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#059669] disabled:opacity-50"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    {p.status === 'pending' ? 'Approve' : 'Setujui Ulang'}
                                  </button>
                                )}

                                {p.status === 'verified' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      setConfirmAction({ kind: 'cancel_approval', payment: p })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                                  >
                                    <Ban className="h-3.5 w-3.5 text-rose-600" />
                                    Batalkan Persetujuan
                                  </button>
                                )}

                                {p.status === 'pending' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void updatePaymentStatus(p.id, 'rejected')}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#475569] hover:bg-slate-200 disabled:opacity-50"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                    Tolak
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    setConfirmAction({ kind: 'delete_payment', payment: p })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-600 hover:text-white disabled:opacity-50"
                                  aria-label="Hapus permanen pembayaran"
                                  title="Hapus Permanen"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: KELOLA PENGELUARAN & NOTA */}
          {activeTab === 'pengeluaran' && (
            <div className="space-y-6 p-4 sm:p-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Form Input Pengeluaran */}
                <form
                  onSubmit={handleCreateExpense}
                  className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 lg:col-span-7"
                >
                  <h3 className="font-heading text-sm font-bold text-[#0F172A]">
                    Catat Pengeluaran Kas Baru
                  </h3>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Foto nota otomatis dikompresi (&lt;180KB) di browser dan tampil di Catatan Kas.
                  </p>

                  {expError && (
                    <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                      {expError}
                    </div>
                  )}

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#0F172A]">
                        Keperluan <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={keperluan}
                        onChange={(e) => setKeperluan(e.target.value)}
                        placeholder="Contoh: Cetak spanduk & air mineral rapat letting"
                        className="tech-input mt-1 w-full px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A]">
                        Nominal (Rp) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={expNominal}
                        onChange={(e) => setExpNominal(e.target.value.replace(/\D/g, ''))}
                        placeholder="50000"
                        className="tech-input font-numeric mt-1 w-full px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A]">
                        Tanggal Pengeluaran
                      </label>
                      <input
                        type="date"
                        value={expTanggal}
                        onChange={(e) => setExpTanggal(e.target.value)}
                        className="tech-input font-numeric mt-1 w-full px-3 py-2 text-sm"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#0F172A]">
                        Upload Foto Nota / Struk (Opsional)
                      </label>
                      <div className="mt-1 flex flex-wrap items-center gap-3">
                        <label className="tech-btn-secondary cursor-pointer px-3 py-2 text-xs">
                          <ImagePlus className="h-4 w-4 text-[#2563EB]" />
                          {notaCompressing
                            ? 'Mengompresi...'
                            : compressedNota
                              ? `${compressedNota.file.name} (${Math.round(
                                  compressedNota.compressedBytes / 1024
                                )} KB)`
                              : 'Pilih foto nota'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handleNotaChange}
                            className="sr-only"
                          />
                        </label>
                        {notaPreview && (
                          <button
                            type="button"
                            onClick={() => {
                              URL.revokeObjectURL(notaPreview);
                              setCompressedNota(null);
                              setNotaPreview(null);
                            }}
                            className="text-xs font-semibold text-rose-600 hover:underline"
                          >
                            Hapus foto
                          </button>
                        )}
                      </div>
                      {notaPreview && (
                        <img
                          src={notaPreview}
                          alt="Pratinjau nota"
                          className="mt-2 max-h-36 rounded-xl border border-[#E2E8F0] bg-white object-contain p-1"
                        />
                      )}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={expSubmitting || notaCompressing}
                    className="tech-btn-primary mt-4 px-4 py-2.5"
                  >
                    {expSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Simpan Pengeluaran
                  </button>
                </form>

                {/* Pengaturan Cepat & Integrasi Google Sheets */}
                <div className="space-y-4 lg:col-span-5">
                  <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
                    <h3 className="font-heading text-sm font-bold text-[#0F172A]">
                      Pengaturan Cepat Kas
                    </h3>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      Atur nominal tarif dasar iuran per bulan yang tampil di kalkulator bayar.
                    </p>

                    <form onSubmit={handleUpdateTarif} className="mt-4 space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#0F172A]">
                          Tarif Kas Dasar (Rp / bulan)
                        </label>
                        <div className="mt-1 flex gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={tarifInput}
                            onChange={(e) => setTarifInput(e.target.value.replace(/\D/g, ''))}
                            className="tech-input font-numeric w-full px-3 py-2 text-sm font-bold"
                          />
                          <button
                            type="submit"
                            disabled={savingTarif}
                            className="tech-btn-primary shrink-0 px-3.5 py-2 text-xs"
                          >
                            {savingTarif ? 'Menyimpan...' : 'Simpan'}
                          </button>
                        </div>
                        {tarifMsg && (
                          <p className="mt-1.5 text-xs font-semibold text-[#10B981]">{tarifMsg}</p>
                        )}
                      </div>
                    </form>

                    <div className="mt-4 space-y-1.5 border-t border-dashed border-[#E2E8F0] pt-3 text-xs text-[#475569]">
                      <div className="flex justify-between gap-2">
                        <span>URL Rahasia Admin</span>
                        <span className="font-numeric font-bold text-[#0F172A]">
                          {kasConfig.adminRoute}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Path QRIS Aktif</span>
                        <span className="font-numeric font-bold text-[#0F172A]">
                          {kasConfig.qrisImagePath}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card Sinkronisasi Google Sheets */}
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#EFF6FF]/60 p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-heading text-sm font-bold text-[#0F172A]">
                        Integrasi Google Sheets
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          dataSourceConfig.mode === 'sheets' || dashboard?.sheetsSync?.configured
                            ? 'bg-[#ECFDF5] text-[#047857]'
                            : 'bg-white text-[#64748B]'
                        }`}
                      >
                        {dataSourceConfig.mode === 'sheets'
                          ? 'Direct Sheets'
                          : dashboard?.sheetsSync?.configured
                            ? 'Webhook Aktif'
                            : 'Belum Aktif'}
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
                      {dataSourceConfig.mode === 'sheets'
                        ? 'Aplikasi terhubung langsung ke Google Sheets & Google Drive.'
                        : dashboard?.sheetsSync?.configured
                          ? 'Setiap input bayar, verifikasi akun, progress belajar, dan pengeluaran otomatis tersinkron ke Google Sheets.'
                          : 'Sinkronisasi otomatis Google Sheets belum diaktifkan pada server saat ini.'}
                    </p>

                    {dashboard?.sheetsSync?.lastError && (
                      <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-rose-700">
                        Error terakhir: {dashboard.sheetsSync.lastError}
                      </p>
                    )}

                    {dataSourceConfig.mode === 'backend' && (
                      <button
                        type="button"
                        disabled={syncingSheets || !dashboard?.sheetsSync?.configured}
                        onClick={() => void handleManualSheetsSync()}
                        className="tech-btn-secondary mt-3 px-3.5 py-2 text-xs"
                      >
                        {syncingSheets ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CloudUpload className="h-3.5 w-3.5 text-[#2563EB]" />
                        )}
                        Sync Penuh ke Google Sheets
                      </button>
                    )}
                    {sheetsMsg && (
                      <p className="mt-2 text-xs font-semibold text-[#10B981]">{sheetsMsg}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Tabel Riwayat Pengeluaran */}
              <div>
                <h3 className="mb-3 font-heading text-sm font-bold text-[#0F172A]">
                  Riwayat Pengeluaran Tercatat
                </h3>

                {!dashboard || dashboard.expenses.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center text-sm text-[#64748B]">
                    Belum ada pengeluaran yang dicatat.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                          <th className="px-4 py-3">Tanggal</th>
                          <th className="px-4 py-3">Keperluan</th>
                          <th className="px-4 py-3 text-right">Nominal</th>
                          <th className="px-4 py-3">Nota</th>
                          <th className="px-4 py-3 text-right">Hapus</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] bg-white">
                        {dashboard.expenses.map((exp) => (
                          <tr key={exp.id} className="hover:bg-[#F8FAFC]">
                            <td className="font-numeric whitespace-nowrap px-4 py-3 text-xs text-[#64748B]">
                              {formatDateOnly(exp.tanggal)}
                            </td>
                            <td className="px-4 py-3 font-bold text-[#0F172A]">{exp.keperluan}</td>
                            <td className="font-numeric whitespace-nowrap px-4 py-3 text-right font-extrabold text-rose-600">
                              - {formatRupiah(exp.nominal)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              {exp.notaUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setModalImage({
                                      src: resolveMediaUrl(exp.notaUrl!),
                                      title: `Nota Pengeluaran`,
                                      subtitle: `${formatDateOnly(exp.tanggal)} • ${formatRupiah(
                                        exp.nominal
                                      )}`,
                                      receiptMeta: {
                                        badge: 'KUITANSI PENGELUARAN',
                                        tanggal: formatDateOnly(exp.tanggal),
                                        keperluan: exp.keperluan,
                                        nominal: `- ${formatRupiah(exp.nominal)}`,
                                      },
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-[#0F172A] hover:border-[#2563EB]/40 hover:bg-[#EFF6FF] hover:text-[#2563EB]"
                                >
                                  <FileImage className="h-3.5 w-3.5" />
                                  Lihat Nota
                                </button>
                              ) : (
                                <span className="font-mono text-xs text-[#94A3B8]">-</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmAction({ kind: 'delete_expense', expense: exp })
                                }
                                className="rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                                aria-label="Hapus pengeluaran"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: ANALITIK PENGUNJUNG, STATISTIK BELAJAR & GRAFIK REAL-TIME */}
          {activeTab === 'analitik' && (
            <div className="space-y-6 p-4 sm:p-6">
              {dashboard && <AdminCharts charts={dashboard.charts} />}

              {/* Statistik Belajar Mahasiswa */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 lg:col-span-7">
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h3 className="font-heading text-sm font-bold text-[#0F172A]">
                        Statistik Belajar Mahasiswa (IT Arcade)
                      </h3>
                      <p className="text-xs text-[#64748B]">
                        {learningStats
                          ? `${learningStats.totalLearners} pembelajar aktif • ${learningStats.totalGamesPlayed} sesi • Rata-rata akurasi ${learningStats.averageAccuracy}%`
                          : 'Memuat statistik belajar...'}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#2563EB]">
                      <GraduationCap className="h-3.5 w-3.5" />
                      {learningStats?.totalXpDistributed ?? 0} Total XP
                    </span>
                  </div>

                  <div className="h-52 w-full rounded-xl border border-[#E2E8F0] bg-white p-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={learningStats?.byCategory ?? []}
                        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                        <XAxis
                          dataKey="category"
                          tick={{ fontSize: 11, fill: '#475569' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#475569' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip />
                        <Bar dataKey="count" name="Sesi Main" fill="#2563EB" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 lg:col-span-5">
                  <h3 className="font-heading text-sm font-bold text-[#0F172A]">
                    Top Mahasiswa Pembelajar (XP)
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Peringkat XP dari kuis &amp; latihan TensorFlow.js
                  </p>

                  {!learningStats || learningStats.topLearners.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
                      Belum ada mahasiswa yang menyimpan progres belajar.
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {learningStats.topLearners.map((learner, idx) => (
                        <div
                          key={learner.email}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-[#0F172A]">
                              #{idx + 1} {learner.googleName}
                            </p>
                            <p className="truncate font-mono text-[10px] text-[#64748B]">
                              {learner.nim || learner.email} &bull; {learner.gamesPlayed}x main
                            </p>
                          </div>
                          <span className="font-numeric shrink-0 rounded-lg bg-[#0F172A] px-2.5 py-1 text-xs font-bold text-[#38BDF8]">
                            {learner.xp} XP
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Log Aktivitas Pengunjung */}
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-heading text-sm font-bold text-[#0F172A]">
                      Live Feed Aktivitas Pengunjung
                    </h3>
                    <p className="text-xs text-[#64748B]">
                      {summary
                        ? `${summary.uniqueVisitorsToday} pengunjung unik hari ini (${summary.totalActivitiesToday} aktivitas • ${summary.totalVisitorsAllTime} total sesi)`
                        : 'Log aktivitas browser real-time'}
                    </p>
                  </div>
                  <span className="font-numeric rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-bold text-[#0F172A]">
                    {dashboard?.analytics.length ?? 0} log tercatat
                  </span>
                </div>

                {!dashboard || dashboard.analytics.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center text-sm text-[#64748B]">
                    Belum ada aktivitas pengunjung yang tercatat.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                          <th className="px-4 py-3">Jam Akses</th>
                          <th className="px-4 py-3">Halaman</th>
                          <th className="px-4 py-3">Aksi Pengunjung</th>
                          <th className="px-4 py-3">Perangkat</th>
                          <th className="px-4 py-3">Sesi &amp; Riwayat Bayar Terkait</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {dashboard.analytics.map((evt) => {
                          const related = dashboard.sessionPayments[evt.sessionId] ?? [];
                          const actionBadge =
                            evt.action === 'submit_payment'
                              ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                              : evt.action === 'download_qris'
                                ? 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]'
                                : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]';

                          return (
                            <tr key={evt.id} className="hover:bg-[#F8FAFC]">
                              <td className="font-numeric whitespace-nowrap px-4 py-3 text-xs text-[#64748B]">
                                <div className="font-semibold text-[#0F172A]">
                                  {formatTimeOnly(evt.timestamp)}
                                </div>
                                <div className="text-[11px] text-[#94A3B8]">
                                  {formatDateOnly(evt.timestamp)}
                                </div>
                              </td>
                              <td className="font-numeric whitespace-nowrap px-4 py-3 text-xs font-bold text-[#0F172A]">
                                {evt.page}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`inline-block rounded-md border px-2.5 py-0.5 text-xs font-semibold ${actionBadge}`}
                                >
                                  {evt.label}
                                </span>
                                {(evt.nama || evt.nim) && (
                                  <p className="mt-1 text-xs font-medium text-[#475569]">
                                    {evt.nama} {evt.nim ? `(${evt.nim})` : ''}
                                  </p>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-xs text-[#475569]">
                                <span className="inline-flex items-center gap-1.5 font-medium">
                                  {evt.deviceType === 'Mobile' ? (
                                    <Smartphone className="h-3.5 w-3.5 text-[#2563EB]" />
                                  ) : (
                                    <Monitor className="h-3.5 w-3.5 text-[#64748B]" />
                                  )}
                                  {evt.deviceType} &bull; {evt.browser}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-xs">
                                <span className="font-numeric text-[11px] text-[#94A3B8]">
                                  {evt.sessionId}
                                </span>
                                {related.length > 0 ? (
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {related.map((rp) => (
                                      <span
                                        key={rp.id}
                                        className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0F172A]"
                                      >
                                        {rp.nama}:{' '}
                                        <span className="font-numeric text-[#10B981]">
                                          {formatRupiah(rp.nominal)}
                                        </span>
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                                    Belum ada setoran dari sesi ini
                                  </p>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      <ImageModal
        src={modalImage?.src ?? null}
        title={modalImage?.title ?? ''}
        subtitle={modalImage?.subtitle}
        receiptMeta={modalImage?.receiptMeta}
        onClose={() => setModalImage(null)}
      />

      <ConfirmModal
        open={Boolean(confirmAction)}
        busy={confirmBusy}
        variant={confirmAction?.kind === 'cancel_approval' ? 'warning' : 'danger'}
        title={
          confirmAction?.kind === 'cancel_approval'
            ? 'Batalkan Persetujuan Pembayaran?'
            : confirmAction?.kind === 'delete_payment'
              ? 'Hapus Permanen Data Pembayaran?'
              : 'Hapus Permanen Data Pengeluaran?'
        }
        description={
          confirmAction?.kind === 'cancel_approval'
            ? 'Status transaksi akan berubah menjadi "Dibatalkan (Tidak Valid)" dan Sisa Saldo Kas otomatis berkurang sesuai nominal pembayaran ini.'
            : confirmAction?.kind === 'delete_payment'
              ? 'Data transaksi ini beserta file foto bukti transfernya akan dihapus permanen dan tidak bisa dikembalikan.'
              : 'Data pengeluaran ini beserta file nota (jika ada) akan dihapus permanen dan Sisa Saldo Kas akan disesuaikan.'
        }
        highlightText={
          confirmAction?.kind === 'delete_expense'
            ? `${confirmAction.expense.keperluan} • ${formatRupiah(confirmAction.expense.nominal)}`
            : confirmAction
              ? `${confirmAction.payment.nama} (${confirmAction.payment.nim}) • ${formatRupiah(
                  confirmAction.payment.nominal
                )}`
              : undefined
        }
        confirmLabel={
          confirmAction?.kind === 'cancel_approval'
            ? 'Ya, Batalkan Persetujuan'
            : 'Ya, Hapus Permanen'
        }
        onConfirm={() => void executeConfirmAction()}
        onCancel={() => !confirmBusy && setConfirmAction(null)}
      />
    </div>
  );
}
