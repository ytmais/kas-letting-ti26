import type { RefObject } from 'react';

interface QrisPlaceholderProps {
  svgRef?: RefObject<SVGSVGElement | null>;
}

export function QrisPlaceholder({ svgRef }: QrisPlaceholderProps) {
  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 320 380"
      className="h-auto w-full max-w-[260px] rounded-xl border border-[#E2E8F0] bg-white"
      role="img"
      aria-label="Placeholder QRIS Kas Letting TI 26 UIN Ar-Raniry"
    >
      <rect width="320" height="380" fill="#FFFFFF" />
      <rect x="0" y="0" width="320" height="58" fill="#0F172A" />
      <text
        x="160"
        y="26"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="Plus Jakarta Sans, Inter, sans-serif"
        fontSize="13"
        fontWeight="700"
      >
        QRIS KAS LETTING TI &apos;26
      </text>
      <text
        x="160"
        y="44"
        textAnchor="middle"
        fill="#06B6D4"
        fontFamily="Inter, sans-serif"
        fontSize="10"
        fontWeight="600"
      >
        UIN Ar-Raniry Banda Aceh
      </text>

      <rect
        x="40"
        y="76"
        width="240"
        height="240"
        rx="12"
        fill="#F4F7FB"
        stroke="#E2E8F0"
        strokeWidth="1.5"
      />

      <rect x="56" y="92" width="52" height="52" rx="6" fill="#0F172A" />
      <rect x="64" y="100" width="36" height="36" rx="4" fill="#FFFFFF" />
      <rect x="72" y="108" width="20" height="20" rx="2" fill="#2563EB" />

      <rect x="212" y="92" width="52" height="52" rx="6" fill="#0F172A" />
      <rect x="220" y="100" width="36" height="36" rx="4" fill="#FFFFFF" />
      <rect x="228" y="108" width="20" height="20" rx="2" fill="#2563EB" />

      <rect x="56" y="248" width="52" height="52" rx="6" fill="#0F172A" />
      <rect x="64" y="256" width="36" height="36" rx="4" fill="#FFFFFF" />
      <rect x="72" y="264" width="20" height="20" rx="2" fill="#2563EB" />

      <g fill="#0F172A">
        <rect x="122" y="96" width="12" height="12" />
        <rect x="146" y="96" width="12" height="12" />
        <rect x="170" y="96" width="12" height="12" />
        <rect x="190" y="96" width="10" height="10" />
        <rect x="122" y="116" width="24" height="12" />
        <rect x="158" y="116" width="12" height="24" />
        <rect x="182" y="116" width="16" height="12" />
        <rect x="130" y="188" width="16" height="16" fill="#06B6D4" />
        <rect x="158" y="192" width="24" height="12" />
        <rect x="122" y="252" width="14" height="14" />
        <rect x="212" y="278" width="16" height="16" />
      </g>

      <text
        x="160"
        y="340"
        textAnchor="middle"
        fill="#0F172A"
        fontFamily="JetBrains Mono, monospace"
        fontSize="11"
        fontWeight="700"
      >
        LET-TI26-UINAR
      </text>
      <text
        x="160"
        y="358"
        textAnchor="middle"
        fill="#64748B"
        fontFamily="Inter, sans-serif"
        fontSize="10"
      >
        QRIS Resmi Kas Letting TI &apos;26
      </text>
    </svg>
  );
}
