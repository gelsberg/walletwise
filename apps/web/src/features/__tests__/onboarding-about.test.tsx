import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { ageFromDob, phoneFromE164, phoneToE164 } from '@/components/profile-fields';
import { OnboardingPage } from '@/features/onboarding/onboarding-page';
import { todayIso } from '@/lib/format';
import { demoUser, mockApi, renderWithProviders } from '@/test/utils';

const routes = {
  'GET /auth/me': { ...demoUser, user: { ...demoUser.user, onboardingCompleted: false } },
  'GET /geo/countries': [
    { code: 'IN', name: 'India', flag: '🇮🇳', dialCode: '91', currency: 'INR' },
    { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪', dialCode: '971', currency: 'AED' },
  ],
  'GET /geo/countries/IN/states': [
    { code: 'KA', name: 'Karnataka' },
    { code: 'TN', name: 'Tamil Nadu' },
  ],
  'GET /geo/countries/AE/states': [{ code: 'DU', name: 'Dubai' }],
  'GET /geo/countries/IN/states/TN/cities': ['Chennai', 'Coimbatore', 'Madurai'],
};

/** A YYYY-MM-DD date `years` years before today. */
function yearsAgo(years: number, extraDays = 0): string {
  const d = new Date(`${todayIso()}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  d.setUTCDate(d.getUTCDate() + extraDays);
  return d.toISOString().slice(0, 10);
}

async function pick(control: HTMLElement, option: RegExp) {
  await userEvent.click(control);
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

describe('Onboarding — About you', () => {
  beforeEach(() => localStorage.clear());

  it('warns, without blocking, when the date of birth is under 18', async () => {
    mockApi(routes);
    renderWithProviders(<OnboardingPage />);
    const dob = await screen.findByLabelText(/Date of birth/);
    await userEvent.type(dob, yearsAgo(17));
    expect(await screen.findByText('You’re under 18')).toBeInTheDocument();
    await userEvent.clear(dob);
    await userEvent.type(dob, yearsAgo(18, -1));
    expect(screen.queryByText('You’re under 18')).not.toBeInTheDocument();
  });

  it('lists states for the country and cities for the state', async () => {
    mockApi(routes);
    renderWithProviders(<OnboardingPage />);
    const city = await screen.findByLabelText(/City/);
    expect(city).toBeDisabled();
    await pick(await screen.findByLabelText('State'), /Tamil Nadu/);
    await waitFor(() => expect(city).toBeEnabled());
    await userEvent.click(city);
    const list = await screen.findByRole('listbox', { name: 'City suggestions' });
    expect(within(list).getByText('Chennai')).toBeInTheDocument();
    expect(within(list).getByText('Madurai')).toBeInTheDocument();
  });

  it('switches currency and calling code with the country, and clears the state', async () => {
    mockApi(routes);
    renderWithProviders(<OnboardingPage />);
    await pick(await screen.findByLabelText('State'), /Tamil Nadu/);
    await pick(screen.getByLabelText('Country'), /United Arab Emirates/);
    expect(screen.getByLabelText('Currency')).toHaveTextContent('AED');
    expect(screen.getByLabelText('Country calling code')).toHaveTextContent('+971');
    expect(await screen.findByLabelText('State / province')).toHaveTextContent('Select your state');
  });

  it('keeps a currency the user chose when the country changes', async () => {
    mockApi(routes);
    renderWithProviders(<OnboardingPage />);
    const currency = await screen.findByLabelText('Currency');
    await userEvent.click(currency);
    await userEvent.type(screen.getByLabelText('Search currencies'), 'USD');
    await userEvent.click(await screen.findByRole('option', { name: /US Dollar/ }));
    await pick(screen.getByLabelText('Country'), /United Arab Emirates/);
    expect(screen.getByLabelText('Currency')).toHaveTextContent('US Dollar');
    expect(screen.getByLabelText('Country calling code')).toHaveTextContent('+971');
  });
});

describe('profile field helpers', () => {
  it('computes age in whole years', () => {
    expect(ageFromDob('2008-12-16', '2026-12-15')).toBe(17);
    expect(ageFromDob('2008-12-15', '2026-12-15')).toBe(18);
    expect(ageFromDob('2030-01-01', '2026-12-15')).toBeNull();
  });

  it('converts phone numbers to and from E.164', () => {
    expect(phoneToE164({ country: 'IN', number: '98765 43210' })).toBe('+919876543210');
    expect(phoneToE164({ country: 'IN', number: '12345' })).toBeNull();
    expect(phoneToE164({ country: 'IN', number: '  ' })).toBe('');
    expect(phoneFromE164('+971501234567', 'IN')).toEqual({ country: 'AE', number: '050 123 4567' });
  });
});

describe('Onboarding — Income and commitments', () => {
  beforeEach(() => localStorage.clear());

  it('asks only what the budget uses and shows what is left after commitments', async () => {
    mockApi(routes);
    renderWithProviders(<OnboardingPage />);
    const name = await screen.findByLabelText('Full name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Asha Rao');
    await userEvent.click(screen.getByRole('button', { name: /Continue/ }));

    await userEvent.type(await screen.findByLabelText('Take-home pay per month'), '50000');
    expect(screen.queryByLabelText(/pay day/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Income type')).not.toBeInTheDocument();
    expect(screen.getByText('Money coming in each month').nextSibling).toHaveTextContent('₹50,000');
    await userEvent.click(screen.getByRole('button', { name: /Continue/ }));

    expect(await screen.findByText('Your monthly commitments')).toBeInTheDocument();
    expect(screen.queryByText('Food & groceries')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Rent' }));
    await userEvent.type(screen.getByLabelText('Rent'), '15000');
    expect(screen.getByText('Left for everything else').nextSibling).toHaveTextContent('₹35,000');
  });

  it('will not continue with a picked commitment that has no amount', async () => {
    mockApi(routes);
    renderWithProviders(<OnboardingPage />);
    const name = await screen.findByLabelText('Full name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Asha Rao');
    await userEvent.click(screen.getByRole('button', { name: /Continue/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Continue/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Loan EMI' }));
    await userEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(await screen.findByText('Enter how much you pay for Loan EMI, or remove it')).toBeInTheDocument();
  });
});
