import { describe, expect, it } from 'vitest';
import tokensCss from './tokens.css?raw';

function parseTokens(css: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of css.matchAll(/(--dd-[a-z0-9-]+):\s*([^;]+);/gi)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

function luminance(hex: string): number {
  const channels = hex
    .replace('#', '')
    .match(/[0-9a-f]{2}/gi)!
    .map((channel) => parseInt(channel, 16) / 255)
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const tokens = parseTokens(tokensCss);
const providers = ['moneypuck', 'naturalstattrick', 'onice', 'pucknightly'] as const;
const states = ['success', 'warning', 'danger', 'info', 'unavailable'] as const;

describe('design tokens', () => {
  it('publishes colour, typography, spacing, radii, shadow, chart, provider badge, state, and motion tokens', () => {
    for (const token of [
      '--dd-ink',
      '--dd-bg',
      '--dd-surface',
      '--dd-accent',
      '--dd-accent-deep',
      '--dd-font-display',
      '--dd-font-sans',
      '--dd-font-mono',
      '--dd-text-xs',
      '--dd-text-base',
      '--dd-text-xl',
      '--dd-space-1',
      '--dd-space-4',
      '--dd-space-8',
      '--dd-radius-xs',
      '--dd-radius-sm',
      '--dd-radius-md',
      '--dd-radius-lg',
      '--dd-radius-card',
      '--dd-radius-pill',
      '--dd-shadow-card',
      '--dd-shadow-popover',
      '--dd-focus-ring',
      '--dd-chart-grid',
      '--dd-perspective-for',
      '--dd-perspective-against',
      '--dd-position-forward',
      '--dd-position-defense',
      '--dd-conference-east',
      '--dd-conference-west',
      '--dd-duration-fast',
      '--dd-duration-base',
      '--dd-ease-standard',
    ]) {
      expect(tokens[token], token).toBeTruthy();
    }

    for (let index = 1; index <= 6; index += 1) {
      expect(tokens[`--dd-chart-${index}`], `chart series ${index}`).toMatch(/^#[0-9a-f]{6}$/i);
    }

    for (const provider of providers) {
      expect(tokens[`--dd-provider-${provider}-bg`], `${provider} badge background`).toMatch(/^#[0-9a-f]{6}$/i);
      expect(tokens[`--dd-provider-${provider}-fg`], `${provider} badge foreground`).toMatch(/^#[0-9a-f]{6}$/i);
    }

    for (const state of states) {
      expect(tokens[`--dd-${state}-bg`], `${state} background`).toMatch(/^#[0-9a-f]{6}$/i);
      expect(tokens[`--dd-${state}-fg`], `${state} foreground`).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('publishes the compact type and radius scale used by shared primitives', () => {
    expect(tokens['--dd-text-xs']).toBe('11px');
    expect(tokens['--dd-text-sm']).toBe('13px');
    expect(tokens['--dd-radius-card']).toBe('16px');
    expect(tokens['--dd-radius-md']).toBe('12px');
  });

  it('publishes distinct warm heatmap colour tokens', () => {
    const heatColours = [
      '--dd-heat-low',
      '--dd-heat-mid',
      '--dd-heat-high',
    ].map((token) => {
      const colour = tokens[token];
      expect(colour, token).toMatch(/^#[0-9a-f]{6}$/i);
      return colour;
    });

    expect(new Set(heatColours).size).toBe(3);
    for (const colour of heatColours) {
      const [red, green, blue] = colour
        .replace('#', '')
        .match(/[0-9a-f]{2}/gi)!
        .map((channel) => parseInt(channel, 16));
      expect(red, `${colour} should be warm`).toBeGreaterThan(green);
      expect(green, `${colour} should be yellow/orange/red`).toBeGreaterThan(blue);
    }

    expect(
      contrastRatio(tokens['--dd-slate'], tokens['--dd-bg']),
      'heatmap cell outline on canvas',
    ).toBeGreaterThanOrEqual(3);
    expect(
      contrastRatio(tokens['--dd-slate'], tokens['--dd-surface']),
      'heatmap cell outline on surface',
    ).toBeGreaterThanOrEqual(3);
  });

  it('meets WCAG AA contrast for essential text tokens', () => {
    for (const [foreground, background] of [
      ['--dd-ink', '--dd-bg'],
      ['--dd-slate', '--dd-bg'],
      ['--dd-muted', '--dd-surface'],
      ['--dd-accent-deep', '--dd-bg'],
      ['--dd-accent-deep', '--dd-accent-soft'],
    ]) {
      expect(contrastRatio(tokens[foreground], tokens[background]), `${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('meets WCAG AA contrast for state and provider badge pairs', () => {
    for (const state of states) {
      expect(
        contrastRatio(tokens[`--dd-${state}-fg`], tokens[`--dd-${state}-bg`]),
        `${state} state contrast`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    for (const provider of providers) {
      expect(
        contrastRatio(tokens[`--dd-provider-${provider}-fg`], tokens[`--dd-provider-${provider}-bg`]),
        `${provider} badge contrast`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('meets WCAG non-text contrast for chart series and perspective accents against the canvas and surface', () => {
    for (let index = 1; index <= 6; index += 1) {
      const color = tokens[`--dd-chart-${index}`];
      expect(contrastRatio(color, tokens['--dd-bg']), `chart ${index} on canvas`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(color, tokens['--dd-surface']), `chart ${index} on surface`).toBeGreaterThanOrEqual(3);
    }

    for (const token of [
      '--dd-perspective-for',
      '--dd-perspective-against',
      '--dd-position-forward',
      '--dd-position-defense',
      '--dd-conference-east',
      '--dd-conference-west',
    ]) {
      const color = tokens[token];
      expect(color, token).toMatch(/^#[0-9a-f]{6}$/i);
      expect(contrastRatio(color, tokens['--dd-bg']), `${token} on canvas`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(color, tokens['--dd-surface']), `${token} on surface`).toBeGreaterThanOrEqual(3);
      expect(
        contrastRatio(color, tokens['--dd-surface-muted']),
        `${token} on subtle surface`,
      ).toBeGreaterThanOrEqual(3);
    }
  });
});
