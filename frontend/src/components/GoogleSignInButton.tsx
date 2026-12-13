import { LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface GoogleSignInButtonProps {
  compact?: boolean;
  label?: string;
}

export function GoogleSignInButton({
  compact = false,
  label = 'Masuk / Daftar',
}: GoogleSignInButtonProps) {
  const { openAuthModal, loadingAuth } = useAuth();

  return (
    <button
      type="button"
      onClick={openAuthModal}
      disabled={loadingAuth}
      className={
        compact
          ? 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8] active:scale-[0.99] disabled:opacity-60'
          : 'tech-btn-primary px-5 py-2.5 text-sm'
      }
    >
      <LogIn className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      <span>{label}</span>
    </button>
  );
}
