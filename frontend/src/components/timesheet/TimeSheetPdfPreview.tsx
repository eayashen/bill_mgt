import React from 'react';
import { apiUrl } from '../../lib/api';
import type { DWTimeSheet } from '../../types/timesheet';

const MAX_ROWS_SINGLE_PAGE = 31;

function formatDateShort(value?: string | null): string {
  if (!value) return '';
  const datePart = value.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (match) {
    const [, year, month, day] = match;
    return `${day}-${month}-${year.slice(-2)}`;
  }
  return datePart;
}

interface TimeSheetPdfPreviewProps {
  timesheet: DWTimeSheet;
}

/** Single-page A4 visual preview mirroring HR FORM 9B (up to 31 rows on one page). */
export const TimeSheetPdfPreview: React.FC<TimeSheetPdfPreviewProps> = ({ timesheet }) => {
  const snap = timesheet.claimant_snapshot;
  const displayedEntries = (timesheet.entries ?? []).slice(0, MAX_ROWS_SINGLE_PAGE);
  const blankCount = Math.max(0, MAX_ROWS_SINGLE_PAGE - displayedEntries.length);
  const resolvedBudgetCode = (timesheet.budget_code ?? snap.budget_code) || '';

  return (
    <div
      style={{ fontFamily: '"Times New Roman", Times, serif' }}
      className="a4-voucher-sheet mx-auto rounded-sm p-5 sm:p-6 flex flex-col justify-between text-[#0F172A] bg-white border border-[#CBD5E1] shadow-sm"
    >
      <div>
        {/* 1. Header Box */}
        <div className="grid grid-cols-[150px_1fr] border border-[#0F172A]">
          <div className="border-r border-[#0F172A] flex items-center justify-center p-1.5">
            <img
              src={apiUrl('/api/templates/conveyance/logo')}
              alt="icddr,b logo"
              className="h-8 w-auto object-contain"
            />
          </div>
          <div className="flex flex-col items-center justify-center px-3 py-1.5 text-center">
            <div className="text-xs sm:text-sm font-bold tracking-tight text-[#0F172A]">
              HR FORM 9B : DAILY WAGER ATTENDANCE SHEET
            </div>
            <div className="text-xs sm:text-sm font-bold text-[#0F172A] mt-0.5">
              FOR THE MONTH OF{' '}
              <span className="inline-block min-w-[90px] border-b border-[#0F172A] px-2">
                {timesheet.month_label}
              </span>{' '}
              20
              <span className="inline-block min-w-[24px] border-b border-[#0F172A] px-1">
                {timesheet.year_short}
              </span>
            </div>
          </div>
        </div>

        {/* 2. Instructions & Employee Metadata Grid */}
        <div className="mt-1.5 border border-[#0F172A] text-[11px] leading-tight">
          <div className="px-2 py-1 border-b border-[#0F172A]">
            <div className="font-bold">INSTRUCTIONS:</div>
            <div className="pl-3">1. The form is to be filled by the Supervisor.</div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-[#0F172A]">
            <div className="px-2 py-0.5 sm:border-r border-[#0F172A]">
              <span className="font-medium">Employee No: </span>
              <span className="tabular-nums">{snap.employee_id || ''}</span>
            </div>
            <div className="px-2 py-0.5">
              <span className="font-medium">Employee Name : </span>
              <span>{snap.employee_name || ''}</span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-[#0F172A]">
            <div className="px-2 py-0.5 sm:border-r border-[#0F172A]">
              <span className="font-medium">Designation: </span>
              <span>{snap.designation || ''}</span>
            </div>
            <div className="px-2 py-0.5">
              <span className="font-medium">Duty Station / Location: </span>
              <span>{timesheet.duty_station || ''}</span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2">
            <div className="px-2 py-0.5 sm:border-r border-[#0F172A]">
              <span className="font-medium">Center : </span>
              <span>{timesheet.center || 'HSPSD'}</span>
            </div>
            <div className="px-2 py-0.5">
              <span className="font-medium">Budget Code: </span>
              <span className="tabular-nums">{resolvedBudgetCode}</span>
            </div>
          </div>
        </div>

        {/* 3. Attendance Table (all 31 rows on 1 page) */}
        <div className="mt-1.5 overflow-x-auto border border-[#0F172A]">
          <table className="w-full text-[10.5px] leading-tight border-collapse">
            <thead>
              <tr className="border-b border-[#0F172A] font-bold text-center">
                <th scope="col" className="px-1.5 py-0.5 border-r border-[#0F172A] w-11">
                  Sl. No.
                </th>
                <th scope="col" className="px-1.5 py-0.5 border-r border-[#0F172A] w-20">
                  Date
                </th>
                <th scope="col" className="px-1.5 py-0.5 border-r border-[#0F172A] w-24">
                  Arrival Time
                </th>
                <th scope="col" className="px-1.5 py-0.5 border-r border-[#0F172A] w-24">
                  Departure Time
                </th>
                <th scope="col" className="px-1.5 py-0.5 border-r border-[#0F172A] w-28">
                  Signature
                </th>
                <th scope="col" className="px-2 py-0.5">
                  Remarks
                </th>
              </tr>
            </thead>
            <tbody>
              {displayedEntries.map((entry) => (
                <tr
                  key={entry.date}
                  className="border-b border-dotted border-[#475569] h-[21px]"
                >
                  <td className="px-1.5 py-0 text-center tabular-nums border-r border-dotted border-[#475569]">
                    {entry.sl_no}
                  </td>
                  <td className="px-1.5 py-0 text-center tabular-nums whitespace-nowrap border-r border-dotted border-[#475569]">
                    {entry.display_date || formatDateShort(entry.date)}
                  </td>
                  <td className="px-1.5 py-0 text-center tabular-nums whitespace-nowrap border-r border-dotted border-[#475569]">
                    {entry.arrival_time}
                  </td>
                  <td className="px-1.5 py-0 text-center tabular-nums whitespace-nowrap border-r border-dotted border-[#475569]">
                    {entry.departure_time}
                  </td>
                  <td className="px-1.5 py-0 text-center border-r border-dotted border-[#475569]">
                    {snap.signature_data ? (
                      <img
                        src={snap.signature_data}
                        alt="Employee signature"
                        className="mx-auto max-h-4 w-auto object-contain"
                      />
                    ) : (
                      <span className="text-[9px] text-[#94A3B8]">-</span>
                    )}
                  </td>
                  <td className="px-2 py-0 break-words">{entry.remarks}</td>
                </tr>
              ))}
              {Array.from({ length: blankCount }).map((_, idx) => (
                <tr
                  key={`blank-${idx}`}
                  className="border-b border-dotted border-[#475569] h-[21px] last:border-b-0"
                >
                  <td className="border-r border-dotted border-[#475569]" />
                  <td className="border-r border-dotted border-[#475569]" />
                  <td className="border-r border-dotted border-[#475569]" />
                  <td className="border-r border-dotted border-[#475569]" />
                  <td className="border-r border-dotted border-[#475569]" />
                  <td />
                </tr>
              ))}
            </tbody>
          </table>

          {/* 4. Summary & Approval Footer */}
          <div className="border-t border-[#0F172A] text-[11px] leading-tight">
            <div className="grid grid-cols-2 border-b border-[#0F172A]">
              <div className="px-2 py-0.5 font-bold border-r border-[#0F172A]">
                Total Working Days:{' '}
                <span className="font-semibold tabular-nums">
                  {timesheet.total_working_days}
                </span>
              </div>
              <div className="px-2 py-0.5 font-bold">
                Transport (Yes/No):{' '}
                <span className="font-semibold">{timesheet.transport}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 border-b border-[#0F172A] font-bold text-center">
              <div className="py-0.5 border-r border-[#0F172A]">Checked by</div>
              <div className="py-0.5">Approved by P.I.</div>
            </div>

            <div className="grid grid-cols-4 text-[10.5px]">
              {/* Checked by */}
              <div className="border-r border-[#0F172A] flex flex-col justify-between min-h-[72px]">
                <div className="p-1 border-b border-[#0F172A] flex-1">
                  <div className="font-bold">Name:</div>
                  <div className="mt-0.5">{timesheet.checked_record?.employee_name || ''}</div>
                </div>
                <div className="p-1">
                  <div className="font-bold">Designation:</div>
                  <div className="mt-0.5">{timesheet.checked_record?.designation || ''}</div>
                </div>
              </div>
              <div className="border-r border-[#0F172A] flex flex-col justify-between min-h-[72px]">
                <div className="p-1 border-b border-[#0F172A] flex-1">
                  <div className="font-bold">Signature</div>
                  <div className="h-8 flex items-center justify-center">
                    {timesheet.checked_record?.signature_data && (
                      <img
                        src={timesheet.checked_record.signature_data}
                        alt="Checked signature"
                        className="max-h-7 w-auto object-contain"
                      />
                    )}
                  </div>
                </div>
                <div className="p-1">
                  <span className="font-bold">Date: </span>
                  <span className="tabular-nums">
                    {timesheet.checked_record
                      ? formatDateShort(timesheet.checked_record.acted_at)
                      : ''}
                  </span>
                </div>
              </div>

              {/* Approved by P.I. */}
              <div className="border-r border-[#0F172A] flex flex-col justify-between min-h-[72px]">
                <div className="p-1 border-b border-[#0F172A] flex-1">
                  <div className="font-bold">Name:</div>
                  <div className="mt-0.5">{timesheet.approved_record?.employee_name || ''}</div>
                </div>
                <div className="p-1">
                  <div className="font-bold">Designation:</div>
                  <div className="mt-0.5">{timesheet.approved_record?.designation || ''}</div>
                </div>
              </div>
              <div className="flex flex-col justify-between min-h-[72px]">
                <div className="p-1 border-b border-[#0F172A] flex-1">
                  <div className="font-bold">Signature</div>
                  <div className="h-8 flex items-center justify-center">
                    {timesheet.approved_record?.signature_data && (
                      <img
                        src={timesheet.approved_record.signature_data}
                        alt="Approved signature"
                        className="max-h-7 w-auto object-contain"
                      />
                    )}
                  </div>
                </div>
                <div className="p-1">
                  <span className="font-bold">Date: </span>
                  <span className="tabular-nums">
                    {timesheet.approved_record
                      ? formatDateShort(timesheet.approved_record.acted_at)
                      : ''}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {(timesheet.rejection || timesheet.approved_record?.remarks) && (
          <div
            className={`mt-2 border px-2.5 py-1.5 text-[11px] space-y-0.5 ${
              timesheet.status === 'Rejected' && timesheet.rejection
                ? 'border-red-200 bg-red-50'
                : 'border-[#CBD5E1] bg-[#F8FAFC]'
            }`}
          >
            {timesheet.rejection && timesheet.status === 'Rejected' && (
              <div className="text-red-700">
                <span className="font-semibold">
                  Rejection Note ({timesheet.rejection.rejected_by_role} -{' '}
                  {timesheet.rejection.rejected_by_name}):{' '}
                </span>
                <span>{timesheet.rejection.comment}</span>
              </div>
            )}
            {timesheet.approved_record?.remarks && (
              <div className="text-emerald-800">
                <span className="font-semibold">Approver Remarks: </span>
                <span>{timesheet.approved_record.remarks}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
