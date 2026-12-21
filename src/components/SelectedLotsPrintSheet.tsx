import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, Scale, CheckSquare, Columns3 } from 'lucide-react';
import type { Transaction } from '../services/sheetService';
import { getTransactionWeightSummary } from '../utils/weightUtils';

interface SelectedLotsPrintSheetProps {
  transactions: Transaction[];
  companyName?: string;
  branchName?: string;
  taram: number;
  bagCost: number;
  printedDateLabel: string;
  isPreviewOpen: boolean;
  isPrinting: boolean;
  onClosePreview: () => void;
  onTriggerPrint: () => void;
}

const formatINR = (value: number | undefined | null): string => {
  const num = value === undefined || value === null || isNaN(value) ? 0 : value;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  }).format(num);
};

export const SelectedLotsPrintSheet: React.FC<SelectedLotsPrintSheetProps> = ({
  transactions,
  companyName,
  branchName,
  taram,
  bagCost,
  printedDateLabel,
  isPreviewOpen,
  isPrinting,
  onClosePreview,
  onTriggerPrint
}) => {
  const [columnsMode, setColumnsMode] = useState<'auto' | 6 | 8 | 10 | 12>('auto');
  const [showAmounts, setShowAmounts] = useState<boolean>(true);

  const lotSummaries = useMemo(() => {
    return transactions.map((tx) => ({
      tx,
      summary: getTransactionWeightSummary(tx, taram, bagCost)
    }));
  }, [transactions, taram, bagCost]);

  const totals = useMemo(() => {
    let weighedLots = 0;
    let totalBags = 0;
    let totalBagEntries = 0;
    let totalGross = 0;
    let totalTare = 0;
    let totalNet = 0;
    let totalAmount = 0;

    lotSummaries.forEach(({ summary }) => {
      totalBags += summary.totalBags;
      totalBagEntries += summary.bagWeights.length;
      if (summary.isWeighed) {
        weighedLots += 1;
        totalGross += summary.grossWeight;
        totalTare += summary.tareWeight;
        totalNet += summary.netWeight;
        totalAmount += summary.netAmount;
      }
    });

    return {
      totalLots: lotSummaries.length,
      weighedLots,
      totalBags,
      totalBagEntries,
      totalGross,
      totalTare,
      totalNet,
      totalAmount
    };
  }, [lotSummaries]);

  const resolvedColumns = useMemo(() => {
    if (columnsMode !== 'auto') return columnsMode;
    if (totals.totalBagEntries <= 80 && totals.totalLots <= 3) return 8;
    if (totals.totalBagEntries <= 200 && totals.totalLots <= 6) return 10;
    return 12;
  }, [columnsMode, totals.totalBagEntries, totals.totalLots]);

  const cellStyleConfig = useMemo(() => {
    if (resolvedColumns >= 12) {
      return { fontSize: '8.5px', padding: '1.5px 3px', lotGap: '5px', headerPad: '3px 6px', metaFont: '9px' };
    }
    if (resolvedColumns >= 10) {
      return { fontSize: '9px', padding: '2px 4px', lotGap: '6px', headerPad: '3.5px 6px', metaFont: '9.5px' };
    }
    return { fontSize: '10px', padding: '2.5px 5px', lotGap: '8px', headerPad: '4px 8px', metaFont: '10.5px' };
  }, [resolvedColumns]);

  const shouldMountPortal = (isPreviewOpen || isPrinting) && transactions.length > 0;
  if (!shouldMountPortal) return null;

  const sheetContent = (
    <div style={{ fontFamily: 'Inter, system-ui, -apple-system, sans-serif', color: '#0f172a' }}>
      {/* Top Document Header */}
      <div
        style={{
          borderBottom: '2px solid #0f172a',
          paddingBottom: '6px',
          marginBottom: '8px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          gap: '8px'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
            <h1 style={{ fontSize: '17px', fontWeight: 900, margin: 0, letterSpacing: '-0.4px' }}>
              AgroSync
            </h1>
            {companyName && (
              <span style={{ fontSize: '12px', fontWeight: 800, color: '#065f46' }}>
                {companyName}
              </span>
            )}
          </div>
          <p style={{ fontSize: '10px', margin: '1px 0 0', color: '#475569' }}>
            Branch: {branchName || 'Head Branch'} • Tare: {taram.toFixed(3)} kg/bag
          </p>
        </div>

        <div style={{ textAlign: 'right' }}>
          <h2 style={{ fontSize: '12.5px', fontWeight: 800, margin: 0, letterSpacing: '0.2px' }}>
            SELECTED LOTS WEIGHT SHEET
          </h2>
          <p style={{ fontSize: '10px', margin: '1px 0 0', fontFamily: 'JetBrains Mono, monospace', color: '#334155' }}>
            Date: {printedDateLabel} • {totals.totalLots} {totals.totalLots === 1 ? 'Lot' : 'Lots'} Selected
          </p>
        </div>
      </div>

      {/* Consolidated Summary Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
          border: '1.5px solid #0f172a',
          borderRadius: '5px',
          padding: '5px 8px',
          marginBottom: '8px',
          backgroundColor: '#f8fafc',
          fontSize: '10.5px'
        }}
      >
        <div>
          Lots: <strong>{totals.totalLots}</strong>
          {totals.weighedLots < totals.totalLots && (
            <span style={{ color: '#b45309', marginLeft: '4px' }}>({totals.weighedLots} weighed)</span>
          )}
        </div>
        <div>
          Total Bags: <strong style={{ fontFamily: 'JetBrains Mono, monospace' }}>{totals.totalBags}</strong>
        </div>
        <div>
          Gross: <strong style={{ fontFamily: 'JetBrains Mono, monospace' }}>{totals.totalGross.toFixed(3)} kg</strong>
        </div>
        <div>
          Tare: <strong style={{ fontFamily: 'JetBrains Mono, monospace' }}>-{totals.totalTare.toFixed(3)} kg</strong>
        </div>
        <div>
          Total Net Weight:{' '}
          <strong style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '11.5px', color: '#065f46' }}>
            {totals.totalNet.toFixed(3)} kg
          </strong>
        </div>
        {showAmounts && (
          <div>
            Total Value:{' '}
            <strong style={{ fontFamily: 'JetBrains Mono, monospace', color: '#065f46' }}>
              {formatINR(totals.totalAmount)}
            </strong>
          </div>
        )}
      </div>

      {/* Individual Selected Lots */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: cellStyleConfig.lotGap }}>
        {lotSummaries.map(({ tx, summary }, lotIdx) => (
          <div
            key={`sheet-lot-${tx.transactionId}`}
            style={{
              border: '1px solid #475569',
              borderRadius: '5px',
              overflow: 'hidden',
              breakInside: 'avoid',
              pageBreakInside: 'avoid'
            }}
          >
            {/* Compact Lot Header Row */}
            <div
              style={{
                backgroundColor: '#f1f5f9',
                borderBottom: '1px solid #cbd5e1',
                padding: cellStyleConfig.headerPad,
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '6px',
                fontSize: cellStyleConfig.metaFont
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                <span
                  style={{
                    fontFamily: 'JetBrains Mono, monospace',
                    fontWeight: 900,
                    backgroundColor: '#0f172a',
                    color: '#ffffff',
                    padding: '1px 5px',
                    borderRadius: '3px'
                  }}
                >
                  {lotIdx + 1}. LOT #{tx.lot}
                </span>
                <span
                  style={{
                    fontWeight: 800,
                    border: '1px solid #0f172a',
                    padding: '0px 4px',
                    borderRadius: '3px',
                    backgroundColor: '#ffffff'
                  }}
                >
                  {tx.mark}
                </span>
                <span style={{ fontFamily: 'JetBrains Mono, monospace', color: '#334155' }}>{tx.date}</span>
                <span style={{ fontWeight: 700 }}>{tx.agent}</span>
                {tx.subUserName && (
                  <span style={{ color: '#475569' }}>• By: <strong>{tx.subUserName}</strong></span>
                )}
                {tx.storageType === 'AC' && (
                  <span style={{ color: '#0369a1', fontWeight: 700 }}>
                    • AC{tx.coldStorageName ? ` (${tx.coldStorageName})` : ''}
                  </span>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '8px',
                  fontFamily: 'JetBrains Mono, monospace'
                }}
              >
                {summary.isWeighed ? (
                  <>
                    <span>Bags: <strong>{summary.totalBags}</strong></span>
                    <span>Gross: <strong>{summary.grossWeight.toFixed(3)}</strong></span>
                    <span>Tare: <strong>-{summary.tareWeight.toFixed(3)}</strong></span>
                    <span style={{ color: '#065f46', fontWeight: 900 }}>
                      Net: {summary.netWeight.toFixed(3)} kg
                    </span>
                    {showAmounts && (
                      <span>
                        Rate: {formatINR(summary.effectiveRate)} | <strong>{formatINR(summary.netAmount)}</strong>
                      </span>
                    )}
                  </>
                ) : (
                  <span style={{ color: '#b45309', fontWeight: 700 }}>
                    {summary.totalBags} Bags • Weights Pending
                  </span>
                )}
              </div>
            </div>

            {/* Bag Weights Grid */}
            <div style={{ padding: '4px 6px', backgroundColor: '#ffffff' }}>
              {summary.bagWeights.length > 0 ? (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${resolvedColumns}, minmax(0, 1fr))`,
                    gap: '2.5px'
                  }}
                >
                  {summary.bagWeights.map((w, bagIdx) => (
                    <div
                      key={`sheet-lot-${tx.transactionId}-bag-${bagIdx}`}
                      style={{
                        border: '1px solid #cbd5e1',
                        borderRadius: '2px',
                        padding: cellStyleConfig.padding,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontFamily: 'JetBrains Mono, monospace',
                        fontSize: cellStyleConfig.fontSize,
                        lineHeight: 1.2
                      }}
                    >
                      <span style={{ color: '#64748b', marginRight: '2px' }}>{bagIdx + 1}.</span>
                      <span style={{ fontWeight: 700, color: '#0f172a' }}>{w}</span>
                    </div>
                  ))}
                </div>
              ) : summary.isWeighed ? (
                <div style={{ fontSize: cellStyleConfig.metaFont, fontFamily: 'JetBrains Mono, monospace', color: '#334155' }}>
                  Recorded Weight: <strong>{tx.weight || `${summary.netWeight.toFixed(3)} kg`}</strong>
                </div>
              ) : (
                <div style={{ fontSize: cellStyleConfig.metaFont, color: '#b45309', fontStyle: 'italic' }}>
                  Weights pending — not yet weighed.
                </div>
              )}

              {tx.rateReason && (
                <div style={{ marginTop: '3px', fontSize: '8.5px', color: '#b91c1c' }}>
                  <strong>Rate Note:</strong> {tx.rateReason}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Footer */}
      <div
        style={{
          borderTop: '1px solid #cbd5e1',
          paddingTop: '5px',
          marginTop: '8px',
          fontSize: '9px',
          color: '#64748b',
          display: 'flex',
          justifyContent: 'space-between'
        }}
      >
        <span>AgroSync Single-Paper Multi-Lot Weight Sheet (all bag weights in kg)</span>
        <span>Printed on: {new Date().toLocaleString()}</span>
      </div>
    </div>
  );

  return (
    <>
      {/* Print Portal mounted on document.body so only this sheet prints */}
      {createPortal(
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
              body > *:not(#printable-selected-weights) {
                display: none !important;
              }
              #printable-selected-weights {
                position: static !important;
                width: 100% !important;
                display: block !important;
                padding: 0 !important;
                background: white !important;
                color: black !important;
              }
              @page {
                size: A4 portrait;
                margin: 6mm;
              }
            }
          `}</style>
          <div id="printable-selected-weights" className="hidden">
            {sheetContent}
          </div>
        </>,
        document.body
      )}

      {/* Optional On-Screen Preview Modal */}
      {isPreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in no-print"
          onClick={onClosePreview}
        >
          <div
            className="w-full sm:max-w-4xl lg:max-w-5xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[92dvh] sm:max-h-[90vh] overflow-hidden animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                  <Scale className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-800">
                    Single-Paper Weight Sheet Preview
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {totals.totalLots} {totals.totalLots === 1 ? 'lot' : 'lots'} • {totals.totalBags} bags • Net {totals.totalNet.toFixed(3)} kg
                  </p>
                </div>
              </div>

              {/* Layout Controls */}
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs">
                  <Columns3 className="h-3.5 w-3.5 text-slate-500" />
                  <span className="text-slate-500 font-medium hidden sm:inline">Cols:</span>
                  <select
                    value={columnsMode}
                    onChange={(e) => {
                      const v = e.target.value;
                      setColumnsMode(v === 'auto' ? 'auto' : (Number(v) as 6 | 8 | 10 | 12));
                    }}
                    className="font-bold text-slate-800 bg-transparent cursor-pointer text-xs focus:ring-0 border-0 p-0"
                  >
                    <option value="auto">Auto ({resolvedColumns})</option>
                    <option value="6">6 Cols</option>
                    <option value="8">8 Cols</option>
                    <option value="10">10 Cols</option>
                    <option value="12">12 Cols</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAmounts((prev) => !prev)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                    showAmounts
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                  title="Toggle showing rates and amounts on printed paper"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span>{showAmounts ? 'Amounts: Shown' : 'Weights Only'}</span>
                </button>

                <button
                  type="button"
                  onClick={onTriggerPrint}
                  className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print Single Paper</span>
                </button>

                <button
                  type="button"
                  onClick={onClosePreview}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-all cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Paper Preview Body */}
            <div className="flex-1 overflow-y-auto bg-slate-200/70 p-3 sm:p-6">
              <div className="bg-white shadow-lg border border-slate-300 rounded-lg p-4 sm:p-6 max-w-[210mm] mx-auto">
                {sheetContent}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
