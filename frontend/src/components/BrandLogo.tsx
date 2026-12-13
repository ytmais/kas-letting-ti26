import { useId } from 'react';

interface BrandLogoProps {
  className?: string;
  size?: number;
}

/**
 * Logo geometris orisinal TI '26:
 * Perisai heksagonal dengan simbol terminal <TI/26> dan node sirkuit asimetris
 * bergradasi Electric Cobalt -> Tech Cyan.
 */
export function BrandLogo({ className = '', size = 40 }: BrandLogoProps) {
  const uid = useId().replace(/:/g, '');
  const gradMain = `ti26-grad-${uid}`;
  const gradSurface = `ti26-surf-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Logo TI 26 Tech Shield"
    >
      <defs>
        <linearGradient id={gradMain} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#06B6D4" />
        </linearGradient>
        <linearGradient id={gradSurface} x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
      </defs>

      {/* Perisai Heksagonal Luar */}
      <path
        d="M24 3L42 12.2V27.6C42 36.1 34.4 42.6 24 45.4C13.6 42.6 6 36.1 6 27.6V12.2L24 3Z"
        fill={`url(#${gradSurface})`}
        stroke={`url(#${gradMain})`}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Jalur Sirkuit Asimetris Kiri-Atas & Kanan-Bawah */}
      <path
        d="M11 16H15.5L18 12.5"
        stroke="#06B6D4"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.9"
      />
      <rect x="9.5" y="14.5" width="3" height="3" rx="0.8" fill="#06B6D4" />

      <path
        d="M37 31H32L29.5 34.5"
        stroke="#2563EB"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.95"
      />
      <rect x="35.5" y="29.5" width="3" height="3" rx="0.8" fill="#38BDF8" />

      {/* Aksen Node Sirkuit Tengah Atas */}
      <path d="M24 6.5V9.5" stroke="#38BDF8" strokeWidth="1.5" strokeLinecap="round" />
      <polygon points="24,8.5 26,10.5 24,12.5 22,10.5" fill="#06B6D4" opacity="0.85" />

      {/* Simbol Terminal <TI/26> */}
      <text
        x="24"
        y="25.5"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="JetBrains Mono, ui-monospace, monospace"
        fontSize="10.2"
        fontWeight="700"
        letterSpacing="-0.5"
      >
        &lt;TI/26&gt;
      </text>

      {/* Garis Status Bawah */}
      <rect x="16" y="30" width="16" height="2.2" rx="1.1" fill={`url(#${gradMain})`} />
    </svg>
  );
}
