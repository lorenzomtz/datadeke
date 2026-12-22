export const TEAM_QUERY_PARAM = 'team';
export const TEAM_STORAGE_KEY = 'datadeke:selected-team';

export function readStoredTeam(storage: Storage | null | undefined): string | null {
  if (!storage) {
    return null;
  }
  try {
    const value = storage.getItem(TEAM_STORAGE_KEY)?.trim().toUpperCase();
    return value || null;
  } catch {
    return null;
  }
}

export function writeStoredTeam(
  storage: Storage | null | undefined,
  abbrev: string,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(TEAM_STORAGE_KEY, abbrev.trim().toUpperCase());
  } catch {
    // Storage can be blocked or full; URL persistence still applies.
  }
}

export function resolveTeamSelection(
  teams: readonly { abbrev: string }[],
  search: string,
  storedTeam?: string | null,
): string | null {
  const validAbbrevs = new Set(teams.map((team) => team.abbrev.toUpperCase()));
  const queryTeam = new URLSearchParams(search).get(TEAM_QUERY_PARAM)?.trim().toUpperCase();
  if (queryTeam && validAbbrevs.has(queryTeam)) {
    return queryTeam;
  }

  const normalizedStored = storedTeam?.trim().toUpperCase();
  if (normalizedStored && validAbbrevs.has(normalizedStored)) {
    return normalizedStored;
  }

  const fallback = teams[0]?.abbrev.toUpperCase();
  return fallback || null;
}

export function teamSelectionUrl(
  location: Pick<Location, 'pathname' | 'search' | 'hash'>,
  abbrev: string,
): string {
  const params = new URLSearchParams(location.search);
  params.set(TEAM_QUERY_PARAM, abbrev.trim().toUpperCase());
  const search = params.toString();
  return `${location.pathname}${search ? `?${search}` : ''}${location.hash}`;
}
