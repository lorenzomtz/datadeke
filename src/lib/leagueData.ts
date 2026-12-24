import type {
  LeagueIndex,
  PlayerIndex,
  PlayerPayload,
  ProviderMeta,
  ProviderSnapshot,
  TeamPayload,
} from '../types/data';

export interface LeagueDataSource {
  loadLeague(signal?: AbortSignal): Promise<LeagueIndex>;
  loadProvider(meta: ProviderMeta, signal?: AbortSignal): Promise<ProviderSnapshot>;
  loadPlayerIndex?(signal?: AbortSignal): Promise<PlayerIndex>;
  loadTeam?(teamAbbrev: string, signal?: AbortSignal): Promise<TeamPayload>;
  loadPlayer?(playerId: number, signal?: AbortSignal): Promise<PlayerPayload>;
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

function isProviderSnapshot(value: unknown): value is ProviderSnapshot {
  return (
    isObject(value) &&
    value.schemaVersion === 1 &&
    typeof value.providerId === 'string' &&
    typeof value.modelVersion === 'string' &&
    typeof value.syncedAt === 'string' &&
    isObject(value.capabilities) &&
    isObject(value.attribution) &&
    typeof value.attribution.text === 'string' &&
    typeof value.attribution.url === 'string' &&
    Array.isArray(value.teams) &&
    Array.isArray(value.games) &&
    Array.isArray(value.skaters) &&
    Array.isArray(value.goalies) &&
    Array.isArray(value.shots)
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
    Array.isArray(value.games) &&
    isObject(value.providers)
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
  baseUrl = '/data/',
  fetchImpl = fetch,
}: FetchLeagueDataSourceOptions = {}): LeagueDataSource {
  const root = baseUrl.replace(/\/+$/, '');

  return {
    async loadLeague(signal) {
      const payload = await fetchJson(
        fetchImpl,
        `${root}/league.json`,
        'the league snapshot',
        signal,
      );
      if (!isLeagueIndex(payload)) {
        throw new Error('The league snapshot payload is malformed.');
      }
      return payload;
    },

    async loadProvider(meta, signal) {
      if (!meta.href) {
        throw new Error(`Provider ${meta.providerId} has no delivered snapshot file.`);
      }
      const href = meta.href.replace(/^\/+/, '');
      const payload = await fetchJson(
        fetchImpl,
        `${root}/${href}`,
        `the ${meta.name} provider snapshot`,
        signal,
      );
      if (!isProviderSnapshot(payload)) {
        throw new Error(`The ${meta.name} provider snapshot payload is malformed.`);
      }
      return payload;
    },

    async loadPlayerIndex(signal) {
      const payload = await fetchJson(
        fetchImpl,
        `${root}/players/index.json`,
        'the player index',
        signal,
      );
      if (!isPlayerIndex(payload)) {
        throw new Error('The player index payload is malformed.');
      }
      return payload;
    },

    async loadTeam(teamAbbrev, signal) {
      const normalized = teamAbbrev.trim().toUpperCase();
      if (!normalized) {
        throw new Error('A team abbreviation is required to load a team snapshot.');
      }
      const payload = await fetchJson(
        fetchImpl,
        `${root}/teams/${normalized}.json`,
        `the ${normalized} team snapshot`,
        signal,
      );
      if (!isTeamPayload(payload)) {
        throw new Error(`The ${normalized} team snapshot payload is malformed.`);
      }
      return payload;
    },

    async loadPlayer(playerId, signal) {
      if (!Number.isInteger(playerId) || playerId <= 0) {
        throw new Error('A positive integer player id is required to load a player snapshot.');
      }
      const payload = await fetchJson(
        fetchImpl,
        `${root}/players/${playerId}.json`,
        `the player ${playerId} snapshot`,
        signal,
      );
      if (!isPlayerPayload(payload)) {
        throw new Error(`The player snapshot for ${playerId} is malformed.`);
      }
      return payload;
    },
  };
}
