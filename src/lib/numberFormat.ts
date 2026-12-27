export const TRUE_MINUS_SIGN = '\u2212';
export const EMPTY_VALUE = '—';

const NUMBER_LOCALE = 'en-US';

const integerFormatter = new Intl.NumberFormat(NUMBER_LOCALE, {
  maximumFractionDigits: 0,
});

const decimalFormatters = new Map<number, Intl.NumberFormat>();

function clampDigits(digits: number): number {
  return Math.max(0, Math.min(10, Math.floor(digits)));
}

function decimalFormatter(digits: number): Intl.NumberFormat {
  let formatter = decimalFormatters.get(digits);
  if (!formatter) {
    formatter = new Intl.NumberFormat(NUMBER_LOCALE, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    decimalFormatters.set(digits, formatter);
  }
  return formatter;
}

function withTrueMinus(text: string): string {
  return text.startsWith('-') ? `${TRUE_MINUS_SIGN}${text.slice(1)}` : text;
}

function finiteOrNull(value: number): number | null {
  return Number.isFinite(value) ? value : null;
}

function roundToDigits(value: number, digits: number): number {
  const rounded = Number(value.toFixed(digits));
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatInteger(value: number): string {
  const finite = finiteOrNull(value);
  if (finite === null) {
    return EMPTY_VALUE;
  }
  const rounded = Math.round(finite);
  return integerFormatter.format(Object.is(rounded, -0) ? 0 : rounded);
}

export function formatDecimal(value: number, digits = 1): string {
  const finite = finiteOrNull(value);
  if (finite === null) {
    return EMPTY_VALUE;
  }
  const safeDigits = clampDigits(digits);
  return withTrueMinus(
    decimalFormatter(safeDigits).format(roundToDigits(finite, safeDigits)),
  );
}

export function formatDistanceFeet(value: number, digits = 1): string {
  return `${formatDecimal(value, digits)} ft`;
}

export function formatPercent(ratio: number, digits = 1): string {
  const finite = finiteOrNull(ratio);
  if (finite === null) {
    return EMPTY_VALUE;
  }
  return `${formatDecimal(finite * 100, digits)}%`;
}

export interface FormatSignedOptions {
  suffix?: string;
}

export function formatSignedNumber(
  value: number,
  digits = 1,
  options: FormatSignedOptions = {},
): string {
  const finite = finiteOrNull(value);
  if (finite === null) {
    return EMPTY_VALUE;
  }
  const safeDigits = clampDigits(digits);
  const rounded = roundToDigits(finite, safeDigits);
  const formatted = formatDecimal(Math.abs(rounded), safeDigits);
  const sign = rounded === 0 ? '' : rounded > 0 ? '+' : TRUE_MINUS_SIGN;
  return `${sign}${formatted}${options.suffix ?? ''}`;
}
