import { describe, expect, it } from 'vitest';
import { hashForPage, resolveHashRoute } from './router';

describe('hash routing', () => {
  it('builds canonical hashes for every page', () => {
    expect(hashForPage('overview')).toBe('#/overview');
    expect(hashForPage('shotLab')).toBe('#/shot-lab');
    expect(hashForPage('players')).toBe('#/players');
    expect(hashForPage('standings')).toBe('#/standings');
    expect(hashForPage('modelHub')).toBe('#/models');
  });

  it('resolves canonical routes without normalization', () => {
    expect(resolveHashRoute('#/players')).toEqual({
      page: 'players',
      canonicalHash: '#/players',
      needsNormalization: false,
    });
    expect(resolveHashRoute('#/shot-lab')).toEqual({
      page: 'shotLab',
      canonicalHash: '#/shot-lab',
      needsNormalization: false,
    });
  });

  it('normalizes missing slashes, trailing slashes, and empty hashes', () => {
    expect(resolveHashRoute('')).toEqual({
      page: 'overview',
      canonicalHash: '#/overview',
      needsNormalization: true,
    });
    expect(resolveHashRoute('#shot-lab')).toEqual({
      page: 'shotLab',
      canonicalHash: '#/shot-lab',
      needsNormalization: true,
    });
    expect(resolveHashRoute('#/models/')).toEqual({
      page: 'modelHub',
      canonicalHash: '#/models',
      needsNormalization: true,
    });
  });

  it('falls back to Overview for unknown routes', () => {
    expect(resolveHashRoute('#/not-a-page')).toEqual({
      page: 'overview',
      canonicalHash: '#/overview',
      needsNormalization: true,
    });
  });
});
