import { apiFetch, apiUrl, getStoredToken } from '../lib/api';
import type { AllowedMode } from '../types';
import type {
  DWTimeSheet,
  DWTimeSheetEntry,
  PaginatedTimeSheetsResponse,
  TransportChoice,
} from '../types/timesheet';

export interface TimeSheetSavePayload {
  sheet_no?: string;
  month: number;
  year: number;
  duty_station: string;
  budget_code?: string;
  transport: TransportChoice;
  entries: Omit<DWTimeSheetEntry, 'sl_no'>[];
  notes: string;
}

export const timesheetApi = {
  getNextSheetNo: () => apiFetch<{ sheet_no: string }>('/api/timesheets/next-number'),

  listTimeSheetsPaged: (options: {
    mode?: AllowedMode;
    statusFilter?: string;
    search?: string;
    sortField?: 'claimant' | 'period' | null;
    sortOrder?: 'asc' | 'desc' | null;
    skip?: number;
    limit?: number;
  }) => {
    const params = new URLSearchParams();
    if (options.mode) params.set('mode', options.mode);
    if (options.statusFilter) params.set('status_filter', options.statusFilter);
    if (options.search?.trim()) params.set('search', options.search.trim());
    if (options.sortField) params.set('sort_field', options.sortField);
    if (options.sortOrder) params.set('sort_order', options.sortOrder);
    if (typeof options.skip === 'number') params.set('skip', String(options.skip));
    if (typeof options.limit === 'number') params.set('limit', String(options.limit));
    const qs = params.toString();
    return apiFetch<PaginatedTimeSheetsResponse>(`/api/timesheets/paged${qs ? `?${qs}` : ''}`);
  },

  listTimeSheets: (mode?: AllowedMode, statusFilter?: string) => {
    const params = new URLSearchParams();
    if (mode) params.set('mode', mode);
    if (statusFilter) params.set('status_filter', statusFilter);
    const qs = params.toString();
    return apiFetch<DWTimeSheet[]>(`/api/timesheets${qs ? `?${qs}` : ''}`);
  },

  getTimeSheet: (sheetId: string) => apiFetch<DWTimeSheet>(`/api/timesheets/${sheetId}`),

  createTimeSheet: (payload: TimeSheetSavePayload) =>
    apiFetch<DWTimeSheet>('/api/timesheets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTimeSheet: (sheetId: string, payload: TimeSheetSavePayload & { sheet_no: string }) =>
    apiFetch<DWTimeSheet>(`/api/timesheets/${sheetId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateTimeSheetBudgetCode: (sheetId: string, budget_code: string) =>
    apiFetch<DWTimeSheet>(`/api/timesheets/${sheetId}/budget-code`, {
      method: 'PATCH',
      body: JSON.stringify({ budget_code }),
    }),

  updateTimeSheetDates: (
    sheetId: string,
    payload: { checked_date?: string; approved_date?: string }
  ) =>
    apiFetch<DWTimeSheet>(`/api/timesheets/${sheetId}/dates`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteDraft: (sheetId: string) =>
    apiFetch<void>(`/api/timesheets/${sheetId}`, { method: 'DELETE' }),

  submitTimeSheet: (sheetId: string) =>
    apiFetch<DWTimeSheet>(`/api/timesheets/${sheetId}/submit`, { method: 'POST' }),

  checkConfirmTimeSheet: (
    sheetId: string,
    payload: { budget_code?: string; checked_date?: string; approved_date?: string }
  ) =>
    apiFetch<DWTimeSheet>(`/api/timesheets/${sheetId}/check-confirm`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  forwardTimeSheet: (sheetId: string) =>
    apiFetch<DWTimeSheet>(`/api/timesheets/${sheetId}/forward`, { method: 'POST' }),

  approveTimeSheet: (
    sheetId: string,
    remarks = '',
    budget_code?: string,
    approved_date?: string
  ) =>
    apiFetch<DWTimeSheet>(`/api/timesheets/${sheetId}/approve`, {
      method: 'POST',
      body: JSON.stringify({
        remarks,
        ...(budget_code !== undefined ? { budget_code } : {}),
        ...(approved_date !== undefined ? { approved_date } : {}),
      }),
    }),

  rejectTimeSheet: (sheetId: string, comment: string) =>
    apiFetch<DWTimeSheet>(`/api/timesheets/${sheetId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ comment }),
    }),

  downloadTimeSheetPdf: async (sheetId: string, sheetNo: string): Promise<void> => {
    const token = getStoredToken();
    const res = await fetch(apiUrl(`/api/timesheets/${sheetId}/pdf?disposition=attachment`), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error(`Failed to download PDF (${res.status}).`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sheetNo.replace(/\//g, '-')}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
