import { AgeRange } from '@prisma/client';
import { ageOn, checkDateOfBirth, normalizePhone, parseDateOnly } from './profile-rules';

const day = (iso: string) => parseDateOnly(iso)!;

describe('profile rules', () => {
  it('rejects impossible calendar dates', () => {
    expect(parseDateOnly('2001-02-29')).toBeNull();
    expect(parseDateOnly('2000-02-29')).not.toBeNull();
    expect(parseDateOnly('29-02-2000')).toBeNull();
  });

  it('counts age in whole years, turning over on the birthday', () => {
    expect(ageOn(day('2008-12-15'), day('2026-12-14'))).toBe(17);
    expect(ageOn(day('2008-12-15'), day('2026-12-15'))).toBe(18);
  });

  it('derives the age range from a date of birth', () => {
    const today = new Date('2026-12-15T10:00:00Z');
    expect(checkDateOfBirth('2008-12-16', today)).toEqual({ date: day('2008-12-16'), ageRange: AgeRange.UNDER_18 });
    expect(checkDateOfBirth('2008-12-15', today)).toMatchObject({ ageRange: AgeRange.AGE_18_21 });
    expect(checkDateOfBirth('2001-06-01', today)).toMatchObject({ ageRange: AgeRange.AGE_22_25 });
    expect(checkDateOfBirth('1980-01-01', today)).toMatchObject({ ageRange: AgeRange.AGE_36_PLUS });
  });

  it('rejects future and implausible dates of birth', () => {
    const today = new Date('2026-12-15T10:00:00Z');
    expect(checkDateOfBirth('2026-12-16', today)).toEqual({ error: 'Date of birth cannot be in the future' });
    expect(checkDateOfBirth('1890-01-01', today)).toEqual({ error: 'Enter a valid date of birth' });
    expect(checkDateOfBirth('2026-13-01', today)).toEqual({ error: 'Enter a valid date of birth' });
  });

  it('normalises valid phone numbers to E.164 and rejects invalid ones', () => {
    expect(normalizePhone('+91 98765 43210')).toBe('+919876543210');
    expect(normalizePhone('+1 (415) 555-2671')).toBe('+14155552671');
    expect(normalizePhone('+91 12345')).toBeNull();
    expect(normalizePhone('9876543210')).toBeNull(); // no country code
  });
});
