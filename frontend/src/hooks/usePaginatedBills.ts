import { useCallback, useEffect, useRef, useState } from 'react';
import type { BillSortState } from '../components/ClaimantSortHeader';
import { api } from '../lib/api';
import type { AllowedMode, Bill } from '../types';

interface UsePaginatedBillsOptions {
  mode: AllowedMode;
  statusFilter: string;
  searchQuery?: string;
  sortState?: BillSortState | null;
  pageSize?: number;
  onError?: (message: string) => void;
}

/** Fetches bills in lazy-loaded batches of `pageSize` with server-wide sort, search, and deduping. */
export function usePaginatedBills({
  mode,
  statusFilter,
  searchQuery = '',
  sortState = null,
  pageSize = 20,
  onError,
}: UsePaginatedBillsOptions) {
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery.trim());
  const [sentinelEl, setSentinelEl] = useState<HTMLDivElement | null>(null);

  const requestIdRef = useRef(0);
  const nextSkipRef = useRef(0);
  const hasMoreRef = useRef(false);
  const loadingRef = useRef(true);
  const loadingMoreRef = useRef(false);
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

  const fetchFirstPage = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    nextSkipRef.current = 0;
    hasMoreRef.current = false;
    loadingRef.current = true;
    loadingMoreRef.current = false;
    setLoading(true);
    setLoadingMore(false);
    setHasMore(false);

    try {
      const res = await api.listBillsPaged({
        mode,
        statusFilter,
        search: debouncedSearch,
        sortField,
        sortOrder,
        skip: 0,
        limit: pageSize,
      });
      if (reqId !== requestIdRef.current) return;
      setBills(res.items);
      nextSkipRef.current = res.items.length;
      hasMoreRef.current = res.has_more;
      setHasMore(res.has_more);
      setTotal(res.total);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      onErrorRef.current?.(err instanceof Error ? err.message : 'Failed to load bills.');
    } finally {
      if (reqId === requestIdRef.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, [mode, statusFilter, debouncedSearch, sortField, sortOrder, pageSize]);

  useEffect(() => {
    void fetchFirstPage();
  }, [fetchFirstPage]);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || loadingMoreRef.current || !hasMoreRef.current) {
      return;
    }
    const reqId = requestIdRef.current;
    const currentSkip = nextSkipRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const res = await api.listBillsPaged({
        mode,
        statusFilter,
        search: debouncedSearch,
        sortField,
        sortOrder,
        skip: currentSkip,
        limit: pageSize,
      });
      if (reqId !== requestIdRef.current) return;

      setBills((prev) => {
        const seen = new Set(prev.map((b) => b.id));
        const uniqueNext = res.items.filter((b) => !seen.has(b.id));
        return uniqueNext.length ? [...prev, ...uniqueNext] : prev;
      });
      nextSkipRef.current = res.skip + res.items.length;
      hasMoreRef.current = res.has_more && res.items.length > 0;
      setHasMore(hasMoreRef.current);
      setTotal(res.total);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      onErrorRef.current?.(err instanceof Error ? err.message : 'Failed to load more bills.');
    } finally {
      if (reqId === requestIdRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [mode, statusFilter, debouncedSearch, sortField, sortOrder, pageSize]);

  useEffect(() => {
    if (!sentinelEl || loading || loadingMore || !hasMore) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { root: null, rootMargin: '40px 0px', threshold: 0 }
    );
    observer.observe(sentinelEl);
    return () => observer.disconnect();
  }, [sentinelEl, loading, loadingMore, hasMore, loadMore]);

  const upsertBill = useCallback((updated: Bill, insertIfMissing = false) => {
    setBills((prev) => {
      const exists = prev.some((b) => b.id === updated.id);
      if (exists) {
        return prev.map((b) => (b.id === updated.id ? updated : b));
      }
      return insertIfMissing ? [updated, ...prev] : prev;
    });
  }, []);

  return {
    bills,
    loading,
    loadingMore,
    hasMore,
    total,
    sentinelRef: setSentinelEl,
    reload: fetchFirstPage,
    upsertBill,
  };
}
