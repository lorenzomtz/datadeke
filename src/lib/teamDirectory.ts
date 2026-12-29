import { DEFAULT_MODEL_ID } from './modelRegistry';
import { deriveTeamXgShare } from './derivedAnalytics';
import { formatPercent } from './numberFormat';
import type {
  LeagueIndex,
  ProviderAttribution,
  ProviderMeta,
  ProviderSnapshot,
  ProviderTableContext,
  ProviderTeamRecord,
  StandingsRow,
  Team,
} from '../types/data';

export interface TeamOption {
  team: Team;
  standings: StandingsRow;
  xgShare: number | null;
}

export interface TeamGroup {
  key: string;
  conference: { abbrev: string; name: string };
  division: { abbrev: string; name: string };
  label: string;
  teams: TeamOption[];
}

export interface TeamModelSummary {
  providerId: ProviderMeta['providerId'];
  name: string;
  modelVersion: string;
  syncedAt: string;
  attribution: ProviderAttribution;
  tableContext?: ProviderTableContext | null;
  supportsTeamXg: boolean;
  valuesAvailable: boolean;
}

export interface TeamDirectory {
  snapshotDate: string;
  groups: TeamGroup[];
  teams: TeamOption[];
  activeModel: TeamModelSummary | null;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function computeXgShare(record: ProviderTeamRecord | null | undefined): number | null {
  if (!record) {
    return null;
  }
  return deriveTeamXgShare(record).value;
}

export function formatXgShare(share: number | null): string {
  if (share === null) {
    return '—';
  }
  return formatPercent(share, 0);
}

export function formatTeamRecord(
  standings: Pick<StandingsRow, 'wins' | 'losses' | 'otLosses'>,
): string {
  return `${standings.wins}-${standings.losses}-${standings.otLosses}`;
}

export function formatTeamPoints(standings: Pick<StandingsRow, 'points'>): string {
  return `${standings.points} pts`;
}

export function formatSyncedDate(value: string): string {
  return value ? value.slice(0, 10) : 'unknown';
}

export function selectActiveProviderMeta(
  providers: readonly ProviderMeta[],
  activeModelId?: string | null,
): ProviderMeta | null {
  if (activeModelId === null) {
    return null;
  }
  const available = providers.filter((provider) => provider.status === 'available');
  if (typeof activeModelId === 'string') {
    return available.find((provider) => provider.providerId === activeModelId) ?? null;
  }
  return (
    available.find((provider) => provider.providerId === DEFAULT_MODEL_ID) ??
    available[0] ??
    null
  );
}

export function filterTeams(teams: readonly TeamOption[], query: string): TeamOption[] {
  const needle = normalizeSearch(query);
  if (!needle) {
    return [...teams];
  }
  return teams.filter(({ team }) =>
    [team.name, team.commonName, team.abbrev].some((value) =>
      normalizeSearch(value).includes(needle),
    ),
  );
}

export function filterTeamGroups(groups: readonly TeamGroup[], query: string): TeamGroup[] {
  if (!normalizeSearch(query)) {
    return [...groups];
  }
  return groups
    .map((group) => ({ ...group, teams: filterTeams(group.teams, query) }))
    .filter((group) => group.teams.length > 0);
}

export function buildTeamDirectory(
  league: LeagueIndex,
  options: {
    activeProviderMeta?: ProviderMeta | null;
    activeProviderTeams?: readonly ProviderTeamRecord[] | null;
    activeProviderSnapshot?: ProviderSnapshot | null;
  } = {},
): TeamDirectory {
  const {
    activeProviderMeta = null,
    activeProviderTeams = null,
    activeProviderSnapshot = null,
  } = options;
  const standingsByAbbrev = new Map(
    league.standings.map((row) => [row.teamAbbrev, row] as const),
  );
  const supportsTeamXg =
    activeProviderMeta?.status === 'available' && activeProviderMeta.capabilities?.team === true;
  const snapshotMatches =
    activeProviderSnapshot !== null &&
    activeProviderSnapshot.providerId === activeProviderMeta?.providerId &&
    activeProviderSnapshot.capabilities.team === true;
  const providerRecords =
    activeProviderTeams ?? (snapshotMatches ? activeProviderSnapshot.teams : null);
  const valuesAvailable = supportsTeamXg && providerRecords !== null;
  const providerRecordsByAbbrev = new Map(
    valuesAvailable
      ? providerRecords.map((record) => [record.teamAbbrev, record] as const)
      : [],
  );

  const teamOptions: TeamOption[] = league.teams.map((team) => {
    const standings = standingsByAbbrev.get(team.abbrev);
    if (!standings) {
      throw new Error(`Standings row is missing for team ${team.abbrev}.`);
    }
    return {
      team,
      standings,
      xgShare: computeXgShare(providerRecordsByAbbrev.get(team.abbrev)),
    };
  });

  const groupMap = new Map<string, TeamGroup>();
  for (const entry of teamOptions) {
    const { conference, division } = entry.team;
    const key = `${conference.abbrev}/${division.abbrev}`;
    let group = groupMap.get(key);
    if (!group) {
      group = {
        key,
        conference: { ...conference },
        division: { ...division },
        label: `${conference.name} · ${division.name}`,
        teams: [],
      };
      groupMap.set(key, group);
    }
    group.teams.push(entry);
  }

  const groups = [...groupMap.values()].sort(
    (left, right) =>
      compareText(left.conference.name, right.conference.name) ||
      compareText(left.division.name, right.division.name),
  );
  for (const group of groups) {
    group.teams.sort((left, right) => compareText(left.team.name, right.team.name));
  }

  const activeModel: TeamModelSummary | null = activeProviderMeta
    ? {
        providerId: activeProviderMeta.providerId,
        name: activeProviderMeta.name,
        modelVersion:
          activeProviderMeta.modelVersion ??
          (snapshotMatches ? activeProviderSnapshot.modelVersion : null) ??
          'Unavailable',
        syncedAt:
          activeProviderMeta.syncedAt ??
          (snapshotMatches ? activeProviderSnapshot.syncedAt : null) ??
          '',
        attribution: activeProviderMeta.attribution,
        tableContext:
          activeProviderMeta.tableContext ?? activeProviderSnapshot?.tableContext ?? null,
        supportsTeamXg,
        valuesAvailable,
      }
    : null;

  return {
    snapshotDate: league.snapshotDate,
    groups,
    teams: groups.flatMap((group) => group.teams),
    activeModel,
  };
}
