import { ArrowLeft, Loader2, Lock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { kasConfig } from '../../config/kasConfig';
import { adminLogin } from '../../services/kasApi';
import { BrandLogo } from '../BrandLogo';

interface AdminLoginGateProps {
  onSuccess: (token: string) => void;
}

export function AdminLoginGate({ onSuccess }: AdminLoginGateProps) {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password.trim()) {
      setError('Masukkan password bendahara.');
      return;
    }

    setLoading(true);
    try {
      const data = await adminLogin(password);
      onSuccess(data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="tech-card animate-fade-in-up w-full max-w-md overflow-hidden bg-white shadow-lg">
        <div className="flex items-center gap-3 border-b border-slate-800 bg-[#0F172A] px-6 py-4 text-white">
          <BrandLogo size={40} />
          <div>
            <h1 className="font-heading text-base font-bold text-white">
              Gerbang Password Bendahara
            </h1>
            <p className="font-mono text-[11px] text-[#38BDF8]">
              {kasConfig.namaAngkatan} &bull; {kasConfig.kampus}
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-7">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs leading-relaxed text-[#475569]">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
            <span>
              Area khusus Bendahara ({kasConfig.bendaharaNama}). Sesi aman berlaku selama 2 jam
              selama tab browser aktif.
            </span>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-sm font-semibold text-[#0F172A]">
                Password Bendahara
              </label>
              <input
                id="admin-password"
                type="password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password..."
                className="tech-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <button type="submit" disabled={loading} className="tech-btn-primary w-full py-3">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? 'Memverifikasi...' : 'Masuk ke Ruang Bendahara'}
            </button>
          </form>

          <div className="mt-6 border-t border-dashed border-[#E2E8F0] pt-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#64748B] hover:text-[#2563EB]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke halaman utama
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
