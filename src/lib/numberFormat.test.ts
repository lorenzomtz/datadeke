import { describe, expect, it } from 'vitest';
import {
  EMPTY_VALUE,
  TRUE_MINUS_SIGN,
  formatDecimal,
  formatDistanceFeet,
  formatInteger,
  formatPercent,
  formatSignedNumber,
} from './numberFormat';

describe('shared number formatting', () => {
  it('formats integers with locale grouping separators', () => {
    expect(formatInteger(0)).toBe('0');
    expect(formatInteger(1624)).toBe('1,624');
    expect(formatInteger(1234567)).toBe('1,234,567');
  });

  it('formats decimals with fixed precision and locale grouping separators', () => {
    expect(formatDecimal(32.4815, 1)).toBe('32.5');
    expect(formatDecimal(1217.546, 2)).toBe('1,217.55');
    expect(formatDecimal(-0.0001, 2)).toBe('0.00');
  });

  it('formats signed values with a true minus sign and no minus on zero', () => {
    expect(TRUE_MINUS_SIGN).toBe('−');
    expect(formatSignedNumber(18.2454, 2)).toBe('+18.25');
    expect(formatSignedNumber(-18.2454, 2)).toBe('−18.25');
    expect(formatSignedNumber(-1234.5, 1)).toBe('−1,234.5');
    expect(formatSignedNumber(0, 2)).toBe('0.00');
    expect(formatSignedNumber(-0.0001, 2)).toBe('0.00');
  });

  it('formats percentages and optional signed suffixes', () => {
    expect(formatPercent(0.133843, 1)).toBe('13.4%');
    expect(formatPercent(0, 0)).toBe('0%');
    expect(formatSignedNumber(-3.4, 1, { suffix: ' pp' })).toBe('−3.4 pp');
    expect(formatDistanceFeet(1234.56)).toBe('1,234.6 ft');
  });

  it('returns a dash for non-finite values instead of NaN', () => {
    expect(EMPTY_VALUE).toBe('—');
    expect(formatInteger(Number.NaN)).toBe(EMPTY_VALUE);
    expect(formatDecimal(Number.POSITIVE_INFINITY, 2)).toBe(EMPTY_VALUE);
    expect(formatPercent(Number.NaN, 1)).toBe(EMPTY_VALUE);
    expect(formatSignedNumber(Number.NaN, 2)).toBe(EMPTY_VALUE);
  });
});
