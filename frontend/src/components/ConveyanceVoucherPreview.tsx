import React from 'react';
import { apiUrl } from '../lib/api';
import type { Bill } from '../types';

interface ConveyanceVoucherPreviewProps {
  bill: Bill;
  onInspectTemplate?: () => void;
}

function formatDateShort(value?: string | null): string {
  if (!value) return '';
  const datePart = value.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (match) {
    const [, year, month, day] = match;
    return `${day}-${month}-${year}`;
  }
  return datePart;
}

export const ConveyanceVoucherPreview: React.FC<ConveyanceVoucherPreviewProps> = ({
  bill,
}) => {
  const snap = bill.claimant_snapshot;
  const blankRowsCount = Math.max(0, 10 - bill.items.length);

  return (
    <div className="space-y-3">
      {/* A4 Sheet mirroring official conveyance.pdf */}
      <div className="a4-voucher-sheet mx-auto rounded-sm p-6 sm:p-8 flex flex-col justify-between text-[#0F172A]">
        <div>
          {/* 1. Header with official logo extracted from conveyance.pdf + top-right Voucher status */}
          <div className="relative flex flex-col items-center pb-3">
            <img
              src={apiUrl('/api/templates/conveyance/logo')}
              alt="Organization logo from conveyance.pdf"
              className="h-9 w-auto object-contain mb-1"
            />
            <h2 className="text-[15px] sm:text-base font-bold tracking-tight text-center text-[#0F172A]">
              Statement And Certification of Local Conveyance
            </h2>
          </div>

          {/* 2. 3-Column Claimant Header matching conveyance.pdf labels */}
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1.5 text-xs py-2 border-y border-[#E2E8F0]">
            <div>
              <span className="font-bold">Employee Name:- </span>
              <span className="font-medium">{snap.employee_name || '-'}</span>
            </div>
            <div>
              <span className="font-bold">Designation:- </span>
              <span className="font-medium">{snap.designation || '-'}</span>
            </div>
            <div>
              <span className="font-bold">A/C No: - </span>
              <span className="font-medium tabular-nums">{snap.account_no || '-'}</span>
            </div>
            <div>
              <span className="font-bold">Employee ID:- </span>
              <span className="font-medium tabular-nums">{snap.employee_id || '-'}</span>
            </div>
            <div>
              <span className="font-bold">Budget Code:- </span>
              <span className="font-medium tabular-nums">
                {(bill.budget_code ?? snap.budget_code) || '-'}
              </span>
            </div>
            <div>
              <span className="font-bold">Bank Name &amp; Branch: </span>
              <span className="font-medium">{snap.bank_name_branch || '-'}</span>
            </div>
          </div>

          {/* 3. Itemized Conveyance Table matching conveyance.pdf grouped header */}
          <div className="mt-3 overflow-x-auto border-2 border-[#0F172A]">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-white border-b border-[#0F172A] text-[#0F172A] font-bold">
                  <th
                    scope="col"
                    rowSpan={2}
                    className="px-1.5 py-1.5 text-center border-r border-[#0F172A] w-9"
                  >
                    SL No
                  </th>
                  <th
                    scope="col"
                    rowSpan={2}
                    className="px-1.5 py-1.5 text-center border-r border-[#0F172A] w-24"
                  >
                    Travel Date
                  </th>
                  <th
                    scope="colgroup"
                    colSpan={2}
                    className="px-2 py-1 text-center border-r border-b border-[#0F172A]"
                  >
                    Destination
                  </th>
                  <th
                    scope="col"
                    rowSpan={2}
                    className="px-2 py-1.5 text-center border-r border-[#0F172A]"
                  >
                    Purpose of Visit
                  </th>
                  <th
                    scope="col"
                    rowSpan={2}
                    className="px-2 py-1.5 text-center border-r border-[#0F172A] w-24"
                  >
                    Transport Type
                  </th>
                  <th
                    scope="col"
                    rowSpan={2}
                    className="px-2 py-1.5 text-center w-24"
                  >
                    Amount
                  </th>
                </tr>
                <tr className="bg-white border-b-2 border-[#0F172A] text-[#0F172A] font-bold">
                  <th scope="col" className="px-2 py-1 text-center border-r border-[#0F172A]">
                    From
                  </th>
                  <th scope="col" className="px-2 py-1 text-center border-r border-[#0F172A]">
                    To
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]">
                {bill.items.map((item, idx) => (
                  <tr key={item.id || idx} className="bg-white">
                    <td className="px-1.5 py-1.5 text-center tabular-nums border-r border-[#334155]">
                      {idx + 1}
                    </td>
                    <td className="px-1.5 py-1.5 text-center tabular-nums whitespace-nowrap border-r border-[#334155]">
                      {formatDateShort(item.date)}
                    </td>
                    <td className="px-2 py-1.5 border-r border-[#334155] break-words">
                      {item.from_location}
                    </td>
                    <td className="px-2 py-1.5 border-r border-[#334155] break-words">
                      {item.to_location}
                    </td>
                    <td className="px-2 py-1.5 border-r border-[#334155] break-words">
                      {item.purpose || '-'}
                    </td>
                    <td className="px-2 py-1.5 text-center border-r border-[#334155] break-words">
                      {item.transport_mode}
                    </td>
                    <td className="px-2 py-1.5 text-right font-medium tabular-nums whitespace-nowrap">
                      {Number(item.amount).toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                  </tr>
                ))}

                {Array.from({ length: blankRowsCount }).map((_, idx) => (
                  <tr key={`blank-${idx}`} className="h-6 bg-white">
                    <td className="border-r border-[#334155]">&nbsp;</td>
                    <td className="border-r border-[#334155]">&nbsp;</td>
                    <td className="border-r border-[#334155]">&nbsp;</td>
                    <td className="border-r border-[#334155]">&nbsp;</td>
                    <td className="border-r border-[#334155]">&nbsp;</td>
                    <td className="border-r border-[#334155]">&nbsp;</td>
                    <td>&nbsp;</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-b-2 border-[#0F172A] bg-white font-bold">
                  <td colSpan={6} className="px-2 py-1.5 border-r border-[#0F172A]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>Total Amount</span>
                      <span className="text-[11px] font-semibold italic text-[#334155]">
                        In Words: {bill.amount_in_words}
                      </span>
                    </div>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-sm">
                    {bill.total_amount.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </td>
                </tr>
              </tfoot>
            </table>

            {/* 4. Official Certification + Three-Column Signature Block inside outer border */}
            <div className="p-3 bg-white space-y-5">
              <p className="text-[11px] leading-relaxed font-semibold text-[#0F172A]">
                I do hereby certify that the statement, information, transaction, payments, expenses
                and records declared herein are true and correct to the best of my knowledge and
                belief and the amounts claimed represents the actual amount paid and/or incurred and
                corresponds to the purpose of visit stated herein. I do hereby further acknowledge
                that I will be subject to administrative action including disciplinary measures as
                per provisions of icddr,b Staff Regulations and Rules if any and/or all of the
                information declared above are found and/or reported to be incorrect, falsely
                claimed and/or misdeclared.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-1">
                {/* Received By:- */}
                <div className="space-y-1">
                  <div className="font-bold">Received By:-</div>
                  <div className="pt-2 flex items-end gap-2">
                    <span className="font-bold shrink-0">Signature :-</span>
                    <div className="h-9 flex-1 flex items-center">
                      {snap.signature_data ? (
                        <img
                          src={snap.signature_data}
                          alt="Claimant signature"
                          className="max-h-9 w-auto object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-[#94A3B8]">Pending</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="font-bold">Name and ID :- </span>
                    <span>
                      {snap.employee_name || '-'}
                      {snap.employee_id ? ` (${snap.employee_id})` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold">Designation:- </span>
                    <span>{snap.designation || '-'}</span>
                  </div>
                  <div>
                    <span className="font-bold">Date :- </span>
                    <span className="tabular-nums">{formatDateShort(bill.submission_date) || '-'}</span>
                  </div>
                </div>

                {/* Checked By */}
                <div className="space-y-1">
                  <div className="font-bold">Checked By</div>
                  <div className="pt-2 flex items-end gap-2">
                    <span className="font-bold shrink-0">Signature :-</span>
                    <div className="h-9 flex-1 flex items-center">
                      {bill.checked_record?.signature_data ? (
                        <img
                          src={bill.checked_record.signature_data}
                          alt="Checked verifier signature"
                          className="max-h-9 w-auto object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-[#94A3B8]">
                          {bill.checked_record ? '(Verified)' : 'Pending'}
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="font-bold">Name and ID :- </span>
                    <span>
                      {bill.checked_record
                        ? `${bill.checked_record.employee_name}${bill.checked_record.employee_id
                          ? ` (${bill.checked_record.employee_id})`
                          : ''
                        }`
                        : '-'}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold">Designation:- </span>
                    <span>{bill.checked_record?.designation || '-'}</span>
                  </div>
                  <div>
                    <span className="font-bold">Date :- </span>
                    <span className="tabular-nums">
                      {bill.checked_record ? formatDateShort(bill.checked_record.acted_at) : '-'}
                    </span>
                  </div>
                </div>

                {/* Approved By */}
                <div className="space-y-1">
                  <div className="font-bold">Approved By</div>
                  <div className="pt-2 flex items-end gap-2">
                    <span className="font-bold shrink-0">Signature :-</span>
                    <div className="h-9 flex-1 flex items-center">
                      {bill.approved_record?.signature_data ? (
                        <img
                          src={bill.approved_record.signature_data}
                          alt="Approver signature"
                          className="max-h-9 w-auto object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-[#94A3B8]">
                          {bill.approved_record ? '(Approved)' : 'Pending'}
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="font-bold">Name and ID :- </span>
                    <span>
                      {bill.approved_record
                        ? `${bill.approved_record.employee_name}${bill.approved_record.employee_id
                          ? ` (${bill.approved_record.employee_id})`
                          : ''
                        }`
                        : '-'}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold">Designation:- </span>
                    <span>{bill.approved_record?.designation || '-'}</span>
                  </div>
                  <div>
                    <span className="font-bold">Date :- </span>
                    <span className="tabular-nums">
                      {bill.approved_record ? formatDateShort(bill.approved_record.acted_at) : '-'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 5. Optional Rejection / Notes strip below box */}
          {(bill.notes || bill.rejection || bill.approved_record?.remarks) && (
            <div
              className={`mt-2.5 border px-3 py-2 text-xs space-y-1 ${bill.status === 'Rejected' && bill.rejection
                ? 'border-red-200 bg-red-50'
                : 'border-[#CBD5E1] bg-[#F8FAFC]'
                }`}
            >
              {bill.rejection && (
                <div className="text-red-700">
                  <span className="font-semibold">
                    Rejection Note ({bill.rejection.rejected_by_role} -{' '}
                    {bill.rejection.rejected_by_name}):{' '}
                  </span>
                  <span>{bill.rejection.comment}</span>
                </div>
              )}
              {bill.approved_record?.remarks && (
                <div className="text-emerald-800">
                  <span className="font-semibold">Approver Remarks: </span>
                  <span>{bill.approved_record.remarks}</span>
                </div>
              )}
              {bill.notes && (
                <div className="text-[#334155]">
                  <span className="font-semibold">Claimant Notes: </span>
                  <span>{bill.notes}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
