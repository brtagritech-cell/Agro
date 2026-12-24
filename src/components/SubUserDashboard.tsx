import React, { useState, useRef, useEffect } from 'react';
import { 
  FileSpreadsheet, 
  Weight, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  LogOut, 
  Inbox,
  RefreshCw,
  Scale,
  X,
  Plus,
  Trash2,
  AlertTriangle,
  ArrowRight,
  Check,
  Eye,
  User,
  Users,
  Snowflake,
  Camera,
  Image as ImageIcon,
  Search
} from 'lucide-react';
import { type Transaction, isGoogleSheetsEnabled, getCurrentTenant } from '../services/sheetService';
import { ViewWeightDetailsModal } from './ViewWeightDetailsModal';
import { CameraCaptureModal } from './CameraCaptureModal';
import { MAX_BAG_WEIGHT_KG } from '../services/ocrService';

const getFirstThreeDigits = (num: number): number => {
  const intPartStr = Math.floor(num).toString();
  if (intPartStr.length >= 3) {
    return parseInt(intPartStr.slice(0, 3), 10);
  }
  return num;
};

interface SubUserDashboardProps {
  transactions: Transaction[];
  onUpdateWeight: (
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
  ) => Promise<{ success: boolean; message: string }>;
  onRefresh: () => void;
  isLoading: boolean;
  onLogout: () => void;
  subUserName?: string;
}

export const SubUserDashboard: React.FC<SubUserDashboardProps> = ({
  transactions,
  onUpdateWeight,
  onRefresh,
  isLoading,
  onLogout,
  subUserName = ''
}) => {
  // Modal states
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [confirmingTx, setConfirmingTx] = useState<Transaction | null>(null);
  const [step, setStep] = useState<'entry' | 'confirm'>('entry');
  
  // Weights array state
  const [bagWeights, setBagWeights] = useState<string[]>([]);
  
  const currentTenant = getCurrentTenant();
  const bagCost = currentTenant?.bagCost ?? 25;
  const taram = currentTenant?.taram ?? 1.100;

  // Re-confirmation states
  const [confirmedRate, setConfirmedRate] = useState('');
  const [confirmedMark, setConfirmedMark] = useState<string>((currentTenant?.marks || [])[0] || 'BRT');
  const [rateReason, setRateReason] = useState('');

  // Mobile / Tablet Camera & Gallery Scanner states
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [cameraInitialMode, setCameraInitialMode] = useState<'camera' | 'gallery'>('camera');
  const [cameraBagIdx, setCameraBagIdx] = useState<number | undefined>(undefined);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  useEffect(() => {
    if (currentTenant?.marks && currentTenant.marks.length > 0) {
      setConfirmedMark(currentTenant.marks[0]);
    }
  }, [currentTenant.subUrl]);
  
  // Submit states
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => {
      setFeedback(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  
  // Ref for scrollable bag weights list container
  const listRef = useRef<HTMLDivElement>(null);

  // Get today's local date string in YYYY-MM-DD format
  const getTodayDateString = () => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const todayStr = getTodayDateString();

  // Filter transactions for that particular date only
  const todayTransactions = transactions.filter(tx => tx.date === todayStr);

  // Sort today's transactions: open (no weight) on top, completed (has weight) on bottom.
  const sortedTodayTransactions = [...todayTransactions].sort((a, b) => {
    const aHasWeight = !!(a.weight && a.weight.trim() !== '');
    const bHasWeight = !!(b.weight && b.weight.trim() !== '');
    if (aHasWeight && !bHasWeight) return 1;  // a (completed) goes down
    if (!aHasWeight && bHasWeight) return -1; // a (open) goes up
    return 0;
  });

  // Count pending transactions for today (no weight recorded yet)
  const pendingTodayCount = todayTransactions.filter(tx => !tx.weight || tx.weight.trim() === '').length;

  const normalizeMark = (markStr: string): string => {
    const clean = (markStr || '').toUpperCase().trim();
    if (currentTenant?.marks && currentTenant.marks.includes(clean)) {
      return clean;
    }
    return (currentTenant?.marks || [])[0] || 'BRT';
  };

  const openWeightModal = async (tx: Transaction) => {
    // Safety check if already locked by someone else
    if (tx.lockedBy && tx.lockedBy !== subUserName) {
      alert(`${tx.lockedBy} is already working on this lot.`);
      return;
    }

    // Call API to set lock status
    const res = await onUpdateWeight(
      tx.transactionId,
      undefined, // weight
      undefined, // rate
      undefined, // rateReason
      undefined, // bags
      undefined, // mark
      undefined, // totalValue
      subUserName // lockedBy
    );

    if (res.success) {
      setSelectedTx(tx);
      // Initialize bag list starting with just 1 bag
      setBagWeights(['']);
      setConfirmedRate(tx.rate.toString());
      setConfirmedMark(normalizeMark(tx.mark));
      setRateReason('');
      setCapturedImage(tx.weightImage || null);
      setPreviewImage(null);
      setFeedback(null);
      setIsSaving(false);
      setStep('entry');
      onRefresh(); // Refresh parent queue to immediately sync and reflect lock
    } else {
      alert('Could not lock the transaction: ' + res.message);
    }
  };

  const closeWeightModal = async () => {
    if (selectedTx) {
      // Clear lock status
      await onUpdateWeight(
        selectedTx.transactionId,
        undefined, // weight
        undefined, // rate
        undefined, // rateReason
        undefined, // bags
        undefined, // mark
        undefined, // totalValue
        "" // clear lockedBy
      );
    }
    setSelectedTx(null);
    setCapturedImage(null);
    setPreviewImage(null);
    setIsCameraOpen(false);
    setStep('entry');
    onRefresh(); // Refresh queue on release
  };

  const openScanner = (mode: 'camera' | 'gallery' = 'camera', idx?: number) => {
    setCameraInitialMode(mode);
    setCameraBagIdx(idx);
    setIsCameraOpen(true);
  };

  const handleCameraCapture = (data: { weight: string; image: string; allWeights?: string[] }) => {
    setCapturedImage(data.image);

    // If multiple bag weights detected from weighing slip/receipt
    if (data.allWeights && data.allWeights.length > 1) {
      setBagWeights(data.allWeights);
      const gross = data.allWeights.reduce((sum, w) => sum + (parseFloat(w) || 0), 0);
      setFeedback({
        success: true,
        message: `Extracted all ${data.allWeights.length} bag weights from weighing slip! Total Gross: ${gross.toFixed(3)} kg. Slip photo attached.`
      });
      return;
    }

    // Single weight application
    const targetIdx = cameraBagIdx !== undefined 
      ? cameraBagIdx 
      : (bagWeights.findIndex(w => !w.trim()) !== -1 ? bagWeights.findIndex(w => !w.trim()) : bagWeights.length - 1);
    
    const validIdx = targetIdx >= 0 ? targetIdx : 0;

    setBagWeights(prev => {
      const next = [...prev];
      while (next.length <= validIdx) {
        next.push('');
      }
      next[validIdx] = data.weight;
      return next;
    });

    setFeedback({
      success: true,
      message: `Extracted ${data.weight} kg for Bag #${validIdx + 1}! Scale photo attached.`
    });
  };

  const handleAddBagRow = () => {
    // Check if any existing weights are invalid (.123, .234, .185, etc)
    const hasInvalidWeights = bagWeights.some(isWeightInvalid);
    if (hasInvalidWeights) {
      const firstInvalidIdx = bagWeights.findIndex(isWeightInvalid);
      setFeedback({ 
        success: false, 
        message: `Cannot add a new bag. Please correct invalid weight in Bag #${firstInvalidIdx + 1} (must be <= ${MAX_BAG_WEIGHT_KG}.000 kg and like .100, .200, .300).` 
      });
      
      // Auto-scroll to the first invalid row
      if (firstInvalidIdx !== -1 && listRef.current) {
        const children = listRef.current.children;
        if (children && children[firstInvalidIdx]) {
          children[firstInvalidIdx].scrollIntoView({ behavior: 'smooth', block: 'center' });
          const input = children[firstInvalidIdx].querySelector('input');
          if (input) input.focus();
        }
      }
      return;
    }
    setFeedback(null);

    setBagWeights(prev => [...prev, '']);
    setTimeout(() => {
      if (listRef.current) {
        listRef.current.scrollTo({
          top: listRef.current.scrollHeight,
          behavior: 'smooth'
        });
      }
    }, 60);
  };

  const handleRemoveBagRow = (idxToRemove: number) => {
    setBagWeights(prev => prev.filter((_, idx) => idx !== idxToRemove));
  };

  const handleWeightChange = (idx: number, value: string) => {
    setBagWeights(prev => {
      const next = [...prev];
      next[idx] = value;
      return next;
    });
  };

  const handleWeightBlur = (idx: number) => {
    const value = bagWeights[idx];
    if (!value.trim()) return;
    
    const num = parseFloat(value);
    if (!isNaN(num) && num > 0 && num <= MAX_BAG_WEIGHT_KG && /^\d+(\.[0-9]0*)?$/.test(value.trim())) {
      setBagWeights(prev => {
        const next = [...prev];
        next[idx] = num.toFixed(3);
        return next;
      });
      setFeedback(null);
    } else {
      // It has decimal format issues or is out of range!
      setFeedback({
        success: false,
        message: `Bag #${idx + 1} has an invalid weight. Weights must be <= ${MAX_BAG_WEIGHT_KG}.000 kg and only allow decimals like .100, .200.`
      });
      // Auto-scroll directly to center this specific row
      setTimeout(() => {
        if (listRef.current) {
          const children = listRef.current.children;
          if (children && children[idx]) {
            children[idx].scrollIntoView({ behavior: 'smooth', block: 'center' });
            const input = children[idx].querySelector('input');
            if (input) input.focus();
          }
        }
      }, 50);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddBagRow();
    }
  };

  const isWeightInvalid = (w: string): boolean => {
    if (!w.trim()) return false;
    const num = parseFloat(w);
    // Reject weights above MAX_BAG_WEIGHT_KG (70.000 kg) as invalid
    if (isNaN(num) || num <= 0 || num > MAX_BAG_WEIGHT_KG) return true;
    return !/^\d+(\.[0-9]0*)?$/.test(w.trim());
  };

  const handleProceedToConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    
    // Validate that all bag weight fields are populated
    const hasEmptyWeights = bagWeights.some(w => !w.trim());
    if (hasEmptyWeights) {
      const firstEmptyIdx = bagWeights.findIndex(w => !w.trim());
      setFeedback({ success: false, message: `All added bag rows must have weight entries. Check Bag #${firstEmptyIdx + 1}.` });
      
      // Auto-scroll to the first empty row
      if (firstEmptyIdx !== -1 && listRef.current) {
        const children = listRef.current.children;
        if (children && children[firstEmptyIdx]) {
          children[firstEmptyIdx].scrollIntoView({ behavior: 'smooth', block: 'center' });
          const input = children[firstEmptyIdx].querySelector('input');
          if (input) input.focus();
        }
      }
      return;
    }

    // Validate weights format (multiples of 0.1, max MAX_BAG_WEIGHT_KG)
    const hasInvalidWeights = bagWeights.some(isWeightInvalid);
    if (hasInvalidWeights) {
      const firstInvalidIdx = bagWeights.findIndex(isWeightInvalid);
      setFeedback({ 
        success: false, 
        message: `Please correct invalid weight in Bag #${firstInvalidIdx + 1} (must be <= ${MAX_BAG_WEIGHT_KG}.000 kg and only allow decimals like .100, .200).` 
      });

      // Auto-scroll to the first invalid row
      if (firstInvalidIdx !== -1 && listRef.current) {
        const children = listRef.current.children;
        if (children && children[firstInvalidIdx]) {
          children[firstInvalidIdx].scrollIntoView({ behavior: 'smooth', block: 'center' });
          const input = children[firstInvalidIdx].querySelector('input');
          if (input) input.focus();
        }
      }
      return;
    }

    // Format all weights to 3 decimal places
    const formatted = bagWeights.map(w => {
      const num = parseFloat(w);
      return num.toFixed(3);
    });
    setBagWeights(formatted);
    
    setStep('confirm');
  };

  const handleConfirmSave = async () => {
    if (!selectedTx) return;
    setFeedback(null);

    const parsedRate = parseFloat(confirmedRate);
    if (isNaN(parsedRate) || parsedRate <= 0) {
      setFeedback({ success: false, message: 'Rate must be a decimal value greater than 0.' });
      return;
    }

    // Rate validation checks
    const isRateChanged = Math.abs(parsedRate - selectedTx.rate) > 0.001;
    if (isRateChanged && !rateReason) {
      setFeedback({ success: false, message: 'Please select a reason for the rate modification.' });
      return;
    }

    setIsSaving(true);
    
    // Format each bag weight to 1 decimal place, then pad to 3 decimal places (e.g. 23.100)
    const formattedWeights = bagWeights.map(w => {
      const val = parseFloat(w) || 0;
      const rounded = Math.round(val * 10) / 10;
      return rounded.toFixed(3);
    });

    // Calculate total weight sum of formatted values (Gross Weight)
    const grossWeight = formattedWeights.reduce((sum, w) => sum + parseFloat(w), 0);
    const bagsCount = bagWeights.length;
    const bagsWeight = bagsCount * taram; // Bags Weight = bagsCount * taram
    const netWeight = Math.max(0, grossWeight - bagsWeight); // Net weight = Gross weight - Bags Weight
    const grossAmount = (netWeight * getFirstThreeDigits(parsedRate)) + (bagCost * bagsCount); // Net Gross Amount = (Net weight * Rate) + (Bag Cost * bagsCount)

    // Serialize weight breakdown: "150.600 kg [50.200, 50.100, 50.300]"
    const serializedWeights = `${grossWeight.toFixed(3)} kg [${formattedWeights.join(', ')}]`;

    // Bags / Mark comparison states
    const finalBags = bagWeights.length;
    const finalMark = confirmedMark;

    const res = await onUpdateWeight(
      selectedTx.transactionId, 
      serializedWeights, 
      parsedRate, 
      rateReason || undefined,
      finalBags,
      finalMark,
      grossAmount, // Pass Gross Amount as totalValue override
      "", // Clear lock status on save!
      subUserName,
      new Date().toISOString(),
      grossWeight,
      bagsWeight,
      netWeight,
      grossAmount,
      capturedImage || undefined
    );

    setIsSaving(false);
    setFeedback({ success: res.success, message: res.message });

    if (res.success) {
      setTimeout(() => {
        setSelectedTx(null); // Clear selectedTx directly without triggering closeWeightModal double-unlock call
        setStep('entry');
        onRefresh();
      }, 1200);
    }
  };

  const formatINR = (val: number | undefined | null) => {
    const num = (val === undefined || val === null || isNaN(val)) ? 0 : val;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR'
    }).format(num);
  };

  // Mismatches validations
  const isBagsMismatch = selectedTx ? bagWeights.length !== selectedTx.bags : false;
  const isRateMismatch = selectedTx ? Math.abs(parseFloat(confirmedRate || '0') - selectedTx.rate) > 0.001 : false;
  const isMarkMismatch = selectedTx ? confirmedMark !== selectedTx.mark : false;
  const hasAnyMismatch = isBagsMismatch || isRateMismatch || isMarkMismatch;

  // Viewing details modal state
  const [viewingTx, setViewingTx] = useState<Transaction | null>(null);
  const [activeQueueFilter, setActiveQueueFilter] = useState<'all' | 'pending' | 'completed'>('pending');
  const [selectedSubUserFilter, setSelectedSubUserFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const queueListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (queueListRef.current) {
      queueListRef.current.scrollTop = 0;
    }
  }, [activeQueueFilter, selectedSubUserFilter, searchQuery]);

  // Prevent background scrolling when modal is active
  useEffect(() => {
    if (selectedTx || viewingTx || confirmingTx) {
      const originalStyle = window.getComputedStyle(document.body).overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalStyle;
      };
    }
  }, [selectedTx, viewingTx, confirmingTx]);

  // Handle Escape key to close confirmation modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && confirmingTx) {
        setConfirmingTx(null);
      }
    };
    if (confirmingTx) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [confirmingTx]);

  // Sum of bags logged by this subuser today
  const totalBagsLoggedToday = todayTransactions
    .filter(tx => tx.subUserName === subUserName && tx.weight && tx.weight.trim() !== '')
    .reduce((sum, tx) => sum + tx.bags, 0);

  const completedTodayCount = todayTransactions.filter(tx => tx.weight && tx.weight.trim() !== '').length;

  // Compute unique sub-users from tenant configuration and transaction logs
  const branchSubUsers = currentTenant?.subUsers || [];
  const loggedSubUsersFromTxs = todayTransactions
    .map(tx => tx.subUserName)
    .filter((u): u is string => Boolean(u && u.trim() !== ''));

  const allKnownSubUsers = Array.from(
    new Set([...branchSubUsers, ...loggedSubUsersFromTxs])
  );

  const pendingLotsCount = todayTransactions.filter(tx => !tx.weight || tx.weight.trim() === '').length;
  const unassignedLoggedCount = todayTransactions.filter(
    tx => tx.weight && tx.weight.trim() !== '' && (!tx.subUserName || tx.subUserName.trim() === '')
  ).length;

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const displayTransactions = sortedTodayTransactions.filter(tx => {
    const hasWeight = !!(tx.weight && tx.weight.trim() !== '');
    if (activeQueueFilter === 'pending' && hasWeight) return false;
    if (activeQueueFilter === 'completed' && !hasWeight) return false;
    
    // In 'all' mode: secondary subuser filter applies
    if (activeQueueFilter === 'all' && selectedSubUserFilter !== 'all') {
      if (selectedSubUserFilter === '__pending__' && hasWeight) {
        return false;
      }
      if (selectedSubUserFilter === '__unassigned__' && !(hasWeight && (!tx.subUserName || tx.subUserName.trim() === ''))) {
        return false;
      }
      if (
        selectedSubUserFilter !== '__pending__' &&
        selectedSubUserFilter !== '__unassigned__' &&
        !(hasWeight && tx.subUserName?.toLowerCase() === selectedSubUserFilter.toLowerCase())
      ) {
        return false;
      }
    }

    if (normalizedQuery) {
      const lotText = `lot ${tx.lot || ''}`.toLowerCase();
      const bagsText = `${tx.bags ?? ''} bags`.toLowerCase();
      const matchesSearch =
        lotText.includes(normalizedQuery) ||
        (tx.lot || '').toLowerCase().includes(normalizedQuery) ||
        (tx.transactionId || '').toLowerCase().includes(normalizedQuery) ||
        (tx.agent || '').toLowerCase().includes(normalizedQuery) ||
        (tx.mark || '').toLowerCase().includes(normalizedQuery) ||
        (tx.storageType || '').toLowerCase().includes(normalizedQuery) ||
        (tx.coldStorageName || '').toLowerCase().includes(normalizedQuery) ||
        (tx.subUserName || '').toLowerCase().includes(normalizedQuery) ||
        (tx.lockedBy || '').toLowerCase().includes(normalizedQuery) ||
        (tx.date || '').toLowerCase().includes(normalizedQuery) ||
        (tx.weight || '').toLowerCase().includes(normalizedQuery) ||
        bagsText.includes(normalizedQuery) ||
        String(tx.rate ?? '').toLowerCase().includes(normalizedQuery);
      if (!matchesSearch) return false;
    }
    
    return true;
  });

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 sm:space-y-6 p-1 sm:p-2 pb-12 overflow-x-clip">
      
      {/* Sub-User Terminal Header */}
      <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-100 shadow-soft flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          <div className="h-11 w-11 sm:h-14 sm:w-14 bg-emerald-50 rounded-2xl flex items-center justify-center text-emerald-600 shadow-sm border border-emerald-100 shrink-0">
            <FileSpreadsheet className="h-5 w-5 sm:h-7 sm:w-7" />
          </div>
          <div className="min-w-0">
            {/* Top Tagline: AgroSync & Branch Sub-User Terminal */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider">
                AgroSync
              </span>
              <span className="text-slate-300">•</span>
              <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                Sub-User Terminal {currentTenant?.subUrl ? `(${currentTenant.subUrl})` : ''}
              </span>
            </div>

            {/* Company Name (Displayed Big in Size) */}
            {currentTenant?.companyName && (
              <h1 className="text-lg sm:text-2xl font-black text-emerald-800 tracking-tight leading-tight mt-1">
                {currentTenant.companyName}
              </h1>
            )}
            
            {/* Sub-User Login Name & Connection Status */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-1.5 sm:mt-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-bold text-slate-500 uppercase tracking-wider">Sub-User:</span>
                <span className="text-base sm:text-xl font-black text-emerald-800 bg-emerald-50/90 px-3 py-0.5 rounded-xl border border-emerald-200/80 shadow-2xs font-mono flex items-center gap-1.5">
                  <User className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600" />
                  {subUserName || 'Sub-User'}
                </span>
              </div>

              <span className={`inline-flex items-center gap-1.5 text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wider font-mono ${
                isGoogleSheetsEnabled() 
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}>
                {isGoogleSheetsEnabled() ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>CONNECTED</span>
                  </>
                ) : (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span>MOCK MODE</span>
                  </>
                )}
              </span>
            </div>
          </div>
        </div>
        
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={onRefresh}
            disabled={isLoading}
            className="p-2 text-slate-500 hover:text-emerald-700 bg-slate-50 hover:bg-emerald-50 rounded-xl transition-all border border-slate-200/50"
            title="Refresh Queue"
          >
            <RefreshCw className={`h-4 w-4 sm:h-4.5 sm:w-4.5 ${isLoading ? 'animate-spin text-emerald-600' : ''}`} />
          </button>
          
          <button
            onClick={onLogout}
            className="p-2 text-slate-500 hover:text-rose-600 bg-slate-50 hover:bg-rose-50 rounded-xl transition-all border border-slate-200/50"
            title="Log Out"
          >
            <LogOut className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </button>
        </div>
      </div>

      {/* Supabase Sync Warning Banner */}
      {!isGoogleSheetsEnabled() && (
        <div className="p-3.5 sm:p-4 bg-amber-50/60 border border-amber-100/80 text-amber-800 rounded-2xl flex items-start gap-2.5 sm:gap-3 text-xs leading-relaxed shadow-soft">
          <AlertTriangle className="h-4.5 w-4.5 sm:h-5 sm:w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-bold text-amber-900">Local Mock Mode (Offline)</p>
            <p className="text-amber-700 font-medium">
              You are currently offline or in local mock database mode. Weight updates will not be shared with the owner. 
              Please ask the owner to configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to sync your device.
            </p>
          </div>
        </div>
      )}

      {/* Queue Progress Summary Cards / Filter Tabs */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
        {/* Pending Operations Card */}
        <button
          type="button"
          onClick={() => setActiveQueueFilter(prev => prev === 'pending' ? 'all' : 'pending')}
          className={`p-3.5 sm:p-5 rounded-xl sm:rounded-2xl transition-all flex items-center justify-between text-left cursor-pointer border ${
            activeQueueFilter === 'pending'
              ? 'bg-gradient-to-r from-emerald-700 to-emerald-800 text-white ring-2 ring-emerald-400 shadow-md scale-[1.01]'
              : 'bg-gradient-to-r from-emerald-600 to-emerald-700 text-white shadow-soft hover:shadow-md'
          }`}
          title="Click to view pending lots"
        >
          <div className="space-y-0.5 sm:space-y-1">
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-emerald-100 flex items-center gap-1.5">
              <span>Pending Operations</span>
              {activeQueueFilter === 'pending' && (
                <span className="bg-white/20 text-[8px] px-1 py-0.2 rounded font-mono font-bold">FILTER ON</span>
              )}
            </span>
            <span className="block text-lg sm:text-xl font-bold font-mono">{pendingTodayCount} Lots</span>
          </div>
          <div className="bg-emerald-500/30 p-1.5 sm:p-2 rounded-xl border border-emerald-400/20 backdrop-blur-xs shrink-0">
            <Weight className="h-4.5 w-4.5 sm:h-5 sm:w-5 text-emerald-100" />
          </div>
        </button>

        {/* Total Bags Logged Today Card */}
        <button
          type="button"
          onClick={() => setActiveQueueFilter(prev => prev === 'completed' ? 'all' : 'completed')}
          className={`p-3.5 sm:p-5 rounded-xl sm:rounded-2xl transition-all flex items-center justify-between text-left cursor-pointer border ${
            activeQueueFilter === 'completed'
              ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400 shadow-md scale-[1.01]'
              : 'bg-white border-slate-100 shadow-soft hover:border-slate-200'
          }`}
          title="Click to view bags weights details logged today"
        >
          <div className="space-y-0.5 sm:space-y-1">
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <span>Bags Logged Today</span>
              {activeQueueFilter === 'completed' && (
                <span className="bg-emerald-200 text-emerald-900 text-[8px] px-1 py-0.2 rounded font-mono font-bold">FILTER ON</span>
              )}
            </span>
            <span className="block text-lg sm:text-xl font-bold font-mono text-slate-800">{totalBagsLoggedToday} Bags</span>
          </div>
          <div className="bg-slate-50 p-1.5 sm:p-2 rounded-xl border border-slate-200/50 shrink-0">
            <Inbox className="h-4.5 w-4.5 sm:h-5 sm:w-5 text-emerald-600" />
          </div>
        </button>
      </div>

      {/* Rows list queue */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Tasks Queue</h3>
            {activeQueueFilter !== 'all' ? (
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                Filtered: {activeQueueFilter === 'pending' ? 'Pending Lots' : 'Completed Logged Bags'}
              </span>
            ) : selectedSubUserFilter !== 'all' ? (
              <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-200">
                Filtered by Sub-User: {selectedSubUserFilter === '__pending__' ? 'Pending Lots' : selectedSubUserFilter === '__unassigned__' ? 'Unassigned' : selectedSubUserFilter}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5 text-[11px]">
            {/* 1. Pending (FIRST) */}
            <button
              type="button"
              onClick={() => {
                setActiveQueueFilter('pending');
                setSelectedSubUserFilter('all');
              }}
              className={`px-2.5 py-1 sm:px-3 sm:py-1 rounded-lg font-bold transition-all cursor-pointer ${
                activeQueueFilter === 'pending'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              Pending ({pendingTodayCount})
            </button>

            {/* 2. Logged (SECOND) */}
            <button
              type="button"
              onClick={() => {
                setActiveQueueFilter('completed');
                setSelectedSubUserFilter('all');
              }}
              className={`px-2.5 py-1 sm:px-3 sm:py-1 rounded-lg font-bold transition-all cursor-pointer ${
                activeQueueFilter === 'completed'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              Logged ({completedTodayCount})
            </button>

            {/* 3. All (LAST) */}
            <button
              type="button"
              onClick={() => setActiveQueueFilter('all')}
              className={`px-2.5 py-1 sm:px-3 sm:py-1 rounded-lg font-bold transition-all cursor-pointer ${
                activeQueueFilter === 'all'
                  ? 'bg-slate-800 text-white shadow-xs'
                  : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              All ({sortedTodayTransactions.length})
            </button>
          </div>
        </div>

        {/* Queue Search Bar (sticky on mobile so everything else scrolls underneath it) */}
        <div className="sticky top-0 z-30 -mx-3 px-3 py-2 bg-[#F8F9FA]/95 backdrop-blur-md sm:static sm:z-auto sm:mx-0 sm:px-0 sm:py-0 sm:bg-transparent sm:backdrop-blur-none">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Lot, Transaction ID, Agent, Mark, Cold Storage, Bags..."
              aria-label="Search tasks queue"
              className={`w-full pl-10 ${searchQuery ? 'pr-28' : 'pr-4'} py-2 sm:py-2.5 bg-white border border-slate-200 rounded-xl shadow-sm sm:shadow-2xs focus:bg-white focus:border-emerald-500 text-xs sm:text-sm font-medium text-slate-700 placeholder:text-slate-400 transition-all`}
            />
            {searchQuery && (
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                <span className="text-[10px] font-bold font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                  {displayTransactions.length} found
                </span>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-all cursor-pointer"
                  title="Clear search"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Secondary Sub-User Breakdown Filter (shown when All is selected) */}
        {activeQueueFilter === 'all' && (
          <div className="bg-slate-50/90 p-2.5 sm:p-3 rounded-2xl border border-slate-200/70 space-y-2 animate-fade-in">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-slate-500 font-bold text-[10px] sm:text-[11px] uppercase tracking-wider pl-0.5">
                <Users className="h-3.5 w-3.5 text-slate-400" />
                <span>Filter By Sub-User (Lots Logged):</span>
              </div>
              {selectedSubUserFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedSubUserFilter('all')}
                  className="text-[10px] font-bold text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Reset to All Lots
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setSelectedSubUserFilter('all')}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  selectedSubUserFilter === 'all'
                    ? 'bg-slate-800 text-white shadow-xs'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80 shadow-2xs'
                }`}
              >
                <span>All Sub-Users</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                  selectedSubUserFilter === 'all' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}>
                  {sortedTodayTransactions.length} lots
                </span>
              </button>

              {allKnownSubUsers.map((user) => {
                const count = todayTransactions.filter(
                  tx => tx.subUserName?.toLowerCase() === user.toLowerCase() && tx.weight && tx.weight.trim() !== ''
                ).length;
                const isSelected = selectedSubUserFilter.toLowerCase() === user.toLowerCase();
                return (
                  <button
                    key={user}
                    type="button"
                    onClick={() => setSelectedSubUserFilter(isSelected ? 'all' : user)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-300'
                        : 'bg-white text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200/80 shadow-2xs'
                    }`}
                  >
                    <User className={`h-3 w-3 ${isSelected ? 'text-white' : 'text-slate-400'}`} />
                    <span>{user}</span>
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                      isSelected
                        ? 'bg-white/25 text-white'
                        : count > 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-400'
                    }`}>
                      {count} {count === 1 ? 'lot' : 'lots'}
                    </span>
                  </button>
                );
              })}

              {pendingLotsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedSubUserFilter(selectedSubUserFilter === '__pending__' ? 'all' : '__pending__')}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    selectedSubUserFilter === '__pending__'
                      ? 'bg-amber-600 text-white shadow-xs ring-2 ring-amber-300'
                      : 'bg-white text-slate-700 hover:bg-amber-50 hover:text-amber-800 border border-slate-200/80 shadow-2xs'
                  }`}
                >
                  <Weight className={`h-3 w-3 ${selectedSubUserFilter === '__pending__' ? 'text-white' : 'text-amber-500'}`} />
                  <span>Pending (Unlogged)</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                    selectedSubUserFilter === '__pending__'
                      ? 'bg-white/25 text-white'
                      : 'bg-amber-100 text-amber-800'
                  }`}>
                    {pendingLotsCount} {pendingLotsCount === 1 ? 'lot' : 'lots'}
                  </span>
                </button>
              )}

              {unassignedLoggedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedSubUserFilter(selectedSubUserFilter === '__unassigned__' ? 'all' : '__unassigned__')}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    selectedSubUserFilter === '__unassigned__'
                      ? 'bg-slate-700 text-white shadow-xs'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80 shadow-2xs'
                  }`}
                >
                  <span>Other / Unassigned</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                    selectedSubUserFilter === '__unassigned__' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {unassignedLoggedCount} lots
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {isLoading && sortedTodayTransactions.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center border border-slate-100 shadow-soft">
            <Loader2 className="h-8 w-8 text-emerald-600 animate-spin mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-500">Loading ledger rows...</p>
          </div>
        ) : displayTransactions.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 sm:p-10 text-center border border-slate-100 shadow-soft">
            <Inbox className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <p className="font-semibold text-slate-700 text-sm">
              {normalizedQuery
                ? 'No Matching Lots Found'
                : activeQueueFilter === 'completed' 
                  ? 'No Logged Bags Recorded Yet' 
                  : activeQueueFilter === 'pending' 
                    ? 'No Pending Operations Today' 
                    : selectedSubUserFilter !== 'all'
                      ? `No lots logged by ${selectedSubUserFilter === '__pending__' ? 'pending lots' : selectedSubUserFilter} today`
                      : 'No Lots For Today'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {normalizedQuery
                ? `No lots match "${searchQuery.trim()}" in the current view.`
                : activeQueueFilter === 'completed'
                  ? 'No transactions with completed weight metrics found for today.'
                  : activeQueueFilter === 'pending'
                    ? 'All transactions for today have been completed or none exist.'
                    : 'Check other sub-users or refresh the queue.'}
            </p>
            {(normalizedQuery || activeQueueFilter !== 'all' || selectedSubUserFilter !== 'all') && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                {normalizedQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    Clear Search
                  </button>
                )}
                {(activeQueueFilter !== 'all' || selectedSubUserFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setActiveQueueFilter('all');
                      setSelectedSubUserFilter('all');
                    }}
                    className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    Show All Lots ({sortedTodayTransactions.length})
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div
            ref={queueListRef}
            className="space-y-2 p-0.5 pb-1 sm:max-h-[calc(100dvh-390px)] sm:min-h-[280px] sm:overflow-y-auto sm:overscroll-contain sm:pr-2 sm:touch-pan-y sm:queue-scroll"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            {displayTransactions.map((tx) => {
              const hasWeight = !!(tx.weight && tx.weight.trim() !== '');
              const isLockedByOther = !!(tx.lockedBy && tx.lockedBy !== subUserName);
              return (
                <div 
                  key={tx.transactionId}
                  className={`bg-white p-3.5 sm:p-4 rounded-xl border shadow-soft flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 transition-all duration-200 animate-fade-in ${
                    isLockedByOther
                      ? 'border-amber-200 bg-amber-50/10 opacity-80'
                      : hasWeight 
                        ? 'border-emerald-200/60 bg-emerald-50/10 hover:border-emerald-300' 
                        : 'border-slate-200/60 hover:border-emerald-200'
                  }`}
                >
                  <div className="flex-grow space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className="text-[9px] font-bold font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded uppercase">
                        Lot {tx.lot}
                      </span>
                      <h4 className="font-mono text-xs font-bold text-slate-800 break-all select-all">
                        {tx.transactionId}
                      </h4>
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.2 bg-emerald-50 text-emerald-800 rounded border border-emerald-100/50">
                        {tx.mark}
                      </span>
                      {tx.storageType === 'AC' ? (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 bg-cyan-50 text-cyan-800 rounded border border-cyan-200 flex items-center gap-1" title={tx.coldStorageName ? `Cold Storage: ${tx.coldStorageName}` : 'Cold Storage'}>
                          <Snowflake className="h-2.5 w-2.5 text-cyan-600" />
                          <span>AC{tx.coldStorageName ? ` • ${tx.coldStorageName}` : ''}</span>
                        </span>
                      ) : (
                        <span className="text-[9px] font-medium px-1.5 py-0.2 bg-slate-50 text-slate-500 rounded border border-slate-200/60">
                          NON AC
                        </span>
                      )}
                      {hasWeight && (
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 bg-emerald-100 text-emerald-800 rounded border border-emerald-200 flex items-center gap-1">
                          <Check className="h-3 w-3" /> Done
                        </span>
                      )}
                      {hasWeight && tx.subUserName && (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 bg-slate-100 text-slate-700 rounded border border-slate-200/80 flex items-center gap-1 font-mono">
                          <User className="h-2.5 w-2.5 text-slate-400" />
                          <span>Logged by: {tx.subUserName}</span>
                        </span>
                      )}
                      {isLockedByOther && (
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 bg-amber-100 text-amber-800 rounded border border-amber-200 flex items-center gap-1">
                          🔒 {tx.lockedBy} is working
                        </span>
                      )}
                    </div>
                    
                    <div className="flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-1 text-[11px] text-slate-500 font-medium">
                      <div>Agent: <span className="text-slate-700 font-bold break-words">{tx.agent}</span></div>
                      <div className="hidden sm:inline text-slate-300">•</div>
                      <div>Bags: <span className="text-slate-700 font-bold font-mono">{tx.bags} Bags</span></div>
                      <div className="hidden sm:inline text-slate-300">•</div>
                      <div>Rate: <span className="text-slate-700 font-semibold font-mono">{formatINR(tx.rate)}</span></div>
                      <div className="hidden sm:inline text-slate-300">•</div>
                      <div>Date: <span className="text-slate-700 font-mono">{tx.date}</span>
                        {tx.previousDate && tx.previousDate !== tx.date && (
                          <span className="ml-1.5 inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.2 bg-amber-50 text-amber-800 border border-amber-200 rounded font-mono">
                            Modified (Old: <span className="line-through text-slate-400">{tx.previousDate}</span>)
                          </span>
                        )}
                      </div>
                      {hasWeight && (
                        <>
                          <div className="hidden sm:inline text-slate-300">•</div>
                          <div 
                            onClick={() => setViewingTx(tx)}
                            className="cursor-pointer group flex items-center gap-1 hover:text-emerald-700 transition-colors"
                            title="Click to view detailed bag weights breakdown"
                          >
                            <span>Weight:</span>
                            <span className="text-emerald-700 font-bold font-mono break-all group-hover:underline">
                              {tx.weight}
                            </span>
                            <Eye className="w-3.5 h-3.5 text-emerald-600 inline opacity-70 group-hover:opacity-100 shrink-0" />
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center justify-end w-full sm:w-auto">
                    {hasWeight ? (
                      <button
                        type="button"
                        onClick={() => setViewingTx(tx)}
                        className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-3.5 py-2 font-bold text-xs rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 shadow-2xs active:scale-95 cursor-pointer transition-all"
                        title="Click to view detailed bag weights breakdown"
                      >
                        <Eye className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Weight Added • View Details</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (isLockedByOther) return;
                          setConfirmingTx(tx);
                        }}
                        disabled={isLockedByOther}
                        className={`w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2 font-semibold text-xs rounded-xl shadow-md transition-all ${
                          isLockedByOther
                            ? 'bg-amber-100 border border-amber-200 text-amber-600 cursor-not-allowed shadow-none font-bold'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/10 active:scale-[0.98] cursor-pointer'
                        }`}
                      >
                        <Scale className="h-3.5 w-3.5" />
                        <span>
                          {isLockedByOther ? `${tx.lockedBy} is working` : 'Add Weight'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lot Details Pre-Confirmation Modal before proceeding to Add Weight */}
      {confirmingTx && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          {/* Close tap overlay */}
          <div className="absolute inset-0" onClick={() => setConfirmingTx(null)} />

          <div 
            className="relative w-full max-w-lg bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200/90 flex flex-col overflow-hidden z-10 animate-scale-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/20 shrink-0">
                  <Scale className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-800">Lot Details Confirmation</h3>
                  <p className="text-xs text-slate-500">Review lot information before proceeding to weight entry</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmingTx(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
                title="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 space-y-4">
              {/* Lot Meta Summary Card */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-3 text-xs shadow-2xs">
                {/* Header Row: Lot badge + Mark + Transaction ID */}
                <div className="flex flex-wrap justify-between items-center gap-2 pb-2.5 border-b border-slate-200/70">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-700 bg-slate-200/80 px-2.5 py-1 rounded-md text-xs font-mono uppercase">
                      LOT {confirmingTx.lot}
                    </span>
                    <span className="font-bold uppercase px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md border border-emerald-200 text-xs font-mono">
                      {confirmingTx.mark}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-800 bg-white px-2.5 py-1 rounded-lg border border-slate-200 select-all truncate max-w-[200px] sm:max-w-none">
                    {confirmingTx.transactionId}
                  </span>
                </div>

                {/* Details Grid */}
                <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-slate-600 font-medium text-xs pt-0.5">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Commission Agent</span>
                    <span className="text-slate-800 font-bold text-xs sm:text-sm break-words">{confirmingTx.agent}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Total Bags</span>
                    <span className="text-slate-800 font-bold font-mono text-xs sm:text-sm">{confirmingTx.bags} Bags</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Owner Rate</span>
                    <span className="text-slate-800 font-bold font-mono text-xs sm:text-sm">{formatINR(confirmingTx.rate)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Entry Date</span>
                    <span className="text-slate-800 font-semibold font-mono text-xs sm:text-sm">{confirmingTx.date}</span>
                    {confirmingTx.previousDate && confirmingTx.previousDate !== confirmingTx.date && (
                      <span className="block text-[10px] font-mono text-amber-700 mt-0.5">
                        Old Date: <span className="line-through text-slate-400">{confirmingTx.previousDate}</span> (Modified)
                      </span>
                    )}
                  </div>
                  <div className="col-span-2 pt-1 border-t border-slate-200/60 flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Storage Facility:</span>
                    {confirmingTx.storageType === 'AC' ? (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg font-bold text-xs bg-cyan-50 text-cyan-800 border border-cyan-200">
                        <Snowflake className="w-3 h-3 text-cyan-600" />
                        <span>AC{confirmingTx.coldStorageName ? ` • ${confirmingTx.coldStorageName}` : ''}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-medium text-xs bg-slate-100 text-slate-600 border border-slate-200">
                        NON AC
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Informative Guidance */}
              <div className="bg-emerald-50/70 border border-emerald-200/70 p-3.5 rounded-xl flex items-start gap-2.5 text-xs text-emerald-950">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-emerald-900">Ready to enter weights?</p>
                  <p className="text-emerald-800/90 text-[11px] leading-relaxed">
                    Click <strong>Proceed</strong> to lock this lot and open the Weight Optimization entry page. Click <strong>Cancel</strong> to return to the queue.
                  </p>
                </div>
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="px-5 py-4 sm:px-6 border-t border-slate-100 flex items-center justify-end gap-3 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setConfirmingTx(null)}
                className="flex-1 sm:flex-initial px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 border border-slate-200 rounded-xl transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmingTx;
                  setConfirmingTx(null);
                  openWeightModal(target);
                }}
                className="flex-1 sm:flex-initial px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs sm:text-sm font-bold rounded-xl shadow-md shadow-emerald-600/20 hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
              >
                <span>Proceed</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Weight Optimization Dynamic Entry Modal */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in">
          {/* Close tap overlay */}
          <div className="absolute inset-0" onClick={() => !isSaving && closeWeightModal()} />

          <div className="w-full sm:max-w-xl md:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl shadow-premium border-t sm:border border-slate-100 flex flex-col max-h-[92dvh] sm:max-h-[90vh] z-10 animate-slide-up overflow-hidden">
            {/* Mobile Sheet Drag Handle */}
            <div className="w-12 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 sm:hidden shrink-0" />
            
            {/* Modal Header */}
            <div className="flex justify-between items-center border-b border-slate-100 px-4 py-3 sm:px-6 shrink-0">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-800 flex items-center gap-2">
                  <Scale className="h-4.5 w-4.5 text-emerald-600 shrink-0" />
                  <span>{step === 'entry' ? 'Weight Optimization Entry' : 'Verify & Recheck Ledger'}</span>
                </h3>
                <p className="text-[10px] text-slate-500 mt-0.5 font-medium uppercase tracking-wider">
                  {step === 'entry' ? 'Enter Bag Weight Metrics' : 'Confirm Ledger Overrides'}
                </p>
              </div>
              <button 
                onClick={closeWeightModal}
                disabled={isSaving}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-lg transition-all cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Step 1: Bag Weights List Entry */}
            {step === 'entry' && (
              <form onSubmit={handleProceedToConfirm} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                {/* Scrollable Body */}
                <div 
                  className="flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-6 space-y-3 sm:space-y-4 touch-pan-y"
                  style={{ WebkitOverflowScrolling: 'touch' }}
                >
                  {/* Target Lot Meta Box - Compact 2-column mobile layout */}
                  <div className="bg-slate-50/70 border border-slate-200/60 p-2.5 sm:p-3 rounded-xl text-xs space-y-1 shrink-0 shadow-2xs">
                    <div className="flex justify-between items-center font-mono gap-2">
                      <span className="font-bold text-slate-700 bg-slate-200/70 px-2 py-0.5 rounded text-[11px]">LOT {selectedTx.lot}</span>
                      <span className="font-bold text-slate-800 text-[11px] sm:text-xs select-all truncate">{selectedTx.transactionId}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-600 font-medium pt-1.5 border-t border-slate-200/50 text-[11px]">
                      <div className="truncate">Agent: <span className="text-slate-800 font-bold">{selectedTx.agent}</span></div>
                      <div>Mark: <span className="text-slate-800 font-bold uppercase font-mono px-1.5 py-0.2 bg-emerald-50 text-emerald-800 rounded border border-emerald-200/60">{selectedTx.mark}</span></div>
                      <div>Owner Bags: <span className="text-slate-800 font-bold font-mono">{selectedTx.bags} Bags</span></div>
                      <div>Owner Rate: <span className="text-slate-800 font-bold font-mono">{formatINR(selectedTx.rate)}</span></div>
                      <div className="col-span-2 flex items-center gap-1.5">
                        <span>Storage:</span>
                        {selectedTx.storageType === 'AC' ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded font-bold text-[10px] bg-cyan-50 text-cyan-800 border border-cyan-200">
                            <Snowflake className="w-2.5 h-2.5 text-cyan-600" />
                            AC {selectedTx.coldStorageName ? `(${selectedTx.coldStorageName})` : ''}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded font-semibold text-[10px] bg-slate-100 text-slate-600 border border-slate-200">
                            NON AC
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Feedback alert messages */}
                  {feedback && (
                    <div className={`p-3 rounded-xl flex items-start gap-2.5 text-xs font-semibold shrink-0 ${
                      feedback.success 
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-100' 
                        : 'bg-rose-50 text-rose-800 border border-rose-100'
                    }`}>
                      {feedback.success ? (
                        <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="h-4.5 w-4.5 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <span className="leading-relaxed">{feedback.message}</span>
                    </div>
                  )}

                  {/* Bag Weights List Section Header */}
                  <div className="flex flex-wrap justify-between items-center gap-1.5 shrink-0 pt-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="block text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1">
                        <span>Bag Weights List (kg)</span>
                      </span>

                      {/* Camera & Gallery Scan Options */}
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openScanner('camera')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 text-emerald-800 border border-emerald-200/90 rounded-lg text-[10px] font-bold transition-all shadow-2xs cursor-pointer active:scale-95"
                          title="Open camera to scan weighing slip or scale"
                        >
                          <Camera className="h-3 w-3 text-emerald-600" />
                          <span>Camera</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openScanner('gallery')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 active:bg-indigo-200 text-indigo-800 border border-indigo-200 rounded-lg text-[10px] font-bold transition-all shadow-2xs cursor-pointer active:scale-95"
                          title="Select weighing slip photo from gallery"
                        >
                          <ImageIcon className="h-3 w-3 text-indigo-600" />
                          <span>Gallery</span>
                        </button>
                      </div>
                    </div>

                    <span className="text-[11px] font-bold font-mono bg-emerald-50 text-emerald-800 px-2.5 py-0.5 rounded-full border border-emerald-200">
                      {bagWeights.length} Bags ({bagWeights.filter(w => parseFloat(w) > 0).length} Entered)
                    </span>
                  </div>

                  {/* Weights input rows - Guaranteed visible & comfortably scrollable */}
                  <div 
                    ref={listRef} 
                    className="overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y min-h-[190px] sm:min-h-[230px] max-h-[300px] sm:max-h-[380px] space-y-2 border border-slate-200 rounded-2xl p-2 sm:p-2.5 bg-slate-50/40 shadow-inner"
                    style={{ WebkitOverflowScrolling: 'touch' }}
                  >
                    {bagWeights.map((weight, idx) => (
                      <div 
                        key={`bag-${idx}`} 
                        className="flex items-center gap-1.5 sm:gap-2 animate-fade-in bg-white p-1.5 rounded-xl border border-slate-200/80 shadow-2xs hover:border-emerald-300 transition-all w-full min-w-0"
                      >
                        <span className="w-12 sm:w-16 text-[11px] sm:text-xs text-slate-500 font-mono font-bold shrink-0 pl-1">
                          Bag #{idx + 1}
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          required
                          placeholder="00.000 kg"
                          value={weight}
                          onChange={(e) => handleWeightChange(idx, e.target.value)}
                          onBlur={() => handleWeightBlur(idx)}
                          onKeyDown={handleKeyDown}
                          autoFocus={idx === bagWeights.length - 1 && idx > 0}
                          className={`flex-1 min-w-0 w-full px-2.5 sm:px-3 py-1.5 sm:py-2 bg-slate-50/60 focus:bg-white border rounded-xl text-xs sm:text-sm font-bold font-mono focus:ring-1 transition-all ${
                            isWeightInvalid(weight)
                              ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500 text-rose-900 bg-rose-50/30'
                              : 'border-slate-200 focus:border-emerald-500 focus:ring-emerald-500 text-slate-800'
                          }`}
                        />

                        {/* Camera Icon Button */}
                        <button
                          type="button"
                          onClick={() => openScanner('camera', idx)}
                          className="p-2 text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 border border-emerald-200/80 rounded-xl transition-all shrink-0 cursor-pointer shadow-2xs active:scale-95"
                          title={`Open camera to snap scale for Bag #${idx + 1}`}
                          aria-label={`Open camera for Bag ${idx + 1}`}
                        >
                          <Camera className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRemoveBagRow(idx)}
                          disabled={bagWeights.length <= 1}
                          className="p-2 text-rose-600 hover:text-rose-700 bg-rose-50/80 hover:bg-rose-100 border border-rose-200/80 disabled:text-slate-300 disabled:bg-slate-50 disabled:border-slate-200/70 disabled:cursor-not-allowed rounded-xl transition-all shrink-0 cursor-pointer shadow-2xs active:scale-95"
                          title="Remove Bag"
                          aria-label={`Remove Bag ${idx + 1}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Add Bag Button */}
                  <button
                    type="button"
                    onClick={handleAddBagRow}
                    className="w-full py-2.5 border-2 border-dashed border-emerald-400 hover:border-emerald-500 active:bg-emerald-100 bg-emerald-50/60 text-emerald-700 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer shadow-2xs active:scale-[0.99]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Bag ({bagWeights.length + 1})</span>
                  </button>

                  {/* Scale Photo Attached Badge & Preview Card */}
                  {capturedImage && (
                    <div className="bg-emerald-50/90 border border-emerald-200 p-2.5 rounded-xl flex items-center justify-between gap-2.5 text-xs text-emerald-950 animate-fade-in shadow-2xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div 
                          onClick={() => setPreviewImage(capturedImage)}
                          className="w-10 h-10 rounded-lg overflow-hidden border border-emerald-300 shrink-0 cursor-pointer hover:opacity-90 relative group shadow-2xs"
                          title="Click to view full scale image"
                        >
                          <img src={capturedImage} alt="Scale Proof" className="w-full h-full object-cover" />
                          <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <Eye className="w-3.5 h-3.5 text-white" />
                          </div>
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-emerald-900 text-xs flex items-center gap-1.5">
                            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            <span>Scale Photo Attached</span>
                          </p>
                          <p className="text-[10px] text-emerald-700/90 truncate">
                            Saved in database on confirm
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewImage(capturedImage)}
                          className="px-2.5 py-1 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-bold transition-all cursor-pointer shadow-2xs"
                        >
                          View Photo
                        </button>
                        <button
                          type="button"
                          onClick={() => setCapturedImage(null)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded-lg transition-all cursor-pointer"
                          title="Remove attached photo"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Compact Operational Calculations Card */}
                  {(() => {
                    const gross = bagWeights.reduce((sum, w) => sum + (Math.round((parseFloat(w) || 0) * 10) / 10), 0);
                    const tare = bagWeights.length * taram;
                    const net = Math.max(0, gross - tare);
                    const currentRateInput = parseFloat(confirmedRate || (selectedTx ? selectedTx.rate.toString() : '0')) || 0;
                    const truncatedRateInput = getFirstThreeDigits(currentRateInput);
                    const calcGrossAmount = (net * truncatedRateInput) + (bagCost * bagWeights.length);
                    
                    return (
                      <div className="bg-slate-50 border border-slate-200 p-3 sm:p-3.5 rounded-xl space-y-2 text-xs shrink-0 w-full shadow-2xs">
                        <div className="flex justify-between items-center font-semibold border-b border-slate-200/60 pb-1.5 text-slate-500">
                          <span className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">Operational Calculations</span>
                          <span className="font-mono text-[10px] bg-slate-200/70 px-1.5 py-0.5 rounded text-slate-600">TARE: {taram.toFixed(3)} KG/BAG</span>
                        </div>
                        
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-medium text-slate-600 text-[11px] sm:text-xs">
                          <div className="flex justify-between">
                            <span>Total Bags:</span>
                            <span className="font-bold text-slate-800 font-mono">{bagWeights.length} Bags</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Gross Weight:</span>
                            <span className="font-bold text-slate-800 font-mono">{gross.toFixed(3)} kg</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Tare Deduction:</span>
                            <span className="font-bold text-slate-800 font-mono">-{tare.toFixed(3)} kg</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Net Weight:</span>
                            <span className="font-bold text-emerald-800 font-mono">{net.toFixed(3)} kg</span>
                          </div>
                        </div>
                        
                        <div className="border-t border-slate-200/60 pt-1.5 flex justify-between items-center text-xs sm:text-sm font-bold text-slate-800">
                          <span className="text-[11px] text-slate-500">Calculated Net Amount:</span>
                          <span className="text-sm sm:text-base font-extrabold font-mono text-emerald-700">
                            {formatINR(calcGrossAmount)}
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Fixed Pinned Footer */}
                <div className="p-3.5 sm:p-5 bg-white border-t border-slate-100 shrink-0 shadow-xs flex gap-2">
                  <button
                    type="button"
                    onClick={closeWeightModal}
                    className="flex-1 py-2.5 sm:py-3 border border-slate-200 hover:bg-slate-50 active:bg-slate-100 text-slate-600 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 sm:py-3 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-emerald-600/10 flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.99]"
                  >
                    <span>Proceed to Confirm</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </form>
            )}

            {/* Step 2: Comparative Recheck Dashboard */}
            {step === 'confirm' && (
              <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                {/* Scrollable Body */}
                <div 
                  className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4 touch-pan-y"
                  style={{ WebkitOverflowScrolling: 'touch' }}
                >
                  <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Ledger Re-confirmation Grid
                  </span>

                  {/* Comparison Grid Table */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                    <div className="grid grid-cols-3 bg-slate-50 p-2 sm:p-2.5 font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 text-[10px] sm:text-xs">
                      <div>Metric</div>
                      <div>Owner Value</div>
                      <div>Sub-User Value / Edit</div>
                    </div>
                    <div className="divide-y divide-slate-100">
                      
                      {/* Bags Comparison */}
                      <div className={`grid grid-cols-3 p-2 sm:p-3 items-center text-[11px] sm:text-xs ${isBagsMismatch ? 'bg-amber-50/50' : ''}`}>
                        <div className="font-semibold text-slate-500">Bags Count</div>
                        <div className="font-mono text-slate-700 font-bold">{selectedTx.bags} Bags</div>
                        <div className="font-mono text-slate-800 font-bold flex flex-wrap items-center gap-1">
                          <span>{bagWeights.length} Bags</span>
                          {isBagsMismatch && (
                            <span className="text-[9px] sm:text-[10px] text-amber-700 bg-amber-100 px-1 py-0.2 rounded font-sans font-bold">
                              Edited ({bagWeights.length - selectedTx.bags > 0 ? '+' : ''}{bagWeights.length - selectedTx.bags})
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Rate / Amount Confirmation */}
                      <div className={`grid grid-cols-3 p-2 sm:p-3 items-center text-[11px] sm:text-xs ${isRateMismatch ? 'bg-amber-50/50' : ''}`}>
                        <div className="font-semibold text-slate-500">Rate / Bag</div>
                        <div className="font-mono text-slate-700 font-bold">{formatINR(selectedTx.rate)}</div>
                        <div>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={confirmedRate}
                            onChange={(e) => setConfirmedRate(e.target.value)}
                            className="w-full px-2 py-1 bg-white border border-slate-200 focus:border-emerald-500 rounded text-xs font-mono font-bold"
                          />
                        </div>
                      </div>

                      {/* Mark Confirmation - Always editable */}
                      <div className={`grid grid-cols-3 p-2 sm:p-3 items-center text-[11px] sm:text-xs ${isMarkMismatch ? 'bg-amber-50/50' : ''}`}>
                        <div className="font-semibold text-slate-500">Brand / Mark</div>
                        <div className="font-bold text-slate-700 uppercase">{selectedTx.mark}</div>
                        <div>
                          <select
                            value={confirmedMark}
                            onChange={(e) => setConfirmedMark(e.target.value)}
                            className="w-full px-2 py-1 bg-white border border-slate-200 focus:border-emerald-500 rounded text-xs font-bold uppercase cursor-pointer"
                          >
                            {(currentTenant?.marks || []).map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Storage Condition (Read-only reference) */}
                      <div className="grid grid-cols-3 p-2 sm:p-3 items-center text-[11px] sm:text-xs">
                        <div className="font-semibold text-slate-500">Storage Type</div>
                        <div className="col-span-2">
                          {selectedTx.storageType === 'AC' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold text-[10px] bg-cyan-50 text-cyan-800 border border-cyan-200">
                              <Snowflake className="w-2.5 h-2.5 text-cyan-600" />
                              AC {selectedTx.coldStorageName ? `(${selectedTx.coldStorageName})` : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold text-[10px] bg-slate-100 text-slate-600 border border-slate-200">
                              NON AC
                            </span>
                          )}
                        </div>
                      </div>

                    </div>
                  </div>

                  {/* Rate reason block if changed */}
                  {isRateMismatch && (
                    <div className="space-y-1.5 animate-fade-in bg-amber-50/40 p-3 rounded-xl border border-amber-200/50">
                      <label className="block text-[11px] font-bold text-amber-800 uppercase tracking-wider flex items-center gap-1">
                        <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                        <span>Select Rate Modification Reason</span>
                      </label>
                      <select
                        value={rateReason}
                        onChange={(e) => setRateReason(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs font-medium cursor-pointer"
                      >
                        <option value="">-- Choose Reason --</option>
                        <option value="Low Quality">Low Quality</option>
                        <option value="Small Size">Small Size</option>
                        <option value="Bag Weights low">Bag Weights low</option>
                        <option value="Dark color">Dark color</option>
                        <option value="More white chillies">More white chillies</option>
                      </select>
                    </div>
                  )}

                  {/* Discrepancy warning banner */}
                  {hasAnyMismatch ? (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex gap-2.5 text-xs text-amber-900 leading-normal font-medium">
                      <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">Ledger Discrepancy Detected</p>
                        <p className="text-[10px] text-amber-700 mt-0.5">
                          You have modified parameters originally submitted by the Owner. A re-confirmation overrides click is strictly required to save updates to the master grid.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl flex gap-2.5 text-xs text-emerald-800 leading-normal font-semibold">
                      <Check className="h-5 w-5 text-emerald-600 shrink-0" />
                      <span>All verified metrics match the Owner's original ledger entry perfectly.</span>
                    </div>
                  )}
                </div>

                {/* Pinned Action Footer */}
                <div className="p-3.5 sm:p-5 bg-white border-t border-slate-100 shrink-0 shadow-xs flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('entry')}
                    disabled={isSaving}
                    className="flex-1 py-2.5 sm:py-3 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    Back to Entry
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmSave}
                    disabled={isSaving || (isRateMismatch && !rateReason)}
                    className={`flex-1 py-2.5 sm:py-3 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-md cursor-pointer ${
                      hasAnyMismatch
                        ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/10'
                        : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/10'
                    }`}
                  >
                    {isSaving ? (
                      <Loader2 className="h-4 w-4 animate-spin text-white" />
                    ) : hasAnyMismatch ? (
                      'Confirm & Save Ledger'
                    ) : (
                      'Save Ledger'
                    )}
                  </button>
                </div>
              </div>
            )}

          </div>
        </div>
      )}

      {/* View Weight Details Modal (Print option disabled for Sub-User Terminal) */}
      {viewingTx && (
        <ViewWeightDetailsModal
          transaction={viewingTx}
          onClose={() => setViewingTx(null)}
          onUpdate={onRefresh}
          allowPrint={false}
        />
      )}

      {/* Mobile / Tablet Scale Camera Scanner Modal */}
      <CameraCaptureModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={handleCameraCapture}
        targetBagIndex={cameraBagIdx}
        lotNumber={selectedTx?.lot}
        initialMode={cameraInitialMode}
      />

      {/* Scale Proof Photo Lightbox Modal */}
      {previewImage && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="relative max-w-lg w-full bg-slate-900 rounded-3xl overflow-hidden shadow-2xl border border-slate-800 flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Camera className="h-4 w-4 text-emerald-400" />
                <span>Captured Weighing Scale Photo</span>
              </span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-all cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-2 flex-1 overflow-auto flex items-center justify-center bg-black/40">
              <img src={previewImage} alt="Scale Display" className="max-h-[70vh] w-auto object-contain rounded-xl" />
            </div>
            <div className="p-3 bg-slate-900 border-t border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-all"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
