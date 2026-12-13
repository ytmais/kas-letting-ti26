import { ReceiptText, X } from 'lucide-react';
import { useEffect } from 'react';

export interface ReceiptMeta {
  badge?: string;
  tanggal?: string;
  nominal?: string;
  keperluan?: string;
}

interface ImageModalProps {
  src: string | null;
  title: string;
  subtitle?: string;
  receiptMeta?: ReceiptMeta;
  onClose: () => void;
}

export function ImageModal({ src, title, subtitle, receiptMeta, onClose }: ImageModalProps) {
  useEffect(() => {
    if (!src) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="animate-fade-in-up w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
              <ReceiptText className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-heading text-sm font-bold text-[#0F172A]">{title}</h3>
              {subtitle && <p className="mt-0.5 text-xs text-[#64748B]">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E2E8F0] bg-white p-1.5 text-[#475569] transition hover:bg-[#F1F5F9] hover:text-[#0F172A]"
            aria-label="Tutup pratinjau"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {receiptMeta && (
          <div className="border-b border-[#E2E8F0] bg-[#EFF6FF]/60 px-5 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-md bg-[#2563EB]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#2563EB]">
                {receiptMeta.badge || 'KUITANSI TRANSAKSI'}
              </span>
              {receiptMeta.tanggal && (
                <span className="font-numeric text-xs font-medium text-[#64748B]">
                  {receiptMeta.tanggal}
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-3">
              {receiptMeta.keperluan && (
                <p className="text-sm font-semibold text-[#0F172A]">{receiptMeta.keperluan}</p>
              )}
              {receiptMeta.nominal && (
                <p className="font-numeric text-base font-bold text-[#0F172A]">
                  {receiptMeta.nominal}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="flex max-h-[70vh] items-center justify-center overflow-auto bg-[#F4F7FB] p-4 sm:p-6">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-2 shadow-sm">
            <img
              src={src}
              alt={title}
              className="max-h-[60vh] w-auto rounded-lg object-contain"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
