import { CheckCircle2, Clock3, LogOut, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AccountStatus } from '../types/kas';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AccountStatusBadgeProps {
  status: AccountStatus;
  compact?: boolean;
}

/**
 * Badge status verifikasi akun mahasiswa secara konsisten di seluruh halaman.
 */
export function AccountStatusBadge({ status, compact = false }: AccountStatusBadgeProps) {
  const iconCls = compact ? 'h-2.5 w-2.5' : 'h-3 w-3';
  const textCls = compact ? 'text-[9px]' : 'text-[10px]';

  if (status === 'verified') {
    return (
      <span
        className={`inline-flex items-center gap-0.5 font-semibold text-[#10B981] ${textCls}`}
      >
        <CheckCircle2 className={iconCls} />
        Terverifikasi
      </span>
    );
  }

  if (status === 'rejected') {
    return (
      <span className={`inline-flex items-center gap-0.5 font-semibold text-rose-600 ${textCls}`}>
        <XCircle className={iconCls} />
        Ditolak
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-0.5 font-semibold text-amber-600 ${textCls}`}>
      <Clock3 className={iconCls} />
      Menunggu Verifikasi
    </span>
  );
}

interface UserSessionPillProps {
  compact?: boolean;
  showEmail?: boolean;
}

/**
 * Pill identitas user terautentikasi (Nama + Badge Status + Tombol Keluar),
 * atau tombol "Masuk / Daftar" jika belum login.
 */
export function UserSessionPill({ compact = false, showEmail = false }: UserSessionPillProps) {
  const { user, userToken, logout } = useAuth();

  if (!user || !userToken) {
    return <GoogleSignInButton compact={compact} label="Masuk / Daftar" />;
  }

  const avatarSize = compact ? 'h-6 w-6 text-[11px]' : 'h-7 w-7 text-xs';
  const nameMaxW = compact ? 'max-w-[92px] text-[11px]' : 'max-w-[160px] text-xs';

  return (
    <div
      className={`flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] ${
        compact ? 'py-1 pl-2 pr-1.5' : 'py-1.5 pl-2.5 pr-2'
      }`}
    >
      {user.avatarUrl ? (
        <img
          src={user.avatarUrl}
          alt={user.googleName}
          referrerPolicy="no-referrer"
          className={`${avatarSize} shrink-0 rounded-lg border border-[#E2E8F0] object-cover`}
        />
      ) : (
        <div
          className={`flex shrink-0 items-center justify-center rounded-lg bg-[#2563EB] font-heading font-bold text-white ${avatarSize}`}
        >
          {user.googleName.charAt(0).toUpperCase()}
        </div>
      )}

      <div className="min-w-0 leading-tight">
        <p className={`truncate font-bold text-[#0F172A] ${nameMaxW}`}>{user.googleName}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <AccountStatusBadge status={user.accountStatus} compact={compact} />
          {showEmail && (
            <span className="hidden truncate font-mono text-[10px] text-[#64748B] sm:inline">
              &bull; {user.email}
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={logout}
        className={`inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 font-semibold text-rose-700 transition hover:bg-rose-100 ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'
        }`}
        aria-label="Keluar akun"
      >
        <LogOut className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
        Keluar
      </button>
    </div>
  );
}
