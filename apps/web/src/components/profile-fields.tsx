import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min';
import * as React from 'react';
import { Field } from '@/components/common';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/misc';
import { SearchSelect, type SearchOption } from '@/components/ui/search-select';
import { todayIso } from '@/lib/format';
import { useCities, useCountries, useStates, type Country } from '@/lib/geo';

// ── Date of birth ────────────────────────────────────────────────────────────

/** Whole years from a YYYY-MM-DD date of birth to `today`, or null if the date isn't usable. */
export function ageFromDob(dob: string, today = todayIso()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob > today) return null;
  const [y, m, d] = dob.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

/** Validation message for a date of birth, or null when it is fine (or left empty). */
export function dobError(dob: string): string | null {
  if (!dob) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob < '1900-01-01') return 'Enter a valid date of birth';
  if (dob > todayIso()) return 'Date of birth cannot be in the future';
  return null;
}

export function DateOfBirthField({ id, value, onChange, optional }: { id: string; value: string; onChange: (v: string) => void; optional?: boolean }) {
  return (
    <Field label="Date of birth" htmlFor={id} optional={optional} error={dobError(value) ?? undefined}>
      <Input id={id} type="date" min="1900-01-01" max={todayIso()} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/** Shown (not blocking) when the date of birth makes the person younger than 18. */
export function UnderAgeNotice({ dob, className }: { dob: string; className?: string }) {
  const age = ageFromDob(dob);
  if (age === null || age >= 18) return null;
  return (
    <Alert tone="warning" title="You’re under 18" className={className}>
      Walletwise is built for adults managing their own money. You can continue, but please plan your budget with a parent or guardian.
    </Alert>
  );
}

// ── Country, state, city ─────────────────────────────────────────────────────

const countryOptions = (countries: Country[]): SearchOption[] => countries.map((c) => ({ value: c.code, label: `${c.flag} ${c.name}`, keywords: c.code }));

/**
 * Country → state → city. Changing the country clears state and city; changing the state clears the city.
 * City suggestions come from the chosen state, but any name can be typed (small towns may be missing).
 * Renders three grid cells for the parent's form grid.
 */
export function LocationFields({
  idPrefix,
  country,
  stateCode,
  city,
  onCountryChange,
  onStateChange,
  onCityChange,
}: {
  idPrefix: string;
  country: string;
  stateCode: string | null;
  city: string;
  onCountryChange: (country: Country) => void;
  onStateChange: (stateCode: string) => void;
  onCityChange: (city: string) => void;
}) {
  const countries = useCountries();
  const states = useStates(country || null);
  const cities = useCities(country || null, stateCode);
  const options = React.useMemo(() => countryOptions(countries.data ?? []), [countries.data]);
  const stateOptions = React.useMemo(() => (states.data ?? []).map((s) => ({ value: s.code, label: s.name })), [states.data]);
  const hasStates = states.isPending || stateOptions.length > 0;
  const needsState = hasStates && !stateCode;

  return (
    <>
      <Field label="Country" htmlFor={`${idPrefix}-country`}>
        <SearchSelect
          id={`${idPrefix}-country`}
          value={country}
          options={options}
          placeholder={countries.isPending ? 'Loading countries…' : countries.isError ? 'Couldn’t load countries' : 'Select your country'}
          searchPlaceholder="Search countries"
          disabled={!countries.data}
          onChange={(code) => {
            const next = countries.data?.find((c) => c.code === code);
            if (next && code !== country) onCountryChange(next);
          }}
        />
      </Field>
      {hasStates && (
        <Field label={country === 'IN' ? 'State' : 'State / province'} htmlFor={`${idPrefix}-state`}>
          <SearchSelect
            id={`${idPrefix}-state`}
            value={stateCode}
            options={stateOptions}
            placeholder={states.isPending ? 'Loading…' : 'Select your state'}
            searchPlaceholder="Search states"
            disabled={!states.data}
            onChange={(code) => code !== stateCode && onStateChange(code)}
          />
        </Field>
      )}
      <Field label="City" htmlFor={`${idPrefix}-city`} optional>
        <Combobox
          id={`${idPrefix}-city`}
          aria-label="City"
          className="h-10"
          value={city}
          onChange={onCityChange}
          options={cities.data ?? []}
          maxLength={80}
          disabled={needsState && !city}
          placeholder={needsState ? 'Choose a state first' : cities.isFetching ? 'Loading cities…' : 'Search or type your city'}
        />
      </Field>
    </>
  );
}

// ── Phone ────────────────────────────────────────────────────────────────────

export interface PhoneValue {
  /** ISO country whose calling code is used. */
  country: string;
  /** The number as typed, without the calling code. */
  number: string;
}

/** E.164 (+919876543210) for a valid number, '' when nothing was typed, or null when the number is invalid. */
export function phoneToE164(v: PhoneValue): string | null {
  if (!v.number.trim()) return '';
  const parsed = parsePhoneNumberFromString(v.number, v.country as CountryCode);
  return parsed?.isValid() ? parsed.number : null;
}

/** Splits a stored E.164 number back into calling-code country + national number. */
export function phoneFromE164(e164: string | null | undefined, fallbackCountry: string): PhoneValue {
  const parsed = e164 ? parsePhoneNumberFromString(e164) : undefined;
  return parsed ? { country: parsed.country ?? fallbackCountry, number: parsed.formatNational() } : { country: fallbackCountry, number: '' };
}

export function PhoneField({ id, value, onChange, onCodeChange }: { id: string; value: PhoneValue; onChange: (v: PhoneValue) => void; onCodeChange?: () => void }) {
  const countries = useCountries();
  const options = React.useMemo<SearchOption[]>(
    () =>
      (countries.data ?? [])
        .filter((c) => c.dialCode)
        .map((c) => ({ value: c.code, label: `${c.flag} ${c.name}  +${c.dialCode}`, display: `${c.flag} +${c.dialCode}`, keywords: `+${c.dialCode} ${c.code}` })),
    [countries.data],
  );
  // Judge the number once the person leaves the field, not on every keystroke.
  const [touched, setTouched] = React.useState(false);
  const invalid = touched && phoneToE164(value) === null;
  return (
    <Field label="Phone number" htmlFor={id} optional error={invalid ? 'Enter a valid phone number for the selected country code' : undefined}>
      <div className="grid grid-cols-[7.25rem_1fr] gap-2">
        <SearchSelect
          aria-label="Country calling code"
          value={value.country}
          options={options}
          placeholder="+ code"
          searchPlaceholder="Search country or code"
          disabled={!countries.data}
          contentClassName="w-72"
          onChange={(country) => {
            onChange({ ...value, country });
            onCodeChange?.();
          }}
        />
        <Input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          maxLength={20}
          aria-invalid={invalid}
          placeholder={value.country === 'IN' ? '98765 43210' : 'Phone number'}
          value={value.number}
          onChange={(e) => onChange({ ...value, number: e.target.value })}
          onBlur={() => setTouched(true)}
        />
      </div>
    </Field>
  );
}
