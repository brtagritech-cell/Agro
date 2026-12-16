import type { Transaction } from '../services/sheetService';

/**
 * Extract the first 3 digits of an integer rate (matching AgroSync rate formula).
 */
export function getFirstThreeDigits(num: number): number {
  const intPartStr = Math.floor(num).toString();
  if (intPartStr.length >= 3) {
    return parseInt(intPartStr.slice(0, 3), 10);
  }
  return num;
}

/**
 * Parse individual bag weights from a serialized weight string, e.g.
 * "150.600 kg [50.200, 50.100, 50.300]" -> ["50.200", "50.100", "50.300"].
 */
export function parseBagWeights(weightStr: string | undefined | null): string[] {
  if (!weightStr) return [];
  const match = weightStr.match(/\[(.*?)\]/);
  if (match && match[1]) {
    return match[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export interface TransactionWeightSummary {
  isWeighed: boolean;
  bagWeights: string[];
  totalBags: number;
  grossWeight: number;
  tareWeight: number;
  netWeight: number;
  effectiveRate: number;
  netAmount: number;
}

/**
 * Compute consistent bag weights, gross/tare/net weights, and net amount
 * for a transaction across Master Ledger and print views.
 */
export function getTransactionWeightSummary(
  tx: Transaction,
  taram: number,
  bagCost: number
): TransactionWeightSummary {
  const bagWeights = parseBagWeights(tx.weight);
  const hasWeightText = Boolean(tx.weight && tx.weight.trim() && tx.weight.trim().toLowerCase() !== 'pending');
  const hasGross = tx.grossWeight !== undefined && tx.grossWeight !== null && !isNaN(tx.grossWeight) && tx.grossWeight > 0;
  const hasNet = tx.netWeight !== undefined && tx.netWeight !== null && !isNaN(tx.netWeight) && tx.netWeight > 0;

  const effectiveRate =
    tx.subUserRate !== undefined && tx.subUserRate !== null && tx.subUserRate > 0
      ? tx.subUserRate
      : tx.rate;

  if (!hasWeightText && !hasGross && !hasNet) {
    return {
      isWeighed: false,
      bagWeights: [],
      totalBags: tx.bags || 0,
      grossWeight: 0,
      tareWeight: 0,
      netWeight: 0,
      effectiveRate,
      netAmount: 0
    };
  }

  const totalBags = bagWeights.length || tx.bags || 0;

  let grossWeight = 0;
  if (bagWeights.length > 0) {
    grossWeight = bagWeights.reduce((sum, w) => sum + (parseFloat(w) || 0), 0);
  } else if (hasWeightText) {
    const raw = tx.weight.split('[')[0].replace(/[^\d.]/g, '');
    const parsed = parseFloat(raw);
    if (!isNaN(parsed)) grossWeight = parsed;
  }
  if (grossWeight <= 0 && hasGross) {
    grossWeight = tx.grossWeight!;
  }

  const tareWeight =
    tx.bagsWeight !== undefined && tx.bagsWeight !== null && !isNaN(tx.bagsWeight)
      ? tx.bagsWeight
      : totalBags * taram;

  const netWeight =
    tx.netWeight !== undefined && tx.netWeight !== null && !isNaN(tx.netWeight) && (tx.netWeight > 0 || hasWeightText || hasGross)
      ? tx.netWeight
      : Math.max(0, grossWeight - tareWeight);

  if (grossWeight <= 0 && netWeight > 0) {
    grossWeight = netWeight + tareWeight;
  }

  const netAmount =
    tx.totalValue !== undefined && tx.totalValue !== null && tx.totalValue > 0
      ? tx.totalValue
      : netWeight * getFirstThreeDigits(effectiveRate) + bagCost * totalBags;

  return {
    isWeighed: true,
    bagWeights,
    totalBags,
    grossWeight,
    tareWeight,
    netWeight,
    effectiveRate,
    netAmount
  };
}
