import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Amount, HealthBadge } from './common';

describe('HealthBadge', () => {
  it('always shows a text label, not colour alone', () => {
    render(<HealthBadge health={{ status: 'AT_RISK', label: 'Off track', score: 40 }} />);
    expect(screen.getByText('Off track')).toBeInTheDocument();
    expect(screen.getByText(/40/)).toBeInTheDocument();
  });
});

describe('Amount', () => {
  it('marks negative values', () => {
    render(<Amount value="-300.00" tone="auto" />);
    expect(screen.getByText('-₹300')).toHaveClass('text-red-600');
  });
});
