import React from 'react';
import type { Bill } from '../types';
import type { DWTimeSheet } from '../types/timesheet';
import type { BillSortState } from './ClaimantSortHeader';

export type QueueTypeFilterValue = 'cb' | 'dw' | 'all';

export type MixedQueueItem =
  | { kind: 'cb'; bill: Bill }
  | { kind: 'dw'; timesheet: DWTimeSheet };

const TYPE_OPTIONS: { value: QueueTypeFilterValue; label: string; activeClass: string }[] = [
  {
    value: 'cb',
    label: 'CB',
    activeClass: 'bg-[#2563EB] text-white border-[#2563EB]',
  },
  {
    value: 'dw',
    label: 'DW',
    activeClass: 'bg-[#0F766E] text-white border-[#0F766E]',
  },
  {
    value: 'all',
    label: 'All',
    activeClass: 'bg-[#0F172A] text-white border-[#0F172A]',
  },
];

function getRecordTimestamp(item: MixedQueueItem): number {
  const raw =
    item.kind === 'cb'
      ? item.bill.submitted_at || item.bill.updated_at || item.bill.created_at
      : item.timesheet.submitted_at || item.timesheet.updated_at || item.timesheet.created_at;
  const parsed = Date.parse(raw || '');
  return Number.isNaN(parsed) ? 0 : parsed;
}

function getRecordCode(item: MixedQueueItem): string {
  return item.kind === 'cb' ? item.bill.bill_no : item.timesheet.sheet_no;
}

function getClaimantName(item: MixedQueueItem): string {
  return (
    (item.kind === 'cb'
      ? item.bill.claimant_snapshot?.employee_name
      : item.timesheet.claimant_snapshot?.employee_name) ?? ''
  ).trim();
}

function parsePeriodMs(item: MixedQueueItem): number | null {
  if (item.kind === 'dw') {
    return Date.UTC(item.timesheet.year, item.timesheet.month - 1, 1);
  }
  const period = (item.bill.travel_month ?? '').trim();
  if (/^[A-Za-z]+\s+\d{4}$/.test(period)) {
    const parsed = Date.parse(`1 ${period}`);
    return Number.isNaN(parsed) ? null : parsed;
  }
  const isoMatch = /^(\d{4})[-/](\d{1,2})$/.exec(period);
  if (isoMatch) {
    return Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, 1);
  }
  return null;
}

function getPeriodText(item: MixedQueueItem): string {
  return item.kind === 'cb'
    ? (item.bill.travel_month ?? '').trim()
    : `${item.timesheet.month_label} ${item.timesheet.year}`;
}

/** Builds the filtered queue list, interleaving CB and DW submissions chronologically when mixed. */
export function buildQueueEntries(
  bills: Bill[],
  timesheets: DWTimeSheet[],
  typeFilter: QueueTypeFilterValue,
  sortState: BillSortState | null
): MixedQueueItem[] {
  if (typeFilter === 'cb') {
    return bills.map((bill) => ({ kind: 'cb', bill }));
  }
  if (typeFilter === 'dw') {
    return timesheets.map((timesheet) => ({ kind: 'dw', timesheet }));
  }

  const combined: MixedQueueItem[] = [
    ...bills.map((bill): MixedQueueItem => ({ kind: 'cb', bill })),
    ...timesheets.map((timesheet): MixedQueueItem => ({ kind: 'dw', timesheet })),
  ];

  return combined.sort((a, b) => {
    if (!sortState) {
      const diff = getRecordTimestamp(b) - getRecordTimestamp(a);
      if (diff !== 0) return diff;
      return getRecordCode(a).localeCompare(getRecordCode(b));
    }

    const direction = sortState.order === 'asc' ? 1 : -1;
    let cmp = 0;
    if (sortState.field === 'claimant') {
      cmp = getClaimantName(a).localeCompare(getClaimantName(b), undefined, {
        sensitivity: 'base',
      });
    } else {
      const tA = parsePeriodMs(a);
      const tB = parsePeriodMs(b);
      cmp =
        tA !== null && tB !== null
          ? tA - tB
          : getPeriodText(a).localeCompare(getPeriodText(b), undefined, {
              sensitivity: 'base',
            });
    }
    if (cmp !== 0) {
      return cmp * direction;
    }
    return getRecordCode(a).localeCompare(getRecordCode(b));
  });
}

interface QueueTypeFilterProps {
  value: QueueTypeFilterValue;
  onChange: (next: QueueTypeFilterValue) => void;
}

/** Compact CB / DW / All type filter placed before the queue search input. */
export const QueueTypeFilter: React.FC<QueueTypeFilterProps> = ({ value, onChange }) => {
  return (
    <div
      role="group"
      aria-label="Filter by document type"
      className="inline-flex items-center rounded-lg border border-[#CBD5E1] bg-white p-0.5"
    >
      {TYPE_OPTIONS.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              active
                ? opt.activeClass
                : 'text-[#475569] hover:text-[#0F172A] hover:bg-slate-50'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};
