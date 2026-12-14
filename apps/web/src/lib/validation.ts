import { z } from 'zod';
import { todayIso } from './format';

/** Mirrors the API's money rule: up to 12 digits, at most 2 decimals. Commas are allowed while typing. */
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

export const cleanMoney = (v: string) => v.replace(/[,\s₹]/g, '');

export const moneyField = (opts: { allowZero?: boolean; label?: string } = {}) =>
  z
    .string()
    .trim()
    .min(1, `${opts.label ?? 'Amount'} is required`)
    .transform(cleanMoney)
    .refine((v) => MONEY.test(v), 'Enter a valid amount (up to 2 decimal places)')
    .refine((v) => opts.allowZero || Number(v) > 0, `${opts.label ?? 'Amount'} must be more than zero`);

export const optionalMoneyField = () =>
  z
    .string()
    .trim()
    .transform(cleanMoney)
    .refine((v) => v === '' || MONEY.test(v), 'Enter a valid amount (up to 2 decimal places)');

export const pastOrTodayDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date')
  .refine((v) => v <= todayIso(), 'Date cannot be in the future');

export const passwordRule = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use at most 128 characters')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/\d/, 'Include at least one number');
