import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { AllocationRow, type EditableAllocation } from '@/features/budget/budget-page';

const base: EditableAllocation = {
  key: 'a1',
  id: 'a1',
  categoryId: 'c1',
  label: 'Rent / Hostel',
  kind: 'EXPENSE',
  amount: '9000',
  isSelected: true,
  exclusionReason: '',
  savingsGoalId: null,
  isMandatory: true,
  source: 'COMMITMENT',
  explanation: 'Fixed commitment: Rent ₹9,000.',
  suggestedAmount: '9000.00',
  icon: 'home',
};

function Harness({ initial }: { initial: EditableAllocation }) {
  const [a, setA] = React.useState(initial);
  return (
    <ul>
      <AllocationRow a={a} invalid={false} hasError={false} onChange={(p) => setA((x) => ({ ...x, ...p }))} onRemove={() => undefined} />
    </ul>
  );
}

describe('AllocationRow', () => {
  it('asks for a reason when a mandatory commitment is unticked and cannot be removed', async () => {
    render(<Harness initial={base} />);
    expect(screen.queryByRole('button', { name: /remove rent/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Include Rent / Hostel' }));
    expect(screen.getByText(/required commitment. Why are you leaving it out/i)).toBeInTheDocument();
    const reason = screen.getByRole('combobox', { name: 'Exclusion reason' });
    await userEvent.click(reason);
    await userEvent.click(screen.getByRole('option', { name: /Already paid this month/ }));
    expect(reason).toHaveValue('Already paid this month');
    await userEvent.click(screen.getByRole('button', { name: 'Keep it in the budget instead' }));
    expect(screen.getByRole('checkbox', { name: 'Include Rent / Hostel' })).toBeChecked();
  });

  it('lets the user type their own exclusion reason in the same field', async () => {
    render(<Harness initial={base} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Include Rent / Hostel' }));
    const reason = screen.getByRole('combobox', { name: 'Exclusion reason' });
    await userEvent.type(reason, 'Landlord gave a rent holiday');
    expect(reason).toHaveValue('Landlord gave a rent holiday');
    // Typing filters the suggestions; picking one replaces the text.
    await userEvent.clear(reason);
    await userEvent.type(reason, 'someone');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(reason).toHaveValue('Paid by someone else');
  });

  it('explains a suggestion on demand; suggested rows are unticked, not deleted', async () => {
    render(<Harness initial={{ ...base, isMandatory: false, source: 'ENGINE', label: 'Entertainment', explanation: 'Movies and outings.' }} />);
    expect(screen.queryByRole('button', { name: 'Remove Entertainment' })).not.toBeInTheDocument();
    expect(screen.queryByText('Movies and outings.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Why this amount?' }));
    expect(screen.getByText('Movies and outings.')).toBeInTheDocument();
  });

  it('lets the user remove a category they added themselves', async () => {
    render(<Harness initial={{ ...base, isMandatory: false, source: 'USER', label: 'Gym', explanation: null }} />);
    expect(screen.getByRole('button', { name: 'Remove Gym' })).toBeInTheDocument();
  });

  it('offers to restore the suggested amount after an edit', async () => {
    render(<Harness initial={{ ...base, isMandatory: false, source: 'ENGINE' }} />);
    const input = screen.getByLabelText('Rent / Hostel amount');
    await userEvent.clear(input);
    await userEvent.type(input, '7000');
    await userEvent.click(screen.getByRole('button', { name: 'Use suggestion' }));
    expect(input).toHaveValue('9000');
  });
});
