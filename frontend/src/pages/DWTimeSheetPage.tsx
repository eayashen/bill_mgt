import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarCheck2,
  Edit3,
  Eye,
  Plus,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { TimeSheetCalendar, normalizeEntries } from '../components/timesheet/TimeSheetCalendar';
import { TimeSheetPdfPreview } from '../components/timesheet/TimeSheetPdfPreview';
import { PdfActionButtons } from '../components/PdfActionButtons';
import { StatusPill } from '../components/StatusPill';
import { useAuth } from '../context/AuthContext';
import { timesheetApi } from '../services/timesheetApi';
import type {
  DWTimeSheet,
  DWTimeSheetEntry,
  DWTimeSheetStatus,
  TransportChoice,
} from '../types/timesheet';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const STATUS_FILTERS: { label: string; value: string }[] = [
  { label: 'All', value: 'all' },
  { label: 'Draft', value: 'Draft' },
  { label: 'In Review', value: 'In Review' },
  { label: 'Rejected', value: 'Rejected' },
  { label: 'Checked', value: 'Checked' },
  { label: 'Pending Approval', value: 'Pending Approval' },
  { label: 'Approved', value: 'Approved' },
];

interface DWTimeSheetPageProps {
  onGoToProfile?: () => void;
  onBackToConveyance?: () => void;
}

export const DWTimeSheetPage: React.FC<DWTimeSheetPageProps> = ({
  onGoToProfile,
  onBackToConveyance,
}) => {
  const { user } = useAuth();
  const [sheets, setSheets] = useState<DWTimeSheet[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'list' | 'form' | 'preview'>('list');
  const [selectedSheet, setSelectedSheet] = useState<DWTimeSheet | null>(null);

  // Form state
  const now = new Date();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sheetNo, setSheetNo] = useState('');
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [year, setYear] = useState<number>(now.getFullYear());
  const [dutyStation, setDutyStation] = useState('');
  const [budgetCode, setBudgetCode] = useState(user?.budget_code || '');
  const [transport, setTransport] = useState<TransportChoice>('No');
  const [notes, setNotes] = useState('');
  const [entries, setEntries] = useState<DWTimeSheetEntry[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const loadSheets = useCallback(async () => {
    setLoading(true);
    try {
      const data = await timesheetApi.listTimeSheets('Received', statusFilter);
      setSheets(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load DW Time Sheets.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadSheets();
  }, [loadSheets]);

  const startNewSheet = async () => {
    const current = new Date();
    setError('');
    setToast('');
    setEditingId(null);
    setSelectedSheet(null);
    setMonth(current.getMonth() + 1);
    setYear(current.getFullYear());
    setDutyStation('');
    setBudgetCode(user?.budget_code || '');
    setTransport('No');
    setNotes('');
    setEntries([]);
    setViewMode('form');
    try {
      const res = await timesheetApi.getNextSheetNo();
      setSheetNo(res.sheet_no);
    } catch {
      const ym = `${current.getFullYear()}${String(current.getMonth() + 1).padStart(2, '0')}`;
      setSheetNo(`DW-${ym}-01`);
    }
  };

  const startEditSheet = (ts: DWTimeSheet) => {
    setError('');
    setToast('');
    setEditingId(ts.id);
    setSelectedSheet(ts);
    setSheetNo(ts.sheet_no);
    setMonth(ts.month);
    setYear(ts.year);
    setDutyStation(ts.duty_station);
    setBudgetCode(ts.budget_code ?? ts.claimant_snapshot?.budget_code ?? user?.budget_code ?? '');
    setTransport(ts.transport);
    setNotes(ts.notes || '');
    setEntries(normalizeEntries(ts.entries || []));
    setViewMode('form');
  };

  const openPreview = async (ts: DWTimeSheet) => {
    setError('');
    setToast('');
    setSelectedSheet(ts);
    setViewMode('preview');
    try {
      const full = await timesheetApi.getTimeSheet(ts.id);
      setSelectedSheet((curr) => (curr?.id === ts.id ? full : curr));
    } catch {
      // keep summary snapshot if detail fetch fails
    }
  };

  const handleMonthYearChange = (nextMonth: number, nextYear: number) => {
    setMonth(nextMonth);
    setYear(nextYear);
    // Reset marked dates when changing month/year so dates always belong to the active header month
    setEntries([]);
  };

  const updateRowRemarks = (date: string, remarks: string) => {
    setEntries((prev) => prev.map((e) => (e.date === date ? { ...e, remarks } : e)));
  };

  const removeRowByDate = (date: string) => {
    setEntries((prev) => normalizeEntries(prev.filter((e) => e.date !== date)));
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setToast('');

    if (!dutyStation.trim()) {
      setError('Duty Station / Location is required.');
      return;
    }
    if (entries.length === 0) {
      setError('Please select at least one worked date on the calendar.');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        month,
        year,
        duty_station: dutyStation.trim(),
        budget_code: budgetCode.trim(),
        transport,
        entries: entries.map(({ sl_no: _sl, ...rest }) => rest),
        notes: notes.trim(),
      };
      const saved = editingId
        ? await timesheetApi.updateTimeSheet(editingId, {
          ...payload,
          sheet_no: sheetNo.trim(),
        })
        : await timesheetApi.createTimeSheet({
          ...payload,
          sheet_no: sheetNo.trim() || undefined,
        });
      setSelectedSheet(saved);
      setEditingId(saved.id);
      setSheetNo(saved.sheet_no);
      setToast(`Saved DW Time Sheet ${saved.sheet_no}. Review HR FORM 9B preview below.`);
      setViewMode('preview');
      await loadSheets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save DW Time Sheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleFinalSubmit = async () => {
    if (!selectedSheet) return;
    setBusy(true);
    setError('');
    setToast('');
    try {
      const updated = await timesheetApi.submitTimeSheet(selectedSheet.id);
      setSelectedSheet(updated);
      setToast(`Submitted ${updated.sheet_no} to the Checked verification queue (Status: In Review).`);
      await loadSheets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit DW Time Sheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDraft = async (ts: DWTimeSheet) => {
    setBusy(true);
    setError('');
    try {
      await timesheetApi.deleteDraft(ts.id);
      setToast(`Deleted draft ${ts.sheet_no}.`);
      await loadSheets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete draft.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!selectedSheet) return;
    setBusy(true);
    setError('');
    try {
      await timesheetApi.downloadTimeSheetPdf(selectedSheet.id, selectedSheet.sheet_no);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download PDF.');
    } finally {
      setBusy(false);
    }
  };

  const handlePrintPdf = async () => {
    if (!selectedSheet) return;
    setBusy(true);
    setError('');
    try {
      await timesheetApi.printTimeSheetPdf(selectedSheet.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to print PDF.');
    } finally {
      setBusy(false);
    }
  };

  const canEditStatus = (status: DWTimeSheetStatus) => status === 'Draft' || status === 'Rejected';
  const monthLabel = MONTH_NAMES[month - 1] || '';
  const yearShort = String(year).slice(-2).padStart(2, '0');

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">
            DW Time Sheet (HR FORM 9B)
          </h1>
          <p className="text-sm text-[#64748B]">
            Daily Wager Attendance Sheet
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === 'list' ? (
            <>
              {onBackToConveyance && (
                <button
                  type="button"
                  onClick={onBackToConveyance}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-[#0F172A] cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  <span>Conveyance Bills</span>
                </button>
              )}
              <button
                type="button"
                onClick={startNewSheet}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors cursor-pointer"
              >
                <CalendarCheck2 className="w-4 h-4" aria-hidden="true" />
                <span>New DW Time Sheet</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setViewMode('list');
                setError('');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-medium text-[#0F172A] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to DW Time Sheets</span>
            </button>
          )}
        </div>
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

      {/* VIEW 1: LIST */}
      {viewMode === 'list' && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 sm:px-6 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center gap-2">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setStatusFilter(f.value)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${statusFilter === f.value
                  ? 'bg-[#0F766E] text-white'
                  : 'bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
                  }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-[#64748B]">Loading DW Time Sheets...</div>
          ) : sheets.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-[#64748B]">No DW Time Sheets match the selected filter.</p>
              <button
                type="button"
                onClick={startNewSheet}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create First DW Time Sheet</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold uppercase tracking-wider text-[#475569]">
                    <th scope="col" className="px-4 py-3">Sheet No</th>
                    <th scope="col" className="px-4 py-3">Month / Year</th>
                    <th scope="col" className="px-4 py-3">Duty Station</th>
                    <th scope="col" className="px-4 py-3 text-center">Working Days</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {sheets.map((ts) => (
                    <React.Fragment key={ts.id}>
                      <tr className="hover:bg-[#F8FAFC]/80">
                        <td className="px-4 py-3 font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                          {ts.sheet_no}
                        </td>
                        <td className="px-4 py-3 text-[#475569] whitespace-nowrap">
                          {ts.month_label} {ts.year}
                        </td>
                        <td className="px-4 py-3 text-[#475569]">{ts.duty_station || '-'}</td>
                        <td className="px-4 py-3 text-center font-semibold tabular-nums text-[#0F172A]">
                          {ts.total_working_days}
                        </td>
                        <td className="px-4 py-3">
                          <StatusPill status={ts.status} />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openPreview(ts)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-medium text-[#0F172A] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Preview</span>
                            </button>
                            {canEditStatus(ts.status) && (
                              <button
                                type="button"
                                onClick={() => startEditSheet(ts)}
                                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 text-xs font-medium text-[#2563EB] cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{ts.status === 'Rejected' ? 'Edit & Resubmit' : 'Edit'}</span>
                              </button>
                            )}
                            {ts.status === 'Draft' && (
                              <button
                                type="button"
                                onClick={() => handleDeleteDraft(ts)}
                                aria-label={`Delete draft ${ts.sheet_no}`}
                                className="inline-flex items-center rounded-md border border-red-200 bg-white hover:bg-red-50 p-1.5 text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {ts.status === 'Rejected' && ts.rejection && (
                        <tr className="bg-red-50/60">
                          <td colSpan={6} className="px-4 py-2 text-xs text-red-800">
                            <div className="flex items-start gap-2">
                              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                              <div>
                                <strong>
                                  Rejected by {ts.rejection.rejected_by_name} (
                                  {ts.rejection.rejected_by_role} Mode):
                                </strong>{' '}
                                {ts.rejection.comment}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: FORM & CALENDAR */}
      {viewMode === 'form' && (
        <form onSubmit={handleSaveDraft} className="space-y-5">
          {selectedSheet?.status === 'Rejected' && selectedSheet.rejection && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold">
                  Returned for Revision ({selectedSheet.rejection.rejected_by_role} -{' '}
                  {selectedSheet.rejection.rejected_by_name})
                </div>
                <p className="mt-0.5 text-xs">{selectedSheet.rejection.comment}</p>
              </div>
            </div>
          )}

          {(!user?.employee_name || !user?.signature_data) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                Your Profile is missing {!user?.employee_name ? 'Employee Name' : 'an eSignature'} — it is stamped automatically on each row of HR FORM 9B.
              </span>
              {onGoToProfile && (
                <button
                  type="button"
                  onClick={onGoToProfile}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  Open Profile
                </button>
              )}
            </div>
          )}

          {/* HR FORM 9B Header Banner & Metadata */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                  icddr,b — HR FORM 9B : DAILY WAGER ATTENDANCE SHEET
                </div>
                <div className="text-sm font-bold text-[#0F172A] mt-0.5">
                  FOR THE MONTH OF <span className="underline">{monthLabel}</span> 20
                  <span className="underline">{yearShort}</span>
                </div>
              </div>
              <div className="text-xs text-[#64748B]">
                Sheet No:{' '}
                <strong className="text-[#0F172A] tabular-nums">{sheetNo || 'Auto'}</strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label htmlFor="ts-month" className="block text-xs font-medium text-[#0F172A] mb-1">
                  Month <span className="text-red-600">*</span>
                </label>
                <select
                  id="ts-month"
                  value={month}
                  onChange={(e) => handleMonthYearChange(Number(e.target.value), year)}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-base md:text-sm focus:border-[#2563EB] focus:outline-none"
                >
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx + 1}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ts-year" className="block text-xs font-medium text-[#0F172A] mb-1">
                  Year <span className="text-red-600">*</span>
                </label>
                <input
                  id="ts-year"
                  type="number"
                  min={2020}
                  max={2099}
                  required
                  value={year}
                  onChange={(e) => {
                    const y = Number(e.target.value);
                    if (Number.isFinite(y)) handleMonthYearChange(month, y);
                  }}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-base md:text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ts-duty-station" className="block text-xs font-medium text-[#0F172A] mb-1">
                  Duty Station / Location <span className="text-red-600">*</span>
                </label>
                <input
                  id="ts-duty-station"
                  type="text"
                  required
                  value={dutyStation}
                  onChange={(e) => setDutyStation(e.target.value)}
                  placeholder="Mohakhali"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-base md:text-sm focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ts-transport" className="block text-xs font-medium text-[#0F172A] mb-1">
                  Transport (Yes/No)
                </label>
                <select
                  id="ts-transport"
                  value={transport}
                  onChange={(e) => setTransport(e.target.value as TransportChoice)}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-base md:text-sm focus:border-[#2563EB] focus:outline-none"
                >
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                </select>
              </div>
            </div>

            {/* Profile Auto-filled Fields + Fixed Center + Budget Code */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-[#E2E8F0] text-xs">
              <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2">
                <div className="text-[#64748B]">Employee No</div>
                <div className="font-semibold text-[#0F172A] tabular-nums mt-0.5">
                  {user?.employee_id || '-'}
                </div>
              </div>
              <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2">
                <div className="text-[#64748B]">Employee Name</div>
                <div className="font-semibold text-[#0F172A] mt-0.5">
                  {user?.employee_name || user?.full_name || '-'}
                </div>
              </div>
              <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2">
                <div className="text-[#64748B]">Designation</div>
                <div className="font-semibold text-[#0F172A] mt-0.5">
                  {user?.designation || '-'}
                </div>
              </div>
              <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2">
                <div className="text-[#64748B]">Center</div>
                <div className="font-semibold text-[#0F766E] mt-0.5">HSPSD</div>
              </div>
              <div>
                <label htmlFor="ts-form-budget" className="block text-xs font-medium text-[#0F172A] mb-1">
                  Budget Code
                </label>
                <input
                  id="ts-form-budget"
                  type="text"
                  value={budgetCode}
                  onChange={(e) => setBudgetCode(e.target.value)}
                  placeholder="From Profile"
                  className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-base md:text-xs tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Interactive Calendar */}
          <TimeSheetCalendar
            month={month}
            year={year}
            entries={entries}
            onChangeEntries={setEntries}
          />

          {/* Auto-Generated Attendance Rows Table */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Generated Attendance Rows (HR FORM 9B)
              </h2>
              <div className="text-xs font-semibold text-[#0F172A] tabular-nums">
                Total Working Days: <span className="text-[#0F766E]">{entries.length}</span>
              </div>
            </div>

            {entries.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#64748B]">
                Select worked dates on the calendar above to auto-generate rows.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[680px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569] font-semibold">
                      <th scope="col" className="px-3 py-2.5 text-center w-14">Sl. No.</th>
                      <th scope="col" className="px-3 py-2.5 text-center w-28">Date</th>
                      <th scope="col" className="px-3 py-2.5 text-center w-28">Arrival Time</th>
                      <th scope="col" className="px-3 py-2.5 text-center w-28">Departure Time</th>
                      <th scope="col" className="px-3 py-2.5 text-center w-32">Signature</th>
                      <th scope="col" className="px-3 py-2.5 text-left">Remarks</th>
                      <th scope="col" className="px-2 py-2.5 text-center w-12">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {entries.map((entry) => (
                      <tr key={entry.date} className="hover:bg-[#F8FAFC]/60">
                        <td className="px-3 py-2 text-center font-semibold tabular-nums text-[#0F172A]">
                          {entry.sl_no}
                        </td>
                        <td className="px-3 py-2 text-center tabular-nums text-[#0F172A]">
                          {entry.display_date}
                        </td>
                        <td className="px-3 py-2 text-center tabular-nums text-[#334155]">
                          {entry.arrival_time}
                        </td>
                        <td className="px-3 py-2 text-center tabular-nums text-[#334155]">
                          {entry.departure_time}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {user?.signature_data ? (
                            <img
                              src={user.signature_data}
                              alt="Signature preview"
                              className="mx-auto max-h-6 w-auto object-contain"
                            />
                          ) : (
                            <span className="text-[11px] text-[#94A3B8]">Missing</span>
                          )}
                        </td>
                        <td className="px-3 py-1.5">
                          <input
                            type="text"
                            aria-label={`Remarks for ${entry.display_date}`}
                            value={entry.remarks}
                            onChange={(e) => updateRowRemarks(entry.date, e.target.value)}
                            placeholder="Optional remarks"
                            className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-base md:text-xs focus:border-[#2563EB] focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeRowByDate(entry.date)}
                            aria-label={`Remove ${entry.display_date}`}
                            className="p-1 text-[#64748B] hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className="rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 px-4 py-2.5 text-sm font-medium text-[#475569] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{busy ? 'Saving...' : 'Save & Preview'}</span>
            </button>
          </div>
        </form>
      )}

      {/* VIEW 3: PREVIEW & FINAL SUBMIT */}
      {viewMode === 'preview' && selectedSheet && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <StatusPill status={selectedSheet.status} />
              <span className="text-sm font-semibold text-[#0F172A] tabular-nums">
                {selectedSheet.sheet_no}
              </span>
              <span className="text-xs text-[#64748B]">
                • {selectedSheet.month_label} {selectedSheet.year} ({selectedSheet.total_working_days} working days)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {canEditStatus(selectedSheet.status) && (
                <button
                  type="button"
                  onClick={() => startEditSheet(selectedSheet)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-[#0F172A] cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Edit Time Sheet</span>
                </button>
              )}

              <PdfActionButtons
                disabled={busy}
                onDownload={handleDownloadPdf}
                onPrint={handlePrintPdf}
              />

              {canEditStatus(selectedSheet.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleFinalSubmit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {selectedSheet.status === 'Rejected' ? 'Resubmit to Checked' : 'Final Submit'}
                  </span>
                </button>
              )}
            </div>
          </div>

          <TimeSheetPdfPreview timesheet={selectedSheet} />
        </div>
      )}
    </div>
  );
};
