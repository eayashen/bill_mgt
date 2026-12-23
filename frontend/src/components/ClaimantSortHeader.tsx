import React from 'react';
import { ArrowDownAZ, ArrowUpZA } from 'lucide-react';
import type { Bill } from '../types';

export type BillSortField = 'claimant' | 'period';
export type SortDirection = 'asc' | 'desc';

export interface BillSortState {
  field: BillSortField;
  order: SortDirection;
}

/** Cycles a table column sort through ascending, descending, and unsorted. */
export function toggleBillSort(
  current: BillSortState | null,
  field: BillSortField
): BillSortState | null {
  if (current?.field !== field) {
    return { field, order: 'asc' };
  }
  if (current.order === 'asc') {
    return { field, order: 'desc' };
  }
  return null;
}

function parsePeriodTimestamp(period: string): number | null {
  const trimmed = period.trim();
  if (/^[A-Za-z]+\s+\d{4}$/.test(trimmed)) {
    const parsed = Date.parse(`1 ${trimmed}`);
    return Number.isNaN(parsed) ? null : parsed;
  }
  const isoMatch = /^(\d{4})[-/](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    return Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, 1);
  }
  return null;
}

/** Sorts bills by the selected Claimant or Period column while preserving server order when null. */
export function sortBills(bills: Bill[], sort: BillSortState | null): Bill[] {
  if (!sort) {
    return bills;
  }
  const direction = sort.order === 'asc' ? 1 : -1;
  return [...bills].sort((a, b) => {
    let cmp = 0;
    if (sort.field === 'claimant') {
      const nameA = (a.claimant_snapshot?.employee_name ?? '').trim();
      const nameB = (b.claimant_snapshot?.employee_name ?? '').trim();
      cmp = nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
    } else {
      const periodA = (a.travel_month ?? '').trim();
      const periodB = (b.travel_month ?? '').trim();
      const timeA = parsePeriodTimestamp(periodA);
      const timeB = parsePeriodTimestamp(periodB);
      cmp =
        timeA !== null && timeB !== null
          ? timeA - timeB
          : periodA.localeCompare(periodB, undefined, { sensitivity: 'base' });
    }
    if (cmp !== 0) {
      return cmp * direction;
    }
    return a.bill_no.localeCompare(b.bill_no);
  });
}

interface SortableBillHeaderProps {
  label: string;
  field: BillSortField;
  sort: BillSortState | null;
  onToggle: (field: BillSortField) => void;
}

/** Table column header with an icon-only A-Z / Z-A sort toggle button. */
export const SortableBillHeader: React.FC<SortableBillHeaderProps> = ({
  label,
  field,
  sort,
  onToggle,
}) => {
  const activeOrder = sort?.field === field ? sort.order : null;
  const ariaSort: 'none' | 'ascending' | 'descending' =
    activeOrder === 'asc' ? 'ascending' : activeOrder === 'desc' ? 'descending' : 'none';
  const buttonLabel =
    activeOrder === 'asc'
      ? `Sorted ${label} A to Z; click to sort Z to A`
      : activeOrder === 'desc'
        ? `Sorted ${label} Z to A; click to reset order`
        : `Sort ${label} A to Z`;

  return (
    <th scope="col" className="px-4 py-3" aria-sort={ariaSort}>
      <div className="inline-flex items-center gap-1.5">
        <span>{label}</span>
        <button
          type="button"
          onClick={() => onToggle(field)}
          aria-label={buttonLabel}
          title={buttonLabel}
          className={`inline-flex items-center justify-center rounded-md border p-1 transition-colors cursor-pointer ${
            activeOrder !== null
              ? 'border-[#93C5FD] bg-[#EFF6FF] text-[#2563EB] hover:bg-blue-100'
              : 'border-[#CBD5E1] bg-white text-[#475569] hover:border-[#2563EB] hover:text-[#2563EB]'
          }`}
        >
          {activeOrder === 'desc' ? (
            <ArrowUpZA className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ArrowDownAZ className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>
    </th>
  );
};
