import React from 'react';
import { Ticket } from 'lucide-react';
import type { BillItem } from '../types';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const TICKET_TRANSPORT_MODES = new Set(['Bus', 'Uber', 'Pathao']);

export interface TicketRowHighlight {
  rowNumber: number;
  transportMode: string;
  summary: string;
}

function formatShortMonthDay(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim().slice(0, 10));
  if (!match) {
    return (isoDate || '').trim();
  }
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = SHORT_MONTHS[monthIdx];
  return monthName ? `${monthName} ${day}` : isoDate.trim();
}

/** Extracts formatted row summaries for travel rows using Bus, Uber, or Pathao. */
export function getTicketTransportRows(items: BillItem[]): TicketRowHighlight[] {
  const highlights: TicketRowHighlight[] = [];
  items.forEach((item, idx) => {
    const mode = (item.transport_mode ?? '').trim();
    if (!TICKET_TRANSPORT_MODES.has(mode)) {
      return;
    }
    const dateLabel = formatShortMonthDay(item.date);
    const fromLoc = (item.from_location ?? '').trim();
    const toLoc = (item.to_location ?? '').trim();
    let routeLabel = '';
    if (fromLoc && toLoc) {
      routeLabel = `${fromLoc} to ${toLoc}`;
    } else if (fromLoc) {
      routeLabel = fromLoc;
    } else if (toLoc) {
      routeLabel = `to ${toLoc}`;
    }

    const parts = [dateLabel, routeLabel, `${mode} Ticket`].filter(Boolean);
    highlights.push({
      rowNumber: idx + 1,
      transportMode: mode,
      summary: `Row ${idx + 1}: ${parts.join(', ')}`,
    });
  });
  return highlights;
}

interface TicketTransportHighlightListProps {
  items: BillItem[];
}

/** Automatically highlights Bus, Uber, and Pathao rows inside the Comment section. */
export const TicketTransportHighlightList: React.FC<TicketTransportHighlightListProps> = ({
  items,
}) => {
  const ticketRows = getTicketTransportRows(items);
  if (ticketRows.length === 0) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Highlighted ticket transport rows"
      className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2.5 text-xs"
    >
      <div className="flex items-center gap-1.5 font-semibold text-amber-900">
        <Ticket className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
        <span>Ticket / Transport Highlights (Bus, Uber, Pathao)</span>
      </div>
      <ul className="mt-1.5 space-y-1 text-amber-950">
        {ticketRows.map((row) => (
          <li key={row.rowNumber} className="flex items-start gap-2 font-medium">
            <span
              className="mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-600 shrink-0"
              aria-hidden="true"
            />
            <span>{row.summary}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
