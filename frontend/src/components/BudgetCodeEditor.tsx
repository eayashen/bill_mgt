import React, { useId, useState } from 'react';
import { Save } from 'lucide-react';
import { api } from '../lib/api';
import type { Bill } from '../types';

interface BudgetCodeEditorProps {
  bill: Bill;
  value: string;
  onChange: (nextValue: string) => void;
  canEdit: boolean;
  disabled?: boolean;
  onSaved: (updated: Bill) => void;
  onError: (message: string) => void;
  onToast: (message: string) => void;
}

/** Inline Budget Code editor for Checked and Approved reviewers. */
export const BudgetCodeEditor: React.FC<BudgetCodeEditorProps> = ({
  bill,
  value,
  onChange,
  canEdit,
  disabled = false,
  onSaved,
  onError,
  onToast,
}) => {
  const inputId = useId();
  const [saving, setSaving] = useState(false);

  const savedCode = (bill.budget_code ?? bill.claimant_snapshot?.budget_code ?? '').trim();
  const isDirty = value.trim() !== savedCode;

  if (!canEdit) {
    return null;
  }

  const handleSave = async () => {
    setSaving(true);
    onError('');
    onToast('');
    try {
      const updated = await api.updateBillBudgetCode(bill.id, value.trim());
      onSaved(updated);
      onToast(`Budget Code updated to '${updated.budget_code || '-'}' for ${updated.bill_no}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update Budget Code.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
        <label htmlFor={inputId} className="text-xs font-semibold text-[#0F172A] shrink-0">
          Change Budget Code:
        </label>
        <input
          id={inputId}
          type="text"
          maxLength={60}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="000000000000"
          disabled={disabled || saving}
          className="w-full sm:w-56 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-base md:text-sm tabular-nums text-[#0F172A] focus:border-[#2563EB] focus:outline-none disabled:opacity-60"
        />
        {isDirty && (
          <span className="text-[11px] font-medium text-amber-700">Unsaved change</span>
        )}
      </div>

      <button
        type="button"
        onClick={handleSave}
        disabled={disabled || saving || !isDirty}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#2563EB] bg-[#EFF6FF] hover:bg-blue-100 px-3.5 py-1.5 text-xs font-semibold text-[#2563EB] disabled:opacity-50 cursor-pointer"
      >
        <Save className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{saving ? 'Saving...' : 'Save Budget Code'}</span>
      </button>
    </div>
  );
};
