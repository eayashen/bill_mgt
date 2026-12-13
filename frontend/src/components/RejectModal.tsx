import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface RejectModalProps {
  open: boolean;
  billNo: string;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: (comment: string) => Promise<void>;
}

export const RejectModal: React.FC<RejectModalProps> = ({
  open,
  billNo,
  submitting,
  onCancel,
  onConfirm,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setComment('');
      setError('');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = comment.trim();
    if (trimmed.length < 3) {
      setError('Please enter a rejection reason (minimum 3 characters).');
      return;
    }
    setError('');
    await onConfirm(trimmed);
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onCancel}
      aria-labelledby="reject-dialog-title"
      className="w-[92vw] max-w-md rounded-xl border border-[#E2E8F0] bg-white p-0 shadow-xl"
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E8F0] bg-red-50/60">
        <div className="flex items-center gap-2 text-red-800">
          <AlertTriangle className="w-4 h-4" aria-hidden="true" />
          <h1 id="reject-dialog-title" className="text-sm font-semibold">
            Reject Conveyance Bill ({billNo})
          </h1>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close reject dialog"
          className="rounded-lg p-1 text-[#64748B] hover:bg-red-100 hover:text-red-800 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <p className="text-xs text-[#475569]">
          This bill will be returned to the claimant with status <strong>Rejected</strong> along
          with your comment so they can edit and resubmit.
        </p>

        <div>
          <label htmlFor="reject-comment" className="block text-sm font-medium text-[#0F172A] mb-1.5">
            Rejection Comment <span className="text-red-600">*</span>
          </label>
          <textarea
            id="reject-comment"
            required
            rows={4}
            autoFocus
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Comment on the issue..."
            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-base md:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
          />
          {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 px-4 py-2 text-xs font-semibold text-[#475569] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-red-600 hover:bg-red-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Rejecting...' : 'Confirm Rejection'}
          </button>
        </div>
      </form>
    </dialog>
  );
};
