import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { triggerPrint } from '../utils/printUtils';
import {
  X,
  Scale,
  Info,
  Printer,
  User,
  Snowflake,
  Camera,
  Eye,
  Pencil,
  Trash2,
  Plus,
  Save,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  IndianRupee
} from 'lucide-react';
import type { Transaction } from '../services/sheetService';
import {
  getCurrentTenant,
  fetchTransactionWeightImage,
  updateWeight as defaultUpdateWeight,
  updateOwnerRate as defaultUpdateOwnerRate,
  deleteTransactionWeights as defaultDeleteWeights,
  isWeightPending
} from '../services/sheetService';
import { MAX_BAG_WEIGHT_KG } from '../services/ocrService';

const getFirstThreeDigits = (num: number): number => {
  const intPartStr = Math.floor(num).toString();
  if (intPartStr.length >= 3) {
    return parseInt(intPartStr.slice(0, 3), 10);
  }
  return num;
};

interface ViewWeightDetailsModalProps {
  transaction: Transaction;
  onClose: () => void;
  onUpdate?: () => void;
  dateRange?: string;
  allowPrint?: boolean;
  autoPrint?: boolean;
  allowManageWeights?: boolean;
  onUpdateWeight?: (
    transactionId: string,
    weight?: string,
    subUserRate?: number,
    rateReason?: string,
    bags?: number,
    mark?: string,
    totalValue?: number,
    lockedBy?: string,
    subUserName?: string,
    subUserTimestamp?: string,
    grossWeight?: number,
    bagsWeight?: number,
    netWeight?: number,
    calculatedAmount?: number,
    weightImage?: string
  ) => Promise<{ success: boolean; message: string; data?: Transaction }>;
  onDeleteWeights?: (transactionId: string) => Promise<{ success: boolean; message: string; data?: Transaction }>;
  onUpdateOwnerRate?: (
    transactionId: string,
    newRate: number,
    newTotalValue?: number
  ) => Promise<{ success: boolean; message: string; data?: Transaction }>;
}

export const ViewWeightDetailsModal: React.FC<ViewWeightDetailsModalProps> = ({
  transaction,
  onClose,
  onUpdate,
  dateRange,
  allowPrint = false,
  autoPrint = false,
  allowManageWeights = false,
  onUpdateWeight,
  onDeleteWeights,
  onUpdateOwnerRate
}) => {
  const currentTenant = getCurrentTenant();
  const bagCost = currentTenant?.bagCost ?? 25;
  const taram = currentTenant?.taram ?? 1.100;
  const [isImagePreviewOpen, setIsImagePreviewOpen] = useState(false);
  const [lazyWeightImage, setLazyWeightImage] = useState<string | null>(transaction.weightImage || null);

  // Owner edit/delete weights & rate states
  const [isEditingWeights, setIsEditingWeights] = useState(false);
  const [editableWeights, setEditableWeights] = useState<string[]>([]);
  const [isSavingWeights, setIsSavingWeights] = useState(false);
  const [editingRateTarget, setEditingRateTarget] = useState<'owner' | 'subUser' | null>(null);
  const [rateInput, setRateInput] = useState('');
  const [isSavingRate, setIsSavingRate] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeletingWeights, setIsDeletingWeights] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ success: boolean; message: string } | null>(null);

  React.useEffect(() => {
    if (!actionFeedback) return;
    const timer = window.setTimeout(() => {
      setActionFeedback(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [actionFeedback]);
  const editGridRef = useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    setLazyWeightImage(transaction.weightImage || null);
    if (!transaction.weightImage && transaction.transactionId) {
      let active = true;
      void fetchTransactionWeightImage(transaction.transactionId).then((img) => {
        if (active && img) {
          setLazyWeightImage(img);
        }
      });
      return () => {
        active = false;
      };
    }
  }, [transaction.transactionId, transaction.weightImage]);

  const effectiveWeightImage = transaction.weightImage || lazyWeightImage;

  const handlePrint = () => {
    triggerPrint(`Weight-Slip-${transaction.transactionId || 'Lot'}`);
  };

  React.useEffect(() => {
    if (autoPrint && allowPrint) {
      const timer = setTimeout(() => {
        triggerPrint(`Weight-Slip-${transaction.transactionId || 'Lot'}`);
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [autoPrint, allowPrint, transaction.transactionId]);

  // Prevent background body scrolling while modal is open
  React.useEffect(() => {
    const originalStyle = window.getComputedStyle(document.body).overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalStyle;
    };
  }, []);

  // Helper to parse weights: "150.600 kg [50.200, 50.100, 50.300]" -> ["50.200", "50.100", "50.300"]
  const parseBagWeights = (weightStr: string): string[] => {
    if (!weightStr) return [];
    const match = weightStr.match(/\[(.*?)\]/);
    if (match && match[1]) {
      return match[1].split(',').map(s => s.trim()).filter(Boolean);
    }
    return [];
  };

  const bagWeights = parseBagWeights(transaction.weight);
  const rate = transaction.subUserRate !== undefined && transaction.subUserRate !== null && transaction.subUserRate > 0
    ? transaction.subUserRate
    : transaction.rate;

  const formatINR = (val: number | undefined | null) => {
    const num = (val === undefined || val === null || isNaN(val)) ? 0 : val;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR'
    }).format(num);
  };

  // Operational metrics (view mode vs live edit mode)
  const totalBags = bagWeights.length || transaction.bags;
  const grossWeight = bagWeights.reduce((sum, w) => sum + (parseFloat(w) || 0), 0);
  const tareWeight = transaction.bagsWeight !== undefined && transaction.bagsWeight !== null ? transaction.bagsWeight : (totalBags * taram);
  const netWeight = transaction.netWeight !== undefined && transaction.netWeight !== null ? transaction.netWeight : Math.max(0, grossWeight - tareWeight);
  const grossAmount = transaction.totalValue !== undefined && transaction.totalValue !== null && transaction.totalValue > 0
    ? transaction.totalValue
    : ((netWeight * getFirstThreeDigits(rate)) + (bagCost * totalBags));

  const canManageWeights = allowManageWeights && !isWeightPending(transaction);

  const displayedTotalBags = isEditingWeights ? editableWeights.length : totalBags;
  const displayedGrossWeight = isEditingWeights
    ? editableWeights.reduce((sum, w) => sum + (parseFloat(w) || 0), 0)
    : grossWeight;
  const displayedTareWeight = isEditingWeights ? displayedTotalBags * taram : tareWeight;
  const displayedNetWeight = isEditingWeights
    ? Math.max(0, displayedGrossWeight - displayedTareWeight)
    : netWeight;
  const parsedRateInput = parseFloat(rateInput);
  const isRateInputValid = !isNaN(parsedRateInput) && parsedRateInput > 0;
  const previewAmountForEditedRate =
    isRateInputValid && !isWeightPending(transaction)
      ? (netWeight * getFirstThreeDigits(parsedRateInput)) + (bagCost * totalBags)
      : grossAmount;
  const displayedGrossAmount = isEditingWeights
    ? (displayedNetWeight * getFirstThreeDigits(rate)) + (bagCost * displayedTotalBags)
    : editingRateTarget !== null && isRateInputValid && !isWeightPending(transaction)
      ? previewAmountForEditedRate
      : grossAmount;

  const isBagWeightInvalid = (w: string): boolean => {
    if (!w.trim()) return false;
    const num = parseFloat(w);
    if (isNaN(num) || num <= 0 || num > MAX_BAG_WEIGHT_KG) return true;
    return !/^\d+(\.[0-9]0*)?$/.test(w.trim());
  };

  const focusBagInput = (idx: number) => {
    setTimeout(() => {
      if (editGridRef.current) {
        const cards = editGridRef.current.children;
        if (cards && cards[idx]) {
          cards[idx].scrollIntoView({ behavior: 'smooth', block: 'center' });
          const input = cards[idx].querySelector('input');
          if (input) input.focus();
        }
      }
    }, 50);
  };

  const handleStartEditWeights = () => {
    setEditingRateTarget(null);
    setEditableWeights(bagWeights.length > 0 ? [...bagWeights] : ['']);
    setActionFeedback(null);
    setIsEditingWeights(true);
  };

  const handleStartEditRate = (target: 'owner' | 'subUser') => {
    setIsEditingWeights(false);
    setActionFeedback(null);
    const initialRate =
      target === 'owner'
        ? transaction.rate
        : transaction.subUserRate && transaction.subUserRate > 0
          ? transaction.subUserRate
          : transaction.rate;
    setRateInput(initialRate ? String(initialRate) : '');
    setEditingRateTarget(target);
  };

  const handleCancelEditRate = () => {
    setEditingRateTarget(null);
    setRateInput('');
    setActionFeedback(null);
  };

  const handleSaveEditedRate = async () => {
    if (!editingRateTarget) return;
    setActionFeedback(null);
    const parsed = parseFloat(rateInput);
    const targetLabel = editingRateTarget === 'owner' ? 'Owner Rate' : 'Sub-User Rate';
    if (isNaN(parsed) || parsed <= 0) {
      setActionFeedback({
        success: false,
        message: `Please enter a valid positive ${targetLabel}.`
      });
      return;
    }

    setIsSavingRate(true);
    try {
      const newTotalValue = !isWeightPending(transaction)
        ? (netWeight * getFirstThreeDigits(parsed)) + (bagCost * totalBags)
        : undefined;

      const res =
        editingRateTarget === 'owner'
          ? await (onUpdateOwnerRate || defaultUpdateOwnerRate)(transaction.transactionId, parsed, newTotalValue)
          : await (onUpdateWeight || defaultUpdateWeight)(
              transaction.transactionId,
              undefined,
              parsed,
              transaction.rateReason || '',
              undefined,
              undefined,
              newTotalValue,
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              newTotalValue,
              undefined
            );

      if (res.success) {
        setEditingRateTarget(null);
        setRateInput('');
        setActionFeedback({ success: true, message: `${targetLabel} updated successfully.` });
        if (onUpdate) onUpdate();
      } else {
        setActionFeedback({ success: false, message: res.message || `Failed to update ${targetLabel.toLowerCase()}.` });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : `Failed to update ${targetLabel.toLowerCase()}.`;
      setActionFeedback({ success: false, message: msg });
    } finally {
      setIsSavingRate(false);
    }
  };

  const handleCancelEditWeights = () => {
    setIsEditingWeights(false);
    setEditableWeights([]);
    setActionFeedback(null);
  };

  const handleEditableWeightChange = (idx: number, val: string) => {
    setEditableWeights(prev => {
      const next = [...prev];
      next[idx] = val;
      return next;
    });
  };

  const handleEditableWeightBlur = (idx: number) => {
    const val = editableWeights[idx];
    if (!val || !val.trim()) return;
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0 && num <= MAX_BAG_WEIGHT_KG && /^\d+(\.[0-9]0*)?$/.test(val.trim())) {
      setEditableWeights(prev => {
        const next = [...prev];
        next[idx] = num.toFixed(3);
        return next;
      });
      setActionFeedback(null);
    } else {
      setActionFeedback({
        success: false,
        message: `Bag #${idx + 1} has an invalid weight. Weights must be <= ${MAX_BAG_WEIGHT_KG}.000 kg and only allow decimals like .100, .200.`
      });
      focusBagInput(idx);
    }
  };

  const handleAddEditableBag = () => {
    const firstInvalidIdx = editableWeights.findIndex(isBagWeightInvalid);
    if (firstInvalidIdx !== -1) {
      setActionFeedback({
        success: false,
        message: `Please correct invalid weight in Bag #${firstInvalidIdx + 1} before adding a new bag.`
      });
      focusBagInput(firstInvalidIdx);
      return;
    }
    setActionFeedback(null);
    const nextIdx = editableWeights.length;
    setEditableWeights(prev => [...prev, '']);
    focusBagInput(nextIdx);
  };

  const handleRemoveEditableBag = (idxToRemove: number) => {
    if (editableWeights.length <= 1) return;
    setEditableWeights(prev => prev.filter((_, idx) => idx !== idxToRemove));
    setActionFeedback(null);
  };

  const handleSaveEditedWeights = async () => {
    setActionFeedback(null);

    if (editableWeights.length === 0) {
      setActionFeedback({
        success: false,
        message: 'At least 1 bag weight is required. Use "Delete Weights" to remove all weights.'
      });
      return;
    }

    const firstEmptyIdx = editableWeights.findIndex(w => !w.trim());
    if (firstEmptyIdx !== -1) {
      setActionFeedback({
        success: false,
        message: `All bag entries must have a weight. Check Bag #${firstEmptyIdx + 1} or remove empty bags.`
      });
      focusBagInput(firstEmptyIdx);
      return;
    }

    const firstInvalidIdx = editableWeights.findIndex(isBagWeightInvalid);
    if (firstInvalidIdx !== -1) {
      setActionFeedback({
        success: false,
        message: `Please correct invalid weight in Bag #${firstInvalidIdx + 1} (must be <= ${MAX_BAG_WEIGHT_KG}.000 kg and only allow decimals like .100, .200).`
      });
      focusBagInput(firstInvalidIdx);
      return;
    }

    setIsSavingWeights(true);
    try {
      const formattedWeights = editableWeights.map(w => {
        const val = parseFloat(w) || 0;
        const rounded = Math.round(val * 10) / 10;
        return rounded.toFixed(3);
      });

      const newGrossWeight = formattedWeights.reduce((sum, w) => sum + parseFloat(w), 0);
      const newBagsCount = formattedWeights.length;
      const newBagsWeight = newBagsCount * taram;
      const newNetWeight = Math.max(0, newGrossWeight - newBagsWeight);
      const newGrossAmount = (newNetWeight * getFirstThreeDigits(rate)) + (bagCost * newBagsCount);
      const serializedWeights = `${newGrossWeight.toFixed(3)} kg [${formattedWeights.join(', ')}]`;

      const updater = onUpdateWeight || defaultUpdateWeight;
      const res = await updater(
        transaction.transactionId,
        serializedWeights,
        undefined,
        transaction.rateReason || '',
        newBagsCount,
        undefined,
        newGrossAmount,
        '',
        transaction.subUserName && transaction.subUserName.trim() ? transaction.subUserName : 'Owner',
        transaction.subUserTimestamp || new Date().toISOString(),
        newGrossWeight,
        newBagsWeight,
        newNetWeight,
        newGrossAmount,
        undefined
      );

      if (res.success) {
        setIsEditingWeights(false);
        setEditableWeights([]);
        setActionFeedback({ success: true, message: 'Bag weights updated successfully.' });
        if (onUpdate) onUpdate();
      } else {
        setActionFeedback({ success: false, message: res.message || 'Failed to update weights.' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update weights.';
      setActionFeedback({ success: false, message: msg });
    } finally {
      setIsSavingWeights(false);
    }
  };

  const handleConfirmDeleteWeights = async () => {
    setIsDeletingWeights(true);
    setActionFeedback(null);
    try {
      const deleter = onDeleteWeights || defaultDeleteWeights;
      const res = await deleter(transaction.transactionId);
      if (res.success) {
        setIsDeleteConfirmOpen(false);
        if (onUpdate) onUpdate();
        onClose();
      } else {
        setIsDeleteConfirmOpen(false);
        setActionFeedback({ success: false, message: res.message || 'Failed to delete recorded weights.' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete recorded weights.';
      setIsDeleteConfirmOpen(false);
      setActionFeedback({ success: false, message: msg });
    } finally {
      setIsDeletingWeights(false);
    }
  };

  return (
    <>
      {/* Print Specific CSS to isolate the slip cleanly (Only enabled when allowPrint is true) */}
      {allowPrint && createPortal(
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
              body > *:not(#printable-weight-slip) {
                display: none !important;
              }
              #printable-weight-slip {
                position: static !important;
                width: 100% !important;
                display: block !important;
                padding: 16px !important;
                background: white !important;
                color: black !important;
              }
              @page {
                margin: 10mm;
              }
            }
          `}</style>

          {/* Printable Slip (DOM for printer) */}
          <div id="printable-weight-slip" className="hidden">
            <div style={{ borderBottom: '2px solid black', paddingBottom: '12px', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h1 style={{ fontSize: '22px', fontWeight: '900', margin: 0, letterSpacing: '-0.5px' }}>AgroSync</h1>
                  <p style={{ fontSize: '12px', margin: '4px 0 0', color: '#555' }}>Branch: {currentTenant?.subUrl || 'Head Branch'}</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <h2 style={{ fontSize: '15px', fontWeight: 'bold', margin: 0 }}>WEIGHT LEDGER SLIP</h2>
                  <p style={{ fontSize: '12px', margin: '4px 0 0', fontFamily: 'monospace' }}>Date: {transaction.date}</p>
                  {dateRange && <p style={{ fontSize: '10px', margin: '2px 0 0', color: '#666' }}>Date Range: {dateRange}</p>}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px', padding: '12px', border: '1px solid #ccc', borderRadius: '8px', marginBottom: '16px' }}>
              <div><strong>LOT NUMBER:</strong> Lot {transaction.lot}</div>
              <div><strong>TRANSACTION ID:</strong> {transaction.transactionId}</div>
              <div><strong>DATE:</strong> {transaction.date}</div>
              <div><strong>AGENT NAME:</strong> {transaction.agent}</div>
              <div><strong>BRAND / MARK:</strong> {transaction.mark}</div>
              <div><strong>STORAGE:</strong> {transaction.storageType === 'AC' ? `AC (${transaction.coldStorageName || 'Cold Storage'})` : 'NON AC'}</div>
              <div><strong>TOTAL BAGS:</strong> {totalBags} Bags</div>
              <div><strong>OWNER RATE:</strong> {formatINR(transaction.rate)}</div>
              <div><strong>SUB-USER RATE:</strong> {transaction.subUserRate ? formatINR(transaction.subUserRate) : 'Pending'}</div>
              <div><strong>LOGGED BY (SUB-USER):</strong> {transaction.subUserName || 'Pending'}</div>
              {transaction.rateReason && (
                <div style={{ gridColumn: 'span 2', color: '#b91c1c' }}><strong>RATE MODIFICATION REASON:</strong> {transaction.rateReason}</div>
              )}
            </div>

            <div style={{ marginBottom: '16px' }}>
              <div style={{ fontSize: '12px', fontWeight: 'bold', textTransform: 'uppercase', borderBottom: '1px solid #ccc', paddingBottom: '4px', marginBottom: '8px', display: 'flex', justifyContent: 'space-between' }}>
                <span>Bag Weights Breakdown ({bagWeights.length} Bags)</span>
                <span style={{ fontFamily: 'monospace' }}>Total Gross: {grossWeight.toFixed(3)} kg</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', fontSize: '11px' }}>
                {bagWeights.map((w, idx) => (
                  <div key={`print-bag-${idx}`} style={{ padding: '4px 8px', border: '1px solid #ddd', borderRadius: '4px', display: 'flex', justifyContent: 'space-between', fontFamily: 'monospace' }}>
                    <span style={{ color: '#666' }}>#{idx + 1}:</span>
                    <span style={{ fontWeight: 'bold' }}>{w} kg</span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ border: '2px solid black', padding: '12px', borderRadius: '8px', fontSize: '12px', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', borderBottom: '1px solid #ccc', paddingBottom: '6px', marginBottom: '6px' }}>
                <span>CALCULATIONS SUMMARY</span>
                <span style={{ fontFamily: 'monospace' }}>TARE: {taram.toFixed(3)} KG/BAG</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                <div>Total Bags Count: <strong>{totalBags} Bags</strong></div>
                <div>Gross Weight: <strong style={{ fontFamily: 'monospace' }}>{grossWeight.toFixed(3)} kg</strong></div>
                <div>Bags Tare Deduction: <strong style={{ fontFamily: 'monospace' }}>-{tareWeight.toFixed(3)} kg</strong></div>
                <div>Net Weight: <strong style={{ fontFamily: 'monospace' }}>{netWeight.toFixed(3)} kg</strong></div>
              </div>
              <div style={{ borderTop: '1px solid black', paddingTop: '8px', marginTop: '6px', display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: '900' }}>
                <span>CALCULATED NET AMOUNT:</span>
                <span style={{ color: '#047857' }}>{formatINR(grossAmount)}</span>
              </div>
            </div>

            <div style={{ borderTop: '1px solid #ccc', paddingTop: '8px', fontSize: '10px', color: '#666', display: 'flex', justifyContent: 'space-between' }}>
              <span>AgroSync Verified Ledger Record</span>
              <span>Printed on: {new Date().toLocaleString()}</span>
            </div>
          </div>
        </>,
        document.body
      )}

      {/* Screen Interactive Modal */}
      <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in no-print">
        {/* Close tap overlay */}
        <div className="absolute inset-0" onClick={onClose} />
        
        <div className="w-full sm:max-w-xl md:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl shadow-premium border-t sm:border border-slate-100 flex flex-col max-h-[92dvh] sm:max-h-[90vh] z-10 animate-slide-up overflow-hidden">
          {/* Mobile Sheet Drag Handle */}
          <div className="w-12 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 sm:hidden shrink-0" />
          
          {/* Header - Pinned */}
          <div className="flex justify-between items-center border-b border-slate-100 px-4 py-3 sm:px-6 shrink-0">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-800 flex items-center gap-2">
                <Scale className="h-4.5 w-4.5 text-emerald-600 shrink-0" />
                <span>Weight Optimization Ledger Details</span>
              </h3>
              <p className="text-[10px] text-slate-500 mt-0.5 font-medium uppercase tracking-wider">
                Recorded Bag Weights & Calculations
              </p>
            </div>
            <div className="flex items-center gap-2">
              {allowPrint && (
                <button 
                  type="button"
                  onClick={handlePrint}
                  className="px-2.5 py-1.5 sm:px-3 sm:py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title="Print Weight Ledger Details"
                >
                  <Printer className="h-4 w-4 text-indigo-600" />
                  <span className="hidden sm:inline">Print Slip</span>
                </button>
              )}
              <button 
                onClick={onClose}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-lg transition-all cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Scrollable Body - Smooth touch scroll */}
          <div 
            className="flex-1 overflow-y-auto overscroll-contain min-h-0 p-3.5 sm:p-6 space-y-3.5 sm:space-y-4 touch-pan-y"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            {/* Target Lot Meta Box - Streamlined 2-column mobile layout */}
            <div className="bg-slate-50/90 border border-slate-200/80 p-2.5 sm:p-3 rounded-2xl text-xs space-y-1.5 shrink-0 shadow-2xs">
              <div className="flex flex-wrap justify-between items-center gap-1.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs sm:text-sm font-black font-mono bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded-lg shadow-2xs">
                    LOT #{transaction.lot}
                  </span>
                  <span className="text-[11px] sm:text-xs font-bold text-slate-700 font-mono bg-white px-2 py-0.5 rounded border border-slate-200">
                    {transaction.date}
                  </span>
                  {dateRange && (
                    <span className="text-[10px] font-bold text-indigo-800 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">
                      Range: {dateRange}
                    </span>
                  )}
                </div>
                <span className="font-bold text-slate-700 font-mono text-[11px] sm:text-xs select-all bg-white px-2 py-0.5 rounded border border-slate-200 truncate max-w-[200px] sm:max-w-none">
                  {transaction.transactionId}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-600 font-medium pt-1.5 border-t border-slate-200/50 text-[11px] sm:text-xs">
                <div className="truncate">Agent: <span className="text-slate-900 font-bold">{transaction.agent}</span></div>
                <div>Mark: <span className="inline-block px-2 py-0.2 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded font-bold uppercase text-[10px] sm:text-[11px] font-mono">{transaction.mark}</span></div>
                <div>Owner Bags: <span className="text-slate-900 font-bold font-mono">{displayedTotalBags} Bags</span></div>
                <div className="flex items-center gap-1 flex-wrap">
                  <span>Owner Rate:</span>
                  <span className="text-slate-900 font-bold font-mono">
                    {editingRateTarget === 'owner' && isRateInputValid
                      ? formatINR(parsedRateInput)
                      : formatINR(transaction.rate)}
                  </span>
                  {allowManageWeights && !isEditingWeights && editingRateTarget === null && (
                    <button
                      type="button"
                      onClick={() => handleStartEditRate('owner')}
                      className="p-0.5 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded transition-all cursor-pointer"
                      title="Change Owner Rate for this Lot"
                      aria-label="Change Owner Rate"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <span>Sub-User Rate:</span>
                  <span className="text-slate-900 font-bold font-mono">
                    {editingRateTarget === 'subUser' && isRateInputValid
                      ? formatINR(parsedRateInput)
                      : transaction.subUserRate !== undefined && transaction.subUserRate !== null && transaction.subUserRate > 0
                        ? formatINR(transaction.subUserRate)
                        : <span className="text-slate-400 font-sans italic font-normal">Pending</span>}
                  </span>
                  {allowManageWeights && !isEditingWeights && editingRateTarget === null && (
                    <button
                      type="button"
                      onClick={() => handleStartEditRate('subUser')}
                      className="p-0.5 text-sky-600 hover:text-sky-800 hover:bg-sky-50 rounded transition-all cursor-pointer"
                      title="Change Sub-User Rate for this Lot"
                      aria-label="Change Sub-User Rate"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <div>
                  Net Weight:{' '}
                  {bagWeights.length > 0 || isEditingWeights || (transaction.netWeight !== undefined && transaction.netWeight !== null && transaction.netWeight > 0) ? (
                    <span className="text-emerald-800 font-bold font-mono">{displayedNetWeight.toFixed(3)} kg</span>
                  ) : (
                    <span className="text-slate-400 font-sans italic font-normal">Pending</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span>Storage:</span>
                  {transaction.storageType === 'AC' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold text-[10px] sm:text-[11px] bg-cyan-100 text-cyan-900 border border-cyan-300">
                      <Snowflake className="w-3 h-3 text-cyan-700" />
                      AC {transaction.coldStorageName ? `(${transaction.coldStorageName})` : ''}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-[10px] sm:text-[11px] bg-slate-100 text-slate-700 border border-slate-200">
                      NON AC
                    </span>
                  )}
                </div>
                <div className="truncate flex items-center gap-1">
                  <span>Logged:</span>
                  <span className="text-indigo-800 font-bold font-mono bg-indigo-50 px-1.5 py-0.2 rounded border border-indigo-200 inline-flex items-center gap-0.5 text-[10px] sm:text-[11px]">
                    <User className="h-2.5 w-2.5 text-indigo-600" />
                    {transaction.subUserName || 'Pending'}
                  </span>
                </div>
                {transaction.rateReason && (
                  <div className="col-span-2 text-rose-700 font-semibold bg-rose-50 px-2 py-0.5 rounded border border-rose-100 text-[10px] sm:text-[11px] truncate">
                    Reason: <span className="font-bold">{transaction.rateReason}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Action Feedback Banner */}
            {actionFeedback && (
              <div
                className={`p-2.5 sm:p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 animate-fade-in ${
                  actionFeedback.success
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {actionFeedback.success ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                  )}
                  <span className="break-words">{actionFeedback.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActionFeedback(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded shrink-0 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Bag Weights Breakdown Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 pt-0.5">
              <span className="block text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <span>Bag Weights Breakdown</span>
                <span className="text-[11px] font-bold font-mono bg-emerald-50 text-emerald-800 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  {isEditingWeights ? editableWeights.length : bagWeights.length} Bags
                </span>
              </span>
              <span className="text-[11px] font-bold font-mono bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-lg border border-slate-200 shadow-2xs">
                Total Gross: <strong className="text-slate-900 text-xs sm:text-sm">{displayedGrossWeight.toFixed(3)}</strong> kg
              </span>
            </div>

            {/* Owner Weight & Rate Management Controls */}
            {(canManageWeights || allowManageWeights) && (
              <div className="bg-slate-50/90 border border-slate-200/80 px-3 py-2 rounded-2xl shrink-0 space-y-2.5">
                {!isEditingWeights && editingRateTarget === null ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Owner Controls
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleStartEditRate('owner')}
                        className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200/90 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
                      >
                        <IndianRupee className="h-3.5 w-3.5 text-indigo-700" />
                        <span>Edit Owner Rate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartEditRate('subUser')}
                        className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200/90 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
                      >
                        <IndianRupee className="h-3.5 w-3.5 text-sky-700" />
                        <span>Edit Sub-User Rate</span>
                      </button>
                      {canManageWeights && (
                        <>
                          <button
                            type="button"
                            onClick={handleStartEditWeights}
                            className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/90 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
                          >
                            <Pencil className="h-3.5 w-3.5 text-amber-700" />
                            <span>Edit Weights</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsDeleteConfirmOpen(true)}
                            className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/90 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                            <span>Delete Weights</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : editingRateTarget !== null ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-[11px] font-bold flex items-center gap-1.5 ${
                          editingRateTarget === 'owner' ? 'text-indigo-900' : 'text-sky-900'
                        }`}
                      >
                        <IndianRupee
                          className={`h-3.5 w-3.5 shrink-0 ${
                            editingRateTarget === 'owner' ? 'text-indigo-600' : 'text-sky-600'
                          }`}
                        />
                        <span>
                          Change {editingRateTarget === 'owner' ? 'Owner Rate' : 'Sub-User Rate'} for LOT #{transaction.lot}
                        </span>
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        Current:{' '}
                        <strong className="text-slate-800">
                          {editingRateTarget === 'owner'
                            ? formatINR(transaction.rate)
                            : transaction.subUserRate && transaction.subUserRate > 0
                              ? formatINR(transaction.subUserRate)
                              : 'Pending'}
                        </strong>
                      </span>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <div className="relative flex-1">
                        <IndianRupee className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          autoFocus
                          value={rateInput}
                          onChange={(e) => setRateInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveEditedRate();
                            }
                          }}
                          placeholder={`Enter new ${editingRateTarget === 'owner' ? 'owner' : 'sub-user'} rate`}
                          className={`w-full pl-8 pr-3 py-2 bg-white border rounded-xl text-sm font-bold font-mono text-slate-900 ${
                            editingRateTarget === 'owner'
                              ? 'border-indigo-200 focus:border-indigo-500'
                              : 'border-sky-200 focus:border-sky-500'
                          }`}
                        />
                      </div>
                      {!isWeightPending(transaction) && isRateInputValid && (
                        <div className="text-[11px] bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-xl font-mono shrink-0">
                          New Net Amount: <strong>{formatINR(previewAmountForEditedRate)}</strong>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-amber-800 flex items-center gap-1.5">
                      <Pencil className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      <span>Editing Bag Weights (max {MAX_BAG_WEIGHT_KG} kg, e.g. 47.300)</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleAddEditableBag}
                      className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer shadow-2xs active:scale-95"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Bag</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Bag Weights Cards Grid - Big, clear, and easy to read (or Editable when Owner is editing) */}
            {isEditingWeights ? (
              <div className="space-y-2.5">
                <div
                  ref={editGridRef}
                  className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 sm:gap-2.5"
                >
                  {editableWeights.map((w, idx) => {
                    const invalid = isBagWeightInvalid(w);
                    return (
                      <div
                        key={`bag-edit-${idx}`}
                        className={`flex items-center gap-1.5 p-2 bg-white border-2 rounded-2xl transition-all shadow-2xs ${
                          invalid
                            ? 'border-rose-400 bg-rose-50/30'
                            : 'border-amber-200/90 focus-within:border-emerald-500'
                        }`}
                      >
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-600 font-mono font-bold text-xs rounded-md border border-slate-200/70 shrink-0">
                          #{idx + 1}
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={w}
                          placeholder="00.000"
                          onChange={(e) => handleEditableWeightChange(idx, e.target.value)}
                          onBlur={() => handleEditableWeightBlur(idx)}
                          className="w-full min-w-0 px-2 py-1 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-emerald-500 rounded-lg text-sm font-extrabold font-mono text-emerald-800 focus:outline-none"
                        />
                        <span className="text-[10px] text-slate-400 font-bold shrink-0">kg</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveEditableBag(idx)}
                          disabled={editableWeights.length <= 1}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:text-slate-200 disabled:hover:bg-transparent rounded-lg transition-all shrink-0 cursor-pointer disabled:cursor-not-allowed"
                          title={
                            editableWeights.length <= 1
                              ? 'Keep at least 1 bag, or use Delete Weights to clear all'
                              : `Remove Bag #${idx + 1}`
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleAddEditableBag}
                  className="w-full py-2 border-2 border-dashed border-emerald-300 hover:border-emerald-500 bg-emerald-50/50 hover:bg-emerald-50 text-emerald-700 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Bag (#{editableWeights.length + 1})</span>
                </button>
              </div>
            ) : bagWeights.length === 0 ? (
              <div className="text-center py-8 sm:py-10 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
                <Info className="h-7 w-7 sm:h-8 sm:w-8 text-amber-500/80 mx-auto mb-2" />
                <p className="text-xs font-bold text-slate-600">Pending Weight Recording</p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  The sub-user has not added weight details against this lot yet.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-2.5">
                {bagWeights.map((w, idx) => (
                  <div 
                    key={`bag-view-${idx}`} 
                    className="flex items-center justify-between p-2.5 sm:p-3 bg-white border-2 border-slate-200/90 hover:border-emerald-400 rounded-2xl transition-all shadow-2xs hover:shadow-xs"
                  >
                    <span className="px-2 py-0.5 bg-slate-100 text-slate-600 font-mono font-bold text-xs rounded-md border border-slate-200/70 shrink-0">
                      #{idx + 1}
                    </span>
                    <span className="font-extrabold font-mono text-slate-900 text-sm sm:text-base">
                      <span className="text-emerald-700 font-black text-sm sm:text-base">{w}</span>
                      <span className="text-[10px] sm:text-[11px] text-slate-400 font-bold ml-1">kg</span>
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Weighing Scale Proof Photo */}
            {effectiveWeightImage && (
              <div className="bg-emerald-50/70 border border-emerald-200/90 p-3 rounded-2xl flex items-center justify-between gap-3 text-xs shadow-2xs">
                <div className="flex items-center gap-3 min-w-0">
                  <div 
                    onClick={() => setIsImagePreviewOpen(true)}
                    className="w-12 h-12 rounded-xl overflow-hidden border border-emerald-300 shrink-0 cursor-pointer hover:opacity-90 relative group shadow-2xs"
                    title="Click to view full weighing scale photo"
                  >
                    <img src={effectiveWeightImage} alt="Weighing Scale Proof" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/25 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Eye className="w-4 h-4 text-white" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-emerald-950 text-xs sm:text-sm flex items-center gap-1.5">
                      <Camera className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>Weighing Scale Proof Photo</span>
                    </p>
                    <p className="text-[10px] text-emerald-700/90 mt-0.5">
                      Captured via mobile camera & stored in database
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsImagePreviewOpen(true)}
                  className="px-3 py-1.5 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs shrink-0"
                >
                  View Photo
                </button>
              </div>
            )}

            {/* Formulas & Calculations Summary Card - Compact 2-column layout */}
            {(bagWeights.length > 0 || isEditingWeights) && (
              <div className="bg-slate-50 border border-slate-200 p-3 sm:p-3.5 rounded-2xl space-y-2 text-xs w-full shadow-2xs shrink-0">
                <div className="flex justify-between items-center font-semibold border-b border-slate-200/60 pb-1.5 text-slate-500">
                  <span className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">
                    {isEditingWeights ? 'Updated Calculations Preview' : 'Calculations Summary'}
                  </span>
                  <span className="font-mono text-[10px] bg-slate-200/70 px-1.5 py-0.5 rounded text-slate-600">TARE: {taram.toFixed(3)} KG/BAG</span>
                </div>
                
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-medium text-slate-600 text-[11px] sm:text-xs">
                  <div className="flex justify-between">
                    <span>Total Bags Count:</span>
                    <span className="font-bold text-slate-800 font-mono">{displayedTotalBags} Bags</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Gross Weight:</span>
                    <span className="font-bold text-slate-800 font-mono">{displayedGrossWeight.toFixed(3)} kg</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Tare Deduction:</span>
                    <span className="font-bold text-slate-800 font-mono">-{displayedTareWeight.toFixed(3)} kg</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Net Weight:</span>
                    <span className="font-bold text-emerald-800 font-mono font-bold">{displayedNetWeight.toFixed(3)} kg</span>
                  </div>
                </div>
                
                <div className="border-t border-slate-200/60 pt-2 flex justify-between items-center text-xs sm:text-sm font-bold text-slate-800">
                  <span className="text-[11px] text-slate-500">Calculated Net Amount:</span>
                  <span className="text-sm sm:text-base font-extrabold font-mono text-emerald-700">
                    {formatINR(displayedGrossAmount)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Action Footer - Pinned */}
          <div className="p-3.5 sm:p-5 bg-white border-t border-slate-100 shrink-0 shadow-xs flex gap-2">
            {isEditingWeights ? (
              <>
                <button
                  type="button"
                  onClick={handleCancelEditWeights}
                  disabled={isSavingWeights}
                  className="flex-1 py-2.5 sm:py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm rounded-xl transition-all cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditedWeights}
                  disabled={isSavingWeights}
                  className="flex-1 py-2.5 sm:py-3 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isSavingWeights ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      <span>Save Weights</span>
                    </>
                  )}
                </button>
              </>
            ) : editingRateTarget !== null ? (
              <>
                <button
                  type="button"
                  onClick={handleCancelEditRate}
                  disabled={isSavingRate}
                  className="flex-1 py-2.5 sm:py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm rounded-xl transition-all cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditedRate}
                  disabled={isSavingRate || !isRateInputValid}
                  className={`flex-1 py-2.5 sm:py-3 text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 ${
                    editingRateTarget === 'owner'
                      ? 'bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800'
                      : 'bg-sky-600 hover:bg-sky-700 active:bg-sky-800'
                  }`}
                >
                  {isSavingRate ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      <span>Save {editingRateTarget === 'owner' ? 'Owner Rate' : 'Sub-User Rate'}</span>
                    </>
                  )}
                </button>
              </>
            ) : (
              <>
                {allowPrint && (
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="flex-1 py-2.5 sm:py-3 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Print Slip</span>
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="flex-1 py-2.5 sm:py-3 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white font-semibold text-xs sm:text-sm rounded-xl transition-all shadow-md active:scale-95 cursor-pointer"
                >
                  Close Details
                </button>
              </>
            )}
          </div>

        </div>
      </div>

      {/* Delete Recorded Weights Confirmation Modal */}
      {isDeleteConfirmOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-xs animate-fade-in no-print"
          onClick={() => !isDeletingWeights && setIsDeleteConfirmOpen(false)}
        >
          <div
            className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200/80 w-full max-w-md flex flex-col overflow-hidden animate-scale-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-rose-100 flex items-center justify-between bg-gradient-to-r from-rose-500/10 via-rose-500/5 to-transparent">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-md shadow-rose-600/20">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-800">Delete Recorded Weights</h2>
                  <p className="text-xs text-slate-500">Reset lot back to Pending status</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeletingWeights}
                onClick={() => setIsDeleteConfirmOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-all cursor-pointer disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <p className="text-xs sm:text-sm text-slate-600">
                Are you sure you want to delete all recorded bag weights for <strong className="text-slate-900">LOT #{transaction.lot}</strong>? All weights, net weight calculations, scale photo, and logged totals will be cleared and this entry will return to <strong className="text-amber-700">Pending</strong> status.
              </p>

              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Transaction ID:</span>
                  <span className="font-mono font-bold text-slate-800">{transaction.transactionId}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Recorded Bags:</span>
                  <span className="font-mono font-bold text-slate-800">{totalBags} Bags</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Total Gross / Net:</span>
                  <span className="font-mono font-bold text-emerald-700">
                    {grossWeight.toFixed(3)} kg / {netWeight.toFixed(3)} kg
                  </span>
                </div>
              </div>
            </div>

            <div className="px-5 py-4 sm:px-6 border-t border-slate-100 flex items-center justify-end gap-2.5 bg-slate-50/50">
              <button
                type="button"
                onClick={() => setIsDeleteConfirmOpen(false)}
                disabled={isDeletingWeights}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-all cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteWeights}
                disabled={isDeletingWeights}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-md shadow-rose-600/20 hover:shadow-lg transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isDeletingWeights ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    <span>Delete Weights</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scale Proof Photo Lightbox */}
      {isImagePreviewOpen && effectiveWeightImage && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="relative max-w-lg w-full bg-slate-900 rounded-3xl overflow-hidden shadow-2xl border border-slate-800 flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Camera className="h-4 w-4 text-emerald-400" />
                <span>Weighing Scale Proof Photo • Lot #{transaction.lot}</span>
              </span>
              <button
                type="button"
                onClick={() => setIsImagePreviewOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-all cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-2 flex-1 overflow-auto flex items-center justify-center bg-black/40">
              <img src={effectiveWeightImage} alt="Scale Proof" className="max-h-[70vh] w-auto object-contain rounded-xl" />
            </div>
            <div className="p-3 bg-slate-900 border-t border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setIsImagePreviewOpen(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-all"
              >
                Close Photo
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
