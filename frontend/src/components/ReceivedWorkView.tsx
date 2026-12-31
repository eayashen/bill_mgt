import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarCheck2,
  Edit3,
  Eye,
  FilePlus2,
  MessageSquare,
  Plus,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { usePaginatedBills } from '../hooks/usePaginatedBills';
import { api } from '../lib/api';
import { amountToWords } from '../lib/amountToWords';
import type { Bill, BillItem, BillStatus, TransportMode } from '../types';
import { ConveyanceVoucherPreview } from './ConveyanceVoucherPreview';
import { InfiniteScrollFooter } from './InfiniteScrollFooter';
import { PdfActionButtons } from './PdfActionButtons';
import { StatusPill } from './StatusPill';
import {
  TicketTransportHighlightList,
  getTicketTransportRows,
} from './TicketTransportHighlight';

const TRANSPORT_MODES: TransportMode[] = [
  'Auto',
  'Rickshaw',
  'CNG',
  'Bus',
  'Local bus',
  'Car',
  'Uber',
  'Pathao',
];

const PURPOSE_OF_VISIT_OPTIONS: readonly string[] = [
  'Field Visit (Implementation)',
  'Field Visit (Data Collection)',
  'Field Visit (Monitoring)',
  'Back to Residence',
  'Back to Office',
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

const OTHERS_VALUE = '__OTHERS__';

interface DropdownWithOthersProps {
  id: string;
  ariaLabel: string;
  value: string;
  options: readonly string[];
  onChange: (nextValue: string) => void;
  customPlaceholder: string;
  customAriaLabel: string;
  emptyOptionLabel?: string;
}

/** Select dropdown with an "Others" option that reveals a custom text input storing the user's text directly. */
const DropdownWithOthers: React.FC<DropdownWithOthersProps> = ({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  customPlaceholder,
  customAriaLabel,
  emptyOptionLabel,
}) => {
  const isPreset = options.includes(value);
  const [customMode, setCustomMode] = useState<boolean>(() => Boolean(value) && !isPreset);

  useEffect(() => {
    if (value && isPreset) {
      setCustomMode(false);
    }
  }, [value, isPreset]);

  const showCustomInput = customMode || (Boolean(value) && !isPreset);
  const selectValue = showCustomInput ? OTHERS_VALUE : value;

  return (
    <div className="space-y-1.5">
      <select
        id={id}
        aria-label={ariaLabel}
        value={selectValue}
        onChange={(e) => {
          const next = e.target.value;
          if (next === OTHERS_VALUE) {
            setCustomMode(true);
            onChange(isPreset ? '' : value);
          } else {
            setCustomMode(false);
            onChange(next);
          }
        }}
        className="w-full rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-base md:text-xs"
      >
        {emptyOptionLabel && !value && !showCustomInput && (
          <option value="">{emptyOptionLabel}</option>
        )}
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
        <option value={OTHERS_VALUE}>Others</option>
      </select>

      {showCustomInput && (
        <input
          type="text"
          required
          aria-label={customAriaLabel}
          placeholder={customPlaceholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded border border-[#2563EB]/60 bg-white px-2 py-1.5 text-base md:text-xs focus:border-[#2563EB] focus:outline-none"
        />
      )}
    </div>
  );
};

interface ReceivedWorkViewProps {
  onGoToProfile?: () => void;
  onInspectTemplate: () => void;
  onOpenTimeSheet?: () => void;
}

function formatLocalISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function todayISO(): string {
  return formatLocalISO(new Date());
}

function currentMonthLabel(): string {
  return new Date().toLocaleString('en-US', { month: 'short', year: 'numeric' });
}

function emptyItem(): BillItem {
  return {
    date: todayISO(),
    from_location: '',
    to_location: '',
    transport_mode: 'Auto',
    purpose: 'Field Visit (Implementation)',
    amount: Number.NaN,
  };
}

function normalizeBillItem(item: BillItem): BillItem {
  const parsedAmount =
    typeof item.amount === 'string' && String(item.amount).trim() === ''
      ? Number.NaN
      : Number(item.amount);
  return {
    ...item,
    from_location: item.from_location.trim(),
    to_location: item.to_location.trim(),
    transport_mode: item.transport_mode.trim(),
    purpose: item.purpose.trim(),
    amount: parsedAmount,
  };
}

function isCompleteBillItem(item: BillItem): boolean {
  return Boolean(
    item.date &&
    item.date.trim().length >= 4 &&
    item.from_location &&
    item.to_location &&
    item.transport_mode &&
    Number.isFinite(item.amount) &&
    item.amount >= 0
  );
}

export const ReceivedWorkView: React.FC<ReceivedWorkViewProps> = ({
  onInspectTemplate,
  onOpenTimeSheet,
}) => {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'list' | 'form' | 'preview'>('list');
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);

  // Form state
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [billNo, setBillNo] = useState('');
  const [submissionDate, setSubmissionDate] = useState(todayISO());
  const [travelMonth, setTravelMonth] = useState(currentMonthLabel());
  const [notes, setNotes] = useState('');
  const [commentOpen, setCommentOpen] = useState(false);
  const [items, setItems] = useState<BillItem[]>([emptyItem()]);

  const [busy, setBusy] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const editingBillIdRef = useRef<string | null>(null);
  const billNoRef = useRef<string>('');
  const submissionDateRef = useRef<string>(todayISO());
  const customSubmissionDateRef = useRef<boolean>(false);
  const saveQueueRef = useRef<Promise<Bill | null>>(Promise.resolve(null));
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );

  const {
    bills,
    loading,
    loadingMore,
    sentinelRef,
    reload: loadBills,
    upsertBill,
  } = usePaginatedBills({
    mode: 'Received',
    statusFilter,
    onError: setError,
  });

  useEffect(() => {
    editingBillIdRef.current = editingBillId;
  }, [editingBillId]);

  useEffect(() => {
    billNoRef.current = billNo;
  }, [billNo]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const liveTotal = useMemo(
    () =>
      items.reduce((sum, item) => {
        const val = Number(item.amount);
        return sum + (Number.isFinite(val) && val > 0 ? val : 0);
      }, 0),
    [items]
  );

  const liveWords = useMemo(() => amountToWords(liveTotal), [liveTotal]);
  const ticketTransportRows = useMemo(() => getTicketTransportRows(items), [items]);

  const refreshSubmissionDateToToday = (): string => {
    customSubmissionDateRef.current = false;
    const currentDate = todayISO();
    submissionDateRef.current = currentDate;
    setSubmissionDate(currentDate);
    return currentDate;
  };

  const syncSubmissionDateIfAuto = (): string => {
    if (customSubmissionDateRef.current) {
      return submissionDateRef.current;
    }
    const currentDate = todayISO();
    submissionDateRef.current = currentDate;
    setSubmissionDate(currentDate);
    return currentDate;
  };

  const resolveSubmissionDateForSave = (): string =>
    customSubmissionDateRef.current ? submissionDateRef.current : syncSubmissionDateIfAuto();

  const startNewBill = async () => {
    setError('');
    setToast('');
    setAutoSaveStatus('idle');
    editingBillIdRef.current = null;
    billNoRef.current = '';
    setEditingBillId(null);
    setSelectedBill(null);
    refreshSubmissionDateToToday();
    setTravelMonth(currentMonthLabel());
    setNotes('');
    setCommentOpen(false);
    setItems([emptyItem()]);
    setViewMode('form');
    try {
      const res = await api.getNextBillNo();
      billNoRef.current = res.bill_no;
      setBillNo(res.bill_no);
    } catch {
      const fallbackBillNo = `CB-${new Date().toISOString().slice(0, 7).replace('-', '')}-001`;
      billNoRef.current = fallbackBillNo;
      setBillNo(fallbackBillNo);
    }
  };

  const startEditBill = (bill: Bill) => {
    setError('');
    setToast('');
    setAutoSaveStatus('idle');
    editingBillIdRef.current = bill.id;
    billNoRef.current = bill.bill_no;
    setEditingBillId(bill.id);
    setSelectedBill(bill);
    setBillNo(bill.bill_no);
    refreshSubmissionDateToToday();
    setTravelMonth(bill.travel_month);
    setNotes(bill.notes || '');
    setCommentOpen(Boolean((bill.notes || '').trim()));
    setItems(bill.items.length ? bill.items.map((i) => ({ ...i })) : [emptyItem()]);
    setViewMode('form');
  };

  const openPreview = async (bill: Bill) => {
    setError('');
    setToast('');
    setSelectedBill(bill);
    setViewMode('preview');
    try {
      const full = await api.getBill(bill.id);
      setSelectedBill((curr) => (curr?.id === bill.id ? full : curr));
    } catch {
      // keep summary preview if detail fetch fails
    }
  };

  const updateItem = (idx: number, patch: Partial<BillItem>) => {
    syncSubmissionDateIfAuto();
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const persistDraft = useCallback(
    (
      validItems: BillItem[],
      metadata: {
        billNo: string;
        submissionDate: string;
        travelMonth: string;
        notes: string;
      },
      options: { background?: boolean; validateDates?: boolean } = {}
    ): Promise<Bill | null> => {
      const runSave = async (): Promise<Bill | null> => {
        const activeBillId = editingBillIdRef.current;
        const resolvedBillNo = metadata.billNo.trim() || billNoRef.current.trim();
        const validateDates = options.validateDates ?? true;
        let saved: Bill;
        if (activeBillId) {
          saved = await api.updateBill(activeBillId, {
            bill_no: resolvedBillNo,
            submission_date: metadata.submissionDate,
            travel_month: metadata.travelMonth.trim(),
            items: validItems,
            notes: metadata.notes.trim(),
            validate_dates: validateDates,
          });
        } else {
          saved = await api.createBill({
            bill_no: resolvedBillNo || undefined,
            submission_date: metadata.submissionDate,
            travel_month: metadata.travelMonth.trim(),
            items: validItems,
            notes: metadata.notes.trim(),
            validate_dates: validateDates,
          });
        }
        editingBillIdRef.current = saved.id;
        billNoRef.current = saved.bill_no;
        setEditingBillId(saved.id);
        setBillNo(saved.bill_no);
        setSelectedBill(saved);

        if (options.background) {
          upsertBill(saved, statusFilter === 'all' || statusFilter === saved.status);
        }
        return saved;
      };

      const queued = saveQueueRef.current.catch(() => null).then(runSave);
      saveQueueRef.current = queued;
      return queued;
    },
    [statusFilter, upsertBill]
  );

  const autoSaveDraft = (snapshotItems: BillItem[], notesOverride?: string) => {
    const completedItems = snapshotItems.map(normalizeBillItem).filter(isCompleteBillItem);
    const activeSubmissionDate = resolveSubmissionDateForSave();
    if (!completedItems.length || !activeSubmissionDate || !travelMonth.trim()) {
      return;
    }

    setAutoSaveStatus('saving');
    void persistDraft(
      completedItems,
      {
        billNo,
        submissionDate: activeSubmissionDate,
        travelMonth,
        notes: notesOverride ?? notes,
      },
      { background: true, validateDates: false }
    )
      .then((saved) => {
        if (saved) {
          setAutoSaveStatus('saved');
        }
      })
      .catch((err) => {
        setAutoSaveStatus('error');
        setError(err instanceof Error ? err.message : 'Failed to auto-save draft.');
      });
  };

  const addRow = () => {
    const snapshot = items;
    syncSubmissionDateIfAuto();
    setItems((prev) => [...prev, emptyItem()]);
    autoSaveDraft(snapshot);
  };

  const addNextRow = () => {
    const snapshot = items;
    syncSubmissionDateIfAuto();
    setItems((prev) => {
      const lastItem = prev[prev.length - 1];
      return [
        ...prev,
        {
          ...emptyItem(),
          from_location: lastItem?.to_location ?? '',
        },
      ];
    });
    autoSaveDraft(snapshot);
  };

  const removeRow = (idx: number) => {
    syncSubmissionDateIfAuto();
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const getRowFields = (item: BillItem, idx: number) => [
    {
      key: 'date',
      id: `row-${idx}-date`,
      label: 'Travel Date',
      control: (
        <input
          id={`row-${idx}-date`}
          type="date"
          aria-label={`Row ${idx + 1} date`}
          required
          value={item.date}
          onChange={(e) => updateItem(idx, { date: e.target.value })}
          className="w-full rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-base md:text-xs tabular-nums"
        />
      ),
    },
    {
      key: 'from',
      id: `row-${idx}-from`,
      label: 'From',
      control: (
        <input
          id={`row-${idx}-from`}
          type="text"
          aria-label={`Row ${idx + 1} from location`}
          required
          placeholder="Origin"
          value={item.from_location}
          onChange={(e) => updateItem(idx, { from_location: e.target.value })}
          className="w-full rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-base md:text-xs"
        />
      ),
    },
    {
      key: 'to',
      id: `row-${idx}-to`,
      label: 'To',
      control: (
        <input
          id={`row-${idx}-to`}
          type="text"
          aria-label={`Row ${idx + 1} to location`}
          required
          placeholder="Destination"
          value={item.to_location}
          onChange={(e) => updateItem(idx, { to_location: e.target.value })}
          className="w-full rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-base md:text-xs"
        />
      ),
    },
    {
      key: 'purpose',
      id: `row-${idx}-purpose`,
      label: 'Purpose of Visit',
      control: (
        <DropdownWithOthers
          id={`row-${idx}-purpose`}
          ariaLabel={`Row ${idx + 1} purpose`}
          value={item.purpose}
          options={PURPOSE_OF_VISIT_OPTIONS}
          onChange={(nextPurpose) => updateItem(idx, { purpose: nextPurpose })}
          customPlaceholder="Enter custom purpose"
          customAriaLabel={`Row ${idx + 1} custom purpose`}
          emptyOptionLabel="Select purpose"
        />
      ),
    },
    {
      key: 'mode',
      id: `row-${idx}-mode`,
      label: 'Transport Type',
      control: (
        <DropdownWithOthers
          id={`row-${idx}-mode`}
          ariaLabel={`Row ${idx + 1} transport mode`}
          value={item.transport_mode}
          options={TRANSPORT_MODES}
          onChange={(nextMode) => updateItem(idx, { transport_mode: nextMode })}
          customPlaceholder="Enter transport type"
          customAriaLabel={`Row ${idx + 1} custom transport mode`}
        />
      ),
    },
    {
      key: 'amount',
      id: `row-${idx}-amount`,
      label: 'Amount (BDT)',
      control: (
        <input
          id={`row-${idx}-amount`}
          type="number"
          aria-label={`Row ${idx + 1} amount`}
          required
          min="0"
          step="1"
          value={Number.isFinite(item.amount) ? item.amount : ''}
          onChange={(e) => {
            const raw = e.target.value;
            updateItem(idx, { amount: raw === '' ? Number.NaN : Number(raw) });
          }}
          className="w-full rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-base md:text-xs text-right tabular-nums"
        />
      ),
    },
  ];

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setToast('');

    const validItems = items.map(normalizeBillItem);
    if (validItems.some((it) => !isCompleteBillItem(it))) {
      setError('Every travel row must include From, To, Transport Type, and an Amount of 0 or greater.');
      return;
    }

    setBusy(true);
    try {
      const saved = await persistDraft(validItems, {
        billNo,
        submissionDate: resolveSubmissionDateForSave(),
        travelMonth,
        notes,
      });
      if (!saved) return;
      setAutoSaveStatus('saved');
      setToast(`Saved ${saved.bill_no} to Database. Review the bill preview below.`);
      setViewMode('preview');
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save conveyance bill.');
    } finally {
      setBusy(false);
    }
  };

  const handleFinalSubmit = async () => {
    if (!selectedBill) return;
    setBusy(true);
    setError('');
    setToast('');
    try {
      const updated = await api.submitBill(selectedBill.id);
      setSelectedBill(updated);
      setToast(`Submitted ${updated.bill_no} to the Checked verification queue (Status: In Review).`);
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit bill.');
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

  const handleDeleteDraft = async (bill: Bill) => {
    setBusy(true);
    setError('');
    try {
      await api.deleteDraft(bill.id);
      setToast(`Deleted draft ${bill.bill_no}.`);
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete draft.');
    } finally {
      setBusy(false);
    }
  };

  const canEditStatus = (status: BillStatus) => status === 'Draft' || status === 'Rejected';

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">My Conveyance Bills (Received Mode)</h1>
          <p className="text-sm text-[#64748B]">
            Create travel bill, preview PDFs, submit for verification, and track status.
          </p>
        </div>

        {viewMode === 'list' ? (
          <div className="flex flex-wrap items-center gap-2.5">
            {onOpenTimeSheet && (
              <button
                type="button"
                onClick={onOpenTimeSheet}
                className="inline-flex items-center gap-2 rounded-lg border border-[#0F766E] bg-white hover:bg-teal-50 px-4 py-2.5 text-sm font-semibold text-[#0F766E] shadow-xs transition-colors cursor-pointer"
              >
                <CalendarCheck2 className="w-4 h-4" aria-hidden="true" />
                <span>DW Time Sheet</span>
              </button>
            )}
            <button
              type="button"
              onClick={startNewBill}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" aria-hidden="true" />
              <span>New Conveyance Bill</span>
            </button>
          </div>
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
            <span>Back to My Bills</span>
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

      {/* VIEW 1: BILLS LIST */}
      {viewMode === 'list' && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 sm:px-6 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center gap-2">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setStatusFilter(f.value)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${statusFilter === f.value
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
                  }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-[#64748B]">Loading conveyance bills...</div>
          ) : bills.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-[#64748B]">No conveyance bills match the selected filter.</p>
              <button
                type="button"
                onClick={startNewBill}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create Your First Bill</span>
              </button>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold uppercase tracking-wider text-[#475569]">
                      <th scope="col" className="px-4 py-3">Bill No</th>
                      <th scope="col" className="px-4 py-3">Date</th>
                      <th scope="col" className="px-4 py-3">Travel Period</th>
                      <th scope="col" className="px-4 py-3 text-center">Items</th>
                      <th scope="col" className="px-4 py-3 text-right">Amount</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {bills.map((bill) => (
                      <React.Fragment key={bill.id}>
                        <tr className="hover:bg-[#F8FAFC]/80">
                          <td className="px-4 py-3 font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                            {bill.bill_no}
                          </td>
                          <td className="px-4 py-3 text-[#475569] tabular-nums whitespace-nowrap">
                            {bill.submission_date}
                          </td>
                          <td className="px-4 py-3 text-[#475569] whitespace-nowrap">
                            {bill.travel_month}
                          </td>
                          <td className="px-4 py-3 text-center tabular-nums text-[#475569]">
                            {bill.items.length}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#0F172A]">
                            {bill.total_amount.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="px-4 py-3">
                            <StatusPill status={bill.status} />
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openPreview(bill)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-medium text-[#0F172A] cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Preview</span>
                              </button>
                              {canEditStatus(bill.status) && (
                                <button
                                  type="button"
                                  onClick={() => startEditBill(bill)}
                                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 text-xs font-medium text-[#2563EB] cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{bill.status === 'Rejected' ? 'Edit & Resubmit' : 'Edit'}</span>
                                </button>
                              )}
                              {bill.status === 'Draft' && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDraft(bill)}
                                  aria-label={`Delete draft ${bill.bill_no}`}
                                  className="inline-flex items-center rounded-md border border-red-200 bg-white hover:bg-red-50 p-1.5 text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {bill.status === 'Rejected' && bill.rejection && (
                          <tr className="bg-red-50/60">
                            <td colSpan={7} className="px-4 py-2 text-xs text-red-800">
                              <div className="flex items-start gap-2">
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                                <div>
                                  <strong>
                                    Rejected by {bill.rejection.rejected_by_name} ({bill.rejection.rejected_by_role} Mode):
                                  </strong>{' '}
                                  {bill.rejection.comment}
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
              <InfiniteScrollFooter sentinelRef={sentinelRef} loadingMore={loadingMore} />
            </>
          )}
        </div>
      )}

      {/* VIEW 2: CREATE / EDIT FORM */}
      {viewMode === 'form' && (
        <form onSubmit={handleSaveDraft} className="space-y-5">
          {selectedBill?.status === 'Rejected' && selectedBill.rejection && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold">
                  Returned for Revision ({selectedBill.rejection.rejected_by_role} -{' '}
                  {selectedBill.rejection.rejected_by_name})
                </div>
                <p className="mt-0.5 text-xs">{selectedBill.rejection.comment}</p>
              </div>
            </div>
          )}

          {/* Bill Metadata */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Bill Metadata</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="bill-no" className="block text-xs font-medium text-[#0F172A] mb-1">
                  Bill No. <span className="text-red-600">*</span>
                </label>
                <input
                  id="bill-no"
                  type="text"
                  required
                  value={billNo}
                  onChange={(e) => {
                    syncSubmissionDateIfAuto();
                    setBillNo(e.target.value);
                  }}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-base md:text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="sub-date" className="block text-xs font-medium text-[#0F172A] mb-1">
                  Submission Date <span className="text-red-600">*</span>
                </label>
                <input
                  id="sub-date"
                  type="date"
                  required
                  value={submissionDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    customSubmissionDateRef.current = Boolean(val);
                    submissionDateRef.current = val;
                    setSubmissionDate(val);
                  }}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-base md:text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="travel-month" className="block text-xs font-medium text-[#0F172A] mb-1">
                  Travel / Period Month <span className="text-red-600">*</span>
                </label>
                <input
                  id="travel-month"
                  type="text"
                  required
                  value={travelMonth}
                  onChange={(e) => {
                    syncSubmissionDateIfAuto();
                    setTravelMonth(e.target.value);
                  }}
                  placeholder="e.g. Dec 2026"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-base md:text-sm focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Dynamic Line Items Table */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-sm font-semibold text-[#0F172A]">Conveyance Line Items</h2>
                {autoSaveStatus === 'saving' && (
                  <span className="text-[11px] font-medium text-[#2563EB]">
                    Auto-saving draft...
                  </span>
                )}
                {autoSaveStatus === 'saved' && (
                  <span className="text-[11px] font-medium text-emerald-700">
                    Draft auto-saved
                  </span>
                )}
                {autoSaveStatus === 'error' && (
                  <span className="text-[11px] font-medium text-red-600">
                    Auto-save failed
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-[#EFF6FF] hover:bg-blue-100 px-3 py-1.5 text-xs font-semibold text-[#2563EB] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Row</span>
              </button>
            </div>

            {isMobile ? (
              <div className="p-3 space-y-3 bg-[#F8FAFC]/50">
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-[#CBD5E1] bg-white p-3.5 shadow-xs space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A] tabular-nums">
                        <span className="inline-flex items-center justify-center rounded-md bg-[#EFF6FF] border border-blue-200 px-2 py-0.5 text-[#2563EB]">
                          #{idx + 1}
                        </span>
                        <span>Travel Row</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        disabled={items.length <= 1}
                        aria-label={`Remove row ${idx + 1}`}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      {getRowFields(item, idx).map((field) => (
                        <div
                          key={field.key}
                          className="grid grid-cols-[110px_1fr] items-center gap-2"
                        >
                          <label
                            htmlFor={field.id}
                            className="font-semibold text-[#475569]"
                          >
                            {field.label}
                          </label>
                          {field.control}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[780px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569] font-semibold">
                      <th scope="col" className="px-3 py-2.5 text-center w-10">#</th>
                      <th scope="col" className="px-2 py-2.5 text-left w-36">Travel Date</th>
                      <th scope="col" className="px-2 py-2.5 text-left">From</th>
                      <th scope="col" className="px-2 py-2.5 text-left">To</th>
                      <th scope="col" className="px-2 py-2.5 text-left">Purpose of Visit</th>
                      <th scope="col" className="px-2 py-2.5 text-left w-32">Transport Type</th>
                      <th scope="col" className="px-2 py-2.5 text-right w-28">Amount (BDT)</th>
                      <th scope="col" className="px-2 py-2.5 text-center w-12">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 text-center tabular-nums text-[#64748B]">
                          {idx + 1}
                        </td>
                        {getRowFields(item, idx).map((field) => (
                          <td key={field.key} className="px-2 py-2">
                            {field.control}
                          </td>
                        ))}
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(idx)}
                            disabled={items.length <= 1}
                            aria-label={`Remove row ${idx + 1}`}
                            className="p-1 text-[#64748B] hover:text-red-600 disabled:opacity-30 cursor-pointer"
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

            {/* Real-time Totals & Amount in Words */}
            <div className="px-5 py-4 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-[#475569]">
                <span className="font-semibold text-[#0F172A]">Amount in Words: </span>
                <span>{liveWords}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-4">
                <button
                  type="button"
                  onClick={addNextRow}
                  title="Add a new row using the previous row's To location as From"
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Next</span>
                </button>
                <div className="text-right">
                  <span className="text-xs text-[#64748B] mr-2">Grand Total:</span>
                  <span className="text-lg font-bold text-[#0F172A] tabular-nums">
                    BDT{' '}
                    {liveTotal.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div
            className={`border rounded-xl p-4 shadow-xs space-y-3 transition-colors ${ticketTransportRows.length > 0
              ? 'border-amber-300 bg-amber-50/30'
              : 'border-[#E2E8F0] bg-white'
              }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                aria-expanded={commentOpen}
                onClick={() => setCommentOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${commentOpen || notes.trim() || ticketTransportRows.length > 0
                  ? 'border-[#93C5FD] bg-[#EFF6FF] text-[#2563EB] hover:bg-blue-100'
                  : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-slate-50'
                  }`}
              >
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Comment</span>
                {ticketTransportRows.length > 0 && (
                  <span className="ml-0.5 rounded-full bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 tabular-nums">
                    {ticketTransportRows.length}
                  </span>
                )}
              </button>

              {!commentOpen && notes.trim() && (
                <p className="text-xs text-[#475569] truncate max-w-full sm:max-w-xl">
                  <span className="font-semibold text-[#0F172A]">Note to Checker:</span>{' '}
                  {notes.trim()}
                </p>
              )}
            </div>

            <TicketTransportHighlightList items={items} />

            {commentOpen && (
              <div className="space-y-2 pt-1">
                <textarea
                  id="bill-comment"
                  rows={3}
                  value={notes}
                  onChange={(e) => {
                    syncSubmissionDateIfAuto();
                    setNotes(e.target.value);
                  }}
                  placeholder="Comment any additional information..."
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-base md:text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none"
                />
                <div className="flex items-center justify-end gap-2">
                  {notes.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotes('');
                        autoSaveDraft(items, '');
                      }}
                      className="rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-medium text-[#475569] cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      autoSaveDraft(items, notes);
                      setCommentOpen(false);
                    }}
                    className="rounded-lg border border-blue-200 bg-[#EFF6FF] hover:bg-blue-100 px-3 py-1.5 text-xs font-semibold text-[#2563EB] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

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
              className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{busy ? 'Saving...' : 'Save & Preview'}</span>
            </button>
          </div>
        </form>
      )}

      {/* VIEW 3: SAVE & LIVE A4 PDF VOUCHER PREVIEW FLOW */}
      {viewMode === 'preview' && selectedBill && (
        <div className="space-y-5">
          {/* Action Bar */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <StatusPill status={selectedBill.status} />
              <span className="text-sm font-semibold text-[#0F172A] tabular-nums">
                {selectedBill.bill_no}
              </span>
              <span className="text-xs text-[#64748B] tabular-nums">
                • BDT{' '}
                {selectedBill.total_amount.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {canEditStatus(selectedBill.status) && (
                <button
                  type="button"
                  onClick={() => startEditBill(selectedBill)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-[#0F172A] cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Edit Bill</span>
                </button>
              )}

              <PdfActionButtons
                disabled={busy}
                onDownload={handleDownloadPdf}
                onPrint={handlePrintPdf}
              />

              {canEditStatus(selectedBill.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleFinalSubmit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {selectedBill.status === 'Rejected' ? 'Resubmit to Checked' : 'Final Submit'}
                  </span>
                </button>
              )}
            </div>
          </div>

          <ConveyanceVoucherPreview
            bill={selectedBill}
            onInspectTemplate={onInspectTemplate}
          />
        </div>
      )}
    </div>
  );
};
