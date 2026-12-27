import { useCallback, useEffect, useRef, useState } from 'react';
import type { BillSortState } from '../components/ClaimantSortHeader';
import { timesheetApi } from '../services/timesheetApi';
import type { DWTimeSheet } from '../types/timesheet';

interface UseReviewerTimeSheetsOptions {
  mode: 'Checked' | 'Approved';
  statusFilter: string;
  searchQuery?: string;
  sortState?: BillSortState | null;
  onError?: (message: string) => void;
}

/** Fetches DW Time Sheets for Checked and Approved review queues with matching search & sort. */
export function useReviewerTimeSheets({
  mode,
  statusFilter,
  searchQuery = '',
  sortState = null,
  onError,
}: UseReviewerTimeSheetsOptions) {
  const [timesheets, setTimesheets] = useState<DWTimeSheet[]>([]);
  const [loading, setLoading] = useState(true);
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery.trim());
  const reqIdRef = useRef(0);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      return;
    }
    const timer = window.setTimeout(() => setDebouncedSearch(trimmed), 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const sortField = sortState?.field ?? null;
  const sortOrder = sortState?.order ?? null;

  const reload = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const res = await timesheetApi.listTimeSheetsPaged({
        mode,
        statusFilter,
        search: debouncedSearch,
        sortField,
        sortOrder,
        skip: 0,
        limit: 50,
      });
      if (reqId !== reqIdRef.current) return;
      setTimesheets(res.items);
    } catch (err) {
      if (reqId !== reqIdRef.current) return;
      onErrorRef.current?.(err instanceof Error ? err.message : 'Failed to load DW Time Sheets.');
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [mode, statusFilter, debouncedSearch, sortField, sortOrder]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const upsertTimeSheet = useCallback((updated: DWTimeSheet) => {
    setTimesheets((prev) => prev.map((ts) => (ts.id === updated.id ? updated : ts)));
  }, []);

  return {
    timesheets,
    loading,
    reload,
    upsertTimeSheet,
  };
}
