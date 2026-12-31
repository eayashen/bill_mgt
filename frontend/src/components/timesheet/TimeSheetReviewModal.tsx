import React, { useEffect, useState } from 'react';
import {
  ArrowRightCircle,
  BadgeCheck,
  CheckCircle2,
  MessageSquare,
  Save,
  X,
  XCircle,
} from 'lucide-react';
import { timesheetApi } from '../../services/timesheetApi';
import type { DWTimeSheet } from '../../types/timesheet';
import { PdfActionButtons } from '../PdfActionButtons';
import { RejectModal } from '../RejectModal';
import { StatusPill } from '../StatusPill';
import { TimeSheetPdfPreview } from './TimeSheetPdfPreview';

interface TimeSheetReviewModalProps {
  open: boolean;
  mode: 'Checked' | 'Approved';
  timesheet: DWTimeSheet | null;
  onClose: () => void;
  onUpdated: (updated: DWTimeSheet) => void;
  onQueueChanged: () => Promise<void> | void;
}

function todayLocalISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Review and approval modal for DW Time Sheets (HR FORM 9B) in Checked and Approved modes. */
export const TimeSheetReviewModal: React.FC<TimeSheetReviewModalProps> = ({
  open,
  mode,
  timesheet,
  onClose,
  onUpdated,
  onQueueChanged,
}) => {
  const [detail, setDetail] = useState<DWTimeSheet | null>(timesheet);
  const [budgetCodeDraft, setBudgetCodeDraft] = useState('');
  const [checkedDateDraft, setCheckedDateDraft] = useState('');
  const [approvedDateDraft, setApprovedDateDraft] = useState('');
  const [savingBudget, setSavingBudget] = useState(false);
  const [savingDates, setSavingDates] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    setDetail(timesheet);
    setError('');
    setToast('');
    const today = todayLocalISO();
    const initialCode = timesheet?.budget_code ?? timesheet?.claimant_snapshot?.budget_code ?? '';
    const initialCheckedDate = timesheet?.checked_date || today;
    const initialApprovedDate = timesheet?.approved_date || today;
    setBudgetCodeDraft(initialCode);
    setCheckedDateDraft(initialCheckedDate);
    setApprovedDateDraft(initialApprovedDate);

    if (!open || !timesheet) return;
    let active = true;
    void timesheetApi
      .getTimeSheet(timesheet.id)
      .then((full) => {
        if (!active) return;
        setDetail(full);
        setBudgetCodeDraft((curr) =>
          curr === initialCode
            ? (full.budget_code ?? full.claimant_snapshot?.budget_code ?? '')
            : curr
        );
        setCheckedDateDraft((curr) =>
          curr === initialCheckedDate ? (full.checked_date || today) : curr
        );
        setApprovedDateDraft((curr) =>
          curr === initialApprovedDate ? (full.approved_date || today) : curr
        );
      })
      .catch(() => {
        // retain summary snapshot if detail fetch fails
      });
    return () => {
      active = false;
    };
  }, [open, timesheet]);

  if (!open || !detail) {
    return null;
  }

  const savedCode = (detail.budget_code ?? detail.claimant_snapshot?.budget_code ?? '').trim();
  const savedCheckedDate = (detail.checked_date ?? '').trim();
  const savedApprovedDate = (detail.approved_date ?? '').trim();
  const canEditBudgetCode =
    mode === 'Checked'
      ? detail.status === 'In Review' || detail.status === 'Checked'
      : detail.status === 'Pending Approval' || detail.status === 'Approved';
  const datesDirty =
    mode === 'Checked'
      ? checkedDateDraft !== savedCheckedDate || approvedDateDraft !== savedApprovedDate
      : approvedDateDraft !== savedApprovedDate;

  const handleSaveDates = async () => {
    setSavingDates(true);
    setError('');
    setToast('');
    try {
      const updated = await timesheetApi.updateTimeSheetDates(detail.id, {
        ...(mode === 'Checked' ? { checked_date: checkedDateDraft || undefined } : {}),
        approved_date: approvedDateDraft || undefined,
      });
      setDetail(updated);
      setCheckedDateDraft(updated.checked_date ?? '');
      setApprovedDateDraft(updated.approved_date ?? '');
      onUpdated(updated);
      setToast(`Updated approval dates for ${updated.sheet_no}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update dates.');
    } finally {
      setSavingDates(false);
    }
  };

  const handleSaveBudgetCode = async () => {
    setSavingBudget(true);
    setError('');
    setToast('');
    try {
      const updated = await timesheetApi.updateTimeSheetBudgetCode(
        detail.id,
        budgetCodeDraft.trim()
      );
      setDetail(updated);
      setBudgetCodeDraft(updated.budget_code ?? updated.claimant_snapshot?.budget_code ?? '');
      onUpdated(updated);
      setToast(`Budget Code updated to '${updated.budget_code || '-'}' for ${updated.sheet_no}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update Budget Code.');
    } finally {
      setSavingBudget(false);
    }
  };

  const handleCheckConfirm = async () => {
    if (!checkedDateDraft) {
      setError('Please select Checked by Date before confirming.');
      return;
    }
    setBusy(true);
    setError('');
    setToast('');
    try {
      const nextCode = budgetCodeDraft.trim();
      const updated = await timesheetApi.checkConfirmTimeSheet(detail.id, {
        ...(nextCode !== savedCode ? { budget_code: nextCode } : {}),
        checked_date: checkedDateDraft,
        ...(approvedDateDraft ? { approved_date: approvedDateDraft } : {}),
      });
      setDetail(updated);
      setBudgetCodeDraft(updated.budget_code ?? updated.claimant_snapshot?.budget_code ?? '');
      setCheckedDateDraft(updated.checked_date ?? '');
      setApprovedDateDraft(updated.approved_date ?? '');
      onUpdated(updated);
      setToast(
        `DW Time Sheet ${updated.sheet_no} marked as Checked with your signature. You can now Forward to Next or Download PDF.`
      );
      await onQueueChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm check.');
    } finally {
      setBusy(false);
    }
  };

  const handleForward = async () => {
    setBusy(true);
    setError('');
    setToast('');
    try {
      const updated = await timesheetApi.forwardTimeSheet(detail.id);
      setDetail(updated);
      onUpdated(updated);
      setToast(`Forwarded ${updated.sheet_no} to the Approved queue (Status: Pending Approval).`);
      await onQueueChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to forward DW Time Sheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    if (!approvedDateDraft) {
      setError('Please select Approved by Date before confirming.');
      return;
    }
    setBusy(true);
    setError('');
    setToast('');
    try {
      const nextCode = budgetCodeDraft.trim();
      const updated = await timesheetApi.approveTimeSheet(
        detail.id,
        '',
        nextCode !== savedCode ? nextCode : undefined,
        approvedDateDraft
      );
      setDetail(updated);
      setBudgetCodeDraft(updated.budget_code ?? updated.claimant_snapshot?.budget_code ?? '');
      setApprovedDateDraft(updated.approved_date ?? '');
      onUpdated(updated);
      setToast(`Approved ${updated.sheet_no}! Final PDF now includes Checked and Approved signatures.`);
      await onQueueChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve DW Time Sheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectConfirm = async (comment: string) => {
    setBusy(true);
    setError('');
    setToast('');
    try {
      const updated = await timesheetApi.rejectTimeSheet(detail.id, comment);
      setRejectOpen(false);
      setDetail(updated);
      onUpdated(updated);
      setToast(`Returned ${updated.sheet_no} to DW Staff with status Rejected.`);
      await onQueueChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject DW Time Sheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    setBusy(true);
    setError('');
    try {
      await timesheetApi.downloadTimeSheetPdf(detail.id, detail.sheet_no);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download PDF.');
    } finally {
      setBusy(false);
    }
  };

  const handlePrintPdf = async () => {
    setBusy(true);
    setError('');
    try {
      await timesheetApi.printTimeSheetPdf(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to print PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/55 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ts-review-title"
    >
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusPill status={detail.status} />
              <span className="rounded bg-teal-50 border border-teal-200 px-2 py-0.5 text-[11px] font-semibold text-[#0F766E]">
                DW Time Sheet
              </span>
              <h2 id="ts-review-title" className="text-sm font-bold text-[#0F172A] tabular-nums">
                {detail.sheet_no}
              </h2>
              <span className="text-xs text-[#64748B]">
                • {detail.claimant_snapshot.employee_name} ({detail.month_label} {detail.year})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <PdfActionButtons
                disabled={busy}
                onDownload={handleDownloadPdf}
                onPrint={handlePrintPdf}
              />

              {mode === 'Checked' &&
                (detail.status === 'In Review' || detail.status === 'Checked') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRejectOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 px-3.5 py-2 text-xs font-semibold text-red-700 disabled:opacity-60 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                )}

              {mode === 'Checked' && detail.status === 'In Review' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCheckConfirm}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Checked Confirm</span>
                </button>
              )}

              {mode === 'Checked' && detail.status === 'Checked' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleForward}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
                >
                  <ArrowRightCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Forward to Next</span>
                </button>
              )}

              {mode === 'Approved' && detail.status === 'Pending Approval' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRejectOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 px-3.5 py-2 text-xs font-semibold text-red-700 disabled:opacity-60 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleApprove}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
                  >
                    <BadgeCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Approved Confirm</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close review modal"
                className="rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 p-2 text-[#475569] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {canEditBudgetCode && (
            <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                <label
                  htmlFor="ts-budget-code"
                  className="text-xs font-semibold text-[#0F172A] shrink-0"
                >
                  Change Budget Code:
                </label>
                <input
                  id="ts-budget-code"
                  type="text"
                  value={budgetCodeDraft}
                  onChange={(e) => setBudgetCodeDraft(e.target.value)}
                  disabled={busy || savingBudget}
                  placeholder="Enter Budget Code"
                  className="w-full sm:w-64 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-base md:text-xs text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none disabled:bg-slate-50"
                />
                <button
                  type="button"
                  disabled={busy || savingBudget || budgetCodeDraft.trim() === savedCode}
                  onClick={handleSaveBudgetCode}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-[#EFF6FF] hover:bg-blue-100 px-3 py-1.5 text-xs font-semibold text-[#2563EB] disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{savingBudget ? 'Saving...' : 'Save Budget Code'}</span>
                </button>
              </div>
              <span className="text-[11px] text-[#64748B]">
                Saved code:{' '}
                <strong className="text-[#0F172A] tabular-nums">{savedCode || '-'}</strong>
              </span>
            </div>
          )}

          {canEditBudgetCode && (
            <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
                {mode === 'Checked' && (
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="ts-checked-date"
                      className="text-xs font-semibold text-[#0F172A] shrink-0"
                    >
                      Checked by Date: <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="ts-checked-date"
                      type="date"
                      value={checkedDateDraft}
                      onChange={(e) => setCheckedDateDraft(e.target.value)}
                      disabled={busy || savingDates}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-base md:text-xs text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none disabled:bg-slate-50"
                    />
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <label
                    htmlFor="ts-approved-date"
                    className="text-xs font-semibold text-[#0F172A] shrink-0"
                  >
                    Approved by Date:{mode === 'Approved' && <span className="text-red-600"> *</span>}
                  </label>
                  <input
                    id="ts-approved-date"
                    type="date"
                    value={approvedDateDraft}
                    onChange={(e) => setApprovedDateDraft(e.target.value)}
                    disabled={busy || savingDates}
                    className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-base md:text-xs text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none disabled:bg-slate-50"
                  />
                </div>

                <button
                  type="button"
                  disabled={busy || savingDates || !datesDirty}
                  onClick={handleSaveDates}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-[#EFF6FF] hover:bg-blue-100 px-3 py-1.5 text-xs font-semibold text-[#2563EB] disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{savingDates ? 'Saving...' : 'Save Dates'}</span>
                </button>
              </div>
              <span className="text-[11px] text-[#64748B]">
                Defaults to today; change if needed
              </span>
            </div>
          )}

          {detail.notes?.trim() && (
            <div className="pt-3 border-t border-[#E2E8F0] flex items-start gap-2 text-xs text-[#334155]">
              <MessageSquare className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <span className="font-semibold text-[#0F172A]">Staff Comment: </span>
                <span className="whitespace-pre-wrap">{detail.notes.trim()}</span>
              </div>
            </div>
          )}

          {toast && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800"
            >
              {toast}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              {error}
            </div>
          )}
        </div>

        <TimeSheetPdfPreview timesheet={detail} />
      </div>

      <RejectModal
        open={rejectOpen}
        billNo={detail.sheet_no}
        submitting={busy}
        onCancel={() => setRejectOpen(false)}
        onConfirm={handleRejectConfirm}
      />
    </div>
  );
};
