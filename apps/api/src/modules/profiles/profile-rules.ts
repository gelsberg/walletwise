import { AgeRange } from '@prisma/client';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses a YYYY-MM-DD string into a UTC date, or null when it isn't a real calendar date. */
export function parseDateOnly(value: string): Date | null {
  const m = DATE_ONLY.exec(value);
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return date.toISOString().slice(0, 10) === value ? date : null;
}

/** Whole years between a date of birth and `today` (both compared as calendar dates). */
export function ageOn(dob: Date, today: Date): number {
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday = today.getUTCMonth() < dob.getUTCMonth() || (today.getUTCMonth() === dob.getUTCMonth() && today.getUTCDate() < dob.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

export function ageRangeFor(age: number): AgeRange {
  if (age < 18) return AgeRange.UNDER_18;
  if (age <= 21) return AgeRange.AGE_18_21;
  if (age <= 25) return AgeRange.AGE_22_25;
  if (age <= 30) return AgeRange.AGE_26_30;
  if (age <= 35) return AgeRange.AGE_31_35;
  return AgeRange.AGE_36_PLUS;
}

/** Validates a date of birth: a real date, not in the future, and a plausible age (≤ 120). */
export function checkDateOfBirth(value: string, today = new Date()): { date: Date; ageRange: AgeRange } | { error: string } {
  const date = parseDateOnly(value);
  if (!date) return { error: 'Enter a valid date of birth' };
  const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  if (date > todayUtc) return { error: 'Date of birth cannot be in the future' };
  const age = ageOn(date, todayUtc);
  if (age > 120) return { error: 'Enter a valid date of birth' };
  return { date, ageRange: ageRangeFor(age) };
}

/** Normalises a phone number given in international form (+<code><number>) to E.164, or null if invalid. */
export function normalizePhone(value: string): string | null {
  const parsed = parsePhoneNumberFromString(value.replace(/[\s().-]/g, ''));
  return parsed?.isValid() ? parsed.number : null;
}
