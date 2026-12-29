import { describe, expect, it } from 'vitest';
import { validateReleaseJson } from './check-release-json.mjs';

describe('validateReleaseJson', () => {
  it('accepts valid release metadata with or without an expected sha', () => {
    expect(validateReleaseJson('{"sha":"abc123"}')).toBe('abc123');
    expect(validateReleaseJson('{"sha":"abc123"}\n', 'abc123')).toBe('abc123');
  });

  it('rejects malformed JSON and missing or invalid sha fields', () => {
    expect(() => validateReleaseJson('not json')).toThrow(/valid JSON/i);
    expect(() => validateReleaseJson('{}')).toThrow(/sha/i);
    expect(() => validateReleaseJson('{"sha":42}')).toThrow(/sha/i);
    expect(() => validateReleaseJson('{"sha":"   "}')).toThrow(/sha/i);
    expect(() => validateReleaseJson('[]')).toThrow(/sha/i);
  });

  it('rejects a valid but mismatched expected sha', () => {
    expect(() => validateReleaseJson('{"sha":"abc123"}', 'def456')).toThrow(
      /expected sha def456.*abc123/i,
    );
  });
});
