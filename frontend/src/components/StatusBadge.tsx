import type { PaymentStatus } from '../types/kas';

interface StatusBadgeProps {
  status: PaymentStatus;
}

const STATUS_MAP: Record<PaymentStatus, { label: string; classes: string; dot: string }> = {
  verified: {
    label: 'Terverifikasi',
    classes: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
    dot: 'bg-[#10B981]',
  },
  pending: {
    label: 'Menunggu Dicek',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
  },
  cancelled: {
    label: 'Dibatalkan (Tidak Valid)',
    classes: 'bg-rose-50 text-rose-800 border-rose-200',
    dot: 'bg-rose-500',
  },
  rejected: {
    label: 'Ditolak',
    classes: 'bg-slate-100 text-slate-700 border-slate-300',
    dot: 'bg-slate-500',
  },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const cfg = STATUS_MAP[status] ?? STATUS_MAP.pending;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-tight ${cfg.classes}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}
