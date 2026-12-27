export const TRUE_MINUS_SIGN = '\u2212';

const NUMBER_LOCALE = 'en-US';
const DASH = '—';

const integerFormatter = new Intl.NumberFormat(NUMBER_LOCALE, {
  maximumFractionDigits: 0,
});

const decimalFormatters = new Map<number, Intl.NumberFormat>();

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

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function roundToDigits(value: number, digits: number): number {
  const safeDigits = Math.max(0, Math.min(10, Math.floor(digits)));
  return normalizeZero(Number(value.toFixed(safeDigits)));
}

export function formatInteger(value: number): string {
  if (!Number.isFinite(value)) {
    return DASH;
  }
  return integerFormatter.format(normalizeZero(Math.round(value)));
}

export function formatDecimal(value: number, digits = 1): string {
  if (!Number.isFinite(value)) {
    return DASH;
  }
  const safeDigits = Math.max(0, Math.min(10, Math.floor(digits)));
  const rounded = roundToDigits(value, safeDigits);
  return withTrueMinus(decimalFormatter(safeDigits).format(rounded));
}

export function formatPercent(ratio: number, digits = 1): string {
  if (!Number.isFinite(ratio)) {
    return DASH;
  }
  return `${formatDecimal(ratio * 100, digits)}%`;
}

export interface FormatSignedOptions {
  plus?: boolean;
  suffix?: string;
}

export function formatSignedNumber(
  value: number,
  digits = 1,
  options: FormatSignedOptions = {},
): string {
  if (!Number.isFinite(value)) {
    return DASH;
  }
  const safeDigits = Math.max(0, Math.min(10, Math.floor(digits)));
  const rounded = roundToDigits(value, safeDigits);
  const formatted = formatDecimal(Math.abs(rounded), safeDigits);
  const sign =
    rounded === 0
      ? ''
      : rounded > 0
        ? options.plus === false
          ? ''
          : '+'
        : TRUE_MINUS_SIGN;
  return `${sign}${formatted}${options.suffix ?? ''}`;
}
