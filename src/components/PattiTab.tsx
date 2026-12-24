import React, { useState, useMemo, useEffect } from 'react';
import { triggerPrint } from '../utils/printUtils';
import {
  FileSpreadsheet,
  Plus,
  Printer,
  Eye,
  Save,
  Trash2,
  Search,
  X,
  ArrowUp,
  ArrowDown,
  FileText,
  CheckCircle2,
  Layers,
  Scale,
  Receipt,
  Lock,
  Truck,
  Calendar as CalendarIcon
} from 'lucide-react';
import {
  type Transaction,
  type PattiLotItem,
  type PattiExpenseItem,
  type PattiRecord,
  getCurrentTenant,
  getCurrentSubUrl,
  getSavedPattis,
  savePattiRecord,
  deletePattiRecord,
  PATTIS_UPDATED_EVENT
} from '../services/sheetService';
import { getTransactionWeightSummary } from '../utils/weightUtils';
import {
  buildPattiItemFromTransaction,
  computePattiTotals,
  createDefaultPattiExpenses,
  kgToTruncatedQuintals
} from '../utils/pattiUtils';
import { PattiPrintSheet } from './PattiPrintSheet';

interface PattiTabProps {
  transactions: Transaction[];
  initialSelectedTxIds?: string[];
  onConsumeInitialTxIds?: () => void;
  onNotify?: (message: string, type: 'success' | 'error' | 'info') => void;
}

const getTodayISTString = (): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
  } catch {
    return new Date().toISOString().split('T')[0];
  }
};

const getISTDate = (): Date => {
  const [y, m, d] = getTodayISTString().split('-').map(Number);
  return new Date(y, m - 1, d);
};

const formatINR = (val: number): string =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  }).format(Number(val) || 0);

const createPattiId = (): string =>
  `PATTI-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

const DEFAULT_RD_PER_BAG = 15;
const DEFAULT_LOCAL_TRANSPORT_PER_BAG = 15.07;
const DEFAULT_HAMALI_PER_BAG = 45;

export const PattiTab: React.FC<PattiTabProps> = ({
  transactions,
  initialSelectedTxIds,
  onConsumeInitialTxIds,
  onNotify
}) => {
  const tenant = getCurrentTenant();
  const taram = tenant.taram ?? 1.1;
  const defaultBagCost = tenant.bagCost ?? 25;

  const initialMatchedTxs = useMemo(() => {
    if (!initialSelectedTxIds || initialSelectedTxIds.length === 0) return [];
    const selectedSet = new Set(initialSelectedTxIds);
    return transactions.filter((tx) => selectedSet.has(tx.transactionId));
  }, [initialSelectedTxIds, transactions]);

  const [savedPattis, setSavedPattis] = useState<PattiRecord[]>(() => getSavedPattis());
  const [editingPattiId, setEditingPattiId] = useState<string | null>(null);

  const initialPartition = useMemo(() => {
    if (initialMatchedTxs.length === 0) {
      return { unlocked: [] as Transaction[], lockedCount: 0 };
    }
    const lockedIds = new Set<string>();
    getSavedPattis().forEach((p) => {
      p.items.forEach((it) => lockedIds.add(it.transactionId));
    });
    const unlocked: Transaction[] = [];
    let lockedCount = 0;
    initialMatchedTxs.forEach((tx) => {
      if (lockedIds.has(tx.transactionId)) {
        lockedCount += 1;
      } else {
        unlocked.push(tx);
      }
    });
    return { unlocked, lockedCount };
  }, [initialMatchedTxs]);

  const [coldStorageName, setColdStorageName] = useState<string>('');
  const [pattiDate, setPattiDate] = useState<string>(() => getTodayISTString());
  const [bondNumber, setBondNumber] = useState<string>('');
  const [khana, setKhana] = useState<string>('');
  const [bagCostPerBag, setBagCostPerBag] = useState<number>(defaultBagCost);
  const [lorryFreightKmm, setLorryFreightKmm] = useState<number>(0);
  const [lorryFreightCl, setLorryFreightCl] = useState<number>(0);
  const [rdPerBag, setRdPerBag] = useState<number>(DEFAULT_RD_PER_BAG);
  const [localTransportPerBag, setLocalTransportPerBag] = useState<number>(DEFAULT_LOCAL_TRANSPORT_PER_BAG);
  const [hamaliPerBag, setHamaliPerBag] = useState<number>(DEFAULT_HAMALI_PER_BAG);
  const [showColdColumn, setShowColdColumn] = useState<boolean>(true);
  const [items, setItems] = useState<PattiLotItem[]>(() =>
    initialPartition.unlocked.map((tx) => buildPattiItemFromTransaction(tx, taram, defaultBagCost))
  );
  const [expenses, setExpenses] = useState<PattiExpenseItem[]>(() => {
    const initialBags = initialPartition.unlocked.reduce(
      (sum, tx) => sum + (Number(buildPattiItemFromTransaction(tx, taram, defaultBagCost).bags) || 0),
      0
    );
    return createDefaultPattiExpenses(0).map((exp) => {
      if (initialBags <= 0) return exp;
      const key = exp.label.trim().toLowerCase();
      if (key === 'rd') return { ...exp, amount: Math.round(initialBags * DEFAULT_RD_PER_BAG) };
      if (key === 'local transport') return { ...exp, amount: Math.round(initialBags * DEFAULT_LOCAL_TRANSPORT_PER_BAG) };
      if (key === 'hamali') return { ...exp, amount: Math.round(initialBags * DEFAULT_HAMALI_PER_BAG) };
      return exp;
    });
  });

  const totalExpenses = useMemo(
    () => expenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0),
    [expenses]
  );

  const [isSaving, setIsSaving] = useState(false);
  const [savedPattiSearch, setSavedPattiSearch] = useState('');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  // Add Lots from Ledger Modal State
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerDate, setPickerDate] = useState('');
  const [isPickerCalendarOpen, setIsPickerCalendarOpen] = useState(false);
  const [pickerCalendarMonth, setPickerCalendarMonth] = useState<Date>(() => getISTDate());
  const [pickerColdStorage, setPickerColdStorage] = useState('');
  const [pickerMark, setPickerMark] = useState('');
  const [pickerWeighedOnly, setPickerWeighedOnly] = useState(true);
  const [pickerHideAssigned, setPickerHideAssigned] = useState(false);
  const [pickerSelectedIds, setPickerSelectedIds] = useState<Set<string>>(() => new Set());

  const buildLotItemFromTx = (tx: Transaction): PattiLotItem =>
    buildPattiItemFromTransaction(tx, taram, bagCostPerBag);

  useEffect(() => {
    const syncFromStore = () => {
      setSavedPattis(getSavedPattis());
    };
    window.addEventListener(PATTIS_UPDATED_EVENT, syncFromStore);
    return () => {
      window.removeEventListener(PATTIS_UPDATED_EVENT, syncFromStore);
    };
  }, []);

  useEffect(() => {
    if (initialSelectedTxIds && initialSelectedTxIds.length > 0) {
      if (initialPartition.lockedCount > 0) {
        onNotify?.(
          `${initialPartition.lockedCount} ${initialPartition.lockedCount === 1 ? 'lot was' : 'lots were'} skipped because ${initialPartition.lockedCount === 1 ? 'it is' : 'they are'} already locked in a saved Patti.`,
          'info'
        );
      }
      onConsumeInitialTxIds?.();
    }
  }, [initialSelectedTxIds, initialPartition.lockedCount, onConsumeInitialTxIds, onNotify]);

  const filteredSavedPattis = useMemo(() => {
    const q = savedPattiSearch.trim().toLowerCase();
    if (!q) return savedPattis;
    return savedPattis.filter((p) => {
      const totalBags = p.items.reduce((sum, it) => sum + (Number(it.bags) || 0), 0);
      const headerFields = [p.bondNumber, p.coldStorageName, p.date, p.khana, `${totalBags} bags`]
        .filter(Boolean)
        .join(' ');
      const lotFields = p.items
        .map((it) => `${it.lot} ${it.bags} ${it.name} ${it.mark} ${it.coldStorage || ''}`)
        .join(' ');
      return `${headerFields} ${lotFields}`.toLowerCase().includes(q);
    });
  }, [savedPattis, savedPattiSearch]);

  const totals = useMemo(
    () => computePattiTotals(items, bagCostPerBag, totalExpenses),
    [items, bagCostPerBag, totalExpenses]
  );

  // Map transactionId -> label for lots locked in other saved pattis
  const lotToSavedPattiMap = useMemo(() => {
    const map = new Map<string, string>();
    savedPattis.forEach((p) => {
      if (p.id === editingPattiId) return;
      const label = p.bondNumber
        ? `Lorry ${p.bondNumber}`
        : p.coldStorageName
          ? `Permit ${p.coldStorageName}`
          : 'Saved Patti';
      p.items.forEach((it) => {
        if (!map.has(it.transactionId)) {
          map.set(it.transactionId, label);
        }
      });
    });
    return map;
  }, [savedPattis, editingPattiId]);

  const currentItemTxIds = useMemo(
    () => new Set(items.map((it) => it.transactionId)),
    [items]
  );

  const availableColdStorages = useMemo(() => {
    const set = new Set<string>(tenant.coldStorages || []);
    transactions.forEach((tx) => {
      if (tx.coldStorageName && tx.coldStorageName.trim()) {
        set.add(tx.coldStorageName.trim());
      }
    });
    return Array.from(set).sort();
  }, [tenant.coldStorages, transactions]);

  const availableMarks = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((tx) => {
      if (tx.mark && tx.mark.trim()) set.add(tx.mark.trim());
    });
    return Array.from(set).sort();
  }, [transactions]);

  const normalizePickerDate = (dateStr: string | undefined | null): string => {
    if (!dateStr) return '';
    const trimmed = dateStr.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const slashMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (slashMatch) {
      return `${slashMatch[3]}-${slashMatch[2].padStart(2, '0')}-${slashMatch[1].padStart(2, '0')}`;
    }
    return trimmed;
  };

  const pickerDateLotCountMap = useMemo(() => {
    const map = new Map<string, number>();
    transactions.forEach((tx) => {
      const summary = getTransactionWeightSummary(tx, taram, bagCostPerBag);
      if (pickerWeighedOnly && !summary.isWeighed) return;
      if (pickerHideAssigned && lotToSavedPattiMap.has(tx.transactionId)) return;
      if (pickerColdStorage && (tx.coldStorageName || '').trim() !== pickerColdStorage) return;
      if (pickerMark && tx.mark !== pickerMark) return;
      const d = normalizePickerDate(tx.date);
      if (d) {
        map.set(d, (map.get(d) || 0) + 1);
      }
    });
    return map;
  }, [
    transactions,
    taram,
    bagCostPerBag,
    pickerWeighedOnly,
    pickerHideAssigned,
    pickerColdStorage,
    pickerMark,
    lotToSavedPattiMap
  ]);

  const filteredPickerTxs = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return transactions.filter((tx) => {
      const summary = getTransactionWeightSummary(tx, taram, bagCostPerBag);
      if (pickerWeighedOnly && !summary.isWeighed) return false;
      if (pickerHideAssigned && lotToSavedPattiMap.has(tx.transactionId)) return false;
      if (pickerDate && normalizePickerDate(tx.date) !== pickerDate) return false;
      if (pickerColdStorage && (tx.coldStorageName || '').trim() !== pickerColdStorage) return false;
      if (pickerMark && tx.mark !== pickerMark) return false;
      if (q) {
        const hay = [
          tx.lot,
          tx.agent,
          tx.subUserName,
          tx.mark,
          tx.coldStorageName,
          tx.transactionId,
          tx.date
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    transactions,
    taram,
    bagCostPerBag,
    pickerWeighedOnly,
    pickerHideAssigned,
    pickerDate,
    pickerColdStorage,
    pickerMark,
    pickerSearch,
    lotToSavedPattiMap
  ]);

  const handleStartNewPatti = () => {
    setEditingPattiId(null);
    setColdStorageName('');
    setPattiDate(getTodayISTString());
    setBondNumber('');
    setKhana('');
    setBagCostPerBag(defaultBagCost);
    setExpenses(createDefaultPattiExpenses(0));
    setLorryFreightKmm(0);
    setLorryFreightCl(0);
    setRdPerBag(DEFAULT_RD_PER_BAG);
    setLocalTransportPerBag(DEFAULT_LOCAL_TRANSPORT_PER_BAG);
    setHamaliPerBag(DEFAULT_HAMALI_PER_BAG);
    setShowColdColumn(true);
    setItems([]);
  };

  const handleLoadSavedPatti = (patti: PattiRecord) => {
    setEditingPattiId(patti.id);
    setColdStorageName(patti.coldStorageName);
    setPattiDate(patti.date);
    setBondNumber(patti.bondNumber);
    setKhana(patti.khana);
    setBagCostPerBag(patti.bagCostPerBag);
    const txById = new Map(transactions.map((t) => [t.transactionId, t]));
    const loadedItems = patti.items.map((it) => {
      const tx = txById.get(it.transactionId);
      const coldStorage =
        it.coldStorage !== undefined ? it.coldStorage : tx?.coldStorageName || '';
      if (tx) {
        const summary = getTransactionWeightSummary(tx, taram, patti.bagCostPerBag);
        if (summary.isWeighed) {
          const quintals = kgToTruncatedQuintals(summary.netWeight);
          const rate = Number(it.rate) || 0;
          const amount = Number((quintals * rate).toFixed(2));
          return { ...it, coldStorage, quintals, amount };
        }
      }
      return { ...it, coldStorage };
    });
    const nextGoodsPlusBags = computePattiTotals(loadedItems, patti.bagCostPerBag, 0).goodsPlusBagsTotal;
    const loadedExpenses = (
      Array.isArray(patti.expenses) && patti.expenses.length > 0
        ? patti.expenses.map((e) => ({ ...e }))
        : createDefaultPattiExpenses(patti.totalExpenses || 0)
    ).map((e) => {
      if (
        e.label.trim().toLowerCase() === 'tax' &&
        patti.khana &&
        e.amount === 0 &&
        !(e.note || '').trim()
      ) {
        return {
          ...e,
          note: patti.khana,
          amount: calculateTaxSixPercent(patti.khana)
        };
      }
      return e;
    });
    setExpenses(recalculateCommissionRows(loadedExpenses, nextGoodsPlusBags));
    setLorryFreightKmm(Number(patti.lorryFreightKmm) || 0);
    setLorryFreightCl(Number(patti.lorryFreightCl) || 0);
    setRdPerBag(patti.rdPerBag !== undefined ? Number(patti.rdPerBag) : DEFAULT_RD_PER_BAG);
    setLocalTransportPerBag(
      patti.localTransportPerBag !== undefined
        ? Number(patti.localTransportPerBag)
        : DEFAULT_LOCAL_TRANSPORT_PER_BAG
    );
    setHamaliPerBag(patti.hamaliPerBag !== undefined ? Number(patti.hamaliPerBag) : DEFAULT_HAMALI_PER_BAG);
    setShowColdColumn(patti.showColdColumn !== false);
    setItems(loadedItems);
  };

  const handleSavePatti = async () => {
    if (items.length === 0) {
      onNotify?.('Add at least one lot from the Ledger before saving the Patti.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const now = new Date().toISOString();
      const existing = editingPattiId ? savedPattis.find((p) => p.id === editingPattiId) : undefined;
      const record: PattiRecord = {
        id: existing ? existing.id : createPattiId(),
        subUrl: getCurrentSubUrl(),
        coldStorageName: coldStorageName.trim(),
        date: pattiDate || getTodayISTString(),
        bondNumber: bondNumber.trim(),
        khana: khana.trim(),
        bagCostPerBag: Number(bagCostPerBag) || 0,
        totalExpenses: Number(totalExpenses) || 0,
        expenses,
        lorryFreightKmm: Number(lorryFreightKmm) || 0,
        lorryFreightCl: Number(lorryFreightCl) || 0,
        rdPerBag: Number(rdPerBag) || 0,
        localTransportPerBag: Number(localTransportPerBag) || 0,
        hamaliPerBag: Number(hamaliPerBag) || 0,
        showColdColumn,
        items,
        createdAt: existing?.createdAt || now,
        updatedAt: now
      };
      const res = await savePattiRecord(record);
      setSavedPattis(res.pattis);
      if (res.success) {
        setEditingPattiId(record.id);
      }
      onNotify?.(res.message, res.success ? 'success' : 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSavedPatti = async (pattiId: string) => {
    const res = await deletePattiRecord(pattiId);
    setSavedPattis(res.pattis);
    if (editingPattiId === pattiId) {
      handleStartNewPatti();
    }
    onNotify?.('Patti deleted.', 'info');
  };

  const handleTriggerPrint = () => {
    if (items.length === 0) {
      onNotify?.('Add lots to the Patti before printing.', 'error');
      return;
    }
    setIsPrinting(true);
    setTimeout(() => {
      triggerPrint(`Patti-${pattiDate || 'Bill'}`, () => {
        setIsPrinting(false);
      });
    }, 120);
  };

  const handlePrintSavedPatti = (patti: PattiRecord) => {
    handleLoadSavedPatti(patti);
    setIsPrinting(true);
    setTimeout(() => {
      triggerPrint(`Patti-${patti.id || 'Bill'}`, () => {
        setIsPrinting(false);
      });
    }, 150);
  };

  const handleOpenPicker = () => {
    setPickerSelectedIds(new Set());
    if (coldStorageName && availableColdStorages.includes(coldStorageName)) {
      setPickerColdStorage(coldStorageName);
    } else {
      setPickerColdStorage('');
    }
    setIsPickerOpen(true);
  };

  const handleTogglePickerId = (txId: string) => {
    setPickerSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(txId)) next.delete(txId);
      else next.add(txId);
      return next;
    });
  };

  const handleSelectAllVisiblePicker = () => {
    const addableIds = filteredPickerTxs
      .filter((tx) => !currentItemTxIds.has(tx.transactionId) && !lotToSavedPattiMap.has(tx.transactionId))
      .map((tx) => tx.transactionId);
    const allSelected = addableIds.length > 0 && addableIds.every((id) => pickerSelectedIds.has(id));
    setPickerSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        addableIds.forEach((id) => next.delete(id));
      } else {
        addableIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const getExpenseRowBags = (exp: PattiExpenseItem, fallbackTotalBags: number): number => {
    const trimmed = (exp.note || '').trim();
    if (trimmed !== '' && !isNaN(Number(trimmed))) {
      return Number(trimmed);
    }
    return fallbackTotalBags;
  };

  const getPerBagRateForLabel = (
    label: string,
    rates?: { rd?: number; local?: number; hamali?: number }
  ): { key: 'rd' | 'local' | 'hamali' | null; rate: number } => {
    const key = label.trim().toLowerCase();
    if (key === 'rd') return { key: 'rd', rate: rates?.rd ?? rdPerBag };
    if (key === 'local transport') return { key: 'local', rate: rates?.local ?? localTransportPerBag };
    if (key === 'hamali') return { key: 'hamali', rate: rates?.hamali ?? hamaliPerBag };
    return { key: null, rate: 0 };
  };

  const isCommissionLabel = (label: string): boolean => {
    const key = label.trim().toLowerCase();
    return key === 'cm' || key === 'commission';
  };

  const recalculateCommissionRows = (
    list: PattiExpenseItem[],
    nextGoodsPlusBags: number
  ): PattiExpenseItem[] => {
    const otherExpensesSum = list
      .filter((e) => !isCommissionLabel(e.label))
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    return list.map((e) => {
      if (!isCommissionLabel(e.label)) return e;
      const pctStr = (e.note || '').replace(/%/g, '').trim();
      if (pctStr !== '' && !isNaN(Number(pctStr))) {
        const pct = Number(pctStr);
        return {
          ...e,
          amount: Math.round((nextGoodsPlusBags + otherExpensesSum) * (pct / 100))
        };
      }
      return e;
    });
  };

  const syncPerBagExpenses = (
    nextItems: PattiLotItem[],
    rates: { rd?: number; local?: number; hamali?: number },
    forceKeys?: { rd?: boolean; local?: boolean; hamali?: boolean },
    nextBagCost?: number
  ) => {
    const nextBags = nextItems.reduce((sum, it) => sum + (Number(it.bags) || 0), 0);
    const nextGoodsPlusBags = computePattiTotals(
      nextItems,
      nextBagCost ?? bagCostPerBag,
      0
    ).goodsPlusBagsTotal;

    setExpenses((prev) => {
      const updated = prev.map((exp) => {
        const { key, rate } = getPerBagRateForLabel(exp.label, rates);
        if (!key) return exp;
        const forced = Boolean(forceKeys?.[key]);
        if (forced || rate > 0) {
          const rowBags = getExpenseRowBags(exp, nextBags);
          return { ...exp, amount: Math.round(rowBags * rate) };
        }
        return exp;
      });
      return recalculateCommissionRows(updated, nextGoodsPlusBags);
    });
  };

  const handleBagCostChange = (nextBagCost: number) => {
    setBagCostPerBag(nextBagCost);
    const nextGoodsPlusBags = computePattiTotals(items, nextBagCost, 0).goodsPlusBagsTotal;
    setExpenses((prev) => recalculateCommissionRows(prev, nextGoodsPlusBags));
  };

  const handleRdPerBagChange = (val: number) => {
    setRdPerBag(val);
    syncPerBagExpenses(items, { rd: val }, { rd: true });
  };

  const handleLocalTransportPerBagChange = (val: number) => {
    setLocalTransportPerBag(val);
    syncPerBagExpenses(items, { local: val }, { local: true });
  };

  const handleHamaliPerBagChange = (val: number) => {
    setHamaliPerBag(val);
    syncPerBagExpenses(items, { hamali: val }, { hamali: true });
  };

  const handleAddSelectedFromPicker = () => {
    if (pickerSelectedIds.size === 0) return;
    const toAdd = transactions.filter(
      (tx) =>
        pickerSelectedIds.has(tx.transactionId) &&
        !currentItemTxIds.has(tx.transactionId) &&
        !lotToSavedPattiMap.has(tx.transactionId)
    );
    if (toAdd.length === 0) {
      setIsPickerOpen(false);
      return;
    }
    const newItems = toAdd.map(buildLotItemFromTx);
    const updatedItems = [...items, ...newItems];
    setItems(updatedItems);
    syncPerBagExpenses(updatedItems, {});
    setIsPickerOpen(false);
    setPickerSelectedIds(new Set());
  };

  const updateItemField = (index: number, field: keyof PattiLotItem, value: string | number) => {
    const updatedItems = items.map((it, idx) => {
      if (idx !== index) return it;
      const updated: PattiLotItem = { ...it, [field]: value };
      if (field === 'quintals' || field === 'rate') {
        const q = Number(field === 'quintals' ? value : updated.quintals) || 0;
        const r = Number(field === 'rate' ? value : updated.rate) || 0;
        updated.amount = Number((q * r).toFixed(2));
      }
      return updated;
    });
    setItems(updatedItems);
    if (field === 'bags') {
      syncPerBagExpenses(updatedItems, {});
    } else if (field === 'quintals' || field === 'rate') {
      const nextGoodsPlusBags = computePattiTotals(updatedItems, bagCostPerBag, 0).goodsPlusBagsTotal;
      setExpenses((prev) => recalculateCommissionRows(prev, nextGoodsPlusBags));
    }
  };

  const moveItem = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy;
    });
  };

  const removeItem = (index: number) => {
    const updatedItems = items.filter((_, idx) => idx !== index);
    setItems(updatedItems);
    syncPerBagExpenses(updatedItems, {});
  };

  const handleExpenseLabelChange = (id: string, label: string) => {
    setExpenses((prev) =>
      recalculateCommissionRows(
        prev.map((e) => (e.id === id ? { ...e, label } : e)),
        totals.goodsPlusBagsTotal
      )
    );
  };

  const handleExpenseAmountChange = (id: string, amount: number) => {
    setExpenses((prev) => {
      const target = prev.find((e) => e.id === id);
      const nextList = prev.map((e) => (e.id === id ? { ...e, amount } : e));
      if (target && isCommissionLabel(target.label)) {
        return nextList;
      }
      return recalculateCommissionRows(nextList, totals.goodsPlusBagsTotal);
    });
  };

  const calculateTaxSixPercent = (rawValue: string): number => {
    const numeric = parseFloat(rawValue.replace(/,/g, '').trim());
    if (isNaN(numeric)) return 0;
    return Math.round(numeric * 0.06);
  };

  const handleTopTaxChange = (nextTax: string) => {
    setKhana(nextTax);
    setExpenses((prev) =>
      recalculateCommissionRows(
        prev.map((e) => {
          if (e.label.trim().toLowerCase() === 'tax') {
            return {
              ...e,
              note: nextTax,
              amount: calculateTaxSixPercent(nextTax)
            };
          }
          return e;
        }),
        totals.goodsPlusBagsTotal
      )
    );
  };

  const handleExpenseNoteChange = (id: string, note: string) => {
    setExpenses((prev) =>
      recalculateCommissionRows(
        prev.map((e) => {
          if (e.id !== id) return e;
          if (e.label.trim().toLowerCase() === 'tax') {
            return { ...e, note, amount: calculateTaxSixPercent(note) };
          }
          const { key, rate } = getPerBagRateForLabel(e.label);
          if (key && rate > 0) {
            const trimmed = note.trim();
            const rowBags =
              trimmed !== '' && !isNaN(Number(trimmed)) ? Number(trimmed) : totals.totalBags;
            return { ...e, note, amount: Math.round(rowBags * rate) };
          }
          return { ...e, note };
        }),
        totals.goodsPlusBagsTotal
      )
    );
  };

  const handleAddExpenseRow = () => {
    setExpenses((prev) => [
      ...prev,
      { id: `exp-custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, label: '', amount: 0, note: '' }
    ]);
  };

  const handleRemoveExpenseRow = (id: string) => {
    setExpenses((prev) =>
      prev.length <= 1
        ? prev
        : recalculateCommissionRows(
            prev.filter((e) => e.id !== id),
            totals.goodsPlusBagsTotal
          )
    );
  };

  const handleKmmChange = (nextKmm: number) => {
    const prevKmm = lorryFreightKmm;
    setLorryFreightKmm(nextKmm);
    setExpenses((prev) =>
      recalculateCommissionRows(
        prev.map((e) => {
          if (e.label.trim().toLowerCase() === 'lorry freight' && (e.amount === 0 || e.amount === prevKmm)) {
            return { ...e, amount: nextKmm };
          }
          return e;
        }),
        totals.goodsPlusBagsTotal
      )
    );
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Top Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-soft">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <Receipt className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
              Patti Builder
            </h2>
            <p className="text-xs text-slate-500">
              Pick weighed lots from the Master Ledger, enter Permit, Lorry Number, Tax &amp; Expenses, save and print your Patti.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleStartNewPatti}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Patti</span>
          </button>
          <button
            type="button"
            onClick={handleOpenPicker}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Add Lots from Ledger</span>
          </button>
        </div>
      </div>

      {/* Saved Pattis Strip */}
      {savedPattis.length > 0 && (
        <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-100 shadow-soft space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Saved Pattis ({savedPattiSearch.trim() ? `${filteredSavedPattis.length} of ${savedPattis.length}` : savedPattis.length})
            </span>
            <div className="relative w-full sm:w-72">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={savedPattiSearch}
                onChange={(e) => setSavedPattiSearch(e.target.value)}
                placeholder="Search Lorry, Permit, Date, Tax, Bags, Lot..."
                className="w-full pl-8 pr-7 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-emerald-500"
              />
              {savedPattiSearch && (
                <button
                  type="button"
                  onClick={() => setSavedPattiSearch('')}
                  title="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          {filteredSavedPattis.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              No saved Pattis match &ldquo;{savedPattiSearch}&rdquo;.
            </p>
          ) : (
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
            {filteredSavedPattis.map((p) => {
              const pTotals = computePattiTotals(p.items, p.bagCostPerBag, p.totalExpenses);
              const isActive = editingPattiId === p.id;
              return (
                <div
                  key={p.id}
                  className={`shrink-0 rounded-xl border p-2.5 min-w-[230px] max-w-[280px] transition-all ${
                    isActive
                      ? 'border-emerald-500 bg-emerald-50/50 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 bg-slate-50/60 hover:bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleLoadSavedPatti(p)}
                      className="text-left flex-grow min-w-0 cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-slate-900 truncate">
                          {p.bondNumber ? `Lorry: ${p.bondNumber}` : 'No Lorry No.'}
                        </span>
                        {p.khana && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 font-semibold">
                            Tax: {p.khana}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 font-medium truncate mt-0.5">
                        {p.coldStorageName ? `Permit: ${p.coldStorageName}` : 'No Permit'} • {p.date}
                      </p>
                      <p className="text-[11px] font-mono font-bold text-emerald-700 mt-1">
                        {p.items.length} Lots • {pTotals.totalBags} Bags • {formatINR(pTotals.grandTotal)}
                      </p>
                    </button>

                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePrintSavedPatti(p)}
                        title="Print this Patti"
                        className="p-1 text-slate-500 hover:text-emerald-700 hover:bg-emerald-100/70 rounded-lg cursor-pointer"
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSavedPatti(p.id)}
                        title="Delete saved Patti"
                        className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}

      {/* Permit / Lorry / Tax Header Details */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-soft space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Permit
            </label>
            <div className="relative">
              <FileText className="h-4 w-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={coldStorageName}
                onChange={(e) => setColdStorageName(e.target.value)}
                placeholder="e.g. Permit No. / Details"
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Date
            </label>
            <input
              type="date"
              value={pattiDate}
              onChange={(e) => setPattiDate(e.target.value)}
              className="w-full px-3 py-2 text-xs sm:text-sm font-mono font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Lorry Number
            </label>
            <input
              type="text"
              value={bondNumber}
              onChange={(e) => setBondNumber(e.target.value)}
              placeholder="e.g. AP 07 XX 1234"
              className="w-full px-3 py-2 text-xs sm:text-sm font-mono font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Tax
            </label>
            <input
              type="text"
              value={khana}
              onChange={(e) => handleTopTaxChange(e.target.value)}
              placeholder="e.g. 2086620"
              className="w-full px-3 py-2 text-xs sm:text-sm font-mono font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Bag Rate (₹)
              </label>
              <input
                type="number"
                step="1"
                value={bagCostPerBag}
                onChange={(e) => handleBagCostChange(parseFloat(e.target.value) || 0)}
                className="w-full px-2.5 py-2 text-xs sm:text-sm font-mono font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Expenses (₹)
              </label>
              <div className="w-full px-2.5 py-2 text-xs sm:text-sm font-mono font-bold text-amber-700 bg-amber-50/70 border border-amber-200 rounded-xl truncate">
                {totalExpenses}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Patti Lot Rows Table */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-soft overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 bg-slate-50/70 border-b border-slate-200/70">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            <span className="text-xs sm:text-sm font-bold text-slate-800">
              Patti Lots ({items.length})
            </span>
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              • Edit Name, Rate, Quintals, or Bags inline; Amount updates automatically.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowColdColumn((prev) => !prev)}
              className={`px-3 py-1.5 border rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                showColdColumn
                  ? 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-200'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-200'
              }`}
              title={showColdColumn ? 'Remove Cold column from table & print' : 'Show Cold column in table & print'}
            >
              <span>{showColdColumn ? 'Cold Column: On' : 'Cold Column: Off'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenPicker}
              className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Lots</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSavePatti()}
              disabled={isSaving || items.length === 0}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{editingPattiId ? 'Update Patti' : 'Save Patti'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsPreviewOpen(true)}
              disabled={items.length === 0}
              className="px-3 py-1.5 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Preview Sheet</span>
            </button>
            <button
              type="button"
              onClick={handleTriggerPrint}
              disabled={items.length === 0}
              className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print Patti</span>
            </button>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="p-10 sm:p-14 text-center space-y-3">
            <Scale className="h-10 w-10 text-slate-300 mx-auto" />
            <div>
              <p className="text-sm font-bold text-slate-700">No Lots Added to This Patti Yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Click <strong>Add Lots from Ledger</strong> to select your weighed lots (or select lots in the Ledger tab and click Create Patti).
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenPicker}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Lots from Ledger</span>
            </button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3 text-right w-20">Bags</th>
                    <th className="py-2.5 px-3 text-right w-24">Quintals</th>
                    <th className="py-2.5 px-3 text-right w-24">Rate</th>
                    <th className="py-2.5 px-3 min-w-[140px]">Name</th>
                    {showColdColumn && (
                      <th className="py-2.5 px-3 min-w-[140px]">
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Cold</span>
                          <button
                            type="button"
                            onClick={() => setShowColdColumn(false)}
                            title="Remove Cold column"
                            className="p-0.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </th>
                    )}
                    <th className="py-2.5 px-3 text-center w-24">Mark</th>
                    <th className="py-2.5 px-3 text-center w-20">Lot</th>
                    <th className="py-2.5 px-3 text-center w-24">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item, idx) => (
                    <tr key={`${item.transactionId}-${idx}`} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                        {(Number(item.amount) || 0).toFixed(2)}
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="number"
                          value={item.bags}
                          onChange={(e) => updateItemField(idx, 'bags', parseInt(e.target.value, 10) || 0)}
                          className="w-full text-right font-mono font-semibold px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="number"
                          step="0.01"
                          value={item.quintals}
                          onChange={(e) => updateItemField(idx, 'quintals', parseFloat(e.target.value) || 0)}
                          className="w-full text-right font-mono font-semibold px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="number"
                          step="1"
                          value={item.rate}
                          onChange={(e) => updateItemField(idx, 'rate', parseFloat(e.target.value) || 0)}
                          className="w-full text-right font-mono font-semibold px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateItemField(idx, 'name', e.target.value)}
                          placeholder="Party / Farmer Name"
                          className="w-full font-semibold text-slate-800 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                        />
                      </td>
                      {showColdColumn && (
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            list="patti-cold-storage-list"
                            value={item.coldStorage || ''}
                            onChange={(e) => updateItemField(idx, 'coldStorage', e.target.value)}
                            placeholder="Cold Storage"
                            className="w-full font-medium text-sky-800 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                          />
                        </td>
                      )}
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={item.mark}
                          onChange={(e) => updateItemField(idx, 'mark', e.target.value)}
                          className="w-full text-center font-bold px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={item.lot}
                          onChange={(e) => updateItemField(idx, 'lot', e.target.value)}
                          className="w-full text-center font-mono font-bold px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveItem(idx, -1)}
                            disabled={idx === 0}
                            title="Move Up"
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveItem(idx, 1)}
                            disabled={idx === items.length - 1}
                            title="Move Down"
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(idx)}
                            title="Remove Lot"
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Lorry Freight & Detailed Expenses Section */}
            <div className="border-t border-slate-200 bg-white p-4 sm:p-5">
              <datalist id="patti-cold-storage-list">
                {availableColdStorages.map((cs) => (
                  <option key={cs} value={cs} />
                ))}
              </datalist>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Lorry Freight (KMM + CL) */}
                <div className="lg:col-span-4 bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="h-7 w-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
                        <Truck className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-xs sm:text-sm font-extrabold text-slate-800">Lorry Freight</h3>
                        <p className="text-[10px] text-slate-500">KMM auto-fills Lorry Freight expense</p>
                      </div>
                    </div>
                    <span className="text-xs font-mono font-extrabold text-sky-800 bg-sky-100/80 px-2 py-0.5 rounded-lg">
                      {lorryFreightKmm + lorryFreightCl}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="number"
                        step="1"
                        value={lorryFreightKmm}
                        onChange={(e) => handleKmmChange(parseFloat(e.target.value) || 0)}
                        placeholder="0"
                        className="col-span-7 px-3 py-1.5 text-xs sm:text-sm font-mono font-bold text-right text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-sky-500"
                      />
                      <span className="col-span-5 px-3 py-1.5 text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-xl text-center">
                        KMM
                      </span>
                    </div>

                    <div className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="number"
                        step="1"
                        value={lorryFreightCl}
                        onChange={(e) => setLorryFreightCl(parseFloat(e.target.value) || 0)}
                        placeholder="0"
                        className="col-span-7 px-3 py-1.5 text-xs sm:text-sm font-mono font-bold text-right text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-sky-500"
                      />
                      <span className="col-span-5 px-3 py-1.5 text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-xl text-center">
                        CL
                      </span>
                    </div>

                    <div className="pt-2 border-t-2 border-slate-300 grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-7 px-3 py-1 text-right font-mono font-black text-sm text-slate-900">
                        {lorryFreightKmm + lorryFreightCl}
                      </div>
                      <div className="col-span-5 text-[11px] font-bold text-slate-500 text-center">
                        Total Freight
                      </div>
                    </div>
                  </div>
                </div>

                {/* Expenses Breakdown */}
                <div className="lg:col-span-8 bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-7 w-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                        <Receipt className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-xs sm:text-sm font-extrabold text-slate-800">Expenses Breakdown</h3>
                        <p className="text-[10px] text-slate-500">Enter amounts or set per-bag rates ({totals.totalBags} bags)</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Per-Bag Rate Inputs for RD, Local Transport, Hamali */}
                      <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2 py-1">
                        <label className="flex items-center gap-1 text-[10px] font-bold text-slate-600">
                          <span>RD/Bag</span>
                          <input
                            type="number"
                            step="0.01"
                            value={rdPerBag}
                            onChange={(e) => handleRdPerBagChange(parseFloat(e.target.value) || 0)}
                            className="w-14 px-1.5 py-0.5 text-xs font-mono font-bold text-right text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-amber-500"
                            title="Amount per bag for RD (default: 15)"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[10px] font-bold text-slate-600">
                          <span>Local/Bag</span>
                          <input
                            type="number"
                            step="0.01"
                            value={localTransportPerBag}
                            onChange={(e) => handleLocalTransportPerBagChange(parseFloat(e.target.value) || 0)}
                            className="w-16 px-1.5 py-0.5 text-xs font-mono font-bold text-right text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-amber-500"
                            title="Amount per bag for Local Transport (default: 15.07)"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[10px] font-bold text-slate-600">
                          <span>Hamali/Bag</span>
                          <input
                            type="number"
                            step="0.01"
                            value={hamaliPerBag}
                            onChange={(e) => handleHamaliPerBagChange(parseFloat(e.target.value) || 0)}
                            className="w-14 px-1.5 py-0.5 text-xs font-mono font-bold text-right text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-amber-500"
                            title="Amount per bag for Hamali (default: 45)"
                          />
                        </label>
                      </div>

                      <button
                        type="button"
                        onClick={handleAddExpenseRow}
                        className="px-2.5 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add More Expense</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {expenses.map((exp) => {
                      const isCommissionRow = isCommissionLabel(exp.label);
                      const isTaxRow = exp.label.trim().toLowerCase() === 'tax';
                      const isPerBagRow = getPerBagRateForLabel(exp.label).key !== null;
                      return (
                      <div key={exp.id} className="grid grid-cols-12 gap-2 items-center">
                        <input
                          type="number"
                          step="1"
                          value={exp.amount}
                          onChange={(e) => handleExpenseAmountChange(exp.id, parseFloat(e.target.value) || 0)}
                          placeholder="0"
                          className="col-span-4 sm:col-span-3 px-3 py-1.5 text-xs sm:text-sm font-mono font-bold text-right text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-amber-500"
                        />
                        <input
                          type="text"
                          value={exp.label}
                          onChange={(e) => handleExpenseLabelChange(exp.id, e.target.value)}
                          placeholder="Expense Name"
                          className="col-span-5 sm:col-span-6 px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-amber-500"
                        />
                        <input
                          type="text"
                          value={exp.note || ''}
                          onChange={(e) => handleExpenseNoteChange(exp.id, e.target.value)}
                          placeholder={isCommissionRow ? '%' : isTaxRow ? 'Tax Amt' : isPerBagRow ? 'Bags' : ''}
                          title={
                            isCommissionRow
                              ? 'Commission % of (Goods + Bags + Other Expenses)'
                              : isTaxRow
                                ? 'Copied from top Tax (6% calculated on left)'
                                : isPerBagRow
                                  ? 'No. of bags (multiplied by per-bag rate)'
                                  : 'Optional rate / note'
                          }
                          className="col-span-2 px-2 py-1.5 text-xs sm:text-sm font-mono font-semibold text-center text-slate-700 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-amber-500"
                        />
                        <div className="col-span-1 flex justify-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveExpenseRow(exp.id)}
                            disabled={expenses.length <= 1}
                            title="Remove expense row"
                            className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      );
                    })}

                    <div className="pt-2 mt-2 border-t-2 border-slate-300 grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-4 sm:col-span-3 px-3 py-1 text-right font-mono font-black text-sm text-amber-800">
                        {totalExpenses}
                      </div>
                      <div className="col-span-8 sm:col-span-9 text-xs font-bold text-slate-600">
                        Total Expenses (₹{totals.expensesPerQuintal}/qtl)
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Patti Summary Footer */}
            <div className="border-t-2 border-slate-200 bg-slate-50/80 p-4 sm:p-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div className="bg-white rounded-xl p-3 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Lots Subtotal</span>
                  <span className="text-sm font-mono font-bold text-slate-900">
                    {totals.subtotalAmount.toFixed(2)}
                  </span>
                  <span className="block text-[11px] font-mono text-slate-500 mt-0.5">
                    {totals.totalBags} Bags • {totals.totalQuintals.toFixed(2)} Qtls
                  </span>
                </div>

                <div className="bg-white rounded-xl p-3 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">
                    Bags ({totals.totalBags} × ₹{bagCostPerBag})
                  </span>
                  <span className="text-sm font-mono font-bold text-slate-900">
                    {totals.bagChargeTotal}
                  </span>
                  <span className="block text-[11px] font-mono text-slate-500 mt-0.5">
                    Wt/Bag: {totals.avgQuintalsPerBag.toFixed(2)} Qtls
                  </span>
                </div>

                <div className="bg-white rounded-xl p-3 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Goods + Bags</span>
                  <span className="text-sm font-mono font-bold text-slate-900">
                    {totals.goodsPlusBagsTotal.toFixed(2)}
                  </span>
                  <span className="block text-[11px] font-mono text-indigo-700 font-bold mt-0.5">
                    Avg Rate: ₹{totals.avgRate}/qtl
                  </span>
                </div>

                <div className="bg-white rounded-xl p-3 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Expenses</span>
                  <span className="text-sm font-mono font-bold text-amber-700">
                    {Number(totalExpenses) || 0}
                  </span>
                  <span className="block text-[11px] font-mono text-slate-500 mt-0.5">
                    Exp/Qtl: ₹{totals.expensesPerQuintal}
                  </span>
                </div>

                <div className="bg-emerald-50 rounded-xl p-3 border border-emerald-200 col-span-2 sm:col-span-1">
                  <span className="text-[10px] font-bold text-emerald-700 uppercase block">Grand Total</span>
                  <span className="text-base font-mono font-black text-emerald-800">
                    {totals.grandTotal}
                  </span>
                  <span className="block text-[11px] font-mono text-emerald-700 font-bold mt-0.5">
                    Final Rate: ₹{totals.finalLandedRate}/qtl
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Add Lots from Ledger Picker Modal */}
      {isPickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setIsPickerOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 bg-slate-50 border-b border-slate-200">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Add Lots from Master Ledger
                </h3>
                <p className="text-xs text-slate-500">
                  Select weighed lots to add into this Patti.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPickerOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Picker Filters */}
            <div className="p-3.5 sm:p-4 border-b border-slate-100 space-y-2.5 bg-white">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    placeholder="Search Lot, Agent, Sub-User, Mark..."
                    className="w-full pl-9 pr-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsPickerCalendarOpen((prev) => !prev)}
                    className="w-full flex items-center justify-between pl-9 pr-8 py-2 text-xs font-semibold bg-slate-50 hover:bg-slate-100/70 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500 cursor-pointer text-left relative transition-colors"
                  >
                    <CalendarIcon className="h-4 w-4 text-indigo-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <span className={`font-mono ${pickerDate ? 'text-slate-900 font-bold' : 'text-slate-500'}`}>
                      {pickerDate || 'All Dates'}
                    </span>
                    {!pickerDate && (
                      <span className="text-[10px] bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded font-bold uppercase border border-indigo-200/70">
                        {pickerDateLotCountMap.size}d
                      </span>
                    )}
                  </button>
                  {pickerDate && (
                    <button
                      type="button"
                      onClick={() => {
                        setPickerDate('');
                        setIsPickerCalendarOpen(false);
                      }}
                      title="Clear date filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer z-10"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {isPickerCalendarOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-20 cursor-default"
                        onClick={() => setIsPickerCalendarOpen(false)}
                      />
                      <div className="absolute left-0 right-0 sm:right-auto sm:left-0 mt-2 z-40 bg-white border border-slate-200 rounded-2xl shadow-xl p-3 sm:p-4 w-full sm:w-72 space-y-3 select-none">
                        {/* Month Header */}
                        <div className="flex justify-between items-center text-xs font-bold text-slate-700">
                          <button
                            type="button"
                            onClick={() =>
                              setPickerCalendarMonth(
                                new Date(pickerCalendarMonth.getFullYear(), pickerCalendarMonth.getMonth() - 1, 1)
                              )
                            }
                            className="p-1 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-800 font-mono cursor-pointer"
                          >
                            &larr;
                          </button>
                          <span>
                            {pickerCalendarMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPickerCalendarMonth(
                                new Date(pickerCalendarMonth.getFullYear(), pickerCalendarMonth.getMonth() + 1, 1)
                              )
                            }
                            className="p-1 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-800 font-mono cursor-pointer"
                          >
                            &rarr;
                          </button>
                        </div>

                        {/* Day Labels */}
                        <div className="grid grid-cols-7 gap-1 text-[10px] text-center font-bold text-slate-400 uppercase tracking-wider">
                          <span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span>
                        </div>

                        {/* Day Cells */}
                        <div className="grid grid-cols-7 gap-1 text-xs">
                          {(() => {
                            const year = pickerCalendarMonth.getFullYear();
                            const month = pickerCalendarMonth.getMonth();
                            const totalDays = new Date(year, month + 1, 0).getDate();
                            const startOffset = new Date(year, month, 1).getDay();
                            const cells = [];

                            for (let i = 0; i < startOffset; i++) {
                              cells.push(<div key={`picker-pad-${i}`} className="w-8 h-8" />);
                            }

                            for (let day = 1; day <= totalDays; day++) {
                              const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                              const lotCount = pickerDateLotCountMap.get(dateStr) || 0;
                              const hasLots = lotCount > 0;
                              const isSelected = pickerDate === dateStr;

                              let cellStyle = 'hover:bg-slate-100 text-slate-700';
                              if (isSelected) {
                                cellStyle = 'bg-emerald-600 text-white font-bold shadow-sm shadow-emerald-600/20';
                              } else if (hasLots) {
                                cellStyle =
                                  'bg-indigo-50/90 text-indigo-900 font-bold border border-indigo-200/80 hover:bg-indigo-100';
                              }

                              cells.push(
                                <button
                                  key={dateStr}
                                  type="button"
                                  onClick={() => {
                                    setPickerDate(dateStr);
                                    setIsPickerCalendarOpen(false);
                                  }}
                                  title={hasLots ? `${lotCount} ${lotCount === 1 ? 'lot' : 'lots'}` : undefined}
                                  className={`w-8 h-8 flex flex-col items-center justify-center relative transition-all rounded-lg font-mono text-[11px] cursor-pointer ${cellStyle}`}
                                >
                                  <span>{day}</span>
                                  {hasLots && !isSelected && (
                                    <span className="w-1.5 h-1.5 bg-indigo-600 rounded-full absolute bottom-0.5" />
                                  )}
                                </button>
                              );
                            }
                            return cells;
                          })()}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[10px] font-bold">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setPickerDate('');
                                setIsPickerCalendarOpen(false);
                              }}
                              className="px-2 py-1 bg-slate-100 text-slate-600 rounded hover:bg-slate-200 cursor-pointer"
                            >
                              Clear
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const today = getTodayISTString();
                                setPickerDate(today);
                                setPickerCalendarMonth(getISTDate());
                                setIsPickerCalendarOpen(false);
                              }}
                              className="px-2 py-1 bg-emerald-50 text-emerald-800 rounded hover:bg-emerald-100 cursor-pointer"
                            >
                              Today
                            </button>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[10px] text-indigo-700 font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                            <span>Has lots</span>
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>
                <select
                  value={pickerColdStorage}
                  onChange={(e) => setPickerColdStorage(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                >
                  <option value="">All Cold Storages</option>
                  {availableColdStorages.map((cs) => (
                    <option key={cs} value={cs}>
                      {cs}
                    </option>
                  ))}
                </select>
                <select
                  value={pickerMark}
                  onChange={(e) => setPickerMark(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                >
                  <option value="">All Marks</option>
                  {availableMarks.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pickerWeighedOnly}
                      onChange={(e) => setPickerWeighedOnly(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                    />
                    <span>Weighed lots only</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pickerHideAssigned}
                      onChange={(e) => setPickerHideAssigned(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                    />
                    <span>Hide locked lots (already in saved Pattis)</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleSelectAllVisiblePicker}
                  className="text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer"
                >
                  Toggle Select All Visible ({filteredPickerTxs.length})
                </button>
              </div>
            </div>

            {/* Picker Table */}
            <div className="overflow-auto flex-grow">
              {filteredPickerTxs.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No matching ledger lots found. Try clearing filters or unchecking "Weighed lots only".
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                    <tr>
                      <th className="py-2.5 px-3 w-10 text-center">Pick</th>
                      <th className="py-2.5 px-3">Lot</th>
                      <th className="py-2.5 px-3">Mark</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Sub-User / Agent</th>
                      <th className="py-2.5 px-3">Cold Storage</th>
                      <th className="py-2.5 px-3 text-right">Bags</th>
                      <th className="py-2.5 px-3 text-right">Quintals</th>
                      <th className="py-2.5 px-3 text-right">Rate</th>
                      <th className="py-2.5 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPickerTxs.map((tx) => {
                      const alreadyInCurrent = currentItemTxIds.has(tx.transactionId);
                      const savedPattiBadge = lotToSavedPattiMap.get(tx.transactionId);
                      const isLocked = Boolean(savedPattiBadge);
                      const isDisabled = alreadyInCurrent || isLocked;
                      const summary = getTransactionWeightSummary(tx, taram, bagCostPerBag);
                      const quintals = summary.isWeighed ? kgToTruncatedQuintals(summary.netWeight).toFixed(2) : '-';
                      const isChecked = pickerSelectedIds.has(tx.transactionId);
                      return (
                        <tr
                          key={tx.transactionId}
                          onClick={() => !isDisabled && handleTogglePickerId(tx.transactionId)}
                          title={isLocked ? `Locked in ${savedPattiBadge}` : undefined}
                          className={`transition-colors ${
                            isDisabled
                              ? 'bg-slate-50/80 text-slate-400 cursor-not-allowed'
                              : isChecked
                                ? 'bg-indigo-50/70 cursor-pointer'
                                : 'hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <td className="py-2 px-3 text-center">
                            {alreadyInCurrent ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-500 mx-auto" />
                            ) : isLocked ? (
                              <Lock className="h-4 w-4 text-rose-500 mx-auto" />
                            ) : (
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {}}
                                className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                              />
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-900">#{tx.lot}</td>
                          <td className="py-2 px-3 font-bold">{tx.mark}</td>
                          <td className="py-2 px-3 font-mono text-slate-600">{tx.date}</td>
                          <td className="py-2 px-3">
                            <span className="font-semibold text-slate-800 block">
                              {tx.subUserName || '-'}
                            </span>
                            <span className="text-[10px] text-slate-500 block truncate max-w-[180px]">
                              {tx.agent}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-sky-700 font-medium">
                            {tx.coldStorageName || '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">{summary.totalBags}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                            {quintals}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">{summary.effectiveRate}</td>
                          <td className="py-2 px-3 text-right">
                            {alreadyInCurrent ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-700">
                                Added
                              </span>
                            ) : savedPattiBadge ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-700">
                                <Lock className="h-2.5 w-2.5" />
                                Locked • {savedPattiBadge}
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-slate-400">Available</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-200">
              <span className="text-xs font-semibold text-slate-600">
                {pickerSelectedIds.size} {pickerSelectedIds.size === 1 ? 'lot' : 'lots'} selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPickerOpen(false)}
                  className="px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAddSelectedFromPicker}
                  disabled={pickerSelectedIds.size === 0}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  Add Selected ({pickerSelectedIds.size})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Print & Preview Portal */}
      <PattiPrintSheet
        coldStorageName={coldStorageName}
        date={pattiDate}
        bondNumber={bondNumber}
        khana={khana}
        bagCostPerBag={bagCostPerBag}
        totalExpenses={totalExpenses}
        expenses={expenses}
        lorryFreightKmm={lorryFreightKmm}
        lorryFreightCl={lorryFreightCl}
        showColdColumn={showColdColumn}
        items={items}
        isPreviewOpen={isPreviewOpen}
        isPrinting={isPrinting}
        onClosePreview={() => setIsPreviewOpen(false)}
        onTriggerPrint={handleTriggerPrint}
      />
    </div>
  );
};
