import React from 'react';
import { Download, Printer } from 'lucide-react';

interface PdfActionButtonsProps {
  disabled?: boolean;
  variant?: 'primary' | 'neutral';
  onDownload: () => void;
  onPrint: () => void;
}

/** Renders the Download PDF button paired with a Print icon button beside it. */
export const PdfActionButtons: React.FC<PdfActionButtonsProps> = ({
  disabled = false,
  variant = 'primary',
  onDownload,
  onPrint,
}) => {
  const downloadClasses =
    variant === 'neutral'
      ? 'border border-[#E2E8F0] bg-white hover:bg-slate-50 px-3.5 py-2 text-[#0F172A]'
      : 'border border-[#2563EB] bg-white hover:bg-[#EFF6FF] px-4 py-2 text-[#2563EB]';

  return (
    <div className="inline-flex items-center gap-1.5">
      <button
        type="button"
        disabled={disabled}
        onClick={onDownload}
        className={`inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold disabled:opacity-60 cursor-pointer ${downloadClasses}`}
      >
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>Download PDF</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onPrint}
        title="Print PDF"
        aria-label="Print PDF"
        className="inline-flex items-center justify-center rounded-lg border border-[#CBD5E1] bg-white hover:bg-slate-50 p-2 text-[#0F172A] disabled:opacity-60 cursor-pointer"
      >
        <Printer className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
};
