import type { ApprovalRecord, BillHistoryEvent, ClaimantSnapshot, RejectionRecord } from './index';

export type DWTimeSheetStatus =
  | 'Draft'
  | 'In Review'
  | 'Rejected'
  | 'Checked'
  | 'Pending Approval'
  | 'Approved';

export type TransportChoice = 'Yes' | 'No';

export interface DWTimeSheetEntry {
  id?: string;
  sl_no: number;
  date: string; // YYYY-MM-DD
  display_date: string; // DD-MM-YY
  arrival_time: string;
  departure_time: string;
  remarks: string;
}

export interface DWTimeSheet {
  id: string;
  sheet_no: string;
  month: number;
  year: number;
  month_label: string;
  year_short: string;
  period_label: string;
  duty_station: string;
  center: string;
  budget_code?: string;
  transport: TransportChoice;
  total_working_days: number;
  claimant_id: string;
  claimant_snapshot: ClaimantSnapshot;
  entries: DWTimeSheetEntry[];
  notes: string;
  status: DWTimeSheetStatus;
  rejection?: RejectionRecord | null;
  checked_record?: ApprovalRecord | null;
  approved_record?: ApprovalRecord | null;
  checked_date?: string | null;
  approved_date?: string | null;
  history: BillHistoryEvent[];
  pdf_metadata?: {
    template_name?: string;
    page_count?: number;
    last_generated_at?: string | null;
  };
  created_at: string;
  updated_at: string;
  submitted_at?: string | null;
}

export interface PaginatedTimeSheetsResponse {
  items: DWTimeSheet[];
  total: number;
  has_more: boolean;
  skip: number;
  limit: number;
}
