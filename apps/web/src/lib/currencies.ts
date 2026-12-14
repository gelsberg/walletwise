export interface CurrencyOption {
  value: string;
  label: string;
  display: string;
}

function symbolOf(code: string): string {
  try {
    const part = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0)
      .find((p) => p.type === 'currency');
    return part?.value ?? code;
  } catch {
    return code;
  }
}

let cache: CurrencyOption[] | null = null;

/** Every ISO 4217 currency the browser knows, e.g. { value: 'INR', label: 'Indian Rupee (INR) ₹', display: 'Indian Rupee (₹)' }. */
export function currencyOptions(): CurrencyOption[] {
  if (cache) return cache;
  const names = new Intl.DisplayNames(['en'], { type: 'currency' });
  cache = Intl.supportedValuesOf('currency')
    .map((code) => {
      const name = names.of(code) ?? code;
      const symbol = symbolOf(code);
      const shown = symbol === code ? code : symbol;
      return { value: code, label: `${name} (${code})${symbol === code ? '' : ` ${symbol}`}`, display: `${name} (${shown})` };
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
  return cache;
}

/** Short symbol for a currency, e.g. ₹, $, AED. */
export function currencySymbol(code: string): string {
  return symbolOf(code);
}
