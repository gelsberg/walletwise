import { createHash } from 'crypto';
import { parse } from 'csv-parse/sync';
import { PaymentMethod } from '@prisma/client';
import { money } from '../../common/utils/money';
import { formatDateOnly, parseDateOnly } from '../../common/utils/period';

export const CSV_TEMPLATE =
  'date,description,amount,category,payment_method,merchant\n' +
  '2026-12-01,Groceries at local store,1250.50,Food & Groceries,UPI,FreshMart\n' +
  '02/12/2026,Metro card recharge,500,Transportation,DEBIT_CARD,\n';

export interface ParsedRow {
  line: number;
  date: string;
  description: string;
  amount: string;
  categoryHint: string | null;
  paymentMethod: PaymentMethod;
  merchant: string | null;
}

export interface RowError {
  line: number;
  reason: string;
}

const HEADER_ALIASES: Record<string, string[]> = {
  date: ['date', 'txn date', 'transaction date', 'value date', 'posting date'],
  description: ['description', 'narration', 'details', 'particulars', 'remarks', 'note'],
  amount: ['amount', 'amt', 'expense'],
  debit: ['debit', 'withdrawal', 'withdrawal amt', 'withdrawal amount', 'debit amount', 'dr'],
  credit: ['credit', 'deposit', 'deposit amt', 'credit amount', 'cr'],
  category: ['category', 'type'],
  payment_method: ['payment_method', 'payment method', 'method', 'mode'],
  merchant: ['merchant', 'payee', 'vendor'],
};

const METHOD_ALIASES: Record<string, PaymentMethod> = {
  upi: 'UPI',
  gpay: 'UPI',
  phonepe: 'UPI',
  paytm: 'UPI',
  cash: 'CASH',
  debit: 'DEBIT_CARD',
  debit_card: 'DEBIT_CARD',
  'debit card': 'DEBIT_CARD',
  credit: 'CREDIT_CARD',
  credit_card: 'CREDIT_CARD',
  'credit card': 'CREDIT_CARD',
  bank: 'BANK_TRANSFER',
  bank_transfer: 'BANK_TRANSFER',
  'bank transfer': 'BANK_TRANSFER',
  neft: 'BANK_TRANSFER',
  imps: 'BANK_TRANSFER',
  rtgs: 'BANK_TRANSFER',
  other: 'OTHER',
};

/** Accepts YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY and DD.MM.YYYY (Indian bank formats). */
export function parseFlexibleDate(raw: string): string {
  const value = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDateOnly(parseDateOnly(value));
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(value);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return formatDateOnly(parseDateOnly(`${year}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`));
  }
  throw new Error(`Unrecognised date "${raw}"`);
}

export function parseAmount(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const cleaned = raw.replace(/[₹,\s]|INR|Rs\.?/gi, '');
  if (!cleaned) return null;
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) throw new Error(`Invalid amount "${raw}"`);
  return money(cleaned).abs().toDecimalPlaces(2).toFixed(2);
}

export function parseCsv(content: string): { rows: ParsedRow[]; errors: RowError[]; skipped: RowError[] } {
  const records: string[][] = parse(content.replace(/^﻿/, ''), {
    skip_empty_lines: true,
    relax_column_count: true,
    trim: true,
  });
  if (records.length < 2) throw new Error('The file has no data rows');

  const header = records[0].map((h) => h.toLowerCase().trim());
  const col = (name: string) => header.findIndex((h) => HEADER_ALIASES[name].includes(h));
  const idx = {
    date: col('date'),
    description: col('description'),
    amount: col('amount'),
    debit: col('debit'),
    credit: col('credit'),
    category: col('category'),
    method: col('payment_method'),
    merchant: col('merchant'),
  };
  if (idx.date < 0 || idx.description < 0 || (idx.amount < 0 && idx.debit < 0)) {
    throw new Error('CSV must have date, description and amount (or debit/withdrawal) columns');
  }

  const rows: ParsedRow[] = [];
  const errors: RowError[] = [];
  const skipped: RowError[] = [];
  records.slice(1).forEach((record, i) => {
    const line = i + 2;
    try {
      const amount = parseAmount(idx.amount >= 0 ? record[idx.amount] : record[idx.debit]);
      if (!amount || Number(amount) === 0) {
        const credit = idx.credit >= 0 ? parseAmount(record[idx.credit]) : null;
        skipped.push({ line, reason: credit ? 'Credit/income row (not an expense)' : 'No expense amount' });
        return;
      }
      const description = (record[idx.description] ?? '').slice(0, 140);
      if (!description) throw new Error('Missing description');
      const methodRaw = idx.method >= 0 ? record[idx.method]?.toLowerCase().trim() : '';
      rows.push({
        line,
        date: parseFlexibleDate(record[idx.date] ?? ''),
        description,
        amount,
        categoryHint: idx.category >= 0 ? record[idx.category] || null : null,
        paymentMethod: (methodRaw && METHOD_ALIASES[methodRaw]) || 'OTHER',
        merchant: idx.merchant >= 0 ? record[idx.merchant]?.slice(0, 80) || null : null,
      });
    } catch (error) {
      errors.push({ line, reason: (error as Error).message });
    }
  });
  return { rows, errors, skipped };
}

/**
 * Stable fingerprint for duplicate detection. Identical rows within one file are distinguished by
 * their occurrence index, so re-importing the same file never creates duplicates while two genuine
 * identical purchases on one day are both kept.
 */
export function importHashes(userId: string, rows: ParsedRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const base = `${r.date}|${r.amount}|${r.description.toLowerCase().replace(/\s+/g, ' ').trim()}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return createHash('sha256').update(`${userId}|${base}|${n}`).digest('hex');
  });
}
