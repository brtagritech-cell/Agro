import type { PattiExpenseItem, PattiLotItem, Transaction } from '../services/sheetService';
import { getTransactionWeightSummary } from './weightUtils';

export const DEFAULT_PATTI_EXPENSE_LABELS = [
  'CM',
  'TAX',
  'RD',
  'Hamali',
  'Local Transport',
  'Lorry Freight',
  'Expenses'
] as const;

export function createDefaultPattiExpenses(legacyTotalExpenses = 0): PattiExpenseItem[] {
  return DEFAULT_PATTI_EXPENSE_LABELS.map((label, idx) => ({
    id: `exp-default-${idx}-${label.toLowerCase().replace(/\s+/g, '-')}`,
    label,
    amount: label === 'Expenses' && legacyTotalExpenses > 0 ? legacyTotalExpenses : 0
  }));
}

export interface PattiSummaryTotals {
  subtotalAmount: number;
  totalBags: number;
  totalQuintals: number;
  bagChargeTotal: number;
  goodsPlusBagsTotal: number;
  avgRate: number;
  avgQuintalsPerBag: number;
  expensesPerQuintal: number;
  grandTotal: number;
  finalLandedRate: number;
}

/**
 * Convert net weight in kg to quintals by dropping fractional kg decimals
 * (e.g. 1988.60 kg -> 19.88 qtl, 995.50 kg -> 9.95 qtl).
 */
export function kgToTruncatedQuintals(netWeightKg: number): number {
  const kg = Number(netWeightKg) || 0;
  if (kg <= 0) return 0;
  const wholeKg = Math.floor(kg + 1e-6);
  return Number((wholeKg / 100).toFixed(2));
}

export function buildPattiItemFromTransaction(
  tx: Transaction,
  taram: number,
  bagCostPerBag: number
): PattiLotItem {
  const summary = getTransactionWeightSummary(tx, taram, bagCostPerBag);
  const quintals = summary.isWeighed ? kgToTruncatedQuintals(summary.netWeight) : 0;
  const rate = Number(summary.effectiveRate) || 0;
  const bags = Number(summary.totalBags) || 0;
  const amount = Number((quintals * rate).toFixed(2));
  return {
    transactionId: tx.transactionId,
    lot: tx.lot || '',
    mark: tx.mark || '',
    name: tx.subUserName || tx.agent || '',
    coldStorage: tx.coldStorageName || '',
    rate,
    quintals,
    bags,
    amount
  };
}

export function computePattiTotals(
  items: PattiLotItem[],
  bagCostPerBag: number,
  totalExpenses: number
): PattiSummaryTotals {
  let subtotalAmount = 0;
  let totalBags = 0;
  let totalQuintals = 0;

  items.forEach((item) => {
    const qty = Number(item.quintals) || 0;
    const rate = Number(item.rate) || 0;
    const bags = Number(item.bags) || 0;
    const amt = Number(item.amount) || Number((qty * rate).toFixed(2));
    subtotalAmount += amt;
    totalBags += bags;
    totalQuintals += qty;
  });

  subtotalAmount = Number(subtotalAmount.toFixed(2));
  totalQuintals = Number(totalQuintals.toFixed(2));

  const bagChargeTotal = Math.round(totalBags * (Number(bagCostPerBag) || 0));
  const goodsPlusBagsTotal = Number((subtotalAmount + bagChargeTotal).toFixed(2));
  const avgRate = totalQuintals > 0 ? Math.round(goodsPlusBagsTotal / totalQuintals) : 0;
  const avgQuintalsPerBag = totalBags > 0 ? Number((totalQuintals / totalBags).toFixed(2)) : 0;
  const cleanExpenses = Number(totalExpenses) || 0;
  const expensesPerQuintal = totalQuintals > 0 ? Math.round(cleanExpenses / totalQuintals) : 0;
  const grandTotal = Math.round(goodsPlusBagsTotal + cleanExpenses);
  const finalLandedRate = totalQuintals > 0 ? Math.round(grandTotal / totalQuintals) : 0;

  return {
    subtotalAmount,
    totalBags,
    totalQuintals,
    bagChargeTotal,
    goodsPlusBagsTotal,
    avgRate,
    avgQuintalsPerBag,
    expensesPerQuintal,
    grandTotal,
    finalLandedRate
  };
}
