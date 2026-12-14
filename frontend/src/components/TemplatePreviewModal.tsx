import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { api, apiUrl } from '../lib/api';
import type { TemplateSchema } from '../types';

interface TemplatePreviewModalProps {
  open: boolean;
  onClose: () => void;
}

export const TemplatePreviewModal: React.FC<TemplatePreviewModalProps> = ({ open, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [schema, setSchema] = useState<TemplateSchema | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      api.getTemplateSchema().then(setSchema).catch(() => {});
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="template-dialog-title"
      className="w-[95vw] max-w-5xl rounded-xl border border-[#E2E8F0] bg-white p-0 shadow-xl"
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC]">
        <div>
          <h1 id="template-dialog-title" className="text-base font-semibold text-[#0F172A]">
            Base Bill Template: conveyance.pdf
          </h1>
          {schema && (
            <p className="text-xs text-[#64748B] tabular-nums">
              {schema.layout.page_size} ({schema.page_width_pt} × {schema.page_height_pt} pt) •{' '}
              {schema.detected_tables} layout tables • {(schema.file_size_bytes / 1024).toFixed(1)} KB
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <a
            href={apiUrl('/api/templates/conveyance/preview')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-medium text-[#0F172A]"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open Raw PDF</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close template preview"
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-slate-200/70 hover:text-[#0F172A] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 max-h-[80vh]">
        <div className="lg:col-span-8 bg-slate-100 p-3">
          {open && (
            <iframe
              title="Official conveyance.pdf template preview"
              src="/api/templates/conveyance/preview"
              className="w-full h-[68vh] rounded border border-[#CBD5E1] bg-white"
            />
          )}
        </div>
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[#E2E8F0] p-4 overflow-y-auto space-y-4 text-xs">
          <div>
            <h2 className="font-semibold text-[#0F172A] mb-1.5">Template Columns</h2>
            <ul className="space-y-1 text-[#475569]">
              {schema?.layout.columns.map((c) => (
                <li key={c.key} className="flex justify-between py-1 border-b border-[#F1F5F9]">
                  <span>{c.label}</span>
                  <span className="tabular-nums text-[#64748B]">{c.width_pt} pt</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="font-semibold text-[#0F172A] mb-1.5">Signature Blocks</h2>
            <ul className="list-disc pl-4 space-y-1 text-[#475569]">
              {schema?.layout.signature_blocks.map((s) => (
                <li key={s.key}>{s.label}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </dialog>
  );
};
