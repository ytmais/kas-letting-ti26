import {
  ArrowDownLeft,
  ArrowUpDown,
  ArrowUpRight,
  CheckCircle2,
  FileImage,
  Info,
  Lock,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { ImageModal, type ReceiptMeta } from '../components/ImageModal';
import { PublicLayout } from '../components/PublicLayout';
import { StatusBadge } from '../components/StatusBadge';
import { UserSessionPill } from '../components/UserStatusBadge';
import { useAuth } from '../context/AuthContext';
import { useTrackPageView } from '../hooks/useAnalytics';
import { fetchPublicLedger, resolveMediaUrl } from '../services/kasApi';
import type { ExpenseItem, KasSummary, PublicPayment } from '../types/kas';
import { formatDateOnly, formatDateTime, formatRupiah } from '../utils/format';
import { maskName, maskNim } from '../utils/maskIdentity';
import { isValidNim } from '../utils/sanitize';

type LedgerFilter = 'semua' | 'masuk' | 'keluar';
type SortOrder = 'asc' | 'desc';

type LedgerRow =
  | {
      kind: 'masuk';
      id: string;
      seqNum: number;
      isFirstPayment: boolean;
      isLatestPayment: boolean;
      sortTime: number;
      tanggalLabel: string;
      displayNama: string;
      displayNim: string;
      rawNama: string;
      rawNim: string;
      keterangan: string;
      nominal: number;
      status: PublicPayment['status'];
    }
  | {
      kind: 'keluar';
      id: string;
      sortTime: number;
      tanggalLabel: string;
      displayNama: string;
      displayNim: string;
      rawNama: string;
      rawNim: string;
      keterangan: string;
      nominal: number;
      notaUrl?: string;
    };

export function CatatanPage() {
  useTrackPageView('/catatan', 'Membuka halaman catatan kas');
  const { user, userToken, updateNim, refreshUser } = useAuth();

  const [summary, setSummary] = useState<KasSummary | null>(null);
  const [payments, setPayments] = useState<PublicPayment[]>([]);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [canViewFullIdentity, setCanViewFullIdentity] = useState(false);
  const [viewerStatus, setViewerStatus] = useState<'guest' | 'pending' | 'verified' | 'rejected'>(
    'guest'
  );
  const [loading, setLoading] = useState(true);

  const [nimDraft, setNimDraft] = useState('');
  const [savingNim, setSavingNim] = useState(false);
  const [nimMsg, setNimMsg] = useState<string | null>(null);

  const [filter, setFilter] = useState<LedgerFilter>('semua');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  const [search, setSearch] = useState('');
  const [notaModal, setNotaModal] = useState<{
    src: string;
    title: string;
    receiptMeta: ReceiptMeta;
  } | null>(null);

  useEffect(() => {
    if (!user || !userToken) {
      setNimDraft('');
      setNimMsg(null);
      setCanViewFullIdentity(false);
      setViewerStatus('guest');
    }
  }, [user, userToken]);

  useEffect(() => {
    let active = true;

    async function loadLedger() {
      setLoading(true);
      try {
        const data = await fetchPublicLedger(userToken);
        if (!active) return;
        const resolvedStatus = userToken ? data.viewerStatus || 'guest' : 'guest';
        setViewerStatus(resolvedStatus);
        const verifiedAccess =
          Boolean(userToken) &&
          Boolean(data.canViewFullIdentity) &&
          (resolvedStatus === 'verified' || user?.accountStatus === 'verified');
        setCanViewFullIdentity(verifiedAccess);
        setSummary(data.summary ?? null);
        setPayments(Array.isArray(data.payments) ? data.payments : []);
        setExpenses(Array.isArray(data.expenses) ? data.expenses : []);

        if (
          userToken &&
          user &&
          resolvedStatus !== 'guest' &&
          resolvedStatus !== user.accountStatus
        ) {
          void refreshUser();
        }
      } catch {
        // Fallback to empty ledger
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadLedger();

    return () => {
      active = false;
    };
  }, [userToken, user, refreshUser]);

  const handleSaveNim = async (e: FormEvent) => {
    e.preventDefault();
    setNimMsg(null);
    if (!isValidNim(nimDraft)) {
      setNimMsg('NIM wajib angka 6–15 digit.');
      return;
    }
    setSavingNim(true);
    try {
      await updateNim(nimDraft.trim());
      setNimMsg('NIM berhasil disimpan ke profil untuk diverifikasi Bendahara.');
    } catch (err) {
      setNimMsg(err instanceof Error ? err.message : 'Gagal menyimpan NIM.');
    } finally {
      setSavingNim(false);
    }
  };

  const effectiveCanViewFullIdentity = Boolean(
    canViewFullIdentity &&
      userToken &&
      (viewerStatus === 'verified' || user?.accountStatus === 'verified')
  );

  const rows = useMemo<LedgerRow[]>(() => {
    // Urutkan pembayaran secara kronologis dari Awal (#1) ke Akhir (Terbaru)
    const chronoPayments = [...payments].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    const totalPay = chronoPayments.length;

    const masukRows: LedgerRow[] = chronoPayments.map((p, idx) => {
      const seqNum = idx + 1;
      const displayNama = effectiveCanViewFullIdentity ? p.nama : maskName(p.nama);
      const displayNim = effectiveCanViewFullIdentity ? p.nim : maskNim(p.nim);
      return {
        kind: 'masuk',
        id: p.id,
        seqNum,
        isFirstPayment: seqNum === 1,
        isLatestPayment: seqNum === totalPay,
        sortTime: new Date(p.createdAt).getTime(),
        tanggalLabel: formatDateTime(p.createdAt),
        displayNama,
        displayNim,
        rawNama: displayNama,
        rawNim: displayNim,
        keterangan: p.keterangan,
        nominal: p.nominal,
        status: p.status,
      };
    });

    const keluarRows: LedgerRow[] = expenses.map((e) => ({
      kind: 'keluar',
      id: e.id,
      sortTime: new Date(e.tanggal).getTime() || new Date(e.createdAt).getTime(),
      tanggalLabel: formatDateOnly(e.tanggal),
      displayNama: e.keperluan,
      displayNim: '-',
      rawNama: e.keperluan,
      rawNim: '-',
      keterangan: 'Pengeluaran Kas Letting',
      nominal: e.nominal,
      notaUrl: e.notaUrl,
    }));

    const combined =
      filter === 'masuk'
        ? masukRows
        : filter === 'keluar'
          ? keluarRows
          : [...masukRows, ...keluarRows];

    const q = search.trim().toLowerCase();
    return combined
      .filter((row) => {
        if (!q) return true;
        return (
          row.displayNama.toLowerCase().includes(q) ||
          row.displayNim.toLowerCase().includes(q) ||
          row.keterangan.toLowerCase().includes(q) ||
          String(row.nominal).includes(q)
        );
      })
      .sort((a, b) =>
        sortOrder === 'asc' ? a.sortTime - b.sortTime : b.sortTime - a.sortTime
      );
  }, [payments, expenses, filter, search, sortOrder, effectiveCanViewFullIdentity]);

  const totalMasuk = summary?.totalPemasukanVerified ?? 0;
  const totalKeluar = summary?.totalPengeluaran ?? 0;
  const totalFlow = totalMasuk + totalKeluar;
  const masukPct = totalFlow > 0 ? Math.round((totalMasuk / totalFlow) * 100) : 50;
  const keluarPct = totalFlow > 0 ? 100 - masukPct : 50;

  const counts = {
    semua: payments.length + expenses.length,
    masuk: payments.length,
    keluar: expenses.length,
  };

  return (
    <PublicLayout>
      {/* Header */}
      <div className="animate-fade-in-up mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2563EB]/20 bg-[#EFF6FF] px-3 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#2563EB]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#06B6D4]" />
            Buku Kas Terbuka &bull; Kontrol Akses Angkatan
          </span>
          <h1 className="mt-2.5 font-heading text-2xl font-extrabold tracking-tight text-[#0F172A] sm:text-3xl">
            Catatan Kas Letting TI &apos;26
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Seluruh riwayat transaksi masuk dan pengeluaran dicatat kronologis dengan proteksi
            identitas bertingkat.
          </p>
        </div>

        {user && userToken ? (
          <div className="flex flex-wrap items-center gap-2 self-start">
            {effectiveCanViewFullIdentity && (
              <div className="inline-flex items-center gap-2 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-1.5 text-xs font-bold text-[#047857] shadow-sm">
                <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                Akun Terverifikasi Angkatan
              </div>
            )}
            <UserSessionPill />
          </div>
        ) : (
          <div className="self-start">
            <GoogleSignInButton compact label="Masuk / Daftar" />
          </div>
        )}
      </div>

      {/* Banner Hak Akses Sensor vs Utuh */}
      {!effectiveCanViewFullIdentity && (
        <div className="tech-card animate-fade-in-up mb-5 flex flex-col justify-between gap-4 border-[#2563EB]/25 bg-gradient-to-r from-[#EFF6FF] via-white to-[#ECFEFF] p-4 sm:flex-row sm:items-center sm:p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-sm">
              {user ? <Info className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>
            <div>
              <p className="font-heading text-sm font-bold text-[#0F172A]">
                Login &amp; tunggu verifikasi akun oleh Bendahara untuk melihat nama dan NIM
                pembayar secara utuh.
              </p>
              <p className="mt-0.5 text-xs text-[#475569]">
                {!user ? (
                  'Saat ini Anda mengakses sebagai tamu: nama & NIM disensor tengah demi privasi, sedangkan nominal transaksi tetap terlihat transparan.'
                ) : user.accountStatus === 'rejected' ? (
                  'Status akun Anda saat ini ditolak/dicabut aksesnya oleh Bendahara. Hubungi Bendahara angkatan jika terjadi kekeliruan.'
                ) : (
                  <>
                    Akun Anda (
                    <span className="font-mono font-semibold text-[#2563EB]">{user.email}</span>)
                    berstatus <strong>Menunggu Verifikasi Bendahara</strong>.
                  </>
                )}
              </p>

              {user && user.accountStatus === 'pending' && !user.nim && (
                <form onSubmit={handleSaveNim} className="mt-2.5 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={15}
                    value={nimDraft}
                    onChange={(e) => setNimDraft(e.target.value.replace(/\D/g, '').slice(0, 15))}
                    placeholder="Lengkapi NIM (6–15 digit) agar mudah diverifikasi"
                    className="tech-input font-numeric w-64 px-3 py-1.5 text-xs placeholder:font-sans"
                  />
                  <button
                    type="submit"
                    disabled={savingNim}
                    className="tech-btn-primary px-3 py-1.5 text-xs"
                  >
                    {savingNim ? 'Menyimpan...' : 'Simpan NIM'}
                  </button>
                  {nimMsg && <span className="text-xs font-semibold text-[#10B981]">{nimMsg}</span>}
                </form>
              )}
            </div>
          </div>

          {!user && (
            <div className="shrink-0">
              <GoogleSignInButton compact label="Masuk / Daftar" />
            </div>
          )}
        </div>
      )}

      {/* Kartu Ringkasan Dana */}
      <div className="animate-fade-in-up grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#1E293B] bg-[#0F172A] p-5 text-white shadow-md">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#38BDF8]">
              Sisa Saldo Tersedia
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-[#38BDF8]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="font-numeric mt-3 text-2xl font-extrabold tracking-tight text-white">
            {loading ? '...' : formatRupiah(summary?.sisaSaldo ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-400">Saldo bersih siap pakai</p>
        </div>

        <div className="tech-card bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Total Pemasukan
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#10B981]">
              <ArrowDownLeft className="h-4 w-4" />
            </span>
          </div>
          <p className="font-numeric mt-3 text-2xl font-extrabold tracking-tight text-[#0F172A]">
            {loading ? '...' : formatRupiah(totalMasuk)}
          </p>
          <p className="mt-1 text-xs font-medium text-[#64748B]">
            Hanya setoran berstatus terverifikasi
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
          <p className="font-numeric mt-3 text-2xl font-extrabold tracking-tight text-[#0F172A]">
            {loading ? '...' : formatRupiah(totalKeluar)}
          </p>
          <p className="mt-1 text-xs font-medium text-[#64748B]">
            {expenses.length} catatan pengeluaran resmi
          </p>
        </div>
      </div>

      {/* Visual Rasio Dana Masuk vs Keluar */}
      <div
        className="tech-card animate-fade-in-up mt-5 bg-white p-4 sm:p-5"
        style={{ animationDelay: '70ms' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#0F172A]">
            Rasio Arus Dana Masuk vs Keluar
          </span>
          <div className="flex items-center gap-4 font-mono text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-[#10B981]">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#10B981]" />
              Masuk {totalFlow > 0 ? `${masukPct}%` : '0%'}
            </span>
            <span className="inline-flex items-center gap-1.5 text-rose-600">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
              Keluar {totalFlow > 0 ? `${keluarPct}%` : '0%'}
            </span>
          </div>
        </div>

        <div className="mt-3 flex h-3.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
          {totalFlow > 0 ? (
            <>
              <div
                style={{ width: `${masukPct}%` }}
                className="h-full bg-[#10B981] transition-all duration-500"
                title={`Pemasukan: ${formatRupiah(totalMasuk)}`}
              />
              <div
                style={{ width: `${keluarPct}%` }}
                className="h-full bg-rose-500 transition-all duration-500"
                title={`Pengeluaran: ${formatRupiah(totalKeluar)}`}
              />
            </>
          ) : (
            <div className="flex h-full w-full items-center justify-center font-mono text-[10px] font-semibold text-[#64748B]">
              BELUM ADA MUTASI DANA TERVERIFIKASI
            </div>
          )}
        </div>
      </div>

      {/* Filter Pill Tabs, Urutan Toggle & Pencarian */}
      <div
        className="tech-card animate-fade-in-up mt-5 flex flex-col gap-3 bg-white p-4 lg:flex-row lg:items-center lg:justify-between"
        style={{ animationDelay: '120ms' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'semua', label: 'Semua', count: counts.semua },
              { id: 'masuk', label: 'Uang Masuk', count: counts.masuk },
              { id: 'keluar', label: 'Uang Keluar', count: counts.keluar },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 ${
                  active
                    ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-numeric rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-[#0F172A]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#06B6D4]/40 bg-[#ECFEFF] px-3.5 py-1.5 font-mono text-[11px] font-bold text-[#0E7490] transition hover:bg-[#CFFAFE]/70"
            title="Ubah urutan kronologis riwayat kas"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            {sortOrder === 'asc' ? 'Urutan: Awal → Akhir' : 'Urutan: Akhir → Awal'}
          </button>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              effectiveCanViewFullIdentity
                ? 'Cari nama, NIM, keterangan...'
                : 'Cari nama sensor, NIM, keterangan...'
            }
            className="tech-input w-full bg-[#F8FAFC] py-2 pl-9 pr-3 text-sm focus:bg-white"
          />
        </div>
      </div>

      {/* Riwayat Transaksi Lengkap */}
      <div
        className="tech-card animate-fade-in-up mt-4 overflow-hidden bg-white"
        style={{ animationDelay: '160ms' }}
      >
        {loading ? (
          <div className="p-10 text-center font-mono text-sm text-[#64748B]">
            Memuat catatan kas...
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#64748B]">
            Belum ada catatan transaksi yang tercatat.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                    <th className="px-4 py-3.5">No / Urutan</th>
                    <th className="px-4 py-3.5">Tanggal</th>
                    <th className="px-4 py-3.5">Nama / Keperluan</th>
                    <th className="px-4 py-3.5">NIM</th>
                    <th className="px-4 py-3.5">Keterangan</th>
                    <th className="px-4 py-3.5 text-right">Nominal</th>
                    <th className="px-4 py-3.5 text-right">Status / Nota</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {rows.map((row) => (
                    <tr key={`${row.kind}-${row.id}`} className="transition hover:bg-[#F8FAFC]">
                      <td className="whitespace-nowrap px-4 py-3.5">
                        {row.kind === 'masuk' ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-numeric rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-xs font-bold text-[#0F172A]">
                              #{row.seqNum}
                            </span>
                            {row.isFirstPayment && (
                              <span className="rounded-md bg-[#EFF6FF] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#2563EB]">
                                #1 (Awal)
                              </span>
                            )}
                            {row.isLatestPayment && (
                              <span className="rounded-md bg-[#ECFEFF] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#0891B2]">
                                Terbaru (Akhir)
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="rounded-md bg-rose-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-700">
                            Keluar
                          </span>
                        )}
                      </td>
                      <td className="font-numeric whitespace-nowrap px-4 py-3.5 text-xs text-[#64748B]">
                        {row.tanggalLabel}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs font-bold text-[#0F172A]">
                        {row.displayNama}
                      </td>
                      <td className="font-numeric px-4 py-3.5 text-xs font-semibold text-[#475569]">
                        {row.displayNim}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#475569]">{row.keterangan}</td>
                      <td
                        className={`font-numeric whitespace-nowrap px-4 py-3.5 text-right font-extrabold ${
                          row.kind === 'masuk' ? 'text-[#10B981]' : 'text-rose-600'
                        }`}
                      >
                        {row.kind === 'masuk'
                          ? `+ ${formatRupiah(row.nominal)}`
                          : `- ${formatRupiah(row.nominal)}`}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        {row.kind === 'masuk' ? (
                          <StatusBadge status={row.status} />
                        ) : row.notaUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setNotaModal({
                                src: resolveMediaUrl(row.notaUrl!),
                                title: `Nota Pengeluaran`,
                                receiptMeta: {
                                  badge: 'KUITANSI PENGELUARAN',
                                  tanggal: row.tanggalLabel,
                                  keperluan: row.displayNama,
                                  nominal: `- ${formatRupiah(row.nominal)}`,
                                },
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-[#0F172A] shadow-sm transition hover:border-[#2563EB]/40 hover:bg-[#EFF6FF] hover:text-[#2563EB]"
                          >
                            <FileImage className="h-3.5 w-3.5" />
                            Lihat Nota
                          </button>
                        ) : (
                          <span className="font-mono text-[11px] text-[#94A3B8]">Tanpa nota</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="divide-y divide-[#E2E8F0] md:hidden">
              {rows.map((row) => (
                <div key={`${row.kind}-${row.id}`} className="p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    {row.kind === 'masuk' ? (
                      <>
                        <span className="font-numeric rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-bold text-[#0F172A]">
                          #{row.seqNum}
                        </span>
                        {row.isFirstPayment && (
                          <span className="rounded-md bg-[#EFF6FF] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#2563EB]">
                            #1 (Awal)
                          </span>
                        )}
                        {row.isLatestPayment && (
                          <span className="rounded-md bg-[#ECFEFF] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#0891B2]">
                            Terbaru (Akhir)
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="rounded-md bg-rose-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-700">
                        Pengeluaran
                      </span>
                    )}
                  </div>

                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-bold text-[#0F172A]">
                        {row.displayNama}
                      </p>
                      <p className="font-numeric mt-0.5 text-xs text-[#64748B]">
                        {row.kind === 'masuk' ? `NIM ${row.displayNim} • ` : ''}
                        {row.tanggalLabel}
                      </p>
                    </div>
                    <span
                      className={`font-numeric shrink-0 text-sm font-extrabold ${
                        row.kind === 'masuk' ? 'text-[#10B981]' : 'text-rose-600'
                      }`}
                    >
                      {row.kind === 'masuk'
                        ? `+ ${formatRupiah(row.nominal)}`
                        : `- ${formatRupiah(row.nominal)}`}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-xs text-[#64748B]">{row.keterangan}</span>
                    {row.kind === 'masuk' ? (
                      <StatusBadge status={row.status} />
                    ) : row.notaUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setNotaModal({
                            src: resolveMediaUrl(row.notaUrl!),
                            title: `Nota Pengeluaran`,
                            receiptMeta: {
                              badge: 'KUITANSI PENGELUARAN',
                              tanggal: row.tanggalLabel,
                              keperluan: row.displayNama,
                              nominal: `- ${formatRupiah(row.nominal)}`,
                            },
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-[#0F172A]"
                      >
                        <FileImage className="h-3.5 w-3.5" />
                        Lihat Nota
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <ImageModal
        src={notaModal?.src ?? null}
        title={notaModal?.title ?? ''}
        subtitle="Bukti transaksi resmi pengeluaran kas letting TI '26"
        receiptMeta={notaModal?.receiptMeta}
        onClose={() => setNotaModal(null)}
      />
    </PublicLayout>
  );
}
