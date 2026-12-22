import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { TeamModelSummary } from '../lib/teamDirectory';
import DerivedFormulaReference from './DerivedFormulaReference';

const ACTIVE_MODEL: TeamModelSummary = {
  providerId: 'moneypuck',
  name: 'MoneyPuck',
  modelVersion: 'model-2026.1',
  syncedAt: '2026-12-22T12:00:00.000Z',
  attribution: { text: 'MoneyPuck (moneypuck.com)', url: 'https://moneypuck.com/' },
  supportsTeamXg: true,
  valuesAvailable: true,
};

afterEach(() => {
  cleanup();
});

describe('DerivedFormulaReference', () => {
  it('documents formulas, provenance labels, and assumptions in a table', () => {
    render(<DerivedFormulaReference activeModel={ACTIVE_MODEL} />);

    expect(
      screen.getByRole('heading', { name: 'How DataDeke derives comparison metrics' }),
    ).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Derived analytics formulas and provenance' });
    expect(within(table).getByText('xG share')).toBeTruthy();
    expect(within(table).getByText('xG for ÷ (xG for + xG against)')).toBeTruthy();
    expect(within(table).getByText('Goals minus xG')).toBeTruthy();
    expect(within(table).getByText('Goalie GSAx')).toBeTruthy();
    expect(within(table).getAllByText('derived').length).toBeGreaterThan(0);
    expect(within(table).getAllByText('provider').length).toBeGreaterThan(0);
    expect(within(table).getByText(/DataDeke distance rule: 20 feet or closer \(inclusive\)/)).toBeTruthy();
    const legend = screen.getByRole('list', { name: 'Provenance labels' });
    expect(within(legend).getByText('provider')).toBeTruthy();
    expect(within(legend).getByText('derived')).toBeTruthy();
    expect(within(legend).getByText('unavailable')).toBeTruthy();
  });

  it('shows the active model version, sync date, and required attribution link', () => {
    render(<DerivedFormulaReference activeModel={ACTIVE_MODEL} />);

    const notice = screen.getByRole('note', { name: 'MoneyPuck provider notice' });
    expect(notice.textContent).toContain('Active model: MoneyPuck');
    expect(notice.textContent).toContain('model model-2026.1 · synced 2026-12-22');
    const credit = within(notice).getByRole('link', { name: /MoneyPuck \(moneypuck\.com\)/ });
    expect(credit.getAttribute('href')).toBe('https://moneypuck.com/');
    expect(notice.textContent).toMatch(/never zero or another model’s values/);
  });

  it('explains provenance without requiring an active model', () => {
    render(<DerivedFormulaReference activeModel={null} />);

    const notice = screen.getByRole('note', { name: 'Active model provider notice' });
    expect(notice.textContent).toContain(
      'Attribution, model version, and sync date accompany every provider-published or derived value.',
    );
  });
});
