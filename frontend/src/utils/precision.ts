import Decimal from 'decimal.js';

// Configure Decimal defaults for precision financial and weight calculations
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

/**
 * Safely converts an input value to a Decimal instance.
 */
export function toDecimal(val: number | string | Decimal | null | undefined): Decimal {
  if (val instanceof Decimal) return val;
  if (val === null || val === undefined || val === '') return new Decimal(0);
  if (typeof val === 'number') {
    if (isNaN(val) || !isFinite(val)) return new Decimal(0);
    return new Decimal(val);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return new Decimal(0);
    try {
      return new Decimal(trimmed);
    } catch {
      return new Decimal(0);
    }
  }
  return new Decimal(0);
}

/**
 * Formats a weight value to fixed decimal places (max 3 — 0.000 standard).
 * E.g.
 * formatWeight(0.025) -> "0.025"
 * formatWeight(10.5) -> "10.500"
 * formatWeight(10.1236) -> "10.124"
 */
export function formatWeight(
  weight: number | string | Decimal | null | undefined,
  decimals: number = 3
): string {
  const targetDp = Math.min(Math.max(0, decimals), 3);
  if (weight === null || weight === undefined || weight === '') {
    return (0).toFixed(targetDp);
  }
  try {
    const d = toDecimal(weight);
    if (d.isNaN()) return (0).toFixed(targetDp);
    return d.toDecimalPlaces(targetDp, Decimal.ROUND_HALF_UP).toFixed(targetDp);
  } catch {
    return (0).toFixed(targetDp);
  }
}

/**
 * Formats fine weight strictly to 3 decimal places (0.000 standard).
 */
export function formatFineWeight(
  fineWeight: number | string | Decimal | null | undefined,
  decimals: number = 3
): string {
  return formatWeight(fineWeight, Math.min(decimals, 3));
}

/**
 * Formats metal rate per gram, preserving paise precision if present.
 * E.g.
 * formatMetalRate(7250) -> "7,250"
 * formatMetalRate(7250.50) -> "7,250.50"
 */
export function formatMetalRate(
  rate: number | string | Decimal | null | undefined,
  includeSymbol: boolean = false
): string {
  if (rate === null || rate === undefined || rate === '') {
    return includeSymbol ? '₹0' : '0';
  }
  try {
    const d = toDecimal(rate);
    if (d.isNaN()) return includeSymbol ? '₹0' : '0';
    const num = d.toNumber();
    const hasFractions = !d.modulo(1).isZero();
    const formatted = num.toLocaleString('en-IN', {
      minimumFractionDigits: hasFractions ? 2 : 0,
      maximumFractionDigits: 2,
    });
    return includeSymbol ? `₹${formatted}` : formatted;
  } catch {
    return includeSymbol ? '₹0' : '0';
  }
}

/**
 * Formats percentage values like purity tunch, wastage, and GST.
 * E.g.
 * formatPercentage(91.67) -> "91.67%"
 * formatPercentage(3) -> "3%"
 */
export function formatPercentage(
  percent: number | string | Decimal | null | undefined,
  includeSymbol: boolean = true
): string {
  if (percent === null || percent === undefined || percent === '') {
    return includeSymbol ? '0%' : '0';
  }
  try {
    const d = toDecimal(percent);
    if (d.isNaN()) return includeSymbol ? '0%' : '0';
    const hasFractions = !d.modulo(1).isZero();
    const dp = hasFractions ? Math.min(d.decimalPlaces(), 2) : 0;
    const str = d.toFixed(dp);
    return includeSymbol ? `${str}%` : str;
  } catch {
    return includeSymbol ? '0%' : '0';
  }
}

/**
 * Formats currency values in INR with 2 decimal places and ₹ symbol option.
 * E.g.
 * formatCurrency(181.25) -> "₹181.25"
 * formatCurrency(79752.9) -> "₹79,752.90"
 */
export function formatCurrency(
  amount: number | string | Decimal | null | undefined,
  includeSymbol: boolean = true
): string {
  if (amount === null || amount === undefined || amount === '') {
    return includeSymbol ? '₹0.00' : '0.00';
  }
  try {
    const d = toDecimal(amount);
    if (d.isNaN()) return includeSymbol ? '₹0.00' : '0.00';
    const isNeg = d.isNegative();
    const absNum = d.abs().toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
    const formatted = absNum.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    if (isNeg) {
      return includeSymbol ? `-₹${formatted}` : `-${formatted}`;
    }
    return includeSymbol ? `₹${formatted}` : formatted;
  } catch {
    return includeSymbol ? '₹0.00' : '0.00';
  }
}

/**
 * Cleanly sanitizes and validates string input as the user types numbers into
 * decimal form fields without dropping incomplete decimals like "0", "0.", "0.0", or "0.02".
 */
export function parseDecimalInput(
  input: string,
  maxDecimals?: number,
  allowNegative: boolean = false
): string {
  if (!input) return '';
  const isNegative = allowNegative && input.trim().startsWith('-');
  let cleaned = input.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length > 2) {
    cleaned = parts[0] + '.' + parts.slice(1).join('');
  }
  const effectiveMax = maxDecimals !== undefined ? Math.min(maxDecimals, 3) : undefined;
  if (effectiveMax !== undefined && parts.length === 2 && parts[1].length > effectiveMax) {
    cleaned = parts[0] + '.' + parts[1].substring(0, effectiveMax);
  }
  if (isNegative) {
    return '-' + cleaned;
  }
  return cleaned;
}

/**
 * Formats an item's making/labour charge as its rate + unit for bill print columns
 * (e.g., "₹500/g", "2 pc @ ₹250", "10%", "₹5,000 Fix") while the summed rupee total
 * stays in the bottom Totals row & summary ledger.
 */
export function formatMakingRateLabel(params: {
  making_rate?: number | string | null;
  making_charge_type?: string | null;
  making_charge?: number | string | null;
  making_charges?: number | string | null;
  pieces?: number | string | null;
}): string {
  const rate = toDecimal(params.making_rate).toNumber();
  const totalCharge = toDecimal(params.making_charge ?? params.making_charges).toNumber();
  const type = (params.making_charge_type || 'PER_GRAM').toUpperCase();
  const pcs = Math.max(1, Math.round(toDecimal(params.pieces).toNumber() || 1));

  if (rate > 0) {
    if (type === 'PER_PIECE') {
      return `${pcs} pc @ ${formatMetalRate(rate, true)}`;
    }
    if (type === 'PERCENTAGE') {
      return formatPercentage(rate, true);
    }
    if (type === 'FIXED') {
      return `${formatMetalRate(rate, true)} Fix`;
    }
    return `${formatMetalRate(rate, true)}/g`;
  }

  // Fallback for legacy bills saved before making_rate column was persisted
  if (totalCharge > 0) {
    return `${formatMetalRate(totalCharge, true)} Fix`;
  }

  return '-';
}

/**
 * Converts user input (number or string) to a safe JavaScript number.
 */
export function safeParseNumber(
  input: string | number | null | undefined,
  defaultValue: number = 0
): number {
  if (input === null || input === undefined || input === '') return defaultValue;
  if (typeof input === 'number') {
    return isNaN(input) || !isFinite(input) ? defaultValue : input;
  }
  const parsed = parseFloat(input);
  return isNaN(parsed) || !isFinite(parsed) ? defaultValue : parsed;
}
