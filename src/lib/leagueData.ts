import type {
  CurrentPointer,
  LeagueIndex,
  PlayerIndex,
  PlayerPayload,
  PlayerStatsIndex,
  ProviderGoaliesSlice,
  ProviderMetaDocument,
  ProviderMeta,
  ProviderSnapshot,
  ProviderShotsSlice,
  ProviderSkatersSlice,
  ProviderTeamSlice,
  ProviderTeamsSlice,
  TeamPayload,
} from '../types/data';
import type { ProviderId } from '../types/data';

export type ShotPerspective = 'for' | 'against';

export interface LeagueDataSource {
  loadLeague(signal?: AbortSignal): Promise<LeagueIndex>;
  loadPlayerIndex?(signal?: AbortSignal): Promise<PlayerIndex>;
  loadPlayerStats?(signal?: AbortSignal): Promise<PlayerStatsIndex>;
  loadTeam?(teamAbbrev: string, signal?: AbortSignal): Promise<TeamPayload>;
  loadPlayer?(playerId: number, signal?: AbortSignal): Promise<PlayerPayload>;
  loadProviderMeta?(
    providerId: ProviderId,
    signal?: AbortSignal,
  ): Promise<ProviderMetaDocument>;
  loadProviderTeams?(
    providerId: ProviderId,
    signal?: AbortSignal,
  ): Promise<ProviderTeamsSlice>;
  loadProviderSkaters?(
    providerId: ProviderId,
    signal?: AbortSignal,
  ): Promise<ProviderSkatersSlice>;
  loadProviderGoalies?(
    providerId: ProviderId,
    signal?: AbortSignal,
  ): Promise<ProviderGoaliesSlice>;
  loadProviderTeam?(
    providerId: ProviderId,
    teamAbbrev: string,
    signal?: AbortSignal,
  ): Promise<ProviderTeamSlice>;
  loadProviderTeamShots?(
    providerId: ProviderId,
    teamAbbrev: string,
    perspective: ShotPerspective,
    signal?: AbortSignal,
  ): Promise<ProviderShotsSlice>;
  /**
   * Legacy full-provider-snapshot loader used only by offline test fixtures.
   * The production fetch source never implements this because full provider
   * snapshots are not served to the browser.
   */
  loadProvider?(meta: ProviderMeta, signal?: AbortSignal): Promise<ProviderSnapshot>;
}

export interface FetchLeagueDataSourceOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCounts(value: unknown): boolean {
  return (
    isObject(value) &&
    ['teams', 'standings', 'games', 'players', 'skaters', 'goalies', 'providersConfigured', 'providerSnapshots'].every(
      (key) => typeof value[key] === 'number' && Number.isFinite(value[key]),
    )
  );
}

function isAttribution(value: unknown): boolean {
  return (
    isObject(value) &&
    typeof value.text === 'string' &&
    typeof value.url === 'string'
  );
}

function isCurrentPointer(value: unknown): value is CurrentPointer {
  return (
    isObject(value) &&
    value.schemaVersion === 1 &&
    typeof value.snapshotId === 'string' &&
    value.snapshotId.length > 0 &&
    typeof value.season === 'string' &&
    typeof value.generatedAt === 'string'
  );
}

function isLeagueIndex(value: unknown): value is LeagueIndex {
  return (
    isObject(value) &&
    value.schemaVersion === 1 &&
    typeof value.season === 'string' &&
    typeof value.snapshotDate === 'string' &&
    isCounts(value.counts) &&
    Array.isArray(value.teams) &&
    Array.isArray(value.standings) &&
    Array.isArray(value.providers)
  );
}

function isPlayerIndex(value: unknown): value is PlayerIndex {
  return (
    isObject(value) &&
    value.schemaVersion === 1 &&
    Array.isArray(value.players) &&
    value.players.every(
      (player) =>
        isObject(player) &&
        typeof player.playerId === 'number' &&
        typeof player.name === 'string' &&
        typeof player.teamAbbrev === 'string',
    )
  );
}

function isPlayerStatsIndex(value: unknown): value is PlayerStatsIndex {
  return (
    isObject(value) &&
    value.schemaVersion === 1 &&
    Array.isArray(value.players) &&
    value.players.every(
      (player) =>
        isObject(player) &&
        typeof player.playerId === 'number' &&
        typeof player.teamAbbrev === 'string' &&
        (player.seasonStats === null || isObject(player.seasonStats)),
    )
  );
}

function isProviderSliceHeader(
  value: Record<string, unknown>,
  providerId: ProviderId,
): boolean {
  return (
    value.schemaVersion === 1 &&
    value.providerId === providerId &&
    typeof value.modelVersion === 'string' &&
    typeof value.syncedAt === 'string' &&
    isObject(value.capabilities) &&
    isAttribution(value.attribution)
  );
}

function isProviderTeamsSlice(
  value: unknown,
  providerId: ProviderId,
): value is ProviderTeamsSlice {
  return (
    isObject(value) &&
    isProviderSliceHeader(value, providerId) &&
    Array.isArray(value.teams)
  );
}

function isProviderSkatersSlice(
  value: unknown,
  providerId: ProviderId,
): value is ProviderSkatersSlice {
  return (
    isObject(value) &&
    isProviderSliceHeader(value, providerId) &&
    Array.isArray(value.skaters)
  );
}

function isProviderGoaliesSlice(
  value: unknown,
  providerId: ProviderId,
): value is ProviderGoaliesSlice {
  return (
    isObject(value) &&
    isProviderSliceHeader(value, providerId) &&
    Array.isArray(value.goalies)
  );
}

function isProviderShotsSlice(
  value: unknown,
  providerId: ProviderId,
): value is ProviderShotsSlice {
  return (
    isObject(value) &&
    isProviderSliceHeader(value, providerId) &&
    Array.isArray(value.shots)
  );
}

function isProviderTeamSlice(
  value: unknown,
  providerId: ProviderId,
): value is ProviderTeamSlice {
  return (
    isObject(value) &&
    isProviderSliceHeader(value, providerId) &&
    (value.team === null || isObject(value.team)) &&
    Array.isArray(value.games) &&
    Array.isArray(value.skaters) &&
    Array.isArray(value.goalies)
  );
}

function isProviderMetaDocument(
  value: unknown,
  providerId: ProviderId,
): value is ProviderMetaDocument {
  return (
    isObject(value) &&
    value.schemaVersion === 1 &&
    value.providerId === providerId &&
    typeof value.name === 'string' &&
    (value.status === 'available' || value.status === 'unavailable') &&
    isAttribution(value.attribution)
  );
}

function isTeamPayload(value: unknown): value is TeamPayload {
  return (
    isObject(value) &&
    value.schemaVersion === 1 &&
    typeof value.season === 'string' &&
    typeof value.generatedAt === 'string' &&
    typeof value.snapshotDate === 'string' &&
    isObject(value.team) &&
    typeof value.team.abbrev === 'string' &&
    typeof value.team.name === 'string' &&
    Array.isArray(value.roster) &&
    Array.isArray(value.games)
  );
}

function isPlayerPayload(value: unknown): value is PlayerPayload {
  return (
    isObject(value) &&
    value.schemaVersion === 1 &&
    typeof value.season === 'string' &&
    typeof value.generatedAt === 'string' &&
    typeof value.snapshotDate === 'string' &&
    isObject(value.player) &&
    typeof value.player.id === 'number' &&
    typeof value.player.name === 'string' &&
    typeof value.player.teamAbbrev === 'string' &&
    isObject(value.team) &&
    isObject(value.providers)
  );
}

async function fetchJson(
  fetchImpl: typeof fetch,
  url: string,
  label: string,
  signal?: AbortSignal,
): Promise<unknown> {
  const response = await fetchImpl(url, { signal });
  if (!response.ok) {
    throw new Error(`Could not load ${label} (HTTP ${response.status}).`);
  }
  return response.json();
}

export function createFetchLeagueDataSource({
  baseUrl,
  fetchImpl = fetch,
}: FetchLeagueDataSourceOptions = {}): LeagueDataSource {
  const envBaseUrl =
    typeof import.meta !== 'undefined'
      ? (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
          ?.VITE_DATA_BASE_URL
      : undefined;
  const resolvedBase = baseUrl ?? envBaseUrl ?? '/data/';
  const root = resolvedBase.replace(/\/+$/, '');
  let pointerPromise: Promise<CurrentPointer> | null = null;
  const sliceCache = new Map<string, Promise<unknown>>();

  function loadPointer(signal?: AbortSignal): Promise<CurrentPointer> {
    if (!pointerPromise) {
      pointerPromise = fetchJson(fetchImpl, `${root}/current.json`, 'the current snapshot pointer', signal)
        .then((payload) => {
          if (isObject(payload) && typeof payload.schemaVersion === 'number' && payload.schemaVersion !== 1) {
            throw new Error(
              `The current snapshot pointer uses unsupported schemaVersion ${payload.schemaVersion}; reload the page.`,
            );
          }
          if (!isCurrentPointer(payload)) {
            throw new Error('The current snapshot pointer payload is malformed.');
          }
          return payload;
        })
        .catch((error) => {
          pointerPromise = null;
          throw error;
        });
    }
    return pointerPromise;
  }

  async function loadSlice<T>(
    relativePath: string,
    label: string,
    guard: (payload: unknown) => payload is T,
  ): Promise<T> {
    const pointer = await loadPointer();
    const url = `${root}/snapshots/${encodeURIComponent(pointer.snapshotId)}/${relativePath}`;
    const cached = sliceCache.get(url);
    if (cached) {
      return cached as Promise<T>;
    }
    const promise = fetchJson(fetchImpl, url, label)
      .then((payload) => {
        if (isObject(payload) && typeof payload.schemaVersion === 'number' && payload.schemaVersion !== 1) {
          throw new Error(
            `The ${label} payload uses unsupported schemaVersion ${payload.schemaVersion}; reload the page.`,
          );
        }
        if (!guard(payload)) {
          throw new Error(`The ${label} payload is malformed.`);
        }
        return payload;
      })
      .catch((error) => {
        sliceCache.delete(url);
        throw error;
      });
    sliceCache.set(url, promise);
    return promise;
  }

  return {
    loadLeague() {
      return loadSlice('league.json', 'league snapshot', isLeagueIndex);
    },

    loadPlayerIndex() {
      return loadSlice('players/index.json', 'player index', isPlayerIndex);
    },

    loadPlayerStats() {
      return loadSlice('players/stats.json', 'player stats', isPlayerStatsIndex);
    },

    loadTeam(teamAbbrev) {
      const normalized = teamAbbrev.trim().toUpperCase();
      if (!normalized) {
        return Promise.reject(
          new Error('A team abbreviation is required to load a team snapshot.'),
        );
      }
      return loadSlice(
        `teams/${encodeURIComponent(normalized)}.json`,
        `team snapshot for ${normalized}`,
        isTeamPayload,
      );
    },

    loadPlayer(playerId) {
      if (!Number.isInteger(playerId) || playerId <= 0) {
        return Promise.reject(
          new Error('A positive integer player id is required to load a player snapshot.'),
        );
      }
      return loadSlice(
        `players/${playerId}.json`,
        `player snapshot for ${playerId}`,
        isPlayerPayload,
      );
    },

    loadProviderMeta(providerId) {
      return loadSlice(
        `providers/${encodeURIComponent(providerId)}/meta.json`,
        `the ${providerId} provider metadata`,
        (payload): payload is ProviderMetaDocument =>
          isProviderMetaDocument(payload, providerId),
      );
    },

    loadProviderTeams(providerId) {
      return loadSlice(
        `providers/${encodeURIComponent(providerId)}/teams.json`,
        `the ${providerId} provider teams`,
        (payload): payload is ProviderTeamsSlice =>
          isProviderTeamsSlice(payload, providerId),
      );
    },

    loadProviderSkaters(providerId) {
      return loadSlice(
        `providers/${encodeURIComponent(providerId)}/skaters.json`,
        `the ${providerId} provider skaters`,
        (payload): payload is ProviderSkatersSlice =>
          isProviderSkatersSlice(payload, providerId),
      );
    },

    loadProviderGoalies(providerId) {
      return loadSlice(
        `providers/${encodeURIComponent(providerId)}/goalies.json`,
        `the ${providerId} provider goalies`,
        (payload): payload is ProviderGoaliesSlice =>
          isProviderGoaliesSlice(payload, providerId),
      );
    },

    loadProviderTeam(providerId, teamAbbrev) {
      const normalized = teamAbbrev.trim().toUpperCase();
      if (!normalized) {
        return Promise.reject(
          new Error('A team abbreviation is required to load a provider team slice.'),
        );
      }
      return loadSlice(
        `providers/${encodeURIComponent(providerId)}/teams/${encodeURIComponent(normalized)}.json`,
        `the ${providerId} ${normalized} team slice`,
        (payload): payload is ProviderTeamSlice =>
          isProviderTeamSlice(payload, providerId),
      );
    },

    loadProviderTeamShots(providerId, teamAbbrev, perspective) {
      const normalized = teamAbbrev.trim().toUpperCase();
      if (!normalized) {
        return Promise.reject(
          new Error('A team abbreviation is required to load provider shots.'),
        );
      }
      if (perspective !== 'for' && perspective !== 'against') {
        return Promise.reject(new Error(`Unknown shot perspective "${perspective}".`));
      }
      return loadSlice(
        `providers/${encodeURIComponent(providerId)}/teams/${encodeURIComponent(normalized)}/shots-${perspective}.json`,
        `the ${providerId} ${normalized} ${perspective} shots`,
        (payload): payload is ProviderShotsSlice =>
          isProviderShotsSlice(payload, providerId),
      );
    },
  };
}
