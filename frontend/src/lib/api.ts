import type { AllowedMode, Bill, BillItem, PaginatedBillsResponse, TemplateSchema, User } from '../types';

const TOKEN_KEY = 'cbms_auth_token';
const API_BASE_URL = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(apiUrl(path), { ...options, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        if (typeof data?.detail === 'string') {
          message = data.detail;
        } else if (Array.isArray(data?.detail) && data?.detail[0]?.msg) {
          message = data.detail[0].msg;
        }
      } else if (res.status >= 500) {
        message = `Backend API server unreachable or returned ${res.status}. Verify FastAPI is running on port 9000.`;
      }
    } catch {
      // keep default message
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  login: (identifier: string, password: string) =>
    apiFetch<{ access_token: string; token_type: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),

  me: () => apiFetch<User>('/api/auth/me'),

  getProfile: () => apiFetch<User>('/api/profile'),
  updateProfile: (payload: {
    employee_name: string;
    employee_id: string;
    designation: string;
    budget_code: string;
    account_no: string;
    bank_name_branch: string;
    signature_data: string;
  }) =>
    apiFetch<User>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  changePassword: (payload: {
    old_password: string;
    new_password: string;
    confirm_password: string;
  }) =>
    apiFetch<{ message: string }>('/api/profile/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listUsers: () => apiFetch<User[]>('/api/users'),
  createUser: (payload: {
    full_name: string;
    username: string;
    email?: string;
    password: string;
    role_type: string;
    allowed_modes: AllowedMode[];
    is_super_admin: boolean;
    is_dw_staff?: boolean;
    is_active: boolean;
  }) =>
    apiFetch<User>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (
    userId: string,
    payload: Partial<{
      full_name: string;
      email: string;
      role_type: string;
      allowed_modes: AllowedMode[];
      is_super_admin: boolean;
      is_dw_staff: boolean;
      is_active: boolean;
    }>
  ) =>
    apiFetch<User>(`/api/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  resetUserPassword: (userId: string, new_password: string) =>
    apiFetch<{ message: string }>(`/api/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ new_password }),
    }),

  getNextBillNo: () => apiFetch<{ bill_no: string }>('/api/bills/next-number'),

  listBills: (mode?: AllowedMode, statusFilter?: string) => {
    const params = new URLSearchParams();
    if (mode) params.set('mode', mode);
    if (statusFilter) params.set('status_filter', statusFilter);
    const qs = params.toString();
    return apiFetch<Bill[]>(`/api/bills${qs ? `?${qs}` : ''}`);
  },
  listBillsPaged: (options: {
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
    return apiFetch<PaginatedBillsResponse>(`/api/bills/paged${qs ? `?${qs}` : ''}`);
  },
  getBill: (billId: string) => apiFetch<Bill>(`/api/bills/${billId}`),

  createBill: (payload: {
    bill_no?: string;
    submission_date: string;
    travel_month: string;
    budget_code?: string;
    items: BillItem[];
    notes: string;
  }) =>
    apiFetch<Bill>('/api/bills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBill: (
    billId: string,
    payload: {
      bill_no: string;
      submission_date: string;
      travel_month: string;
      budget_code?: string;
      items: BillItem[];
      notes: string;
    }
  ) =>
    apiFetch<Bill>(`/api/bills/${billId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateBillBudgetCode: (billId: string, budget_code: string) =>
    apiFetch<Bill>(`/api/bills/${billId}/budget-code`, {
      method: 'PATCH',
      body: JSON.stringify({ budget_code }),
    }),

  deleteDraft: (billId: string) =>
    apiFetch<void>(`/api/bills/${billId}`, { method: 'DELETE' }),

  submitBill: (billId: string) =>
    apiFetch<Bill>(`/api/bills/${billId}/submit`, { method: 'POST' }),

  checkConfirmBill: (billId: string, budget_code?: string) =>
    apiFetch<Bill>(`/api/bills/${billId}/check-confirm`, {
      method: 'POST',
      ...(budget_code !== undefined ? { body: JSON.stringify({ budget_code }) } : {}),
    }),

  forwardBill: (billId: string) =>
    apiFetch<Bill>(`/api/bills/${billId}/forward`, { method: 'POST' }),

  approveBill: (billId: string, remarks = '', budget_code?: string) =>
    apiFetch<Bill>(`/api/bills/${billId}/approve`, {
      method: 'POST',
      body: JSON.stringify({
        remarks,
        ...(budget_code !== undefined ? { budget_code } : {}),
      }),
    }),

  rejectBill: (billId: string, comment: string) =>
    apiFetch<Bill>(`/api/bills/${billId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ comment }),
    }),

  getTemplateSchema: () => apiFetch<TemplateSchema>('/api/templates/conveyance/schema'),

  downloadBillPdf: async (billId: string, billNo: string) => {
    const token = getStoredToken();
    const res = await fetch(apiUrl(`/api/bills/${billId}/pdf?disposition=attachment`), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error('Failed to generate PDF voucher.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${billNo.replace(/\//g, '-')}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
