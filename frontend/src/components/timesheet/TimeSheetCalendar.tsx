import React from 'react';
import { CalendarDays, Shuffle, Trash2 } from 'lucide-react';
import type { DWTimeSheetEntry } from '../../types/timesheet';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Format YYYY-MM-DD as DD-MM-YY to match HR FORM 9B. */
export function formatDisplayDateDDMMYY(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const [, year, month, day] = match;
  return `${day}-${month}-${year.slice(-2)}`;
}

/** Generate a random arrival time between 8:10 AM and 8:30 AM. */
export function randomArrivalTime(): string {
  const minute = 10 + Math.floor(Math.random() * 21); // 10..30
  return `8:${String(minute).padStart(2, '0')} AM`;
}

/** Generate a random departure time between 4:30 PM and 5:00 PM. */
export function randomDepartureTime(): string {
  const minute = 30 + Math.floor(Math.random() * 31); // 30..60
  if (minute === 60) {
    return '5:00 PM';
  }
  return `4:${String(minute).padStart(2, '0')} PM`;
}

/** Normalize, sort chronologically, and sequentially number attendance entries. */
export function normalizeEntries(entries: DWTimeSheetEntry[]): DWTimeSheetEntry[] {
  return [...entries]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((entry, idx) => ({
      ...entry,
      sl_no: idx + 1,
      display_date: formatDisplayDateDDMMYY(entry.date),
    }));
}

interface TimeSheetCalendarProps {
  month: number;
  year: number;
  entries: DWTimeSheetEntry[];
  onChangeEntries: (nextEntries: DWTimeSheetEntry[]) => void;
}

/** Monthly interactive calendar where users mark worked dates and auto-generate HR FORM 9B rows. */
export const TimeSheetCalendar: React.FC<TimeSheetCalendarProps> = ({
  month,
  year,
  entries,
  onChangeEntries,
}) => {
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const selectedSet = new Set(entries.map((e) => e.date));

  const toISODate = (day: number) =>
    `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const toggleDate = (day: number) => {
    const iso = toISODate(day);
    if (selectedSet.has(iso)) {
      onChangeEntries(normalizeEntries(entries.filter((e) => e.date !== iso)));
      return;
    }
    const created: DWTimeSheetEntry = {
      sl_no: entries.length + 1,
      date: iso,
      display_date: formatDisplayDateDDMMYY(iso),
      arrival_time: randomArrivalTime(),
      departure_time: randomDepartureTime(),
      remarks: '',
    };
    onChangeEntries(normalizeEntries([...entries, created]));
  };

  const selectWorkweek = () => {
    const existingByDate = new Map(entries.map((e) => [e.date, e]));
    const next: DWTimeSheetEntry[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const wd = new Date(year, month - 1, day).getDay();
      if (wd >= 0 && wd <= 4) {
        // Sunday (0) through Thursday (4)
        const iso = toISODate(day);
        next.push(
          existingByDate.get(iso) ?? {
            sl_no: 0,
            date: iso,
            display_date: formatDisplayDateDDMMYY(iso),
            arrival_time: randomArrivalTime(),
            departure_time: randomDepartureTime(),
            remarks: '',
          }
        );
      }
    }
    onChangeEntries(normalizeEntries(next));
  };

  const rerandomizeTimes = () => {
    if (!entries.length) return;
    onChangeEntries(
      normalizeEntries(
        entries.map((entry) => ({
          ...entry,
          arrival_time: randomArrivalTime(),
          departure_time: randomDepartureTime(),
        }))
      )
    );
  };

  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Mark Worked Dates ({entries.length} selected)
            </h2>
            <p className="text-xs text-[#64748B]">
              Click dates you worked. Rows auto-generate sorted chronologically with Arrival (8:10–8:30 AM) &amp; Departure (4:30–5:00 PM).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={selectWorkweek}
            className="rounded-lg border border-[#CBD5E1] bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] cursor-pointer"
          >
            Select Sun–Thu
          </button>
          <button
            type="button"
            disabled={entries.length === 0}
            onClick={rerandomizeTimes}
            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-[#EFF6FF] hover:bg-blue-100 px-2.5 py-1.5 text-xs font-semibold text-[#2563EB] disabled:opacity-40 cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Re-randomize Times</span>
          </button>
          <button
            type="button"
            disabled={entries.length === 0}
            onClick={() => onChangeEntries([])}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white hover:bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-600 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center">
        {WEEKDAYS.map((dayName) => (
          <div
            key={dayName}
            className="py-1 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]"
          >
            {dayName}
          </div>
        ))}
        {cells.map((day, idx) => {
          if (day === null) {
            return <div key={`empty-${idx}`} className="h-10" />;
          }
          const iso = toISODate(day);
          const isSelected = selectedSet.has(iso);
          return (
            <button
              key={iso}
              type="button"
              onClick={() => toggleDate(day)}
              aria-pressed={isSelected}
              className={`h-10 rounded-lg border text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-xs hover:bg-[#1D4ED8]'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:border-[#93C5FD] hover:bg-[#EFF6FF]'
              }`}
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
};
