import React from 'react';
import { Loader2 } from 'lucide-react';

interface InfiniteScrollFooterProps {
  sentinelRef: (node: HTMLDivElement | null) => void;
  loadingMore: boolean;
}

/** Bottom table sentinel and compact loading indicator for infinite-scroll pagination. */
export const InfiniteScrollFooter: React.FC<InfiniteScrollFooterProps> = ({
  sentinelRef,
  loadingMore,
}) => {
  return (
    <div ref={sentinelRef} className="w-full">
      {loadingMore && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-center gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] py-3 text-xs text-[#64748B]"
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" aria-hidden="true" />
          <span>Loading more records...</span>
        </div>
      )}
    </div>
  );
};
