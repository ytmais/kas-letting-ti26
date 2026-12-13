import { Gamepad2, ShieldCheck } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { kasConfig } from '../config/kasConfig';
import { AuthModal } from './AuthModal';
import { BrandLogo } from './BrandLogo';
import { UserSessionPill } from './UserStatusBadge';

interface PublicLayoutProps {
  children: ReactNode;
}

export function PublicLayout({ children }: PublicLayoutProps) {
  const navigate = useNavigate();
  const clickCountRef = useRef(0);
  const resetTimerRef = useRef<number | null>(null);

  const handleSecretLogoClick = () => {
    clickCountRef.current += 1;

    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }

    if (clickCountRef.current >= 5) {
      clickCountRef.current = 0;
      navigate(kasConfig.adminRoute);
      return;
    }

    resetTimerRef.current = window.setTimeout(() => {
      clickCountRef.current = 0;
    }, 2200);
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:px-3.5 sm:py-2 sm:text-sm font-semibold whitespace-nowrap transition-all duration-150 ${
      isActive
        ? 'bg-[#2563EB] text-white shadow-sm'
        : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
    }`;

  return (
    <div className="flex min-h-screen flex-col text-[#0F172A]">
      {/* Modern Floating Navbar */}
      <div className="sticky top-3 z-30 px-3 sm:px-6">
        <header className="mx-auto mt-3 flex max-w-6xl flex-col gap-2.5 rounded-2xl border border-[#E2E8F0] bg-white/95 px-3.5 py-2.5 shadow-sm backdrop-blur-md lg:flex-row lg:items-center lg:justify-between lg:px-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleSecretLogoClick}
                className="group flex shrink-0 items-center justify-center rounded-xl transition hover:scale-[1.03] focus:outline-none"
                aria-label="Logo Kas Letting TI 26"
              >
                <BrandLogo size={38} />
              </button>
              <div className="leading-tight">
                <Link
                  to="/"
                  className="block font-heading text-sm font-extrabold tracking-tight text-[#0F172A] hover:text-[#2563EB] sm:text-base"
                >
                  Kas {kasConfig.singkatanLogo}
                </Link>
                <p className="hidden text-[11px] font-medium text-[#64748B] sm:block">
                  {kasConfig.kampus}
                </p>
              </div>
            </div>

            {/* Mobile Auth Trigger / User Status */}
            <div className="flex items-center gap-2 lg:hidden">
              <UserSessionPill compact />
            </div>
          </div>

          <nav
            className="flex flex-wrap items-center gap-1 border-t border-[#E2E8F0]/70 pt-2 sm:gap-1.5 lg:border-t-0 lg:pt-0"
            aria-label="Navigasi utama"
          >
            <NavLink to="/" end className={navLinkClass}>
              Beranda
            </NavLink>
            <NavLink to="/bayar" className={navLinkClass}>
              Bayar Kas
            </NavLink>
            <NavLink to="/catatan" className={navLinkClass}>
              Catatan Kas
            </NavLink>
            <NavLink
              to="/belajar"
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:px-3.5 sm:py-2 sm:text-sm font-semibold whitespace-nowrap transition-all duration-150 ${
                  isActive
                    ? 'bg-[#0F172A] text-[#06B6D4] shadow-sm'
                    : 'border border-[#06B6D4]/30 bg-[#ECFEFF] text-[#0E7490] hover:border-[#06B6D4] hover:bg-[#CFFAFE]/70'
                }`
              }
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              Belajar IT
            </NavLink>
          </nav>

          {/* Desktop Auth Trigger / Authenticated User Pill */}
          <div className="hidden items-center gap-2 lg:flex">
            <UserSessionPill />
          </div>
        </header>
      </div>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 sm:py-9">
        {children}
      </main>

      {/* Clean Nordic Footer Card */}
      <footer className="mx-auto w-full max-w-6xl px-4 pb-8 pt-2 sm:px-6">
        <div className="tech-card flex flex-col items-start justify-between gap-4 bg-white p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="flex items-center gap-3">
            <BrandLogo size={36} />
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-[#EFF6FF] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#2563EB]">
                  TI &apos;26
                </span>
                <p className="font-heading text-sm font-bold text-[#0F172A]">
                  Prodi Teknologi Informasi &bull; FST {kasConfig.kampus}
                </p>
              </div>
              <p className="text-xs text-[#64748B]">
                Portal kas kolektif &amp; zona belajar interaktif angkatan {kasConfig.namaAngkatan}.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#2563EB]" />
            <div className="text-xs">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                Bendahara Angkatan
              </span>
              <span className="font-heading font-bold text-[#0F172A]">
                {kasConfig.bendaharaNama}
              </span>
            </div>
          </div>
        </div>
      </footer>

      <AuthModal />
    </div>
  );
}
