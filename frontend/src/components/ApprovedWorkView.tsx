import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, BadgeCheck, Download, Eye, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import type { Bill } from '../types';
import { ConveyanceVoucherPreview } from './ConveyanceVoucherPreview';
import { RejectModal } from './RejectModal';
import { StatusPill } from './StatusPill';

interface ApprovedWorkViewProps {
  onInspectTemplate: () => void;
}

export const ApprovedWorkView: React.FC<ApprovedWorkViewProps> = ({ onInspectTemplate }) => {
  const [bills, setBills] = useState<Bill[]>([]);
  const [filter, setFilter] = useState<'queue' | 'Approved' | 'all'>('queue');
  const [loading, setLoading] = useState(true);
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [remarks, setRemarks] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listBills('Approved', filter);
      setBills(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Approval queue.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  const openBillDetail = async (bill: Bill) => {
    setError('');
    setToast('');
    setSelectedBill(bill);
    try {
      const full = await api.getBill(bill.id);
      setSelectedBill((curr) => (curr?.id === bill.id ? full : curr));
    } catch {
      // keep summary view if detail fetch fails
    }
  };

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const handleApprove = async () => {
    if (!selectedBill) return;
    setBusy(true);
    setError('');
    setToast('');
    try {
      const updated = await api.approveBill(selectedBill.id, remarks.trim());
      setSelectedBill(updated);
      setRemarks('');
      setToast(
        `Approved ${updated.bill_no}! Final PDF now includes Received, Checked, and Approved signatures.`
      );
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve bill.');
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
      setToast(`Rejected ${updated.bill_no} and returned it to the claimant.`);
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">
            Final Approval Queue (Approved Mode)
          </h1>
          <p className="text-sm text-[#64748B]">
            Review checked conveyance bill, final approval with your signature, or reject with comments.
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
            <span>Back to Approval Queue</span>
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
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter('queue')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${filter === 'queue'
                ? 'bg-[#2563EB] text-white'
                : 'bg-white border border-[#E2E8F0] text-[#475569]'
                }`}
            >
              Pending Approval
            </button>
            <button
              type="button"
              onClick={() => setFilter('Approved')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${filter === 'Approved'
                ? 'bg-[#2563EB] text-white'
                : 'bg-white border border-[#E2E8F0] text-[#475569]'
                }`}
            >
              Approved
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${filter === 'all'
                ? 'bg-[#2563EB] text-white'
                : 'bg-white border border-[#E2E8F0] text-[#475569]'
                }`}
            >
              All History
            </button>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-[#64748B]">Loading approval queue...</div>
          ) : bills.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              No conveyance bills in this view.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold uppercase tracking-wider text-[#475569]">
                    <th scope="col" className="px-4 py-3">Bill No</th>
                    <th scope="col" className="px-4 py-3">Claimant</th>
                    <th scope="col" className="px-4 py-3">Checked By</th>
                    <th scope="col" className="px-4 py-3 text-right">Amount (BDT)</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {bills.map((bill) => (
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
                        <div className="text-xs text-[#64748B]">{bill.travel_month}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#475569]">
                        {bill.checked_record?.employee_name || '-'}
                      </td>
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
                          <span>Review</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Approval Action Bar */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <StatusPill status={selectedBill.status} />
                <span className="text-sm font-semibold text-[#0F172A] tabular-nums">
                  {selectedBill.bill_no}
                </span>
                <span className="text-xs text-[#64748B]">
                  Checked by {selectedBill.checked_record?.employee_name || '-'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2563EB] bg-white hover:bg-[#EFF6FF] px-3.5 py-2 text-xs font-semibold text-[#2563EB] disabled:opacity-60 cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download PDF</span>
                </button>

                {selectedBill.status === 'Pending Approval' && (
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
                      <span>Approve Bill</span>
                    </button>
                  </>
                )}
              </div>
            </div>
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
    </div>
  );
};
