export type AllowedMode = 'Received' | 'Checked' | 'Approved';

export type BillStatus =
  | 'Draft'
  | 'In Review'
  | 'Rejected'
  | 'Checked'
  | 'Pending Approval'
  | 'Approved';

export type TransportMode =
  | 'Auto'
  | 'Rickshaw'
  | 'CNG'
  | 'Bus'
  | 'Local bus'
  | 'Car'
  | 'Uber'
  | 'Pathao'
  | (string & {});

export interface User {
  id: string;
  full_name: string;
  username: string;
  email: string;
  role_type: string;
  is_super_admin: boolean;
  is_dw_staff: boolean;
  allowed_modes: AllowedMode[];
  is_active: boolean;
  employee_name: string;
  employee_id: string;
  designation: string;
  budget_code: string;
  account_no: string;
  bank_name_branch: string;
  signature_data: string;
  created_at?: string;
  updated_at?: string;
}

export interface BillItem {
  id?: string;
  date: string;
  from_location: string;
  to_location: string;
  transport_mode: TransportMode;
  purpose: string;
  amount: number;
}

export interface ClaimantSnapshot {
  employee_name: string;
  employee_id: string;
  designation: string;
  budget_code: string;
  account_no: string;
  bank_name_branch: string;
  signature_data: string;
}

export interface ApprovalRecord {
  user_id: string;
  employee_name: string;
  designation: string;
  employee_id: string;
  signature_data: string;
  acted_at: string;
  forwarded_at?: string | null;
  remarks?: string;
}

export interface RejectionRecord {
  rejected_by_id: string;
  rejected_by_name: string;
  rejected_by_role: string;
  comment: string;
  rejected_at: string;
}

export interface BillHistoryEvent {
  action: string;
  actor_id: string;
  actor_name: string;
  mode: string;
  status_from?: string | null;
  status_to: string;
  comment: string;
  timestamp: string;
}

export interface Bill {
  id: string;
  bill_no: string;
  submission_date: string;
  travel_month: string;
  budget_code?: string;
  claimant_id: string;
  claimant_snapshot: ClaimantSnapshot;
  items: BillItem[];
  total_amount: number;
  amount_in_words: string;
  notes: string;
  status: BillStatus;
  rejection?: RejectionRecord | null;
  checked_record?: ApprovalRecord | null;
  approved_record?: ApprovalRecord | null;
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

export interface PaginatedBillsResponse {
  items: Bill[];
  total: number;
  has_more: boolean;
  skip: number;
  limit: number;
}

export interface TemplateSchema {
  template_path: string;
  file_size_bytes: number;
  page_count: number;
  page_width_pt: number;
  page_height_pt: number;
  detected_tables: number;
  extracted_headings: string[];
  layout: {
    template_name: string;
    form_code: string;
    page_size: string;
    page_width_pt: number;
    page_height_pt: number;
    page_width_mm: number;
    page_height_mm: number;
    title: string;
    subtitle: string;
    columns: { key: string; label: string; width_pt: number; align: string }[];
    claimant_fields: string[];
    signature_blocks: { key: string; label: string }[];
  };
}
