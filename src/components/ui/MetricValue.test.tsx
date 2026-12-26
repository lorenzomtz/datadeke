import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { MetricResult } from '../../lib/derivedAnalytics';
import { MetricValue, ProvenanceBadge } from './index';

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'model-2026.1',
  syncedAt: '2026-12-22T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function result<T>(overrides: Partial<MetricResult<T>> = {}): MetricResult<T> {
  return {
    value: 0.6 as T,
    provenance: 'derived',
    reason: null,
    metadata: META,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

describe('MetricValue', () => {
  it('renders formatted values with provenance and provider metadata', () => {
    const { container } = render(
      <MetricValue result={result<number>()} format={(value) => `${Math.round(value * 100)}%`} />,
    );

    const root = container.querySelector('.dd-metric');
    expect(root?.getAttribute('data-provenance')).toBe('derived');
    expect(root?.getAttribute('data-provider-id')).toBe('moneypuck');
    expect(root?.getAttribute('data-model-version')).toBe('model-2026.1');
    expect(root?.getAttribute('data-synced-at')).toBe(META.syncedAt);
    expect(screen.getByText('60%')).toBeTruthy();
    expect(screen.getByText('derived')).toBeTruthy();
    expect(screen.getByText('60%').getAttribute('title')).toMatch(
      /moneypuck · model model-2026\.1 · synced 2026-12-22 · xG data: MoneyPuck\.com/,
    );
    const credit = screen.getByRole('link', { name: /xG data: MoneyPuck\.com/ });
    expect(credit.getAttribute('href')).toBe('https://moneypuck.com/');
    expect(credit.parentElement?.textContent).toContain('model model-2026.1');
    expect(credit.parentElement?.textContent).toContain('synced 2026-12-22');
  });

  it('renders unavailable results as unavailable with a reason instead of zero', () => {
    render(
      <MetricValue
        result={result<number>({
          value: null,
          provenance: 'unavailable',
          reason: 'Time on ice is zero; per-60 rate unavailable.',
        })}
      />,
    );

    expect(screen.getByText('Unavailable')).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
    expect(screen.getByText('unavailable')).toBeTruthy();
    expect(screen.getByText('Time on ice is zero; per-60 rate unavailable.')).toBeTruthy();
  });

  it('can suppress repeated provider metadata in compact layouts', () => {
    render(
      <MetricValue
        result={result<number>({ value: 12.5 })}
        showMetadata={false}
      />,
    );

    expect(screen.getByText('12.5')).toBeTruthy();
    expect(screen.getByText('derived')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('supports the shared display-size metric variant for KPI cards', () => {
    const { container } = render(
      <MetricValue result={result<number>({ value: 3.1 })} format={(value) => value.toFixed(2)} size="display" showMetadata={false} />,
    );

    expect(container.querySelector('.dd-metric--display')).not.toBeNull();
    expect(screen.getByText('3.10')).toBeTruthy();
  });

  it('supports semantic tone and ignores tone for unavailable values', () => {
    const { container, rerender } = render(
      <MetricValue result={result<number>({ value: 2.44 })} tone="positive" showMetadata={false} />,
    );
    expect(container.querySelector('.dd-metric')?.getAttribute('data-tone')).toBe('positive');
    rerender(
      <MetricValue
        result={result<number>({
          value: null,
          provenance: 'unavailable',
          reason: 'Missing value',
        })}
        tone="positive"
        showMetadata={false}
      />,
    );
    expect(container.querySelector('.dd-metric')?.getAttribute('data-tone')).toBeNull();
    expect(screen.getByText('Unavailable')).toBeTruthy();
  });

  it('renders provider provenance and can suppress the reason disclosure', () => {
    render(
      <MetricValue
        result={result<number>({
          value: 12.5,
          provenance: 'provider',
          reason: 'Averaged over 30 of 32 teams.',
        })}
        showReason={false}
      />,
    );

    expect(screen.getByText('12.5')).toBeTruthy();
    expect(screen.getByText('provider')).toBeTruthy();
    expect(screen.queryByText('Averaged over 30 of 32 teams.')).toBeNull();
    expect(screen.getByText('12.5').getAttribute('title')).not.toContain(
      'Averaged over 30 of 32 teams.',
    );
  });
});

describe('ProvenanceBadge', () => {
  it('labels every provenance state with text rather than colour alone', () => {
    render(
      <>
        <ProvenanceBadge provenance="provider" />
        <ProvenanceBadge provenance="derived" />
        <ProvenanceBadge provenance="unavailable" />
      </>,
    );

    expect(screen.getByText('provider')).toBeTruthy();
    expect(screen.getByText('derived')).toBeTruthy();
    expect(screen.getByText('unavailable')).toBeTruthy();
  });
});
