import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, FileSpreadsheet } from 'lucide-react';
import type { PattiExpenseItem, PattiLotItem } from '../services/sheetService';
import { computePattiTotals } from '../utils/pattiUtils';

export interface PattiPrintSheetProps {
  coldStorageName: string;
  date: string;
  bondNumber: string;
  khana: string;
  bagCostPerBag: number;
  totalExpenses: number;
  expenses?: PattiExpenseItem[];
  lorryFreightKmm?: number;
  lorryFreightCl?: number;
  showColdColumn?: boolean;
  items: PattiLotItem[];
  isPreviewOpen: boolean;
  isPrinting: boolean;
  onClosePreview: () => void;
  onTriggerPrint: () => void;
}

function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const match = dateStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    return `${parseInt(match[3], 10)}/${parseInt(match[2], 10)}/${match[1]}`;
  }
  return dateStr;
}

export const PattiPrintSheet: React.FC<PattiPrintSheetProps> = ({
  coldStorageName,
  date,
  bondNumber,
  khana,
  bagCostPerBag,
  totalExpenses,
  expenses = [],
  lorryFreightKmm = 0,
  lorryFreightCl = 0,
  showColdColumn = true,
  items,
  isPreviewOpen,
  isPrinting,
  onClosePreview,
  onTriggerPrint
}) => {
  const totals = useMemo(
    () => computePattiTotals(items, bagCostPerBag, totalExpenses),
    [items, bagCostPerBag, totalExpenses]
  );

  const shouldMount = isPreviewOpen || isPrinting;
  if (!shouldMount) return null;

  const formattedDate = formatDisplayDate(date);
  const freightTotal = (Number(lorryFreightKmm) || 0) + (Number(lorryFreightCl) || 0);
  const bottomRowCount = Math.max(3, expenses.length + 1);
  const cellBorder = '1px solid #cbd5e1';

  const sheetTable = (
    <div
      style={{
        fontFamily: 'Arial, Helvetica, sans-serif',
        color: '#000000',
        backgroundColor: '#ffffff',
        width: '100%'
      }}
    >
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          tableLayout: 'fixed',
          fontSize: '12.5px'
        }}
      >
        {showColdColumn ? (
          <colgroup>
            <col style={{ width: '14%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '20%' }} />
            <col style={{ width: '16%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '10%' }} />
          </colgroup>
        ) : (
          <colgroup>
            <col style={{ width: '16%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '28%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '12%' }} />
          </colgroup>
        )}
        <thead>
          {/* Top Permit & Date Row */}
          <tr>
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            <td
              colSpan={showColdColumn ? 5 : 4}
              style={{
                border: cellBorder,
                padding: '5px 8px',
                textAlign: 'center',
                fontWeight: 700,
                fontSize: '15px'
              }}
            >
              {coldStorageName || '-'}
            </td>
            <td
              style={{
                border: cellBorder,
                padding: '5px 6px',
                textAlign: 'center',
                fontWeight: 700,
                fontSize: '13px'
              }}
            >
              {formattedDate}
            </td>
            <td
              style={{
                border: cellBorder,
                padding: '5px 6px',
                textAlign: 'left',
                fontWeight: 400,
                fontSize: '13px'
              }}
            >
              :Date
            </td>
          </tr>

          {/* Lorry Number & Tax Row */}
          <tr>
            <td
              style={{
                border: cellBorder,
                borderBottom: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center',
                fontWeight: 700
              }}
            >
              {bondNumber || '-'}
            </td>
            <td
              colSpan={showColdColumn ? 5 : 4}
              style={{
                border: cellBorder,
                borderBottom: '2px solid #000000',
                padding: '4px 6px'
              }}
            />
            <td
              style={{
                border: cellBorder,
                borderBottom: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center',
                fontWeight: 400
              }}
            >
              {khana || '-'}
            </td>
            <td
              style={{
                border: cellBorder,
                borderBottom: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'left',
                fontWeight: 400
              }}
            >
              :Tax
            </td>
          </tr>

          {/* Column Headers */}
          <tr>
            {(showColdColumn
              ? ['Amount', 'Bags', 'Quintals', 'Rate', 'Name', 'Cold', 'Mark', 'Lot']
              : ['Amount', 'Bags', 'Quintals', 'Rate', 'Name', 'Mark', 'Lot']
            ).map((col) => (
              <th
                key={col}
                style={{
                  border: cellBorder,
                  borderBottom: '2px solid #000000',
                  padding: '5px 4px',
                  textAlign: 'center',
                  fontWeight: 700,
                  fontSize: '13px',
                  backgroundColor: '#ffffff'
                }}
              >
                {col}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {items.map((item, idx) => (
            <tr key={`${item.transactionId}-${idx}`}>
              <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
                {(Number(item.amount) || 0).toFixed(2)}
              </td>
              <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
                {item.bags}
              </td>
              <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
                {(Number(item.quintals) || 0).toFixed(2)}
              </td>
              <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
                {item.rate}
              </td>
              <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
                {item.name || '-'}
              </td>
              {showColdColumn && (
                <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
                  {item.coldStorage || '-'}
                </td>
              )}
              <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
                {item.mark}
              </td>
              <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
                {item.lot}
              </td>
            </tr>
          ))}

          {/* Subtotal Row */}
          <tr>
            <td
              style={{
                border: cellBorder,
                borderTop: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center'
              }}
            >
              {totals.subtotalAmount.toFixed(2)}
            </td>
            <td
              style={{
                border: cellBorder,
                borderTop: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center'
              }}
            >
              {totals.totalBags}
            </td>
            <td
              style={{
                border: cellBorder,
                borderTop: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center'
              }}
            >
              {totals.totalQuintals.toFixed(2)}
            </td>
            <td
              style={{
                border: cellBorder,
                borderTop: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center'
              }}
            >
              {totals.avgQuintalsPerBag.toFixed(2)}
            </td>
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            {showColdColumn && <td style={{ border: cellBorder, padding: '4px 6px' }} />}
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
          </tr>

          {/* Bag Charges Row */}
          <tr>
            <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
              {totals.bagChargeTotal.toFixed(2)}
            </td>
            <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
              Bags
            </td>
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            {showColdColumn && <td style={{ border: cellBorder, padding: '4px 6px' }} />}
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
          </tr>

          {/* Goods + Bags Total Row */}
          <tr>
            <td
              style={{
                border: cellBorder,
                borderTop: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center'
              }}
            >
              {totals.goodsPlusBagsTotal.toFixed(2)}
            </td>
            <td
              style={{
                border: cellBorder,
                borderTop: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center'
              }}
            >
              {totals.totalBags}
            </td>
            <td
              style={{
                border: cellBorder,
                borderTop: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center'
              }}
            >
              {totals.totalQuintals.toFixed(2)}
            </td>
            <td
              style={{
                border: cellBorder,
                borderTop: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center',
                fontWeight: 700
              }}
            >
              {totals.avgRate}
            </td>
            <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
              {totals.avgQuintalsPerBag.toFixed(2)}
            </td>
            {showColdColumn && <td style={{ border: cellBorder, padding: '4px 6px' }} />}
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
          </tr>

          {/* Total Expenses Row */}
          <tr>
            <td
              style={{
                border: cellBorder,
                borderBottom: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center'
              }}
            >
              {Number(totalExpenses) || 0}
            </td>
            <td
              colSpan={2}
              style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}
            >
              Total Expenses
            </td>
            <td
              style={{
                border: cellBorder,
                borderBottom: '2px solid #000000',
                padding: '4px 6px',
                textAlign: 'center'
              }}
            >
              {totals.expensesPerQuintal}
            </td>
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            {showColdColumn && <td style={{ border: cellBorder, padding: '4px 6px' }} />}
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
          </tr>

          {/* Grand Total Row */}
          <tr>
            <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
              {totals.grandTotal}
            </td>
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
              {totals.finalLandedRate}
            </td>
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            {showColdColumn && <td style={{ border: cellBorder, padding: '4px 6px' }} />}
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
            <td style={{ border: cellBorder, padding: '4px 6px' }} />
          </tr>

          {/* Spacer Row */}
          <tr>
            {Array.from({ length: showColdColumn ? 8 : 7 }).map((_, i) => (
              <td key={`sp-${i}`} style={{ border: cellBorder, height: '16px', padding: 0 }} />
            ))}
          </tr>

          {/* Bottom Lorry Freight (Left) & Expenses Breakdown Box (Right) */}
          {Array.from({ length: bottomRowCount }).map((_, r) => {
            const isExpenseRow = r < expenses.length;
            const isExpenseTotalRow = r === expenses.length;
            const inExpenseBox = isExpenseRow || isExpenseTotalRow;

            const leftFreightValue =
              r === 0
                ? Number(lorryFreightKmm) || 0
                : r === 1
                  ? Number(lorryFreightCl) || 0
                  : r === 2
                    ? freightTotal
                    : '';
            const leftFreightLabel = r === 0 ? 'KMM' : r === 1 ? 'CL' : '';

            return (
              <tr key={`bottom-row-${r}`}>
                <td style={{ border: cellBorder, padding: '4px 6px' }} />
                <td style={{ border: cellBorder, padding: '4px 6px' }} />

                {/* Freight Amount (col 3) */}
                <td
                  style={{
                    border: cellBorder,
                    borderTop: r === 2 ? '2px solid #000000' : cellBorder,
                    padding: '4px 6px',
                    textAlign: 'center'
                  }}
                >
                  {leftFreightValue}
                </td>

                {/* Freight Label (col 4) */}
                <td style={{ border: cellBorder, padding: '4px 6px', textAlign: 'center' }}>
                  {leftFreightLabel}
                </td>

                {/* Expense Amount (col 5) */}
                <td
                  style={{
                    border: cellBorder,
                    borderLeft: inExpenseBox ? '2px solid #000000' : cellBorder,
                    borderTop: r === 0 || isExpenseTotalRow ? '2px solid #000000' : cellBorder,
                    borderBottom: isExpenseTotalRow ? '2px solid #000000' : cellBorder,
                    borderRight: isExpenseTotalRow ? '2px solid #000000' : cellBorder,
                    padding: '4px 6px',
                    textAlign: 'center'
                  }}
                >
                  {isExpenseRow
                    ? Number(expenses[r].amount) || 0
                    : isExpenseTotalRow
                      ? Number(totalExpenses) || 0
                      : ''}
                </td>

                {/* Expense Label (cols 6-7 or col 6) + last col inside box */}
                <td
                  colSpan={showColdColumn ? 2 : 1}
                  style={{
                    border: cellBorder,
                    borderTop: r === 0 ? '2px solid #000000' : cellBorder,
                    borderBottom: isExpenseTotalRow ? '2px solid #000000' : cellBorder,
                    padding: '4px 6px',
                    textAlign: 'center'
                  }}
                >
                  {isExpenseRow ? expenses[r].label || '-' : ''}
                </td>
                <td
                  style={{
                    border: cellBorder,
                    borderTop: r === 0 ? '2px solid #000000' : cellBorder,
                    borderBottom: isExpenseTotalRow ? '2px solid #000000' : cellBorder,
                    borderRight: inExpenseBox ? '2px solid #000000' : cellBorder,
                    padding: '4px 6px'
                  }}
                />
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      {/* Preview Modal */}
      {isPreviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs"
          onClick={onClosePreview}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <FileSpreadsheet className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Patti Print Preview</h3>
                  <p className="text-[11px] text-slate-500">
                    Permit: {coldStorageName || '-'} • Lorry: {bondNumber || '-'} • {items.length} lots
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onTriggerPrint}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print Patti</span>
                </button>
                <button
                  type="button"
                  onClick={onClosePreview}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer"
                  aria-label="Close preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Paper Sheet Body */}
            <div className="overflow-auto p-3 sm:p-6 bg-slate-100/80 flex-grow">
              <div className="bg-white border border-slate-300 shadow-sm p-3 sm:p-5 min-w-[680px] mx-auto">
                {sheetTable}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Print Portal */}
      {isPrinting &&
        createPortal(
          <>
            <style>{`
              @media print {
                html, body {
                  height: auto !important;
                  min-height: 0 !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  background: white !important;
                  overflow: visible !important;
                }
                body > *:not(#printable-patti-sheet) {
                  display: none !important;
                }
                #printable-patti-sheet {
                  position: static !important;
                  width: 100% !important;
                  display: block !important;
                  padding: 8mm !important;
                  background: white !important;
                  color: black !important;
                }
                #printable-patti-sheet tr {
                  break-inside: avoid;
                  page-break-inside: avoid;
                }
                @page {
                  margin: 8mm;
                }
              }
            `}</style>
            <div id="printable-patti-sheet" className="hidden">
              {sheetTable}
            </div>
          </>,
          document.body
        )}
    </>
  );
};
