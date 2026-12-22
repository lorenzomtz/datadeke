export const NHL_API_BASE = 'https://api-web.nhle.com';

export const NHL_ENDPOINTS = Object.freeze({
  standings: `${NHL_API_BASE}/v1/standings/now`,
  roster: `${NHL_API_BASE}/v1/roster/{teamAbbrev}/{season}`,
  schedule: `${NHL_API_BASE}/v1/club-schedule-season/{teamAbbrev}/{season}`,
  clubStats: `${NHL_API_BASE}/v1/club-stats/{teamAbbrev}/{season}/2`,
});

export const NHL_ENDPOINT_TEMPLATES = Object.freeze([
  NHL_ENDPOINTS.standings,
  NHL_ENDPOINTS.roster,
  NHL_ENDPOINTS.schedule,
  NHL_ENDPOINTS.clubStats,
]);

function localizedAbbrev(teamAbbrev) {
  return typeof teamAbbrev === 'string' ? teamAbbrev : teamAbbrev?.default;
}

export async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(limit, items.length));
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) {
        return;
      }
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

export function createNhlClient({ season, cache, concurrency = 6 }) {
  function endpoint(template, teamAbbrev) {
    return template
      .replace('{teamAbbrev}', encodeURIComponent(teamAbbrev))
      .replace('{season}', encodeURIComponent(season));
  }

  async function fetchTeamData(teamAbbrev) {
    try {
      const [roster, schedule, clubStats] = await Promise.all([
        cache.fetchJson(endpoint(NHL_ENDPOINTS.roster, teamAbbrev)),
        cache.fetchJson(endpoint(NHL_ENDPOINTS.schedule, teamAbbrev)),
        cache.fetchJson(endpoint(NHL_ENDPOINTS.clubStats, teamAbbrev)),
      ]);
      return { abbrev: teamAbbrev, roster, schedule, clubStats };
    } catch (error) {
      throw new Error(`Failed to sync NHL data for ${teamAbbrev}: ${error.message}`, {
        cause: error,
      });
    }
  }

  async function fetchLeagueData() {
    const standings = await cache.fetchJson(NHL_ENDPOINTS.standings);
    const rows = Array.isArray(standings?.standings) ? standings.standings : [];
    const teamAbbrevs = rows.map((row) => localizedAbbrev(row.teamAbbrev)).filter(Boolean);
    const uniqueAbbrevs = [...new Set(teamAbbrevs)];
    const teams = await mapWithConcurrency(uniqueAbbrevs, concurrency, fetchTeamData);
    return { standings, teams };
  }

  return { fetchLeagueData, fetchTeamData, endpoint };
}
