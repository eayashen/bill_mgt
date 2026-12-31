import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRightCircle,
  CheckCircle2,
  Eye,
  MessageSquare,
  XCircle,
} from 'lucide-react';
import { usePaginatedBills } from '../hooks/usePaginatedBills';
import { useReviewerTimeSheets } from '../hooks/useReviewerTimeSheets';
import { api } from '../lib/api';
import type { Bill } from '../types';
import type { DWTimeSheet } from '../types/timesheet';
import { BillSearchInput } from './BillSearchInput';
import { BudgetCodeEditor } from './BudgetCodeEditor';
import {
  SortableBillHeader,
  toggleBillSort,
  type BillSortState,
} from './ClaimantSortHeader';
import { ConveyanceVoucherPreview } from './ConveyanceVoucherPreview';
import { InfiniteScrollFooter } from './InfiniteScrollFooter';
import { PdfActionButtons } from './PdfActionButtons';
import {
  QueueTypeFilter,
  buildQueueEntries,
  type QueueTypeFilterValue,
} from './QueueTypeFilter';
import { RejectModal } from './RejectModal';
import { StatusPill } from './StatusPill';
import {
  TicketTransportHighlightList,
  getTicketTransportRows,
} from './TicketTransportHighlight';
import { TimeSheetReviewModal } from './timesheet/TimeSheetReviewModal';

interface CheckedWorkViewProps {
  onInspectTemplate: () => void;
}

export const CheckedWorkView: React.FC<CheckedWorkViewProps> = ({ onInspectTemplate }) => {
  const [filter, setFilter] = useState<'queue' | 'all'>('queue');
  const [typeFilter, setTypeFilter] = useState<QueueTypeFilterValue>('cb');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortState, setSortState] = useState<BillSortState | null>(null);
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [selectedTimeSheet, setSelectedTimeSheet] = useState<DWTimeSheet | null>(null);
  const [budgetCodeDraft, setBudgetCodeDraft] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const {
    bills,
    loading,
    loadingMore,
    sentinelRef,
    reload: loadQueue,
    upsertBill,
  } = usePaginatedBills({
    mode: 'Checked',
    statusFilter: filter,
    searchQuery,
    sortState,
    onError: setError,
  });

  const {
    timesheets,
    loading: loadingTimeSheets,
    reload: reloadTimeSheets,
    upsertTimeSheet,
  } = useReviewerTimeSheets({
    mode: 'Checked',
    statusFilter: filter,
    searchQuery,
    sortState,
    onError: setError,
  });

  const queueEntries = useMemo(
    () => buildQueueEntries(bills, timesheets, typeFilter, sortState),
    [bills, timesheets, typeFilter, sortState]
  );

  const isQueueLoading =
    typeFilter === 'cb' ? loading : typeFilter === 'dw' ? loadingTimeSheets : loading && loadingTimeSheets;

  const openBillDetail = async (bill: Bill) => {
    setError('');
    setToast('');
    setSelectedBill(bill);
    setBudgetCodeDraft(bill.budget_code ?? bill.claimant_snapshot?.budget_code ?? '');
    try {
      const full = await api.getBill(bill.id);
      setSelectedBill((curr) => (curr?.id === bill.id ? full : curr));
      setBudgetCodeDraft((curr) =>
        curr === (bill.budget_code ?? bill.claimant_snapshot?.budget_code ?? '')
          ? (full.budget_code ?? full.claimant_snapshot?.budget_code ?? '')
          : curr
      );
    } catch {
      // keep summary view if detail fetch fails
    }
  };

  const handleBudgetCodeSaved = (updated: Bill) => {
    setSelectedBill(updated);
    setBudgetCodeDraft(updated.budget_code ?? updated.claimant_snapshot?.budget_code ?? '');
    upsertBill(updated);
  };

  const handleCheckConfirm = async () => {
    if (!selectedBill) return;
    setBusy(true);
    setError('');
    setToast('');
    try {
      const savedCode = (selectedBill.budget_code ?? selectedBill.claimant_snapshot?.budget_code ?? '').trim();
      const nextCode = budgetCodeDraft.trim();
      const updated = await api.checkConfirmBill(
        selectedBill.id,
        nextCode !== savedCode ? nextCode : undefined
      );
      setSelectedBill(updated);
      setBudgetCodeDraft(updated.budget_code ?? updated.claimant_snapshot?.budget_code ?? '');
      setToast(
        `Bill ${updated.bill_no} marked as Checked with your signature. You can now Forward to Next or Download PDF.`
      );
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm check.');
    } finally {
      setBusy(false);
    }
  };

  const handleForwardToNext = async () => {
    if (!selectedBill) return;
    setBusy(true);
    setError('');
    setToast('');
    try {
      const updated = await api.forwardBill(selectedBill.id);
      setSelectedBill(updated);
      setToast(
        `Forwarded ${updated.bill_no} to the Approved user's queue (Status: Pending Approval).`
      );
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to forward bill.');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectConfirm = async (comment: string) => {
    if (!selectedBill) return;
    setBusy(true);
    setError('');
    setToast('');
    try {
      const updated = await api.rejectBill(selectedBill.id, comment);
      setRejectOpen(false);
      setSelectedBill(updated);
      setToast(`Returned ${updated.bill_no} to claimant with status Rejected.`);
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject bill.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!selectedBill) return;
    setBusy(true);
    setError('');
    try {
      await api.downloadBillPdf(selectedBill.id, selectedBill.bill_no);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download PDF.');
    } finally {
      setBusy(false);
    }
  };

  const handlePrintPdf = async () => {
    if (!selectedBill) return;
    setBusy(true);
    setError('');
    try {
      await api.printBillPdf(selectedBill.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to print PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">
            Verification Queue (Checked Mode)
          </h1>
          <p className="text-sm text-[#64748B]">
            Verify conveyance bills, reject with comments, or forward to Approval.
          </p>
        </div>

        {selectedBill && (
          <button
            type="button"
            onClick={() => {
              setSelectedBill(null);
              setError('');
              setToast('');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-medium text-[#0F172A] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Queue</span>
          </button>
        )}
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {toast}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {!selectedBill ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilter('queue')}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${filter === 'queue'
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white border border-[#E2E8F0] text-[#475569]'
                  }`}
              >
                Active Queue (In Review &amp; Checked)
              </button>
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${filter === 'all'
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white border border-[#E2E8F0] text-[#475569]'
                  }`}
              >
                All Non-Draft Bills
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <QueueTypeFilter value={typeFilter} onChange={setTypeFilter} />
              <BillSearchInput value={searchQuery} onChange={setSearchQuery} />
            </div>
          </div>

          {isQueueLoading ? (
            <div className="p-8 text-center text-sm text-[#64748B]">Loading verification queue...</div>
          ) : queueEntries.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              {searchQuery.trim()
                ? `No records match “${searchQuery.trim()}”.`
                : 'No records are currently awaiting verification in this view.'}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold uppercase tracking-wider text-[#475569]">
                      <th scope="col" className="px-4 py-3">Bill No</th>
                      <SortableBillHeader
                        label="Claimant"
                        field="claimant"
                        sort={sortState}
                        onToggle={(field) => setSortState((prev) => toggleBillSort(prev, field))}
                      />
                      <SortableBillHeader
                        label="Period"
                        field="period"
                        sort={sortState}
                        onToggle={(field) => setSortState((prev) => toggleBillSort(prev, field))}
                      />
                      <th scope="col" className="px-4 py-3 text-right">Amount (BDT)</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="px-4 py-3 text-right">Review</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {queueEntries.map((entry) => {
                      if (entry.kind === 'dw') {
                        const ts = entry.timesheet;
                        return (
                          <tr
                            key={`ts-${ts.id}`}
                            className="hover:bg-[#F8FAFC] cursor-pointer"
                            onClick={() => setSelectedTimeSheet(ts)}
                          >
                            <td className="px-4 py-3 font-semibold text-[#0F172A] tabular-nums">
                              <div>{ts.sheet_no}</div>
                              <span className="mt-0.5 inline-block rounded bg-teal-50 border border-teal-200 px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                                DW Time Sheet
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-[#0F172A]">
                                {ts.claimant_snapshot.employee_name}
                              </div>
                              <div className="text-xs text-[#64748B]">
                                {ts.claimant_snapshot.designation || ts.claimant_snapshot.employee_id}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[#475569]">
                              {ts.month_label} {ts.year}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#0F766E]">
                              {ts.total_working_days} Days
                            </td>
                            <td className="px-4 py-3">
                              <StatusPill status={ts.status} />
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTimeSheet(ts);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white hover:bg-[#EFF6FF] px-2.5 py-1 text-xs font-semibold text-[#2563EB] cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Inspect</span>
                              </button>
                            </td>
                          </tr>
                        );
                      }

                      const bill = entry.bill;
                      return (
                        <tr
                          key={bill.id}
                          className="hover:bg-[#F8FAFC] cursor-pointer"
                          onClick={() => openBillDetail(bill)}
                        >
                          <td className="px-4 py-3 font-semibold text-[#0F172A] tabular-nums">
                            {bill.bill_no}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-[#0F172A]">
                              {bill.claimant_snapshot.employee_name}
                            </div>
                            <div className="text-xs text-[#64748B]">
                              {bill.claimant_snapshot.designation || bill.claimant_snapshot.employee_id}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#475569]">{bill.travel_month}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {bill.total_amount.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="px-4 py-3">
                            <StatusPill status={bill.status} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openBillDetail(bill);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white hover:bg-[#EFF6FF] px-2.5 py-1 text-xs font-semibold text-[#2563EB] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Inspect</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {typeFilter !== 'dw' && (
                <InfiniteScrollFooter sentinelRef={sentinelRef} loadingMore={loadingMore} />
              )}
            </>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Review Action Bar */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <StatusPill status={selectedBill.status} />
                <span className="text-sm font-semibold text-[#0F172A] tabular-nums">
                  {selectedBill.bill_no}
                </span>
                <span className="text-xs text-[#64748B]">
                  Claimant: {selectedBill.claimant_snapshot.employee_name}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {(selectedBill.status === 'In Review' || selectedBill.status === 'Checked') && (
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

                {selectedBill.status === 'In Review' && (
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

                {selectedBill.status === 'Checked' && (
                  <>
                    <PdfActionButtons
                      disabled={busy}
                      onDownload={handleDownloadPdf}
                      onPrint={handlePrintPdf}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleForwardToNext}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
                    >
                      <ArrowRightCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Forward to Next</span>
                    </button>
                  </>
                )}

                {selectedBill.status !== 'Checked' && (
                  <PdfActionButtons
                    disabled={busy}
                    variant="neutral"
                    onDownload={handleDownloadPdf}
                    onPrint={handlePrintPdf}
                  />
                )}
              </div>
            </div>

            <BudgetCodeEditor
              bill={selectedBill}
              value={budgetCodeDraft}
              onChange={setBudgetCodeDraft}
              canEdit={selectedBill.status === 'In Review' || selectedBill.status === 'Checked'}
              disabled={busy}
              onSaved={handleBudgetCodeSaved}
              onError={setError}
              onToast={setToast}
            />

            {(selectedBill.notes?.trim() || getTicketTransportRows(selectedBill.items).length > 0) && (
              <div className="pt-3 border-t border-[#E2E8F0] space-y-2.5">
                {selectedBill.notes?.trim() && (
                  <div className="flex items-start gap-2 text-xs text-[#334155]">
                    <MessageSquare className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <span className="font-semibold text-[#0F172A]">Claimant Comment: </span>
                      <span className="whitespace-pre-wrap">{selectedBill.notes.trim()}</span>
                    </div>
                  </div>
                )}
                <TicketTransportHighlightList items={selectedBill.items} />
              </div>
            )}
          </div>

          <ConveyanceVoucherPreview
            bill={selectedBill}
            onInspectTemplate={onInspectTemplate}
          />
        </div>
      )}

      <RejectModal
        open={rejectOpen}
        billNo={selectedBill?.bill_no || ''}
        submitting={busy}
        onCancel={() => setRejectOpen(false)}
        onConfirm={handleRejectConfirm}
      />

      <TimeSheetReviewModal
        open={Boolean(selectedTimeSheet)}
        mode="Checked"
        timesheet={selectedTimeSheet}
        onClose={() => setSelectedTimeSheet(null)}
        onUpdated={(updated) => {
          setSelectedTimeSheet(updated);
          upsertTimeSheet(updated);
        }}
        onQueueChanged={reloadTimeSheets}
      />
    </div>
  );
};
