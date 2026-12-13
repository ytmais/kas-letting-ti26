import { GoogleLogin } from '@react-oauth/google';
import { AlertCircle, Loader2, ShieldCheck, UserPlus, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { dataSourceConfig, kasConfig } from '../config/kasConfig';
import { useAuth } from '../context/AuthContext';
import { isValidNim, sanitizeInputText } from '../utils/sanitize';
import { BrandLogo } from './BrandLogo';

export function AuthModal() {
  const {
    authModalOpen,
    closeAuthModal,
    loginWithGoogleCredential,
    loginWithStudentForm,
    loadingAuth,
    authError,
    clearAuthError,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [nama, setNama] = useState('');
  const [nim, setNim] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const hasGoogleOAuth = Boolean(dataSourceConfig.googleClientId);

  useEffect(() => {
    if (!authModalOpen) {
      setLocalError(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loadingAuth) {
        closeAuthModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, loadingAuth, closeAuthModal]);

  if (!authModalOpen) return null;

  const displayError = localError || authError;

  const handleQuickSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    const cleanEmail = email.trim().toLowerCase();
    const cleanNama = sanitizeInputText(nama, 100);
    const cleanNim = nim.trim();

    if (!/^[a-z0-9._%+-]+@gmail\.com$/i.test(cleanEmail)) {
      setLocalError('Masukkan alamat email Google yang valid (@gmail.com).');
      return;
    }
    if (cleanNama.length < 2) {
      setLocalError('Nama lengkap wajib diisi (minimal 2 karakter).');
      return;
    }
    if (!isValidNim(cleanNim)) {
      setLocalError('NIM wajib berupa angka 6–15 digit.');
      return;
    }

    try {
      await loginWithStudentForm({
        email: cleanEmail,
        nama: cleanNama,
        nim: cleanNim,
      });
      setEmail('');
      setNama('');
      setNim('');
    } catch {
      // Error is handled in AuthContext
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-4 backdrop-blur-sm"
      onClick={() => !loadingAuth && closeAuthModal()}
      role="dialog"
      aria-modal="true"
      aria-label="Masuk atau Daftar Akun Mahasiswa"
    >
      <div
        className="animate-fade-in-up w-full max-w-md overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#0F172A] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <BrandLogo size={38} />
            <div>
              <h2 className="font-heading text-base font-bold text-white">
                Masuk / Daftar Mahasiswa
              </h2>
              <p className="font-mono text-[11px] text-[#38BDF8]">
                {kasConfig.namaAngkatan} &bull; UIN Ar-Raniry
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loadingAuth}
            onClick={closeAuthModal}
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 transition hover:text-white disabled:opacity-50"
            aria-label="Tutup modal login"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {displayError && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{displayError}</span>
            </div>
          )}

          {/* Opsi 1: Google OAuth Resmi jika tersedia */}
          {hasGoogleOAuth && (
            <div className="mb-5">
              <p className="mb-2.5 text-xs font-semibold text-[#475569]">
                Masuk instan dengan akun Google Anda:
              </p>
              <div className="flex justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <GoogleLogin
                  onSuccess={(credRes) => {
                    setLocalError(null);
                    clearAuthError();
                    if (!credRes.credential) {
                      setLocalError('Kredensial Google tidak diterima.');
                      return;
                    }
                    void loginWithGoogleCredential(credRes.credential).catch(() => {});
                  }}
                  onError={() => {
                    setLocalError('Popup Google Sign-In dibatalkan atau gagal.');
                  }}
                  text="signin_with"
                  shape="rectangular"
                  theme="outline"
                  size="large"

                />
              </div>

              <div className="relative my-5 flex items-center justify-center">
                <div className="w-full border-t border-[#E2E8F0]" />
                <span className="bg-white px-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  atau masuk cepat mahasiswa
                </span>
              </div>
            </div>
          )}

          {/* Opsi 2: Form Masuk / Daftar Cepat Mahasiswa TI '26 */}
          <form onSubmit={handleQuickSubmit} className="space-y-3.5">
            {!hasGoogleOAuth && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#EFF6FF]/70 p-3 text-xs leading-relaxed text-[#334155]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                <span>
                  Daftar atau masuk menggunakan email Google (<strong>@gmail.com</strong>), Nama
                  Lengkap, dan NIM Anda untuk membayar kas serta menyimpan progress belajar.
                </span>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-[#0F172A]">
                Email Google (<span className="font-mono">@gmail.com</span>){' '}
                <span className="text-rose-600">*</span>
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama.mahasiswa@gmail.com"
                className="tech-input mt-1 w-full px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="auth-nama" className="block text-xs font-semibold text-[#0F172A]">
                Nama Lengkap <span className="text-rose-600">*</span>
              </label>
              <input
                id="auth-nama"
                type="text"
                required
                maxLength={100}
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Sesuai KTM / daftar angkatan"
                className="tech-input mt-1 w-full px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="auth-nim" className="block text-xs font-semibold text-[#0F172A]">
                NIM <span className="text-rose-600">*</span>
              </label>
              <input
                id="auth-nim"
                type="text"
                inputMode="numeric"
                required
                maxLength={15}
                value={nim}
                onChange={(e) => setNim(e.target.value.replace(/\D/g, '').slice(0, 15))}
                placeholder="Contoh: 260705073"
                className="tech-input font-numeric mt-1 w-full px-3.5 py-2 text-sm placeholder:font-sans"
              />
            </div>

            <button type="submit" disabled={loadingAuth} className="tech-btn-primary mt-2 w-full py-2.5">
              {loadingAuth ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {loadingAuth ? 'Memproses Akun...' : "Masuk / Daftar Mahasiswa TI '26"}
            </button>
          </form>

          <p className="mt-4 text-center text-[11px] leading-relaxed text-[#64748B]">
            Akun baru otomatis berstatus <strong>Menunggu Verifikasi</strong> hingga disetujui oleh
            Bendahara ({kasConfig.bendaharaNama}).
          </p>
        </div>
      </div>
    </div>
  );
}
