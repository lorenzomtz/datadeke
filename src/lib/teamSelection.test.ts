import { describe, expect, it } from 'vitest';
import {
  TEAM_STORAGE_KEY,
  readStoredTeam,
  resolveTeamSelection,
  teamSelectionUrl,
  writeStoredTeam,
} from './teamSelection';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key) {
      return values.get(key) ?? null;
    },
    key(index) {
      return [...values.keys()][index] ?? null;
    },
    removeItem(key) {
      values.delete(key);
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
  };
}

const TEAMS = [{ abbrev: 'ANA' }, { abbrev: 'EDM' }, { abbrev: 'TOR' }];

describe('team selection persistence', () => {
  it('prefers a valid URL team query over stored selection', () => {
    expect(resolveTeamSelection(TEAMS, '?team=edm', 'TOR')).toEqual({
      abbrev: 'EDM',
      source: 'query',
    });
  });

  it('falls back to a valid stored team when the URL is absent or invalid', () => {
    expect(resolveTeamSelection(TEAMS, '', 'tor')).toEqual({
      abbrev: 'TOR',
      source: 'storage',
    });
    expect(resolveTeamSelection(TEAMS, '?team=XXX', 'TOR')).toEqual({
      abbrev: 'TOR',
      source: 'storage',
    });
  });

  it('uses the first team when URL and storage are missing or invalid', () => {
    expect(resolveTeamSelection(TEAMS, '', null)).toEqual({
      abbrev: 'ANA',
      source: 'default',
    });
    expect(resolveTeamSelection(TEAMS, '?team=XXX', 'YYY')).toEqual({
      abbrev: 'ANA',
      source: 'default',
    });
    expect(resolveTeamSelection([], '?team=EDM', 'EDM')).toBeNull();
  });

  it('updates the URL query while preserving other params and the hash route', () => {
    expect(
      teamSelectionUrl({ pathname: '/', search: '?model=moneypuck', hash: '#/shot-lab' }, 'edm'),
    ).toBe('/?model=moneypuck&team=EDM#/shot-lab');
    expect(teamSelectionUrl({ pathname: '/', search: '', hash: '#/overview' }, 'TOR')).toBe(
      '/?team=TOR#/overview',
    );
    expect(
      teamSelectionUrl({ pathname: '/app', search: '?team=EDM&model=onice', hash: '#/players' }, 'TOR'),
    ).toBe('/app?team=TOR&model=onice#/players');
  });

  it('reads and writes the stored team safely', () => {
    const storage = memoryStorage({ [TEAM_STORAGE_KEY]: 'edm' });
    expect(readStoredTeam(storage)).toBe('EDM');

    writeStoredTeam(storage, 'tor');
    expect(storage.getItem(TEAM_STORAGE_KEY)).toBe('TOR');

    const broken = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    expect(readStoredTeam(broken)).toBeNull();
    expect(() => writeStoredTeam(broken, 'EDM')).not.toThrow();
    expect(readStoredTeam(null)).toBeNull();
  });
});
