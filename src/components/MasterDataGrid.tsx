import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  Search, 
  Filter, 
  Calendar as CalendarIcon, 
  IndianRupee, 
  Layers, 
  Hash, 
  Loader2,
  User,
  Users,
  Scale,
  Printer,
  Pencil,
  Trash2,
  Plus,
  Snowflake,
  Eye,
  X,
  Receipt,
  Lock
} from 'lucide-react';
import { 
  type Transaction, 
  getCurrentTenant, 
  isWeightPending,
  getLockedPattiLotMap,
  PATTIS_UPDATED_EVENT,
  updateWeight as defaultUpdateWeight,
  deleteTransaction as defaultDeleteTx,
  deleteTransactionWeights as defaultDeleteWeights,
  editTransaction as defaultEditTx,
  addTransaction as defaultAddTx
} from '../services/sheetService';
import { ViewWeightDetailsModal } from './ViewWeightDetailsModal';
import { EditTransactionModal } from './EditTransactionModal';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { AddTransactionModal } from './AddTransactionModal';
import { SelectedLotsPrintSheet } from './SelectedLotsPrintSheet';
import { getTransactionWeightSummary } from '../utils/weightUtils';

const getTodayISTString = (): string => {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
    return formatter.format(new Date());
  } catch (e) {
    const d = new Date();
    const utc = d.getTime() + (d.getTimezoneOffset() * 60000);
    const nd = new Date(utc + (3600000 * 5.5));
    const y = nd.getFullYear();
    const m = String(nd.getMonth() + 1).padStart(2, '0');
    const day = String(nd.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
};

const getISTDate = (): Date => {
  const [y, m, d] = getTodayISTString().split('-').map(Number);
  return new Date(y, m - 1, d);
};

interface MasterDataGridProps {
  transactions: Transaction[];
  onRefresh: () => void;
  isLoading: boolean;
  onUpdateWeight?: (
    transactionId: string,
    weight?: string,
    rate?: number,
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
  onUpdateOwnerRate?: (transactionId: string, newRate: number, newTotalValue?: number) => Promise<{ success: boolean; message: string; data?: Transaction }>;
  onDeleteTransaction?: (txId: string) => Promise<{ success: boolean; message: string }>;
  onEditTransaction?: (originalTxId: string, updatedData: Partial<Transaction>) => Promise<{ success: boolean; message: string }>;
  onAddTransaction?: (tx: Omit<Transaction, 'totalValue'>) => Promise<{ success: boolean; message: string; data?: Transaction }>;
  onCreatePattiFromSelected?: (txIds: string[]) => void;
}

export const MasterDataGrid: React.FC<MasterDataGridProps> = ({ 
  transactions, 
  onRefresh,
  isLoading,
  onUpdateWeight,
  onUpdateOwnerRate,
  onDeleteWeights,
  onDeleteTransaction,
  onEditTransaction,
  onAddTransaction,
  onCreatePattiFromSelected
}) => {
  // Add Transaction Modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Filters state
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMark, setSelectedMark] = useState('');
  const [selectedSubUser, setSelectedSubUser] = useState<string>('all');
  const [mobileView, setMobileView] = useState<'cards' | 'table'>('cards');
  
  // Date Range state
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [isPickingEndDate, setIsPickingEndDate] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => getISTDate());

  const closeCalendarSafely = () => {
    if (isPickingEndDate && startDate && !endDate) {
      setEndDate(startDate);
    }
    setIsPickingEndDate(false);
    setIsCalendarOpen(false);
  };
  
  // Reusable weight details view state
  const [viewingTx, setViewingTx] = useState<Transaction | null>(null);
  const activeViewingTx = useMemo(() => {
    if (!viewingTx) return null;
    return transactions.find((t) => t.transactionId === viewingTx.transactionId) || viewingTx;
  }, [viewingTx, transactions]);
  const [autoPrintSlip, setAutoPrintSlip] = useState(false);
  const [isPrintingLedger, setIsPrintingLedger] = useState(false);
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(() => new Set());
  const [isPrintingSelectedWeights, setIsPrintingSelectedWeights] = useState(false);
  const [isSelectedPreviewOpen, setIsSelectedPreviewOpen] = useState(false);
  const selectAllCheckboxRef = useRef<HTMLInputElement>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);
  const currentTenant = getCurrentTenant();

  const handlePrintLedger = () => {
    setIsPrintingSelectedWeights(false);
    setIsPrintingLedger(true);
    setTimeout(() => {
      window.print();
      setIsPrintingLedger(false);
    }, 150);
  };

  const handleDeleteConfirm = async (txId: string) => {
    if (onDeleteTransaction) {
      const res = await onDeleteTransaction(txId);
      if (res.success) onRefresh();
      return res;
    }
    const res = await defaultDeleteTx(txId);
    if (res.success) onRefresh();
    return res;
  };

  const handleEditSave = async (originalTxId: string, updatedData: Partial<Transaction>) => {
    if (onEditTransaction) {
      const res = await onEditTransaction(originalTxId, updatedData);
      if (res.success) onRefresh();
      return res;
    }
    const res = await defaultEditTx(originalTxId, updatedData);
    if (res.success) onRefresh();
    return res;
  };

  // Strictly the marks configured for this Client Entry Link portal
  const availableMarks = useMemo(() => {
    const configured = currentTenant?.marks || [];
    if (configured.length > 0) {
      return Array.from(new Set(configured.map(m => (m || '').trim().toUpperCase()).filter(Boolean))).sort();
    }
    const set = new Set<string>();
    transactions.forEach(tx => {
      if (tx.mark && tx.mark.trim()) set.add(tx.mark.trim().toUpperCase());
    });
    return Array.from(set).sort();
  }, [transactions, currentTenant]);

  // Dynamic available agents from transactions and tenant configuration
  const availableAgents = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach(tx => {
      if (tx.agent && tx.agent.trim()) set.add(tx.agent.trim());
    });
    (currentTenant?.agents || []).forEach(a => {
      if (a && a.trim()) set.add(a.trim());
    });
    return Array.from(set).sort();
  }, [transactions, currentTenant]);

  // Dynamic available cold storages from transactions and tenant configuration
  const availableColdStorages = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach(tx => {
      if (tx.coldStorageName && tx.coldStorageName.trim()) set.add(tx.coldStorageName.trim());
    });
    (currentTenant?.coldStorages || []).forEach(cs => {
      if (cs && cs.trim()) set.add(cs.trim());
    });
    return Array.from(set).sort();
  }, [transactions, currentTenant]);

  // Check if sub-user has not completed logging weights / is pending
  const isSubUserPending = (tx: Transaction) => {
    return !tx.subUserName || !tx.subUserName.trim() || tx.subUserName.toLowerCase() === 'pending' || !tx.weight || !tx.weight.trim();
  };

  // Base filtered transactions (Search + Mark + Date Range, before Sub-User chip filter)
  const baseFilteredTransactions = useMemo(() => {
    return transactions.filter(tx => {
      const matchesSearch =
        tx.agent.toLowerCase().includes(searchTerm.toLowerCase()) ||
        tx.transactionId.toLowerCase().includes(searchTerm.toLowerCase()) ||
        tx.lot.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (tx.subUserName && tx.subUserName.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (tx.storageType && tx.storageType.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (tx.coldStorageName && tx.coldStorageName.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesMark = selectedMark === '' || tx.mark === selectedMark;
      const matchesDate =
        (!startDate || tx.date >= startDate) &&
        (!endDate || tx.date <= endDate);

      return matchesSearch && matchesMark && matchesDate;
    });
  }, [transactions, searchTerm, selectedMark, startDate, endDate]);

  // Dynamic Sub-Users list and lot count statistics scoped to active Date/Mark/Search filters
  const subUserStats = useMemo(() => {
    const map = new Map<string, number>();
    let pendingCount = 0;

    baseFilteredTransactions.forEach(tx => {
      const name = tx.subUserName?.trim();
      if (name && name.toLowerCase() !== 'pending') {
        map.set(name, (map.get(name) || 0) + 1);
      } else {
        pendingCount++;
      }
    });

    const list = Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    return { list, pendingCount };
  }, [baseFilteredTransactions]);

  // Currency Formatter for INR
  const formatINR = (value: number | undefined | null) => {
    const num = (value === undefined || value === null || isNaN(value)) ? 0 : value;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2
    }).format(num);
  };

  // Filtered Transactions (including active Sub-User chip)
  const filteredTransactions = baseFilteredTransactions.filter(tx => {
    const matchesSubUser =
      selectedSubUser === 'all'
        ? true
        : selectedSubUser === '__pending__'
          ? (!tx.subUserName || !tx.subUserName.trim() || tx.subUserName.toLowerCase() === 'pending')
          : (tx.subUserName && tx.subUserName.toLowerCase() === selectedSubUser.toLowerCase());

    return matchesSubUser;
  });

  const [pattiSyncTick, setPattiSyncTick] = useState(0);
  useEffect(() => {
    const handlePattiSync = () => setPattiSyncTick((v) => v + 1);
    window.addEventListener(PATTIS_UPDATED_EVENT, handlePattiSync);
    return () => window.removeEventListener(PATTIS_UPDATED_EVENT, handlePattiSync);
  }, []);

  const taram = currentTenant?.taram ?? 1.100;
  const bagCost = currentTenant?.bagCost ?? 25;
  const lockedPattiLots = useMemo(() => {
    void pattiSyncTick;
    return getLockedPattiLotMap();
  }, [transactions, pattiSyncTick]);

  // Helper to get net weight in kg for a transaction (matches ViewWeightDetailsModal calculation)
  const getTxNetWeightKg = (tx: Transaction): number | null => {
    const summary = getTransactionWeightSummary(tx, taram, bagCost);
    return summary.isWeighed ? summary.netWeight : null;
  };

  // Multi-lot selection derived state & handlers
  const allFilteredSelected =
    filteredTransactions.length > 0 &&
    filteredTransactions.every((tx) => selectedTxIds.has(tx.transactionId));
  const someFilteredSelected = filteredTransactions.some((tx) =>
    selectedTxIds.has(tx.transactionId)
  );

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someFilteredSelected && !allFilteredSelected;
    }
  }, [someFilteredSelected, allFilteredSelected]);

  const selectedTransactions = useMemo(() => {
    if (selectedTxIds.size === 0) return [];
    const seen = new Set<string>();
    const ordered: Transaction[] = [];
    filteredTransactions.forEach((tx) => {
      if (selectedTxIds.has(tx.transactionId) && !seen.has(tx.transactionId)) {
        ordered.push(tx);
        seen.add(tx.transactionId);
      }
    });
    transactions.forEach((tx) => {
      if (selectedTxIds.has(tx.transactionId) && !seen.has(tx.transactionId)) {
        ordered.push(tx);
        seen.add(tx.transactionId);
      }
    });
    return ordered;
  }, [selectedTxIds, filteredTransactions, transactions]);

  const selectedTotals = useMemo(() => {
    let totalBags = 0;
    let totalNetWeight = 0;
    let weighedCount = 0;
    selectedTransactions.forEach((tx) => {
      const s = getTransactionWeightSummary(tx, taram, bagCost);
      totalBags += s.totalBags;
      if (s.isWeighed) {
        weighedCount += 1;
        totalNetWeight += s.netWeight;
      }
    });
    return { totalBags, totalNetWeight, weighedCount };
  }, [selectedTransactions, taram, bagCost]);

  const toggleSelectTx = (transactionId: string) => {
    setSelectedTxIds((prev) => {
      const next = new Set(prev);
      if (next.has(transactionId)) {
        next.delete(transactionId);
      } else {
        next.add(transactionId);
      }
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setSelectedTxIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredTransactions.forEach((tx) => next.delete(tx.transactionId));
      } else {
        filteredTransactions.forEach((tx) => next.add(tx.transactionId));
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedTxIds(new Set());
    setIsSelectedPreviewOpen(false);
  };

  const handlePrintSelectedWeights = () => {
    if (selectedTransactions.length === 0) return;
    setIsPrintingLedger(false);
    setIsPrintingSelectedWeights(true);
    setTimeout(() => {
      const cleanup = () => {
        setIsPrintingSelectedWeights(false);
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      window.print();
      setTimeout(cleanup, 3000);
    }, 150);
  };

  // Calculate Metrics (Total Value only consolidates verified/completed sub-user transactions)
  const totalTransactions = filteredTransactions.length;
  const totalLots = filteredTransactions.length;
  const totalBags = filteredTransactions.reduce((sum, tx) => sum + tx.bags, 0);
  const consolidatedValue = filteredTransactions
    .filter(tx => !isSubUserPending(tx))
    .reduce((sum, tx) => sum + (tx.totalValue || 0), 0);
  const weighedCount = filteredTransactions.filter(tx => getTxNetWeightKg(tx) !== null).length;
  const pendingWeightCount = totalLots - weighedCount;
  const totalWeightKg = filteredTransactions.reduce((sum, tx) => sum + (getTxNetWeightKg(tx) ?? 0), 0);



  return (
    <div className="space-y-4 sm:space-y-6">
      
      {/* Dashboard Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-white p-3.5 sm:p-4 rounded-2xl shadow-soft border border-slate-100">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg sm:text-xl font-bold text-slate-800">Master Ledger</h2>
            {currentTenant?.companyName && (
              <span className="text-base sm:text-lg font-black text-emerald-800 bg-emerald-50 border border-emerald-200/90 px-3 py-0.5 rounded-xl shadow-2xs">
                {currentTenant.companyName}
              </span>
            )}
          </div>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">Real-time agricultural entries overview</p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap sm:flex-nowrap">
          {/* Mobile Card / Table Segmented Toggle */}
          <div className="flex lg:hidden bg-slate-100 p-0.5 rounded-xl border border-slate-200/50 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setMobileView('cards')}
              className={`px-2.5 py-1 rounded-lg transition-all ${
                mobileView === 'cards'
                  ? 'bg-white text-slate-800 shadow-xs font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Cards
            </button>
            <button
              type="button"
              onClick={() => setMobileView('table')}
              className={`px-2.5 py-1 rounded-lg transition-all ${
                mobileView === 'table'
                  ? 'bg-white text-slate-800 shadow-xs font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Table
            </button>
          </div>

          {/* Add New Transaction Button */}
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl font-semibold shadow-md shadow-emerald-600/20 active:scale-[0.98] transition-all text-xs sm:text-sm cursor-pointer shrink-0"
            title="Add New Transaction"
          >
            <Plus className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            <span>Add New Transaction</span>
          </button>

          <button
            onClick={onRefresh}
            disabled={isLoading}
            className="p-2 sm:p-2.5 text-slate-600 hover:text-emerald-700 bg-slate-50 hover:bg-emerald-50 rounded-xl transition-all border border-slate-200/50 cursor-pointer"
            title="Refresh Ledger"
          >
            {isLoading ? (
              <Loader2 className="h-4.5 w-4.5 sm:h-5 sm:w-5 animate-spin text-emerald-600" />
            ) : (
              <svg className="h-4.5 w-4.5 sm:h-5 sm:w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 8H18.5" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Stats Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {/* Total Transactions Card */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-soft border border-slate-100 flex items-center gap-3.5 sm:gap-4">
          <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
            <Layers className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div>
            <p className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Transactions</p>
            <p className="text-xl sm:text-2xl font-bold font-mono text-slate-800 mt-0.5 sm:mt-1">{totalTransactions}</p>
          </div>
        </div>

        {/* Total Bags Handled Card */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-soft border border-slate-100 flex items-center gap-3.5 sm:gap-4">
          <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
            <Hash className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div>
            <p className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Bags Handled</p>
            <p className="text-xl sm:text-2xl font-bold font-mono text-slate-800 mt-0.5 sm:mt-1">{totalBags.toLocaleString()}</p>
          </div>
        </div>

        {/* Consolidated Value Card */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-soft border border-slate-100 flex items-center gap-3.5 sm:gap-4">
          <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600 shrink-0">
            <IndianRupee className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div>
            <p className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider">Consolidated Value</p>
            <p className="text-xl sm:text-2xl font-bold font-mono text-emerald-700 mt-0.5 sm:mt-1">{formatINR(consolidatedValue)}</p>
          </div>
        </div>
      </div>

      {/* Filter Panel (scrollable on mobile/tablet so lot cards aren't covered; sticky on desktop) */}
      <div className="relative lg:sticky lg:top-16 z-20 bg-white p-3 sm:p-4 rounded-2xl shadow-soft border border-slate-100/80 backdrop-blur-md space-y-3">
        {/* Row 1: Search, Mark Filter, and Print Ledger Action */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
          {/* Search Input */}
          <div className="relative flex-grow">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by Agent Name, Lot, Sub-User, or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 sm:py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 text-sm font-medium"
            />
          </div>
          
          {/* Mark Select Dropdown */}
          <div className="relative w-full sm:w-48">
            <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <select
              value={selectedMark}
              onChange={(e) => setSelectedMark(e.target.value)}
              className="w-full pl-10 pr-8 py-2 sm:py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-500 text-sm font-medium appearance-none cursor-pointer"
            >
              <option value="">All Marks</option>
              {availableMarks.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-500">
              <svg className="fill-current h-4 w-4" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
            </div>
          </div>

          {/* Add New Transaction Button */}
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs sm:text-sm font-bold transition-all shadow-2xs active:scale-[0.98] cursor-pointer shrink-0"
            title="Add New Transaction"
          >
            <Plus className="h-4 w-4" />
            <span>Add Transaction</span>
          </button>

          {/* Print Master Ledger Button */}
          <button
            type="button"
            onClick={handlePrintLedger}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/90 rounded-xl text-xs sm:text-sm font-bold transition-all shadow-2xs cursor-pointer shrink-0"
            title="Print Filtered Master Ledger Report"
          >
            <Printer className="h-4 w-4 text-indigo-600" />
            <span>Print Ledger</span>
          </button>

          {/* Clear Filters Button */}
          {(searchTerm || selectedMark || selectedSubUser !== 'all' || startDate || endDate) && (
            <button
              onClick={() => {
                setSearchTerm('');
                setSelectedMark('');
                setSelectedSubUser('all');
                setStartDate('');
                setEndDate('');
              }}
              className="px-3 py-2 text-xs sm:text-sm font-semibold text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer whitespace-nowrap self-center shrink-0"
            >
              Clear Filters
            </button>
          )}
        </div>

        {/* Row 2: Date Range Filter (Visible Clearly and Fully on Its Own Line) */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 pt-2.5 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider shrink-0">
            <CalendarIcon className="h-4 w-4 text-indigo-600" />
            <span>Date Range:</span>
          </div>

          {/* Date Range Picker Dropdown */}
          <div className="relative w-full sm:w-auto min-w-[280px] sm:min-w-[340px] md:min-w-[380px]">
            <button
              type="button"
              onClick={() => {
                if (isCalendarOpen) {
                  closeCalendarSafely();
                } else {
                  setIsCalendarOpen(true);
                }
              }}
              className="w-full flex items-center justify-between pl-10 pr-3.5 py-2 sm:py-2.5 bg-slate-50 hover:bg-slate-100/70 border border-slate-200 rounded-xl focus:bg-white focus:border-indigo-500 text-xs sm:text-sm font-medium cursor-pointer text-left text-slate-800 select-none relative transition-colors shadow-2xs"
            >
              <CalendarIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-indigo-600" />
              <span className="font-semibold text-slate-800 pr-3 font-mono">
                {startDate && endDate
                  ? (startDate === endDate ? startDate : `${startDate}  ➔  ${endDate}`)
                  : startDate
                    ? `From ${startDate}`
                    : endDate
                      ? `Until ${endDate}`
                      : 'Select Date Range'}
              </span>
              <span className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-md font-bold uppercase shrink-0 border border-indigo-200/80">
                {startDate && endDate ? (startDate === endDate ? 'Day' : 'Active') : isPickingEndDate ? 'Pick End' : 'Range'}
              </span>
            </button>

            {isCalendarOpen && (
              <>
                {/* Click outside tap overlay */}
                <div className="fixed inset-0 z-10 cursor-default" onClick={closeCalendarSafely} />
                
                <div className="absolute left-0 right-0 sm:right-auto sm:left-0 mt-2 z-30 bg-white border border-slate-200 rounded-2xl shadow-xl p-3 sm:p-4 w-full sm:w-72 space-y-3 animate-fade-in select-none">
                  {/* Calendar Month Header */}
                  <div className="flex justify-between items-center text-xs font-bold text-slate-700">
                    <button
                      type="button"
                      onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))}
                      className="p-1 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-800 transition-all font-mono"
                    >
                      &larr;
                    </button>
                    <span>
                      {calendarMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))}
                      className="p-1 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-800 transition-all font-mono"
                    >
                      &rarr;
                    </button>
                  </div>

                  {/* Day Labels */}
                  <div className="grid grid-cols-7 gap-1 text-[10px] text-center font-bold text-slate-400 uppercase tracking-wider">
                    <span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span>
                  </div>

                  {/* Day Cells Grid */}
                  <div className="grid grid-cols-7 gap-1 text-xs">
                    {(() => {
                      const getDaysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
                      const getFirstDayOfMonth = (y: number, m: number) => new Date(y, m, 1).getDay();

                      const year = calendarMonth.getFullYear();
                      const month = calendarMonth.getMonth();
                      const totalDays = getDaysInMonth(year, month);
                      const startOffset = getFirstDayOfMonth(year, month);
                      const cells = [];

                      // Empty pads for week start offset
                      for (let i = 0; i < startOffset; i++) {
                        cells.push(<div key={`pad-${i}`} className="w-8 h-8" />);
                      }

                      // Day cells
                      for (let day = 1; day <= totalDays; day++) {
                        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                        const hasTx = transactions.some(t => t.date === dateStr);
                        const isSelectedStart = startDate === dateStr;
                        const isSelectedEnd = endDate === dateStr;
                        const isWithinRange = !!(startDate && endDate && dateStr > startDate && dateStr < endDate);

                        // Select Date Action
                        const handleSelectDate = () => {
                          if (!startDate || (startDate && endDate)) {
                            setStartDate(dateStr);
                            setEndDate('');
                            setIsPickingEndDate(true);
                          } else if (dateStr < startDate) {
                            setStartDate(dateStr);
                            setEndDate('');
                            setIsPickingEndDate(true);
                          } else {
                            setEndDate(dateStr);
                            setIsPickingEndDate(false);
                            setIsCalendarOpen(false); // Close calendar on selecting end date
                          }
                        };

                        let cellStyle = 'hover:bg-slate-100 text-slate-700';
                        if (isSelectedStart || isSelectedEnd) {
                          cellStyle = 'bg-emerald-600 text-white font-bold rounded-lg shadow-sm shadow-emerald-600/10';
                        } else if (isWithinRange) {
                          cellStyle = 'bg-emerald-50 text-emerald-800 font-semibold rounded-none';
                        } else if (hasTx) {
                          // Highlight dates with transactions in distinct light-indigo background with border
                          cellStyle = 'bg-indigo-50/80 text-indigo-900 border border-indigo-100/50 hover:bg-indigo-100 rounded-lg';
                        }

                        cells.push(
                          <button
                            key={dateStr}
                            type="button"
                            onClick={handleSelectDate}
                            className={`w-8 h-8 flex flex-col items-center justify-center relative transition-all duration-150 rounded-lg font-mono text-[11px] ${cellStyle}`}
                            title={hasTx ? 'Contains transactions' : undefined}
                          >
                            <span>{day}</span>
                            {/* Transaction small dot indicator */}
                            {hasTx && !isSelectedStart && !isSelectedEnd && !isWithinRange && (
                              <span className="w-1 h-1 bg-indigo-500 rounded-full absolute bottom-1" />
                            )}
                          </button>
                        );
                      }
                      return cells;
                    })()}
                  </div>

                  {/* Preset quick buttons inside dropdown */}
                  {isPickingEndDate && startDate && !endDate && (
                    <p className="text-[10px] text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-lg px-2 py-1 font-medium">
                      Click an end date for a range, or click <strong>{startDate}</strong> / outside for that single day.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setStartDate('');
                        setEndDate('');
                        setIsPickingEndDate(false);
                        setIsCalendarOpen(false);
                      }}
                      className="px-2 py-1 bg-slate-100 text-slate-600 rounded hover:bg-slate-200 transition-all cursor-pointer"
                    >
                      Clear Filter
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const dateStr = getTodayISTString();
                        setStartDate(dateStr);
                        setEndDate(dateStr);
                        setIsPickingEndDate(false);
                        setIsCalendarOpen(false);
                      }}
                      className="px-2 py-1 bg-emerald-50 text-emerald-800 rounded hover:bg-emerald-100 transition-all cursor-pointer"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const now = getISTDate();
                        const y = now.getFullYear();
                        const m = now.getMonth();
                        const firstDay = `${y}-${String(m + 1).padStart(2, '0')}-01`;
                        const lastDayNum = new Date(y, m + 1, 0).getDate();
                        const lastDay = `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDayNum).padStart(2, '0')}`;
                        setStartDate(firstDay);
                        setEndDate(lastDay);
                        setIsPickingEndDate(false);
                        setIsCalendarOpen(false);
                      }}
                      className="px-2 py-1 bg-indigo-50 text-indigo-800 rounded hover:bg-indigo-100 transition-all cursor-pointer"
                    >
                      This Month
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Quick Date Range Preset Buttons directly on the line */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                const dateStr = getTodayISTString();
                setStartDate(dateStr);
                setEndDate(dateStr);
                setIsPickingEndDate(false);
                setIsCalendarOpen(false);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                startDate === getTodayISTString() && endDate === getTodayISTString()
                  ? 'bg-emerald-600 text-white font-bold shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                const now = getISTDate();
                const y = now.getFullYear();
                const m = now.getMonth();
                const firstDay = `${y}-${String(m + 1).padStart(2, '0')}-01`;
                const lastDayNum = new Date(y, m + 1, 0).getDate();
                const lastDay = `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDayNum).padStart(2, '0')}`;
                setStartDate(firstDay);
                setEndDate(lastDay);
                setIsPickingEndDate(false);
                setIsCalendarOpen(false);
              }}
              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs font-semibold transition-all cursor-pointer"
            >
              This Month
            </button>
            {(startDate || endDate) && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setStartDate('');
                    setEndDate('');
                    setIsPickingEndDate(false);
                  }}
                  className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1"
                  title="Reset Date Range"
                >
                  <span>Clear Date</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintLedger}
                  className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1"
                  title="Print Selected Date Range Ledger"
                >
                  <Printer className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Print</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Date Range Selection Summary (Shown when a date range is selected) */}
        {(startDate || endDate) && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-2.5 border-t border-slate-100">
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="h-7 w-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Hash className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block leading-tight">Total Bags</span>
                <span className="text-xs sm:text-sm font-bold font-mono text-slate-800 block truncate">
                  {totalBags.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-emerald-50/60 border border-emerald-200/70">
              <div className="h-7 w-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <IndianRupee className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block leading-tight">Total Value</span>
                <span className="text-xs sm:text-sm font-bold font-mono text-emerald-700 block truncate">
                  {formatINR(consolidatedValue)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-indigo-50/50 border border-indigo-200/70">
              <div className="h-7 w-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <Layers className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block leading-tight">Total Lots</span>
                <span className="text-xs sm:text-sm font-bold font-mono text-slate-800 block truncate">
                  {totalLots.toLocaleString()} {totalLots === 1 ? 'Lot' : 'Lots'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-sky-50/50 border border-sky-200/70">
              <div className="h-7 w-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <Scale className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block leading-tight">Total Weight Status</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs sm:text-sm font-bold font-mono text-emerald-800 truncate">
                    {totalWeightKg > 0
                      ? `${totalWeightKg.toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} kg`
                      : 'Pending'}
                  </span>
                  {totalLots > 0 && (
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded font-mono ${
                      pendingWeightCount > 0
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}>
                      {pendingWeightCount > 0
                        ? `${weighedCount}/${totalLots} weighed • ${pendingWeightCount} pending`
                        : `${weighedCount}/${totalLots} weighed`}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Sub-User Fast Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pt-2 pb-0.5 no-scrollbar border-t border-slate-100">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1.5 pl-0.5">
            <Users className="h-3.5 w-3.5 text-indigo-600" />
            Sub-User:
          </span>
          <button
            type="button"
            onClick={() => setSelectedSubUser('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1.5 ${
              selectedSubUser === 'all'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80 shadow-2xs'
            }`}
          >
            <span>All Sub-Users</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
              selectedSubUser === 'all' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
            }`}>
              {baseFilteredTransactions.length}
            </span>
          </button>

          {subUserStats.list.map(u => (
            <button
              key={u.name}
              type="button"
              onClick={() => setSelectedSubUser(u.name)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1.5 ${
                selectedSubUser.toLowerCase() === u.name.toLowerCase()
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-indigo-50/60 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/80 shadow-2xs'
              }`}
            >
              <User className="h-3.5 w-3.5" />
              <span>{u.name}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                selectedSubUser.toLowerCase() === u.name.toLowerCase() ? 'bg-indigo-800 text-white' : 'bg-indigo-200 text-indigo-900'
              }`}>
                {u.count} {u.count === 1 ? 'lot' : 'lots'}
              </span>
            </button>
          ))}

          {(subUserStats.pendingCount > 0 || selectedSubUser === '__pending__') && (
            <button
              type="button"
              onClick={() => setSelectedSubUser('__pending__')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1.5 ${
                selectedSubUser === '__pending__'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200/80 shadow-2xs'
              }`}
            >
              <span>Pending Assignment</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                selectedSubUser === '__pending__' ? 'bg-amber-800 text-white' : 'bg-amber-200 text-amber-900'
              }`}>
                {subUserStats.pendingCount}
              </span>
            </button>
          )}
        </div>

        {/* Multi-Lot Selection Action Bar */}
        {selectedTransactions.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2.5 border-t border-indigo-100 bg-indigo-50/70 -mx-1 px-3 py-2.5 rounded-xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold shadow-2xs">
                <span>{selectedTransactions.length} {selectedTransactions.length === 1 ? 'Lot' : 'Lots'} Selected</span>
              </span>
              {selectedTransactions.length <= 5 && (
                <span className="text-xs font-mono font-semibold text-indigo-900">
                  ({selectedTransactions.map((t) => `Lot #${t.lot}`).join(', ')})
                </span>
              )}
              <span className="text-xs font-mono font-bold text-slate-700 bg-white/90 px-2 py-0.5 rounded border border-indigo-200/80">
                {selectedTotals.totalBags} Bags
              </span>
              <span className="text-xs font-mono font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                Net: {selectedTotals.totalNetWeight.toFixed(3)} kg
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setIsSelectedPreviewOpen(true)}
                className="px-3 py-1.5 bg-white hover:bg-indigo-100/70 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                title="Preview Selected Lots Weight Sheet"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={handlePrintSelectedWeights}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                title="Print Selected Lots Weights in Single Paper"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Weights ({selectedTransactions.length})</span>
              </button>
              {onCreatePattiFromSelected && (() => {
                const unlockedIds = selectedTransactions
                  .filter((t) => !lockedPattiLots.has(t.transactionId))
                  .map((t) => t.transactionId);
                return (
                  <button
                    type="button"
                    disabled={unlockedIds.length === 0}
                    onClick={() => onCreatePattiFromSelected(unlockedIds)}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                    title={
                      unlockedIds.length === 0
                        ? 'All selected lots are already locked in saved Pattis'
                        : 'Send unlocked selected lots to Patti Tab'
                    }
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    <span>Create Patti ({unlockedIds.length})</span>
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={clearSelection}
                className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 rounded-xl text-xs font-semibold transition-all flex items-center gap-1 cursor-pointer"
                title="Clear Selection"
              >
                <X className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Grid Display (Mobile Cards / Desktop Table) */}
      {filteredTransactions.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-slate-100 shadow-soft">
          <Layers className="h-12 w-12 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No Transactions Found</p>
          <p className="text-xs text-slate-500 mt-1">Try modifying your filter settings or search query.</p>
        </div>
      ) : (
        <>
          {/* Mobile Card View */}
          <div className={`${mobileView === 'cards' ? 'block' : 'hidden'} lg:hidden space-y-3 sm:space-y-4`}>
            {filteredTransactions.map((tx) => {
              const isSelected = selectedTxIds.has(tx.transactionId);
              return (
              <div 
                key={tx.transactionId} 
                className={`bg-white p-4 sm:p-5 rounded-2xl shadow-soft border space-y-3 relative overflow-hidden transition-all ${
                  isSelected ? 'border-indigo-400 ring-2 ring-indigo-500/20 bg-indigo-50/15' : 'border-slate-100'
                }`}
              >
                {/* Visual Accent for Marks */}
                <div className={`absolute top-0 left-0 w-1.5 h-full ${isSelected ? 'bg-indigo-600' : 'bg-emerald-500'}`} />
                
                <div className="flex justify-between items-start gap-2 pl-1 sm:pl-2">
                  <div className="min-w-0 flex items-start gap-2.5">
                    <label
                      className="mt-0.5 flex items-center justify-center cursor-pointer shrink-0"
                      title={`Select Lot #${tx.lot}`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectTx(tx.transactionId)}
                        className="h-4.5 w-4.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                      />
                    </label>
                    <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-bold">
                        LOT #{tx.lot}
                      </span>
                      {tx.storageType === 'AC' && (
                        <span className="text-[10px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-md flex items-center gap-1" title={tx.coldStorageName ? `Cold Storage: ${tx.coldStorageName}` : 'AC Lot'}>
                          <Snowflake className="w-3 h-3 text-sky-500" />
                          <span>AC{tx.coldStorageName ? ` (${tx.coldStorageName})` : ''}</span>
                        </span>
                      )}
                      {lockedPattiLots.has(tx.transactionId) && (
                        <span
                          className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md inline-flex items-center gap-1"
                          title={`Locked in ${lockedPattiLots.get(tx.transactionId)}`}
                        >
                          <Lock className="w-2.5 h-2.5 text-rose-600" />
                          <span>Locked • {lockedPattiLots.get(tx.transactionId)}</span>
                        </span>
                      )}
                    </div>
                    <h3 className="font-mono text-xs sm:text-sm font-bold text-slate-800 mt-1 select-all break-all">
                      {tx.transactionId}
                    </h3>
                    </div>
                  </div>
                  <span className="text-xs font-bold uppercase px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-100 shrink-0">
                    {tx.mark}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-1 pl-1 sm:pl-2">
                  <div>
                    <span className="text-slate-400 block uppercase tracking-wider font-semibold text-[10px]">Date</span>
                    {tx.previousDate && tx.previousDate !== tx.date ? (
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-slate-900 font-bold font-mono">{tx.date}</span>
                          <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200">
                            Modified
                          </span>
                        </div>
                        <span className="block text-[10px] font-mono text-slate-400">
                          Old: <span className="line-through">{tx.previousDate}</span>
                        </span>
                      </div>
                    ) : (
                      <span className="text-slate-800 font-medium font-mono">{tx.date}</span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-400 block uppercase tracking-wider font-semibold text-[10px]">Bags & Owner Rate</span>
                    <span className="text-slate-800 font-semibold font-mono">
                      {tx.bags} Bags @ {formatINR(tx.rate)}
                    </span>
                  </div>
                </div>

                {/* Sub-User Details Separately Card Section */}
                <div className="bg-gradient-to-br from-indigo-50/70 to-slate-50 border border-indigo-100/90 rounded-xl p-3 space-y-2 mt-2">
                  <div className="flex items-center justify-between text-xs font-bold text-indigo-900 border-b border-indigo-100 pb-1.5">
                    <span className="flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-indigo-600" />
                      Sub-User Operations
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded font-mono font-bold ${
                      tx.subUserName ? 'bg-indigo-600 text-white' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {tx.subUserName ? `Logged by: ${tx.subUserName}` : 'Pending Sub-User'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-[9px] text-slate-400 font-bold uppercase block">Lot</span>
                      <span className="font-mono font-bold text-slate-800">Lot {tx.lot}</span>
                    </div>
                    <div>
                      <span className="text-[9px] text-slate-400 font-bold uppercase block">Agent</span>
                      <span className="font-semibold text-slate-800 truncate block">{tx.agent}</span>
                    </div>
                    <div>
                      <span className="text-[9px] text-slate-400 font-bold uppercase block">Mark</span>
                      <span className="font-bold text-emerald-800 bg-white px-1.5 py-0.5 rounded border border-emerald-200 inline-block text-[10px]">{tx.mark}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1.5 border-t border-indigo-100/60">
                    <div>
                      <span className="text-[9px] text-slate-400 font-bold uppercase block">Sub-User Rate</span>
                      <span className="font-mono font-bold text-slate-800">
                        {tx.subUserRate !== undefined && tx.subUserRate !== null && tx.subUserRate > 0 
                          ? formatINR(tx.subUserRate) 
                          : <span className="text-slate-400 italic font-sans text-xs">Pending</span>
                        }
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] text-slate-400 font-bold uppercase block">Logged Net Weight</span>
                      <span className="font-mono font-bold text-slate-800">
                        {(() => {
                          const netKg = getTxNetWeightKg(tx);
                          return netKg !== null
                            ? `${netKg.toFixed(3)} kg`
                            : <span className="text-amber-600 font-sans italic text-xs">Pending</span>;
                        })()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Total Value Footer */}
                <div className="border-t border-slate-100 pt-3 flex justify-between items-center pl-1 sm:pl-2">
                  <div className="flex items-center gap-1.5">
                    {isWeightPending(tx) ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingTx(tx)}
                          className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/90 font-bold text-xs rounded-xl transition-all shadow-2xs flex items-center gap-1 cursor-pointer"
                          title="Edit Pending Transaction"
                        >
                          <Pencil className="h-3.5 w-3.5 text-amber-700" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingTx(tx)}
                          className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/90 font-bold text-xs rounded-xl transition-all shadow-2xs flex items-center gap-1 cursor-pointer"
                          title="Delete Pending Transaction"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                          <span>Delete</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setViewingTx(tx);
                          setAutoPrintSlip(false);
                        }}
                        className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                        title="View Recorded Bag Weights & Calculations"
                      >
                        <Scale className="h-3.5 w-3.5" />
                        <span>View Details</span>
                      </button>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Total Value</span>
                    <span className="text-sm sm:text-base font-bold font-mono text-emerald-700">{isSubUserPending(tx) ? '' : formatINR(tx.totalValue)}</span>
                  </div>
                </div>
              </div>
              );
            })}
          </div>

          {/* Table View (shown always on desktop, and on mobile when Table mode selected) */}
          <div className={`${mobileView === 'table' ? 'block' : 'hidden'} lg:block bg-white rounded-2xl shadow-soft border border-slate-100 overflow-hidden`}>
            <div className="overflow-x-auto max-h-[calc(100dvh-280px)] min-h-[350px] overscroll-contain">
              <table className="w-full border-collapse text-left">
                <thead className="bg-slate-50 text-[11px] xl:text-xs font-semibold text-slate-500 uppercase tracking-wider sticky top-0 z-1 whitespace-nowrap">
                  <tr>
                    <th className="py-3.5 pl-3 pr-1.5 border-b border-slate-100 text-center w-10">
                      <input
                        ref={selectAllCheckboxRef}
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer accent-indigo-600 align-middle"
                        title={allFilteredSelected ? 'Deselect all visible lots' : 'Select all visible lots'}
                        aria-label="Select all visible lots"
                      />
                    </th>
                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-slate-100">Transaction ID</th>
                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-slate-100">Date</th>
                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-slate-100 text-right">Bags</th>
                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-slate-100 text-right">Owner Rate</th>
                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-slate-100 text-right">Total Value</th>
                    
                    {/* Dedicated Sub-User Details Separately Columns */}
                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-indigo-200 bg-indigo-50/80 text-indigo-950 font-bold">
                      <span className="flex items-center gap-1">
                        <User className="h-3.5 w-3.5 text-indigo-600" />
                        Sub-User (Logged By)
                      </span>
                    </th>
                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-indigo-200 bg-indigo-50/80 text-indigo-950 text-center font-bold">Sub-User Lot</th>
                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-indigo-200 bg-indigo-50/80 text-indigo-950 font-bold">Sub-User Agent</th>
                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-indigo-200 bg-indigo-50/80 text-indigo-950 text-center font-bold">Sub-User Mark</th>
                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-indigo-200 bg-indigo-50/80 text-indigo-950 text-right font-bold">Sub-User Rate</th>
                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-indigo-200 bg-indigo-50/80 text-indigo-950 text-center font-bold">Weight Status</th>

                    <th className="py-3.5 px-2.5 xl:px-3 border-b border-slate-100 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs xl:text-sm font-medium text-slate-700">
                  {filteredTransactions.map((tx) => {
                    const isSelected = selectedTxIds.has(tx.transactionId);
                    return (
                    <tr
                      key={tx.transactionId}
                      className={`transition-colors ${
                        isSelected ? 'bg-indigo-50/60 hover:bg-indigo-50/90' : 'hover:bg-slate-50/60'
                      }`}
                    >
                      <td className="py-3.5 pl-3 pr-1.5 text-center whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectTx(tx.transactionId)}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer accent-indigo-600 align-middle"
                          title={`Select Lot #${tx.lot}`}
                          aria-label={`Select Lot ${tx.lot}`}
                        />
                      </td>
                      <td className="py-3.5 px-2.5 xl:px-3 font-mono text-slate-800 select-all whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <span>{tx.transactionId}</span>
                          {tx.storageType === 'AC' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.2 rounded w-fit" title={tx.coldStorageName ? `Cold Storage: ${tx.coldStorageName}` : 'AC'}>
                              <Snowflake className="w-2.5 h-2.5 text-sky-500" />
                              AC{tx.coldStorageName ? ` • ${tx.coldStorageName}` : ''}
                            </span>
                          )}
                          {lockedPattiLots.has(tx.transactionId) && (
                            <span
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.2 rounded w-fit"
                              title={`Locked in ${lockedPattiLots.get(tx.transactionId)}`}
                            >
                              <Lock className="w-2.5 h-2.5 text-rose-600" />
                              Locked • {lockedPattiLots.get(tx.transactionId)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-2.5 xl:px-3 font-mono text-slate-500 whitespace-nowrap">
                        {tx.previousDate && tx.previousDate !== tx.date ? (
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-slate-900 font-bold">{tx.date}</span>
                              <span
                                className="text-[9px] font-sans font-bold uppercase px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200"
                                title={`Date modified from ${tx.previousDate} to ${tx.date}`}
                              >
                                Modified
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-400">
                              Old: <span className="line-through">{tx.previousDate}</span>
                            </span>
                          </div>
                        ) : (
                          <span>{tx.date}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-2.5 xl:px-3 text-right font-mono text-slate-900 whitespace-nowrap">{tx.bags.toLocaleString()}</td>
                      <td className="py-3.5 px-2.5 xl:px-3 text-right font-mono text-slate-600 whitespace-nowrap">{formatINR(tx.rate)}</td>
                      <td className="py-3.5 px-2.5 xl:px-3 text-right font-mono text-emerald-700 font-bold whitespace-nowrap">
                        {isSubUserPending(tx) ? '' : formatINR(tx.totalValue)}
                      </td>

                      {/* Sub-User Details Columns */}
                      <td className="py-3.5 px-2.5 xl:px-3 bg-indigo-50/20 whitespace-nowrap">
                        {tx.subUserName ? (
                          <span className="inline-flex items-center gap-1.5 font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg text-xs">
                            <User className="h-3 w-3 text-indigo-600" />
                            {tx.subUserName}
                          </span>
                        ) : (
                          <span className="text-amber-700 bg-amber-50 border border-amber-200/70 px-2 py-0.5 rounded text-[11px] font-semibold">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-2.5 xl:px-3 bg-indigo-50/20 text-center font-mono font-bold text-slate-800 whitespace-nowrap">
                        <span className="bg-slate-100 px-2 py-0.5 rounded text-xs">Lot {tx.lot}</span>
                      </td>
                      <td className="py-3.5 px-2.5 xl:px-3 bg-indigo-50/20 text-slate-900 font-semibold whitespace-nowrap">
                        {tx.agent}
                      </td>
                      <td className="py-3.5 px-2.5 xl:px-3 bg-indigo-50/20 text-center whitespace-nowrap">
                        <span className="inline-block text-[11px] font-bold uppercase px-2 py-0.5 bg-emerald-50 text-emerald-800 rounded border border-emerald-200">
                          {tx.mark}
                        </span>
                      </td>
                      <td className="py-3.5 px-2.5 xl:px-3 bg-indigo-50/20 text-right font-mono whitespace-nowrap">
                        {tx.subUserRate !== undefined && tx.subUserRate !== null && tx.subUserRate > 0 ? (
                          <span className="font-bold text-slate-800">{formatINR(tx.subUserRate)}</span>
                        ) : (
                          <span className="text-slate-400 font-sans italic text-xs">Pending</span>
                        )}
                      </td>
                      <td className="py-3.5 px-2.5 xl:px-3 bg-indigo-50/20 text-center whitespace-nowrap">
                        {(() => {
                          const netKg = getTxNetWeightKg(tx);
                          return netKg !== null ? (
                            <span className="font-mono text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded text-xs font-bold" title="Net Weight">
                              {netKg.toFixed(3)} kg
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold font-mono text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-100">
                              Pending
                            </span>
                          );
                        })()}
                      </td>

                      <td className="py-3.5 px-2.5 xl:px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {isWeightPending(tx) ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingTx(tx)}
                                className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/90 font-bold text-xs rounded-xl transition-all shadow-2xs cursor-pointer flex items-center gap-1"
                                title="Edit Pending Transaction"
                              >
                                <Pencil className="h-3.5 w-3.5 text-amber-700" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingTx(tx)}
                                className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/90 font-bold text-xs rounded-xl transition-all shadow-2xs cursor-pointer flex items-center gap-1"
                                title="Delete Pending Transaction"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                                <span>Delete</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setViewingTx(tx);
                                setAutoPrintSlip(false);
                              }}
                              className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-all shadow-xs cursor-pointer flex items-center gap-1"
                              title="View Recorded Bag Weights & Calculations"
                            >
                              <Scale className="h-3.5 w-3.5" />
                              <span>View Details</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Printable Master Ledger Report (DOM for printer via Portal to avoid blank trailing pages) */}
      {isPrintingLedger && createPortal(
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
              body > *:not(#printable-master-ledger) {
                display: none !important;
              }
              #printable-master-ledger {
                position: static !important;
                width: 100% !important;
                display: block !important;
                padding: 16px !important;
                background: white !important;
                color: black !important;
              }
              #printable-master-ledger table {
                page-break-inside: auto;
              }
              #printable-master-ledger thead {
                display: table-header-group;
              }
              #printable-master-ledger tr {
                break-inside: avoid;
                page-break-inside: avoid;
              }
              @page {
                margin: 10mm;
              }
            }
          `}</style>
          <div id="printable-master-ledger" className="hidden">
            <div style={{ borderBottom: '2px solid black', paddingBottom: '12px', marginBottom: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h1 style={{ fontSize: '22px', fontWeight: '900', margin: 0, letterSpacing: '-0.5px' }}>AgroSync</h1>
                  <p style={{ fontSize: '12px', margin: '4px 0 0', color: '#555' }}>Master Ledger Report • Branch: {currentTenant?.subUrl || 'Head Branch'}</p>
                </div>
                <div style={{ textAlign: 'right', fontSize: '12px' }}>
                  <h2 style={{ fontSize: '15px', fontWeight: 'bold', margin: 0 }}>MASTER LEDGER</h2>
                  <p style={{ margin: '4px 0 0', fontFamily: 'monospace' }}>Date: {getTodayISTString()}</p>
                  {(startDate || endDate) && (
                    <p style={{ fontSize: '11px', margin: '2px 0 0', color: '#444' }}>
                      Date Range: {startDate && endDate ? `${startDate} to ${endDate}` : startDate ? `From ${startDate}` : `Until ${endDate}`}
                    </p>
                  )}
                  {selectedSubUser !== 'all' && (
                    <p style={{ fontSize: '11px', margin: '2px 0 0', color: '#444' }}>
                      Sub-User: {selectedSubUser === '__pending__' ? 'Pending Assignment' : selectedSubUser}
                    </p>
                  )}
                  {selectedMark && (
                    <p style={{ fontSize: '11px', margin: '2px 0 0', color: '#444' }}>
                      Mark: {selectedMark}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', border: '1px solid #ccc', borderRadius: '8px', padding: '10px', marginBottom: '14px', fontSize: '12px' }}>
              <div>Total Lots: <strong>{totalLots} {totalLots === 1 ? 'Lot' : 'Lots'}</strong></div>
              <div>Total Bags: <strong style={{ fontFamily: 'monospace' }}>{totalBags.toLocaleString()} Bags</strong></div>
              <div>Total Net Weight: <strong style={{ fontFamily: 'monospace' }}>{totalWeightKg > 0 ? `${totalWeightKg.toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} kg` : 'Pending'}</strong></div>
              <div>Total Value: <strong style={{ fontFamily: 'monospace', color: '#047857' }}>{formatINR(consolidatedValue)}</strong></div>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5px', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid black', backgroundColor: '#f8fafc' }}>
                  <th style={{ padding: '6px 4px' }}>Transaction ID</th>
                  <th style={{ padding: '6px 4px' }}>Date</th>
                  <th style={{ padding: '6px 4px', textAlign: 'center' }}>Lot</th>
                  <th style={{ padding: '6px 4px' }}>Agent</th>
                  <th style={{ padding: '6px 4px', textAlign: 'center' }}>Mark</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>Bags</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>Owner Rate</th>
                  <th style={{ padding: '6px 4px' }}>Sub-User</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>Sub-User Rate</th>
                  <th style={{ padding: '6px 4px', textAlign: 'center' }}>Weight</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>Total Value</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransactions.map((tx) => (
                  <tr key={`print-tx-${tx.transactionId}`} style={{ borderBottom: '1px solid #eee' }}>
                    <td style={{ padding: '5px 4px', fontFamily: 'monospace' }}>{tx.transactionId}</td>
                    <td style={{ padding: '5px 4px', fontFamily: 'monospace' }}>
                      {tx.date}
                      {tx.previousDate && tx.previousDate !== tx.date ? ` (Old: ${tx.previousDate})` : ''}
                    </td>
                    <td style={{ padding: '5px 4px', textAlign: 'center', fontFamily: 'monospace', fontWeight: 'bold' }}>#{tx.lot}</td>
                    <td style={{ padding: '5px 4px', fontWeight: '600' }}>{tx.agent}</td>
                    <td style={{ padding: '5px 4px', textAlign: 'center', fontWeight: 'bold' }}>{tx.mark}</td>
                    <td style={{ padding: '5px 4px', textAlign: 'right', fontFamily: 'monospace' }}>{tx.bags}</td>
                    <td style={{ padding: '5px 4px', textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(tx.rate)}</td>
                    <td style={{ padding: '5px 4px', fontWeight: '600' }}>{tx.subUserName || 'Pending'}</td>
                    <td style={{ padding: '5px 4px', textAlign: 'right', fontFamily: 'monospace' }}>
                      {tx.subUserRate ? formatINR(tx.subUserRate) : '-'}
                    </td>
                    <td style={{ padding: '5px 4px', textAlign: 'center', fontFamily: 'monospace' }}>
                      {(() => {
                        const netKg = getTxNetWeightKg(tx);
                        return netKg !== null ? `${netKg.toFixed(3)} kg` : 'Pending';
                      })()}
                    </td>
                    <td style={{ padding: '5px 4px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold', color: '#047857' }}>
                      {isSubUserPending(tx) ? '' : formatINR(tx.totalValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ borderTop: '1px solid #ccc', paddingTop: '8px', marginTop: '14px', fontSize: '10px', color: '#666', display: 'flex', justifyContent: 'space-between' }}>
              <span>AgroSync Verified Ledger Record</span>
              <span>Printed on: {new Date().toLocaleString()}</span>
            </div>
          </div>
        </>,
        document.body
      )}

      {/* Owner weight optimization detailed view modal (supports edit & delete weights) */}
      {activeViewingTx && (
        <ViewWeightDetailsModal
          key={activeViewingTx.transactionId}
          transaction={activeViewingTx}
          onClose={() => {
            setViewingTx(null);
            setAutoPrintSlip(false);
          }}
          onUpdate={onRefresh}
          allowPrint={true}
          autoPrint={autoPrintSlip}
          allowManageWeights={true}
          onUpdateWeight={onUpdateWeight || defaultUpdateWeight}
          onUpdateOwnerRate={onUpdateOwnerRate}
          onDeleteWeights={onDeleteWeights || defaultDeleteWeights}
          dateRange={
            startDate && endDate
              ? `${startDate} to ${endDate}`
              : startDate
                ? `From ${startDate}`
                : endDate
                  ? `Until ${endDate}`
                  : undefined
          }
        />
      )}

      {/* Edit Pending Transaction Modal */}
      {editingTx && (
        <EditTransactionModal
          isOpen={!!editingTx}
          transaction={editingTx}
          onClose={() => setEditingTx(null)}
          onSave={handleEditSave}
          availableMarks={availableMarks}
          availableAgents={availableAgents}
          availableColdStorages={availableColdStorages}
        />
      )}

      {/* Delete Pending Transaction Confirmation Modal */}
      {deletingTx && (
        <DeleteConfirmModal
          isOpen={!!deletingTx}
          transaction={deletingTx}
          onClose={() => setDeletingTx(null)}
          onConfirm={handleDeleteConfirm}
        />
      )}

      {/* Add New Transaction Modal */}
      {isAddModalOpen && (
        <AddTransactionModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onAddTransaction={onAddTransaction || defaultAddTx}
          transactions={transactions}
          availableMarks={availableMarks}
          availableAgents={availableAgents}
          availableColdStorages={availableColdStorages}
          onSuccess={() => {
            onRefresh();
          }}
        />
      )}

      {/* Selected Lots Single-Paper Weight Sheet (Print Portal & Preview Modal) */}
      <SelectedLotsPrintSheet
        transactions={selectedTransactions}
        companyName={currentTenant?.companyName}
        branchName={currentTenant?.subUrl}
        taram={taram}
        bagCost={bagCost}
        printedDateLabel={getTodayISTString()}
        isPreviewOpen={isSelectedPreviewOpen}
        isPrinting={isPrintingSelectedWeights}
        onClosePreview={() => setIsSelectedPreviewOpen(false)}
        onTriggerPrint={handlePrintSelectedWeights}
      />

    </div>
  );
};
