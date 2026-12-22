# League Data Pipeline

The league-wide snapshot is produced by one command:

```bash
pnpm data
```

It fetches NHL league facts, runs configured provider adapters, validates the canonical snapshot, and writes split payloads for lazy loading to `public/data/`.

## Configuration

| CLI flag | Env variable | Default | Values |
| --- | --- | --- | --- |
| `--season` | `DD_SEASON` | current NHL season | eight digits, e.g. `20262027` |
| `--providers` | `DD_PROVIDERS` | all four provider IDs | comma-separated IDs, or empty string for none |
| `--refresh` | `DD_REFRESH` | `auto` | `auto`, `force`, `offline` |
| `--cache-dir` | `DD_CACHE_DIR` | `.cache/nhl` | local raw response cache |
| `--output-dir` | `DD_OUTPUT_DIR` | `public/data` | split snapshot output |
| `--help` | — | — | print usage |

Refresh modes:

- `auto` sends conditional `If-None-Match` / `If-Modified-Since` requests and reuses cached responses on `304`.
- `force` ignores cached validators, fetches every endpoint, and overwrites cache entries.
- `offline` reads only the local cache and fails with an actionable cache-miss error.

Provider credentials belong in local environment or ignored `.env` files only. The CLI loads `.env.local` then `.env` from the working directory before reading configuration; existing environment variables take precedence. Credentials are never written to cache or delivered snapshots.

## NHL endpoints used

| Purpose | Endpoint |
| --- | --- |
| Standings snapshot (all 32 teams, conferences, divisions, logos) | `GET https://api-web.nhle.com/v1/standings/now` |
| Active roster and player headshot metadata | `GET https://api-web.nhle.com/v1/roster/{teamAbbrev}/{season}` |
| Full regular-season schedule and results | `GET https://api-web.nhle.com/v1/club-schedule-season/{teamAbbrev}/{season}` |
| Skater and goalie season statistics | `GET https://api-web.nhle.com/v1/club-stats/{teamAbbrev}/{season}/2` |

`standings/now` redirects to the dated standings response; its date and `standingsDateTimeUtc` supply `snapshotDate`. Regular-season games are filtered to `gameType === 2`; team schedules are deduplicated by game ID and conflicting duplicates fail.

Team brand colours are curated for all 32 clubs in `scripts/data/team-colors.mjs`; team names, abbreviations, conferences, divisions, and light/dark logo URLs come from the standings API.

## Caching and delivery

Raw JSON responses are cached one file per URL under `.cache/nhl/`, including ETag, Last-Modified, fetch time, and body. Cache writes are atomic. Snapshot delivery is staged and swapped into the output directory only after full validation, so failed runs never leave partial data. Stale team/player files from previous runs are removed by the swap.

## Canonical entities

TypeScript definitions live in `src/types/data.ts`.

- **Team** — NHL id, abbreviation, name, market, conference, division, brand colours, light/dark logos.
- **StandingsRow** — snapshot date, record, points, goal differential, sequences, home/road/last-10 splits.
- **Game** — regular-season game metadata, home/away teams and scores, state, venue, winning players.
- **Player** — active roster bio, team, position group, headshot URL or initials fallback, season stats.
- **SkaterSeason / GoalieSeason** — regular-season NHL counting and rate stats.
- **ProviderMeta** — configured provider status, model version, sync time, capabilities, attribution, and file href.
- **ProviderSnapshot** — provider-isolated xG records: `teams`, `games`, `skaters`, `goalies`, and optional `shots`. Every record carries `providerId`, `modelVersion`, `syncedAt`, and `attribution`.
- **Shot** — shot-level provider xG record with metadata and non-negative finite `xg`.

Values from different providers and model versions are never averaged or merged into one field.

## Delivered files

```text
public/data/
├── manifest.json          # counts, provider statuses, sources/endpoints, file map
├── league.json            # 32-team index, standings, team hrefs, provider metadata
├── players/
│   ├── index.json         # lightweight searchable player index (128+ bytes each)
│   └── {playerId}.json    # player bio, season stats, team, provider slices
├── teams/
│   └── {abbrev}.json      # team info, standing row, roster refs, games, provider slices
└── providers/
    └── {providerId}.json  # full normalized ProviderSnapshot for available providers
```

`teams/{abbrev}.json` includes the team's games with a `perspective` summary (`isHome`, opponent, scores, `result`). `players/{playerId}.json` includes player-scoped provider records and shots. Unavailable providers appear in `manifest.json` and `league.json` with an explicit reason and no provider file.

## Provider adapter contract

Adapters live at `scripts/data/adapters/{providerId}.mjs` and export `fetchSnapshot(context)`, where context includes `providerId`, `season`, `cacheDir`, `refreshMode`, `env`, `now`, `fetchImpl`, and `logger`.

An adapter returns either:

- A snapshot object with `modelVersion`, `capabilities` (`team`, `game`, `skater`, `goalie`, `shotLevel` booleans), optional `syncedAt` / `attribution`, and optional record arrays `teams`, `games`, `skaters`, `goalies`, `shots`. The pipeline stamps `providerId`, `modelVersion`, `syncedAt`, and `attribution` onto every record and rejects mismatches.
- `{ status: 'unavailable', reason: '...' }` when credentials or data are intentionally unavailable.

If no adapter module exists, the provider is recorded as unavailable with an explicit reason. Adapter exceptions fail the sync before any output is written.

Provider attribution texts:

| Provider | Attribution |
| --- | --- |
| MoneyPuck | `MoneyPuck (moneypuck.com)` |
| Natural Stat Trick | `Natural Stat Trick (naturalstattrick.com)` |
| onice.dev | `Data: onice.dev` |
| Puck Nightly | `Source: Puck Nightly (pucknightly.com)` |

## Validation

Validation runs before delivery and fails with `DataValidationError` listing every actionable problem:

- exactly 32 teams with unique ids/abbreviations, names, conferences, divisions, colours, and light/dark logos;
- 32 unique standings rows matching teams and the snapshot date;
- unique regular-season games with valid dates, known teams, non-negative scores, at least 82 games per team, and identical duplicate schedules (conflicting duplicate game metadata fails);
- active players with known teams, unique ids, position groups, at least one active skater and goalie per team, initials fallback when headshots are null, matching season stats, and at least one skater and goalie stat line per team;
- provider metadata/snapshot consistency, supported provider IDs, available providers exposing at least one capability with non-empty matching record arrays, unique team/game/player record ids, canonical references, finite non-negative xG metrics at any nesting depth, and complete metadata on every record;
- count totals matching the arrays.
