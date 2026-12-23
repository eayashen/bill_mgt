import React from 'react';
import { Search, X } from 'lucide-react';
import type { Bill } from '../types';

/** Filters bills case-insensitively by Bill No, Claimant name, or Period. */
export function filterBillsByQuery(bills: Bill[], query: string): Bill[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return bills;
  }
  return bills.filter((bill) => {
    const billNo = (bill.bill_no ?? '').toLowerCase();
    const claimant = (bill.claimant_snapshot?.employee_name ?? '').toLowerCase();
    const period = (bill.travel_month ?? '').toLowerCase();
    return (
      billNo.includes(needle) ||
      claimant.includes(needle) ||
      period.includes(needle)
    );
  });
}

interface BillSearchInputProps {
  value: string;
  onChange: (nextValue: string) => void;
}

/** Search field for filtering bill queues by Bill No, Claimant, and Period. */
export const BillSearchInput: React.FC<BillSearchInputProps> = ({ value, onChange }) => {
  return (
    <div className="relative w-full sm:w-72">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#64748B]"
        aria-hidden="true"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search Bill No, Claimant, Period..."
        aria-label="Search by Bill No, Claimant, or Period"
        className="w-full rounded-lg border border-[#CBD5E1] bg-white pl-8 pr-8 py-1.5 text-base md:text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
