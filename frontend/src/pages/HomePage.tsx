import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  Code2,
  Cpu,
  Gamepad2,
  Network,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../components/PublicLayout';
import { kasConfig } from '../config/kasConfig';
import { useAuth } from '../context/AuthContext';
import { useTrackPageView } from '../hooks/useAnalytics';
import { fetchPublicLedger } from '../services/kasApi';
import type { KasSummary, PublicPayment } from '../types/kas';
import { formatRupiah } from '../utils/format';
import { maskName } from '../utils/maskIdentity';

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Baru saja';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} hari lalu`;
}

const ARCADE_PREVIEW_CARDS = [
  {
    id: 'coding',
    title: 'Codingan Dasar',
    subtitle: 'Code Bug & Output',
    badge: 'JS / PY / C++',
    iconBg: 'bg-[#EFF6FF] text-[#2563EB]',
    icon: Code2,
  },
  {
    id: 'cyber',
    title: 'Cybersecurity',
    subtitle: 'Phishing & Defense',
    badge: 'SQLi / XSS / CTF',
    iconBg: 'bg-rose-50 text-rose-600',
    icon: ShieldAlert,
  },
  {
    id: 'ai',
    title: 'AI Dasar',
    subtitle: 'AI Concept Sorter',
    badge: 'ML & LLM',
    iconBg: 'bg-[#ECFEFF] text-[#0891B2]',
    icon: BrainCircuit,
  },
  {
    id: 'network',
    title: 'IT & Jaringan',
    subtitle: 'Binary & OSI Match',
    badge: 'TCP / LINUX',
    iconBg: 'bg-slate-100 text-[#0F172A]',
    icon: Network,
  },
  {
    id: 'tfjs',
    title: 'TensorFlow.js AI',
    subtitle: 'Neural Sketch Trainer',
    badge: 'LIVE IN BROWSER',
    iconBg: 'bg-[#ECFDF5] text-[#10B981]',
    icon: Cpu,
  },
];

export function HomePage() {
  useTrackPageView('/', 'Membuka halaman utama');
  const { user, userToken, refreshUser } = useAuth();

  const [summary, setSummary] = useState<KasSummary | null>(null);
  const [recentVerified, setRecentVerified] = useState<PublicPayment[]>([]);
  const [canViewFullIdentity, setCanViewFullIdentity] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadSummary() {
      setLoading(true);
      try {
        const data = await fetchPublicLedger(userToken);
        if (!active) return;
        setCanViewFullIdentity(Boolean(userToken) && Boolean(data?.canViewFullIdentity));
        if (
          userToken &&
          user &&
          data?.viewerStatus &&
          data.viewerStatus !== 'guest' &&
          data.viewerStatus !== user.accountStatus
        ) {
          void refreshUser();
        }
        if (data?.summary) {
          setSummary(data.summary);
        }
        if (Array.isArray(data?.payments)) {
          const verified = [...data.payments]
            .filter((p) => p.status === 'verified')
            .sort(
              (a, b) =>
                new Date(b.verifiedAt || b.createdAt).getTime() -
                new Date(a.verifiedAt || a.createdAt).getTime()
            )
            .slice(0, 4);
          setRecentVerified(verified);
        }
      } catch {
        // Fallback when backend is unavailable
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadSummary();

    return () => {
      active = false;
    };
  }, [userToken, user, refreshUser]);

  const tarif = summary?.tarifDasar ?? kasConfig.tarifDasarDefault;

  const activityPills = useMemo(() => {
    if (recentVerified.length > 0) {
      return recentVerified.map((p) => ({
        id: p.id,
        text: `✓ ${canViewFullIdentity ? p.nama : maskName(p.nama)} (${formatRupiah(
          p.nominal
        )}) • ${formatRelativeTime(p.verifiedAt || p.createdAt)}`,
      }));
    }
    return [
      { id: 'empty-1', text: "✓ Kas Letting TI '26 • Siap Menerima Setoran QRIS" },
      { id: 'empty-2', text: '✓ Verifikasi Terpadu Bendahara • Transparansi Penuh' },
      { id: 'empty-3', text: '✓ Zona Belajar IT & Neural Sketch TensorFlow.js Aktif' },
    ];
  }, [recentVerified, canViewFullIdentity]);

  return (
    <PublicLayout>
      {/* 12-Column Tech Bento Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Hero Card (7 cols) */}
        <section className="tech-card animate-fade-in-up relative flex flex-col justify-between overflow-hidden bg-white p-6 sm:p-8 lg:col-span-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-gradient-to-br from-[#2563EB]/10 to-[#06B6D4]/10 blur-2xl"
          />

          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#2563EB]/20 bg-[#EFF6FF] px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#2563EB]">
              <Sparkles className="h-3.5 w-3.5 text-[#06B6D4]" />
              ANGKATAN 2026 &bull; FST UIN AR-RANIRY
            </div>

            <h1 className="mt-5 font-heading text-3xl font-extrabold leading-[1.14] tracking-tight text-[#0F172A] sm:text-4xl">
              Kas Letting TI &apos;26 yang{' '}
              <span className="bg-gradient-to-r from-[#2563EB] to-[#06B6D4] bg-clip-text text-transparent">
                transparan, aman
              </span>
              , dan terstruktur.
            </h1>

            <p className="mt-4 text-sm leading-relaxed text-[#475569] sm:text-base">
              Portal resmi pengelolaan kas angkatan Teknologi Informasi 2026. Masuk dengan akun
              mahasiswa (<span className="font-mono text-xs text-[#2563EB]">@gmail.com</span>) untuk
              membayar kas via QRIS, pantau buku mutasi terbuka, dan catat track record latihan di
              IT Arcade &amp; TensorFlow.js.
            </p>
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link to="/bayar" className="tech-btn-primary px-5 py-3">
              Bayar Kas Sekarang
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/catatan" className="tech-btn-secondary px-5 py-3">
              <BookOpen className="h-4 w-4 text-[#2563EB]" />
              Catatan Kas
            </Link>
            <Link
              to="/belajar"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#06B6D4]/30 bg-[#ECFEFF] px-4 py-3 text-sm font-semibold text-[#0E7490] shadow-sm transition hover:border-[#06B6D4] hover:bg-[#CFFAFE]/70"
            >
              <Gamepad2 className="h-4 w-4" />
              Arcade IT
            </Link>
          </div>
        </section>

        {/* Primary Summary Card: Deep Midnight Navy #0F172A (5 cols) */}
        <section
          className="animate-fade-in-up relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0F172A] p-6 text-white shadow-md sm:p-7 lg:col-span-5"
          style={{ animationDelay: '60ms' }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-gradient-to-br from-[#2563EB]/30 to-[#06B6D4]/20 blur-2xl"
          />

          <div className="relative">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#06B6D4]/30 bg-[#06B6D4]/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                Saldo Real-Time
              </span>
              <div className="flex items-center gap-1.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800/80 text-[#38BDF8]">
                  <Wallet className="h-4 w-4" />
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800/80 text-[#10B981]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
              </div>
            </div>

            <p className="mt-6 font-mono text-xs font-medium uppercase tracking-wider text-slate-400">
              Sisa Saldo Kas Tersedia
            </p>
            <p className="font-numeric mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              {loading ? '...' : formatRupiah(summary?.sisaSaldo ?? 0)}
            </p>
            <p className="mt-2 text-xs text-slate-400">
              Dana kas bersih siap pakai untuk kebutuhan &amp; agenda letting TI &apos;26.
            </p>
          </div>

          <div className="relative mt-6 grid grid-cols-2 gap-2.5 border-t border-slate-800 pt-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Terverifikasi
              </span>
              <span className="font-numeric mt-0.5 block text-base font-bold text-[#10B981]">
                {loading ? '...' : `${summary?.verifiedCount ?? 0} setoran`}
              </span>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Menunggu Dicek
              </span>
              <span className="font-numeric mt-0.5 block text-base font-bold text-[#38BDF8]">
                {loading ? '...' : `${summary?.pendingCount ?? 0} antrean`}
              </span>
            </div>
          </div>
        </section>

        {/* Stat Card 1: Total Uang Masuk (4 cols) */}
        <section
          className="tech-card-hover animate-fade-in-up bg-white p-5 lg:col-span-4"
          style={{ animationDelay: '100ms' }}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Total Uang Masuk
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#10B981]">
              <ArrowDownLeft className="h-4 w-4" />
            </span>
          </div>
          <p className="font-numeric mt-4 text-2xl font-extrabold tracking-tight text-[#0F172A]">
            {loading ? '...' : formatRupiah(summary?.totalPemasukanVerified ?? 0)}
          </p>
          <p className="mt-1.5 text-xs font-medium text-[#64748B]">
            Akumulasi setoran yang telah diverifikasi bendahara
          </p>
        </section>

        {/* Stat Card 2: Total Pengeluaran (4 cols) */}
        <section
          className="tech-card-hover animate-fade-in-up bg-white p-5 lg:col-span-4"
          style={{ animationDelay: '140ms' }}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Total Pengeluaran
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <p className="font-numeric mt-4 text-2xl font-extrabold tracking-tight text-[#0F172A]">
            {loading ? '...' : formatRupiah(summary?.totalPengeluaran ?? 0)}
          </p>
          <p className="mt-1.5 text-xs font-medium text-[#64748B]">
            Belanja perlengkapan &amp; kegiatan resmi letting
          </p>
        </section>

        {/* Stat Card 3: Tarif & Siklus Kas (4 cols) */}
        <section
          className="tech-card-hover animate-fade-in-up bg-white p-5 lg:col-span-4"
          style={{ animationDelay: '180ms' }}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Tarif &amp; Siklus Kas
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
              <CalendarClock className="h-4 w-4" />
            </span>
          </div>
          <p className="font-numeric mt-4 text-2xl font-extrabold tracking-tight text-[#0F172A]">
            {loading ? '...' : formatRupiah(tarif)}
            <span className="ml-1.5 font-sans text-xs font-medium text-[#64748B]">
              / pertemuan
            </span>
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#10B981]">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              Siklus Mingguan Aktif
            </span>
            <span className="font-mono text-[10px] font-bold text-[#2563EB]">Bisa Rapel</span>
          </div>
        </section>

        {/* Zona Belajar & IT Arcade TI '26 (12 cols) */}
        <section
          className="tech-card animate-fade-in-up overflow-hidden bg-white lg:col-span-12"
          style={{ animationDelay: '210ms' }}
        >
          <div className="flex flex-col gap-3 border-b border-slate-800 bg-[#0F172A] px-5 py-4 text-white sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#06B6D4] text-white shadow-sm">
                <Gamepad2 className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-base font-bold text-white sm:text-lg">
                    Zona Belajar &amp; IT Arcade TI &apos;26
                  </h2>
                  <span className="rounded-full border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                    Client-Side AI &amp; Track Record
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  4 Mini-Game interaktif bergaya Wordwall + AI Neural Sketch Trainer TensorFlow.js
                  dengan pencatatan XP &amp; lencana otomatis.
                </p>
              </div>
            </div>

            <Link to="/belajar" className="tech-btn-primary shrink-0 px-4 py-2.5 text-xs">
              Mainkan Semua Game
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3.5 p-5 sm:grid-cols-2 lg:grid-cols-5">
            {ARCADE_PREVIEW_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.id}
                  to={`/belajar?tab=${card.id}`}
                  className="tech-card-hover group flex flex-col justify-between bg-[#F8FAFC]/60 p-4 hover:bg-white"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.iconBg}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#475569]">
                        {card.badge}
                      </span>
                    </div>
                    <h3 className="mt-3.5 font-heading text-sm font-bold text-[#0F172A]">
                      {card.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#64748B]">{card.subtitle}</p>
                  </div>

                  <span className="mt-3 inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#2563EB] group-hover:underline">
                    Mulai Main &rarr;
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Live Activity Strip (12 cols) */}
        <section
          className="tech-card animate-fade-in-up bg-white p-4 sm:px-5 sm:py-4 lg:col-span-12"
          style={{ animationDelay: '240ms' }}
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex shrink-0 items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EFF6FF] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#2563EB]">
                <Activity className="h-3.5 w-3.5 text-[#06B6D4]" />
                Live Feed
              </span>
              <span className="text-xs font-semibold text-[#0F172A]">Aktivitas Kas Terbaru</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activityPills.map((item) => (
                <span
                  key={item.id}
                  className="inline-flex items-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 font-mono text-[11px] font-medium text-[#334155]"
                >
                  {item.text}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* 3 Steps Flow (12 cols) */}
        <section className="animate-fade-in-up lg:col-span-12" style={{ animationDelay: '270ms' }}>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-heading text-xl font-extrabold tracking-tight text-[#0F172A]">
                Alur Pembayaran &amp; Transparansi Kas
              </h2>
              <p className="text-xs text-[#64748B]">
                Autentikasi akun Google terverifikasi, upload bukti terkompresi, dan audit terbuka.
              </p>
            </div>
            <Link
              to="/bayar"
              className="font-mono text-xs font-bold uppercase tracking-wider text-[#2563EB] hover:underline"
            >
              Mulai Bayar &rarr;
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="tech-card-hover relative overflow-hidden bg-white p-5 sm:p-6">
              <div className="flex items-start justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
                  <QrCode className="h-5 w-5" />
                </span>
                <span className="font-heading text-4xl font-extrabold leading-none tracking-tighter text-slate-200">
                  01
                </span>
              </div>
              <h3 className="mt-5 font-heading text-base font-bold text-[#0F172A]">
                Masuk Akun &amp; Scan QRIS
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">
                Masuk atau daftar akun mahasiswa di halaman Bayar Kas, pilih jumlah minggu (atau
                rapel sekaligus), lalu scan QRIS resmi TI &apos;26.
              </p>
            </div>

            <div className="tech-card-hover relative overflow-hidden bg-white p-5 sm:p-6">
              <div className="flex items-start justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFEFF] text-[#0891B2]">
                  <Upload className="h-5 w-5" />
                </span>
                <span className="font-heading text-4xl font-extrabold leading-none tracking-tighter text-slate-200">
                  02
                </span>
              </div>
              <h3 className="mt-5 font-heading text-base font-bold text-[#0F172A]">
                Isi Data &amp; Kompres Bukti
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">
                Upload screenshot transfer — gambar otomatis dikompres &lt;180KB di browser dan
                tertaut langsung ke email Google Anda.
              </p>
            </div>

            <div className="tech-card-hover relative overflow-hidden bg-white p-5 sm:p-6">
              <div className="flex items-start justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#10B981]">
                  <CheckCircle2 className="h-5 w-5" />
                </span>
                <span className="font-heading text-4xl font-extrabold leading-none tracking-tighter text-slate-200">
                  03
                </span>
              </div>
              <h3 className="mt-5 font-heading text-base font-bold text-[#0F172A]">
                Audit di Catatan Kas
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">
                Identitas pembayar disensor otomatis bagi pengunjung umum dan terbuka utuh bagi
                akun mahasiswa yang telah diverifikasi Bendahara.
              </p>
            </div>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
