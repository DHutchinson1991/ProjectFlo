/**
 * @projectflo/shared — Formatting utilities
 *
 * Canonical currency & number formatting used by both backend and frontend.
 * Pure functions only — no framework, DB, or runtime dependencies.
 */

/**
 * Single source-of-truth fallback when brand currency is unavailable
 * (e.g. during loading before BrandProvider resolves).
 */
export const DEFAULT_CURRENCY = 'GBP';

/**
 * Currency for a proposal the couple is reading.
 * The priced quote wins. The package currency is only a fallback when the
 * quote has none. A missing value is the studio default, never a hardcoded dollar.
 */
export function readProposalCurrency(
  pricedCurrency: string | null | undefined,
  packageCurrency?: string | null,
): string {
  const priced = typeof pricedCurrency === 'string' ? pricedCurrency.trim() : '';
  if (priced) return priced.toUpperCase();
  const packaged = typeof packageCurrency === 'string' ? packageCurrency.trim() : '';
  if (packaged) return packaged.toUpperCase();
  return DEFAULT_CURRENCY;
}

/**
 * Currency for a contract the couple is signing.
 * The accepted quote wins, then the estimate, then the package.
 * A package still marked USD must not relabel a pound quote.
 */
export function readContractCurrency(
  quoteCurrency: string | null | undefined,
  estimateCurrency: string | null | undefined,
  packageCurrency?: string | null,
): string {
  const quote = typeof quoteCurrency === 'string' ? quoteCurrency.trim() : '';
  const estimate = typeof estimateCurrency === 'string' ? estimateCurrency.trim() : '';
  return readProposalCurrency(quote || estimate, packageCurrency);
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$', GBP: '£', EUR: '€', AUD: 'A$', CAD: 'C$', NZD: 'NZ$',
  JPY: '¥', CHF: 'CHF', ZAR: 'R', INR: '₹', SGD: 'S$',
};

/**
 * Returns the currency symbol for a given ISO 4217 currency code.
 * Falls back to the raw code if no symbol is mapped.
 */
export function getCurrencySymbol(currency: string | null | undefined): string {
  if (!currency) return CURRENCY_SYMBOLS[DEFAULT_CURRENCY] ?? DEFAULT_CURRENCY;
  return CURRENCY_SYMBOLS[currency.toUpperCase()] ?? currency;
}

/**
 * Formats a numeric value as a currency string using Intl.NumberFormat.
 * Returns '' for null/undefined amounts (safe for template variable injection).
 * Falls back to manual symbol + toFixed if the currency code is unrecognised.
 *
 * @param fractionDigits — number of decimal places (default 2). Use 0 for compact labels.
 */
export function formatCurrency(
  amount: number | null | undefined,
  currency: string | null | undefined = DEFAULT_CURRENCY,
  fractionDigits = 2,
): string {
  if (amount == null) return '';
  const code = (currency ?? DEFAULT_CURRENCY).toUpperCase();
  try {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(amount);
  } catch {
    const symbol = getCurrencySymbol(code);
    return `${symbol}${amount.toFixed(fractionDigits)}`;
  }
}
