import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ImagePlus,
  Loader2,
  Lock,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { PublicLayout } from '../components/PublicLayout';
import { QrisPlaceholder } from '../components/QrisPlaceholder';
import { UserSessionPill } from '../components/UserStatusBadge';
import { kasConfig } from '../config/kasConfig';
import { useAuth } from '../context/AuthContext';
import { getOrCreateSessionId, trackActivity, useTrackPageView } from '../hooks/useAnalytics';
import { ApiUnauthorizedError, fetchPublicSummary, submitPayment } from '../services/kasApi';
import { compressImageClientSide, type CompressedImageResult } from '../utils/compressImage';
import { formatRupiah } from '../utils/format';
import { isValidNim, sanitizeInputText } from '../utils/sanitize';

const PRESET_OPTIONS = [
  { kelipatan: 1, label: '1 Bulan', ket: "Kas Letting TI '26 (1 Bulan)" },
  { kelipatan: 2, label: '2 Bulan', ket: "Kas Letting TI '26 (2 Bulan)" },
  { kelipatan: 3, label: '3 Bulan', ket: "Kas Letting TI '26 (3 Bulan)" },
  { kelipatan: 6, label: '6 Bulan (1 Semester)', ket: "Kas Letting TI '26 (6 Bulan)" },
];

const SUBMIT_COOLDOWN_SEC = 15;

interface SubmittedReceipt {
  id: string;
  nama: string;
  nim: string;
  nominal: number;
  keterangan: string;
}

function formatKb(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function BayarPage() {
  useTrackPageView('/bayar', 'Membuka halaman bayar');
  const { user, userToken, logout } = useAuth();

  const [tarifDasar, setTarifDasar] = useState<number>(kasConfig.tarifDasarDefault);
  const [qrisMissing, setQrisMissing] = useState(false);
  const placeholderSvgRef = useRef<SVGSVGElement | null>(null);

  const [isCustom, setIsCustom] = useState(false);
  const [kelipatan, setKelipatan] = useState(1);
  const [customInput, setCustomInput] = useState('4');

  const [nama, setNama] = useState('');
  const [nim, setNim] = useState('');
  const [keterangan, setKeterangan] = useState(PRESET_OPTIONS[0].ket);
  const [ketManuallyEdited, setKetManuallyEdited] = useState(false);
  const [hpField, setHpField] = useState(''); // Hidden anti-bot honeypot

  const [compressed, setCompressed] = useState<CompressedImageResult | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [copiedNominal, setCopiedNominal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedReceipt | null>(null);

  useEffect(() => {
    if (user) {
      setNama((prev) => (prev.trim() ? prev : user.googleName));
      if (user.nim) {
        setNim((prev) => (prev.trim() ? prev : user.nim));
      }
    } else {
      setNama('');
      setNim('');
      setSubmitted(null);
      setErrorMsg(null);
      setCompressed(null);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
  }, [user]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSec]);

  useEffect(() => {
    let active = true;

    async function loadTarif() {
      try {
        const data = await fetchPublicSummary();
        if (active && data?.summary?.tarifDasar) {
          setTarifDasar(data.summary.tarifDasar);
        }
      } catch {
        // Keep default tarifDasarDefault
      }
    }

    void loadTarif();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const activeKelipatan = isCustom
    ? Math.max(1, Math.min(100, Number.parseInt(customInput, 10) || 1))
    : kelipatan;
  const totalNominal = activeKelipatan * tarifDasar;

  const selectPreset = (opt: (typeof PRESET_OPTIONS)[number]) => {
    setIsCustom(false);
    setKelipatan(opt.kelipatan);
    if (!ketManuallyEdited) {
      setKeterangan(opt.ket);
    }
  };

  const selectCustom = () => {
    setIsCustom(true);
    const val = Math.max(1, Math.min(100, Number.parseInt(customInput, 10) || 1));
    if (!ketManuallyEdited) {
      setKeterangan(`Kas Letting TI '26 (${val} Bulan)`);
    }
  };

  const handleCustomChange = (val: string) => {
    const clean = val.replace(/\D/g, '');
    setCustomInput(clean);
    const parsed = Math.max(1, Math.min(100, Number.parseInt(clean, 10) || 1));
    if (!ketManuallyEdited) {
      setKeterangan(`Kas Letting TI '26 (${parsed} Bulan)`);
    }
  };

  const handleDownloadQris = async () => {
    void trackActivity({
      action: 'download_qris',
      label: 'Mengunduh QRIS',
      page: '/bayar',
    });

    if (!qrisMissing) {
      const a = document.createElement('a');
      a.href = kasConfig.qrisImagePath;
      a.download = 'qris26.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    const svgEl = placeholderSvgRef.current;
    if (!svgEl) return;
    const svgData = new XMLSerializer().serializeToString(svgEl);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 760;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = 'qris26-placeholder.png';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleCopyNominal = async () => {
    try {
      await navigator.clipboard.writeText(String(totalNominal));
      setCopiedNominal(true);
      window.setTimeout(() => setCopiedNominal(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const validateAndCompressFile = async (selected: File | undefined) => {
    setErrorMsg(null);
    if (!selected) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(selected.type)) {
      setErrorMsg('Format bukti harus gambar JPG, PNG, atau WEBP.');
      return;
    }

    if (selected.size > 15 * 1024 * 1024) {
      setErrorMsg('Ukuran file asli terlalu besar (maksimal 15MB sebelum kompresi).');
      return;
    }

    setCompressing(true);
    try {
      const result = await compressImageClientSide(selected);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setCompressed(result);
      setPreviewUrl(URL.createObjectURL(result.file));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses gambar bukti.');
    } finally {
      setCompressing(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    void validateAndCompressFile(selected);
    e.target.value = '';
  };

  const handleDragOver = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    void validateAndCompressFile(dropped);
  };

  const clearSelectedFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCompressed(null);
    setPreviewUrl(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!userToken || !user) {
      setErrorMsg('Silakan login dengan akun Google terlebih dahulu.');
      return;
    }

    if (cooldownSec > 0) {
      setErrorMsg(`Harap tunggu ${cooldownSec} detik sebelum mengirim bukti lagi.`);
      return;
    }

    const cleanNama = sanitizeInputText(nama, 100);
    const cleanNim = nim.trim();
    const cleanKet = sanitizeInputText(keterangan, 160);

    if (cleanNama.length < 2) {
      setErrorMsg('Nama lengkap wajib diisi (tanpa karakter HTML).');
      return;
    }
    if (!isValidNim(cleanNim)) {
      setErrorMsg('NIM harus berupa angka 6–15 digit (tanpa spasi atau huruf).');
      return;
    }
    if (!compressed) {
      setErrorMsg('Silakan upload foto/screenshot bukti pembayaran terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      const sessionId = getOrCreateSessionId();
      const data = await submitPayment(userToken, {
        nama: cleanNama,
        nim: cleanNim,
        nominal: totalNominal,
        kelipatan: activeKelipatan,
        keterangan: cleanKet || `Kas Letting TI '26 (${activeKelipatan} Bulan)`,
        sessionId,
        hpField,
        compressed,
      });

      void trackActivity({
        action: 'submit_payment',
        label: `Mengirim bukti bayar a.n. ${cleanNama}`,
        page: '/bayar',
        nama: cleanNama,
        nim: cleanNim,
      });

      setSubmitted({
        id: data.payment.id,
        nama: data.payment.nama,
        nim: data.payment.nim,
        nominal: data.payment.nominal,
        keterangan: data.payment.keterangan,
      });

      setCooldownSec(SUBMIT_COOLDOWN_SEC);
      setKetManuallyEdited(false);
      setKeterangan(PRESET_OPTIONS[0].ket);
      setIsCustom(false);
      setKelipatan(1);
      clearSelectedFile();
    } catch (err) {
      if (err instanceof ApiUnauthorizedError) {
        logout();
        setErrorMsg('Sesi Google Anda telah berakhir. Silakan masuk ulang.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat mengirim data.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const savingsPct =
    compressed && compressed.originalBytes > 0
      ? Math.max(
          0,
          Math.round(
            ((compressed.originalBytes - compressed.compressedBytes) / compressed.originalBytes) *
              100
          )
        )
      : 0;

  return (
    <PublicLayout>
      {/* Page Header */}
      <div className="animate-fade-in-up mb-7 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2563EB]/20 bg-[#EFF6FF] px-3 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#2563EB]">
            <Sparkles className="h-3 w-3 text-[#06B6D4]" />
            Digital Letting Pass
          </span>
          <h1 className="mt-2.5 font-heading text-2xl font-extrabold tracking-tight text-[#0F172A] sm:text-3xl">
            Bayar Kas Letting TI &apos;26
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Scan QRIS resmi TI &apos;26, pilih periode bulan, lalu unggah bukti transfer Anda.
          </p>
        </div>

        <div className="inline-flex items-center gap-2.5 self-start rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 shadow-sm">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Tarif Dasar
          </span>
          <span className="font-numeric text-sm font-extrabold text-[#2563EB]">
            {formatRupiah(tarifDasar)} / bulan
          </span>
        </div>
      </div>

      {/* Gate: Wajib Login Sebelum Bayar */}
      {!user || !userToken ? (
        <section className="tech-card animate-fade-in-up mx-auto max-w-xl overflow-hidden bg-white">
          <div className="flex items-center gap-3 border-b border-slate-800 bg-[#0F172A] px-6 py-4 text-white">
            <BrandLogo size={40} />
            <div>
              <h2 className="font-heading text-base font-bold text-white">
                Masuk Akun Mahasiswa Diperlukan
              </h2>
              <p className="font-mono text-[11px] text-[#38BDF8]">
                Akses Terverifikasi &bull; Anti-Spam Upload
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-8">
            <div className="flex items-start gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#2563EB]" />
              <div className="text-sm leading-relaxed text-[#475569]">
                <p className="font-semibold text-[#0F172A]">
                  Kenapa harus masuk akun mahasiswa terlebih dahulu?
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">
                  <li>
                    Setiap bukti pembayaran QRIS otomatis tertaut ke akun mahasiswa pengirim.
                  </li>
                  <li>
                    Mencegah spam upload palsu dan memudahkan Bendahara (
                    <strong className="text-[#0F172A]">{kasConfig.bendaharaNama}</strong>)
                    memverifikasi akun angkatan Anda.
                  </li>
                  <li>
                    Setelah akun Anda diverifikasi Bendahara, Anda juga bisa melihat riwayat kas
                    tanpa sensor di halaman Catatan Kas.
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-6 flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F4F7FB] p-6 text-center">
              <p className="text-xs font-semibold text-[#475569]">
                Klik tombol di bawah untuk masuk/daftar agar dapat mengakses QRIS &amp; formulir
                pembayaran:
              </p>
              <GoogleSignInButton label="Masuk / Daftar" />
            </div>
          </div>
        </section>
      ) : (
        <div className="space-y-5">
          {/* Status Akun Aktif & Tombol Keluar */}
          <div className="tech-card animate-fade-in-up flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2 text-xs text-[#475569]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#2563EB]" />
              <span>
                Masuk sebagai <strong className="text-[#0F172A]">{user.googleName}</strong> (
                <span className="font-mono text-[#2563EB]">{user.email}</span>)
              </span>
            </div>
            <UserSessionPill />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Kolom Kiri: Kartu Pass QRIS & Kalkulator Tarif */}
          <section className="animate-fade-in-up space-y-5 lg:col-span-5">
            <div className="tech-card overflow-hidden bg-white">
              <div className="flex items-center justify-between border-b border-slate-800 bg-[#0F172A] px-5 py-3.5 text-white">
                <div>
                  <p className="font-heading text-xs font-bold uppercase tracking-wider text-white">
                    KARTU PASS PEMBAYARAN KAS TI &apos;26
                  </p>
                  <p className="font-mono text-[10px] text-[#38BDF8]">
                    FST &bull; UIN AR-RANIRY BANDA ACEH
                  </p>
                </div>
                <span className="rounded-md border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#38BDF8]">
                  QRIS-TI26
                </span>
              </div>

              <div className="p-5 sm:p-6">
                <div className="relative flex flex-col items-center rounded-2xl border border-[#E2E8F0] bg-[#F4F7FB] p-5">
                  <div className="rounded-xl border border-[#E2E8F0] bg-white p-2.5 shadow-sm">
                    {!qrisMissing ? (
                      <img
                        src={kasConfig.qrisImagePath}
                        alt="QRIS Kas Letting TI 26"
                        onError={() => setQrisMissing(true)}
                        className="h-auto w-full max-w-[260px] rounded-lg object-contain"
                      />
                    ) : (
                      <QrisPlaceholder svgRef={placeholderSvgRef} />
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadQris}
                    className="tech-btn-secondary mt-4 w-full max-w-[260px] py-2.5 text-xs"
                  >
                    <Download className="h-4 w-4 text-[#2563EB]" />
                    Download QRIS
                  </button>
                </div>

                {/* Kalkulator Kelipatan */}
                <div className="mt-6 border-t border-dashed border-[#CBD5E1] pt-5">
                  <div className="flex items-center justify-between">
                    <label className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0F172A]">
                      Pilih Periode Bayar
                    </label>
                    <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                      {activeKelipatan} Bulan
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    {PRESET_OPTIONS.map((opt) => {
                      const active = !isCustom && kelipatan === opt.kelipatan;
                      return (
                        <button
                          key={opt.kelipatan}
                          type="button"
                          onClick={() => selectPreset(opt)}
                          className={`relative rounded-xl border px-3 py-2.5 text-left transition-all duration-150 ${
                            active
                              ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] shadow-sm ring-2 ring-[#2563EB]/20'
                              : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold">{opt.label}</span>
                            {active && (
                              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#2563EB] text-white">
                                <Check className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </div>
                          <div className="font-numeric mt-0.5 text-[11px] font-semibold opacity-80">
                            {formatRupiah(opt.kelipatan * tarifDasar)}
                          </div>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={selectCustom}
                      className={`relative col-span-2 rounded-xl border px-3 py-2.5 text-left transition-all duration-150 ${
                        isCustom
                          ? 'border-[#06B6D4] bg-[#ECFEFF] text-[#0E7490] shadow-sm ring-2 ring-[#06B6D4]/20'
                          : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold">Custom Bulan</span>
                        {isCustom && (
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#06B6D4] text-white">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium opacity-80">
                        Atur jumlah bulan sendiri
                      </div>
                    </button>
                  </div>

                  {isCustom && (
                    <div className="mt-3 rounded-xl border border-[#06B6D4]/40 bg-[#ECFEFF]/60 p-3">
                      <label
                        className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0F172A]"
                        htmlFor="custom-bulan"
                      >
                        Jumlah bulan yang dibayar
                      </label>
                      <div className="mt-1.5 flex items-center gap-2">
                        <input
                          id="custom-bulan"
                          type="number"
                          min={1}
                          max={100}
                          value={customInput}
                          onChange={(e) => handleCustomChange(e.target.value)}
                          className="tech-input font-numeric w-24 px-3 py-1.5 text-sm font-bold"
                        />
                        <span className="font-numeric text-xs font-semibold text-[#475569]">
                          &times; {formatRupiah(tarifDasar)}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-[#0F172A] px-4 py-3.5 text-white shadow-sm">
                    <div>
                      <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Total Nominal Transfer
                      </span>
                      <span className="font-numeric mt-0.5 block text-2xl font-extrabold text-[#38BDF8]">
                        {formatRupiah(totalNominal)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyNominal}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 font-mono text-xs font-semibold text-white transition hover:border-[#06B6D4] hover:text-[#38BDF8]"
                    >
                      {copiedNominal ? (
                        <Check className="h-3.5 w-3.5 text-[#10B981]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedNominal ? 'Tersalin' : 'Salin'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Kolom Kanan: Form Konfirmasi Bayar / Digital Receipt */}
          <section className="animate-fade-in-up lg:col-span-7" style={{ animationDelay: '80ms' }}>
            {submitted ? (
              <div className="tech-card overflow-hidden bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#ECFDF5] px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#10B981] text-white shadow-sm">
                      <ReceiptText className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-heading text-lg font-bold text-[#0F172A]">
                        Kuitansi Konfirmasi Kas
                      </h2>
                      <p className="font-mono text-[11px] font-semibold text-[#047857]">
                        ID: {submitted.id}
                      </p>
                    </div>
                  </div>

                  <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-800">
                    TERKIRIM &bull; MENUNGGU DICEK
                  </span>
                </div>

                <div className="p-6 sm:p-8">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#10B981]" />
                    <p className="text-sm leading-relaxed text-[#475569]">
                      Terima kasih sudah bayar kas,{' '}
                      <strong className="text-[#0F172A]">{submitted.nama}</strong>! Bukti
                      transfermu sudah tersimpan rapi dan tertaut ke akun{' '}
                      <span className="font-mono text-xs text-[#2563EB]">{user.email}</span>.
                    </p>
                  </div>

                  <div className="my-6 border-t border-dashed border-[#CBD5E1]" />

                  <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="font-mono text-xs uppercase text-[#64748B]">Nama</span>
                      <span className="text-right font-bold text-[#0F172A]">{submitted.nama}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="font-mono text-xs uppercase text-[#64748B]">NIM</span>
                      <span className="font-numeric font-bold text-[#0F172A]">{submitted.nim}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="font-mono text-xs uppercase text-[#64748B]">
                        Keterangan
                      </span>
                      <span className="text-right font-semibold text-[#0F172A]">
                        {submitted.keterangan}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-3 border-t border-dashed border-[#CBD5E1] pt-3">
                      <span className="font-mono text-xs font-bold uppercase text-[#0F172A]">
                        Total Nominal
                      </span>
                      <span className="font-numeric text-xl font-extrabold text-[#2563EB]">
                        {formatRupiah(submitted.nominal)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                    <Link to="/catatan" className="tech-btn-primary px-5 py-3">
                      Cek di Catatan Kas
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => setSubmitted(null)}
                      className="tech-btn-secondary px-5 py-3"
                    >
                      Kirim Pembayaran Lain
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="tech-card bg-white p-5 sm:p-7">
                {/* Akun Google Tertaut */}
                <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                    <div className="text-xs">
                      <span className="text-[#64748B]">Tertaut ke akun: </span>
                      <span className="font-mono font-semibold text-[#0F172A]">{user.email}</span>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#2563EB]">
                    TERAUTENTIKASI
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-4">
                  <div>
                    <h2 className="font-heading text-lg font-bold text-[#0F172A]">
                      Form Konfirmasi Pembayaran
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Isi identitasmu &amp; unggah screenshot transfer QRIS yang valid.
                    </p>
                  </div>
                  <span className="rounded-md bg-[#ECFDF5] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#047857]">
                    PRIVASI AMAN
                  </span>
                </div>

                {/* Honeypot hidden field untuk anti-bot */}
                <div aria-hidden="true" className="pointer-events-none absolute -left-[9999px] opacity-0">
                  <label htmlFor="hp_website">Website</label>
                  <input
                    id="hp_website"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={hpField}
                    onChange={(e) => setHpField(e.target.value)}
                  />
                </div>

                {errorMsg && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="nama" className="block text-sm font-semibold text-[#0F172A]">
                      Nama Lengkap <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="nama"
                      type="text"
                      required
                      maxLength={100}
                      value={nama}
                      onChange={(e) => setNama(e.target.value)}
                      placeholder="Contoh: Muhammad Arifin Ilham Siregar"
                      className="tech-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="nim" className="block text-sm font-semibold text-[#0F172A]">
                      NIM <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="nim"
                      type="text"
                      inputMode="numeric"
                      required
                      maxLength={15}
                      value={nim}
                      onChange={(e) => setNim(e.target.value.replace(/\D/g, '').slice(0, 15))}
                      placeholder="Contoh: 260705073"
                      className="tech-input font-numeric mt-1.5 w-full px-3.5 py-2.5 text-sm placeholder:font-sans"
                    />
                    <p className="mt-1 text-xs text-[#64748B]">
                      Wajib angka 6–15 digit. Di halaman Catatan Kas, nama &amp; NIM otomatis
                      disensor bagi pengunjung yang belum terverifikasi.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="keterangan"
                      className="block text-sm font-semibold text-[#0F172A]"
                    >
                      Keterangan Pembayaran
                    </label>
                    <input
                      id="keterangan"
                      type="text"
                      maxLength={160}
                      value={keterangan}
                      onChange={(e) => {
                        setKetManuallyEdited(true);
                        setKeterangan(e.target.value);
                      }}
                      placeholder="Contoh: Kas Letting TI '26 (1 Bulan)"
                      className="tech-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-sm font-semibold text-[#0F172A]">
                        Upload Bukti Pembayaran <span className="text-rose-600">*</span>
                      </label>
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#ECFEFF] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0891B2]">
                        <Zap className="h-3 w-3" />
                        Auto-Kompres &lt;180KB
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      Gambar otomatis dikompresi di browser (&lt;200KB) sebelum dikirim agar hemat
                      kuota.
                    </p>

                    {compressing ? (
                      <div className="mt-2.5 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#2563EB] bg-[#EFF6FF] px-4 py-10 text-center">
                        <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
                        <p className="mt-2 text-xs font-bold text-[#2563EB]">
                          Mengompresi gambar di browser...
                        </p>
                      </div>
                    ) : !previewUrl ? (
                      <label
                        htmlFor="bukti-file"
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                        className={`mt-2.5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${
                          isDragging
                            ? 'border-[#2563EB] bg-[#EFF6FF]'
                            : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#2563EB] hover:bg-[#EFF6FF]/50'
                        }`}
                      >
                        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-[#2563EB] shadow-sm">
                          <ImagePlus className="h-6 w-6" />
                        </div>
                        <span className="mt-3 text-sm font-bold text-[#0F172A]">
                          {isDragging
                            ? 'Lepas gambar di sini...'
                            : 'Drag & drop atau pilih gambar bukti transfer'}
                        </span>
                        <span className="mt-1 font-mono text-[11px] text-[#64748B]">
                          JPG / PNG / WEBP &bull; KOMPRESI OTOMATIS SISI CLIENT
                        </span>
                        <input
                          id="bukti-file"
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleFileChange}
                          className="sr-only"
                        />
                      </label>
                    ) : (
                      <div className="mt-2.5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-[#0F172A]">
                              {compressed?.file.name}
                            </p>
                            <p className="font-numeric mt-0.5 text-[11px] font-semibold text-[#10B981]">
                              {compressed
                                ? `${formatKb(compressed.originalBytes)} → ${formatKb(
                                    compressed.compressedBytes
                                  )} (${compressed.width}×${compressed.height}px • Hemat ${savingsPct}%)`
                                : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={clearSelectedFile}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Ganti / Hapus
                          </button>
                        </div>
                        <img
                          src={previewUrl}
                          alt="Pratinjau bukti transfer"
                          className="max-h-64 w-full rounded-xl border border-[#E2E8F0] bg-white object-contain p-1"
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-6 flex flex-col gap-3 border-t border-dashed border-[#CBD5E1] pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Nominal Tercatat ({activeKelipatan} Bulan)
                    </span>
                    <span className="font-numeric text-lg font-extrabold text-[#2563EB]">
                      {formatRupiah(totalNominal)}
                    </span>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || compressing || cooldownSec > 0}
                    className="tech-btn-primary px-6 py-3"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    {submitting
                      ? 'Mengirim Bukti...'
                      : cooldownSec > 0
                        ? `Tunggu ${cooldownSec}d...`
                        : 'Kirim Konfirmasi Bayar'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
        </div>
      )}
    </PublicLayout>
  );
}
