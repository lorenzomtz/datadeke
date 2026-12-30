# League Data Pipeline

The league-wide snapshot is produced by one command:

```bash
pnpm data
```

It fetches league-wide NHL facts for all 32 teams, runs configured provider adapters, validates the canonical snapshot, and writes a **Published snapshot** of split JSON slices to the output directory (`public/data/` by default). Publishing uploads the validated snapshot to Cloudflare R2 at `data.datadeke.com`; the Docker image carries no snapshot data.

See also [Getting Started](getting-started.md), [Provider Setup](providers.md), [Architecture](architecture.md), and the [Contributing Guide](../CONTRIBUTING.md).

## Configuration

| CLI flag | Env variable | Default | Values |
| --- | --- | --- | --- |
| `--season` | `DD_SEASON` | current NHL season | eight digits, e.g. `20262027` |
| `--providers`, `--enabled-providers` | `DD_ENABLED_PROVIDERS` (fallback `DD_PROVIDERS`) | all four provider IDs | comma-separated enabled IDs, or empty string for none |
| `--default-model` | `DD_DEFAULT_MODEL` | `moneypuck` if enabled, otherwise the first enabled provider; retains `moneypuck` when none are enabled | registered enabled provider ID (when any provider is enabled) |
| `--refresh` | `DD_REFRESH` | `auto` | `auto`, `force`, `offline` |
| `--cache-dir` | `DD_CACHE_DIR` | `.cache/nhl` | local raw response cache |
| `--output-dir` | `DD_OUTPUT_DIR` | `public/data` | split snapshot output |
| `--concurrency` | `DD_CONCURRENCY` | `6` | positive integer concurrent request limit |
| `--rate-limit` | `DD_RATE_LIMIT` | `60` | positive per-minute provider request budget |
| `--credentials-file` | `DD_CREDENTIALS_FILE` | none | path to local env file containing provider keys |
| `--credentials-dir` | `DD_CREDENTIALS_DIR` | none | directory of `<providerId>.key` files |
| `--status` | — | — | report provider status without syncing or printing secrets |
| `--fixtures` | — | — | write a deterministic offline fixture Published snapshot (no network or credentials) |
| `--publish` | — | — | upload the validated snapshot to R2 and flip `current.json` |
| `--rollback <snapshotId>` | — | — | verify a stored snapshot and repoint `current.json` (no sync) |
| `--help` | — | — | print usage |

Refresh modes:

- `auto` sends conditional `If-None-Match` / `If-Modified-Since` requests and reuses cached responses on `304`.
- `force` ignores cached validators, fetches every endpoint, and overwrites cache entries.
- `offline` reads only the local cache and fails with an actionable cache-miss error.

Provider credentials belong in local environment or ignored `.env` files only. The CLI loads `.env.local`
and `.env` from the working directory before reading configuration; existing environment variables take
precedence. Provider credentials resolve in order: environment variables, `--credentials-file`, then
per-provider key files (`ONICE_API_KEY_FILE`, `NATURALSTATTRICK_KEY_FILE`, or `--credentials-dir` with
`onice.key` / `naturalstattrick.key`). When at least one provider is enabled, an explicitly configured default
model must be one of the enabled providers. Credential values are never written to cache, delivered snapshots,
status output, or client bundles.

## Public model provider registry

The canonical registry lives in `src/lib/providerRegistry.mjs`, typed by
`src/lib/providerRegistry.d.mts` and re-exported from `src/lib/modelRegistry.ts`. The provider metadata used by
pages comes from `src/content/providers.ts`, which maps registry definitions into the normalized public contract
instead of duplicating provider-specific fields.

Each `XgProvider` definition carries:

- identity: `id`, `displayName`, `modelVersion`
- access: `accessTier` (`public-download` or `key-required`), `syncMethods`, and credential env/file requirements
- `methodology` with a plain-language summary and URL
- `attribution` with label, provider URL, and `termsUrl`
- `capabilities` flags for `shotLevel`, `team`, `skater`, `goalie`, `gameLog`, `situation`, and `periodSplits`
- `coverage` for teams, seasons, and a summary
- a `sync(config)` method returning a normalized `ProviderSnapshot` or `{ status: 'unavailable', reason }`

The registry rejects duplicate or missing IDs, invalid/missing capability flags, missing methodology, coverage,
sync methods, attribution or terms links, and key-required providers without documented credential
requirements. `createProviderRegistry()` exposes `enabledProviders`, `configuredProviders`, `defaultProvider`,
and status entries. `CAPABILITY_LABELS` and `getEnabledCapabilities()` supply UI labels from capability flags.

Provider status distinguishes four states:

| Status | Meaning |
| --- | --- |
| `enabled` | enabled, public-download provider ready to sync (no credential required) |
| `configured` | enabled, key-required provider with its credential available |
| `unconfigured` | enabled, key-required provider with its credential missing or unreadable |
| `disabled` | not in the enabled provider list |

Check configuration at any time without syncing:

```bash
pnpm data --status
```

Status output prints provider names, statuses, capabilities, attribution, default model, and credential
locations (env variable or file path labels) but never credential values.

Capabilities never fall back across providers. A provider that lacks `shotLevel` leaves shot-level features
unavailable instead of borrowing another model's values; DataDeke does not fit, train, or blend xG models.
Test fixtures for full, partial, aggregate-only, and unconfigured providers live in
`src/lib/providerFixtures.mjs`.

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
- **Player** — active roster or club-stats-derived bio, team, position group, headshot URL or initials fallback, season stats.
- **Historical roster and club-stats union** — canonical players are built from the union of roster entries and club-stats entries. When a club-stats entry has no roster entry on that team, normalization synthesizes a canonical player from the available club-stats fields (`playerId`, first/last name, headshot, and skater `positionCode`); skaters with position code `D` are classified as `defense`, other skaters as `forward`, and club-stats goalies as `goalie`. If the same player has a roster entry on another team, the stats-bearing winning candidate supplies the canonical team and `seasonStats`, while roster-only bio fields (`sweaterNumber`, `shootsCatches`, birth details, measurements) are preserved from the roster entry. Bio fields remain null when no roster entry exists anywhere; roster-only players remain canonical players with `seasonStats: null`. Canonical players retain the schema-required `active: true` flag, including club-stats-derived players. This keeps stat-bearing players from being dropped when historical roster and club-stats responses diverge.
- **Duplicate historical roster entries** — when the NHL roster endpoint lists the same player on multiple team rosters for a season, the player is stored once. Normalization prefers the team whose club stats contain the player's regular-season stats; if multiple teams have stats, it prefers more games played and then breaks ties by team abbreviation. Stats-less duplicates also break ties by team abbreviation.
- **SkaterSeason / GoalieSeason** — regular-season NHL counting and rate stats.
- **ProviderMeta** — delivered data availability (`available` / `unavailable`), registry configuration state (`configStatus`: `enabled`, `configured`, `unconfigured`, or `disabled` when delivered), model version, sync time, capabilities, attribution, optional table context (`tableContext`: table type, strength/score/venue state, settings, and per-table context), and file href. `league.json` and `manifest.json` also carry the configured `defaultModel` used for active-model fallback.
- **ProviderSnapshot** — provider-isolated xG records: `teams`, `games`, `skaters`, `goalies`, and optional `shots`. Every record carries `providerId`, `modelVersion`, `syncedAt`, and `attribution`; provider snapshots may also carry `tableContext` describing the selected view/table settings. Optional normalized fields used by the derived-analytics layer are documented in [Derived Analytics and Provenance](derived-analytics.md#provider-input-fields).
- **Shot** — shot-level provider xG record with metadata and non-negative finite `xg`, plus optional normalized `shotId`, `period`, `timeSeconds`, `distanceFeet`, `shotDistance`, `onGoal`, `goal`, `outcome`, `shotType`, `strength`, `situation`, `emptyNet`, `goalieId`, `goalieInNet`, `xCord`, `yCord`, `xCordAdjusted`, `yCordAdjusted`, `arenaAdjustedXCord`, `arenaAdjustedYCord`, `teamAbbrev`, and `opponentTeamAbbrev` context.

Values from different providers and model versions are never averaged or merged into one field.

## Delivered files

`pnpm data` writes a **Published snapshot** into the output directory:

```text
<outputDir>/
├── current.json                         # { schemaVersion, snapshotId, season, generatedAt } — no-cache
└── snapshots/<snapshotId>/
    ├── manifest.json                    # counts, providers, sources, and slices{path:{sha256,bytes}}
    ├── league.json                      # 32-team index, standings, team hrefs, provider metadata
    ├── teams/{abbrev}.json              # official team, standings, roster, games (no provider slices)
    ├── players/index.json               # lightweight searchable player index
    ├── players/stats.json               # official season stats for all players
    ├── players/{playerId}.json          # selected player payload (bio/stats + provider shots)
    └── providers/{providerId}/
        ├── meta.json                    # provider metadata/status/capabilities/attribution
        ├── teams.json                   # all-team ProviderTeamRecord rows
        ├── skaters.json                 # all-team skater rows (gameLog stripped)
        ├── goalies.json                 # all-team goalie rows
        └── teams/{abbrev}.json          # team record, team games, skater/goalie rows
            └── shots-for.json, shots-against.json  # bounded shot records per perspective
```

Snapshot ids are UTC timestamps (`YYYYMMDDTHHMMSSZ`) derived from the sync's `generatedAt`. Every slice is compact JSON and `manifest.json` records its byte length and SHA-256 checksum. Slices are immutable and served with `Cache-Control: public, max-age=31536000, immutable` from `data.datadeke.com`; `current.json` is `no-cache` and revalidated with ETag. The SPA resolves the pointer once per session and fetches only the slices needed by the active Page. Provider records stay isolated by provider; unavailable providers appear in `league.json` and `manifest.json` with an explicit reason and have no provider directory.

### Publishing, retention, and rollback

With `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET` set in the process environment or a local env file, `pnpm data --publish`:

1. Verifies every local slice against the manifest's byte length and SHA-256 before upload.
2. Uploads `snapshots/<snapshotId>/...` and verifies each upload (ETag where provided, manifest read-back).
3. Skips publishing when every slice hash matches the current snapshot (no-op).
4. Flips `current.json` only after all uploads verify, then prunes snapshots beyond the current plus two prior snapshots.

A failed upload never moves `current.json`; objects uploaded by the failed attempt are removed. `pnpm data --rollback <snapshotId>` downloads and verifies the target manifest and every slice checksum and count with bounded parallel workers, logging progress before repointing `current.json`; rollback does not prune. The scheduled GitHub Actions workflow (`.github/workflows/data-publish.yml`) runs `pnpm data --publish` daily at 13:00 UTC and supports `workflow_dispatch` publish and rollback; provider and R2 credentials live in the `data-publish` environment secrets. Missing or rejected provider credentials publish an explicit unavailable Provider status with a workflow warning instead of substituting another provider.

## Provider adapter contract

Puck Nightly shot rows that reference a game absent from its games table are skipped with a Provider warning instead of aborting the whole sync; valid shots still publish and the existing team/game coverage checks still apply. This keeps one lagging upstream row from blocking the daily `data-publish` run while the warning records the skipped game ids.

Adapters live at `scripts/data/adapters/{providerId}.mjs` and provide the registry's `XgProvider.sync(config)` contract, where `ProviderConfig` includes `providerId`, `season`, `cacheDir`, `refreshMode`, `env`, `concurrency`, `rateLimitPerMinute`, and `credentialPath`, plus optional `fetchImpl`, `logger`, and `now` for cached/download behavior and deterministic tests. Adapters can export `sync(config)` directly (canonical) or the legacy `fetchSnapshot(context)` shape, where context includes those fields plus `config`. Built-in definitions without an adapter return an explicit unavailable reason.

An adapter returns either:

- A snapshot object with `modelVersion`, `capabilities` (`shotLevel`, `team`, `skater`, `goalie`, `gameLog`, `situation`, `periodSplits` booleans), optional `syncedAt` / `attribution` / `tableContext` / `dataAsOf`, and optional record arrays `teams`, `games`, `skaters`, `goalies`, `shots`. The pipeline stamps `providerId`, `modelVersion`, `syncedAt`, and `attribution` onto every record and rejects mismatches; `tableContext` and `dataAsOf` are preserved on the normalized snapshot and provider metadata.
- `{ status: 'unavailable', reason: '...' }` when credentials or data are intentionally unavailable.

If no adapter module exists, the provider is recorded as unavailable with an explicit reason. Adapter exceptions fail the sync before any output is written. Adapters must not substitute another provider's values when a capability or field is missing.

Registry metadata and required attribution:

| Provider | Access tier | Capabilities | Attribution | Methodology / terms |
| --- | --- | --- | --- | --- |
| MoneyPuck | `public-download` | all flags | `xG data: MoneyPuck.com` | [About](https://moneypuck.com/about.htm) |
| Natural Stat Trick | `key-required` | aggregate + game log + situation (no shots/period splits) | `Natural Stat Trick (naturalstattrick.com)` | [Glossary](https://www.naturalstattrick.com/glossary.php?lines=) · [Policy](https://www.naturalstattrick.com/scraping.php) |
| onice.dev | `key-required` | aggregate + game log + situation (no shots/period splits) | `Data: onice.dev` | [API docs](https://onice.dev/docs/api/) · [Terms](https://onice.dev/terms/) |
| Puck Nightly | `public-download` | all flags | `Source: Puck Nightly (pucknightly.com)` | [Methodology](https://pucknightly.com/methodology/) · [Terms](https://pucknightly.com/terms/) |

### MoneyPuck adapter

`scripts/data/adapters/moneypuck.mjs` is the implemented default provider adapter. It requests only listed current-season MoneyPuck downloads through the shared cache (supporting `auto`, `force`, and `offline` refresh modes):

- Season summaries: `https://moneypuck.com/moneypuck/playerData/seasonSummary/<startYear>/regular/teams.csv`, `skaters.csv`, and `goalies.csv`. All-situation (`situation=all`) values populate each record's top-level fields; `5on5`, `5on4`, `4on5`, and `other` rows populate a nested `situations` map on each team, skater, and goalie record (supporting the `situation` Capability). Summary season mismatches fail clearly.
- Game-by-game team data: `https://moneypuck.com/moneypuck/playerData/careers/gameByGame/all_teams.csv`, filtered to the requested season's regular-season (`playoffGame=0`) `position=Team Level` rows. Two HOME/AWAY rows per situation normalize into one `ProviderGameRecord`, with all-situation values at top level, a nested `situations` map, and `shotsOnGoalHome`/`shotsOnGoalAway`. Older seasons and playoff rows in this multi-season archive are skipped.
- Shot data: `https://peter-tanner.com/moneypuck/downloads/shots_<startYear>.zip`, filtered to regular-season (`isPlayoffGame=0`) shots and normalized to canonical shots. MoneyPuck's current-shot `game_id` form (for example `20001`) maps to the canonical NHL game id (`2026020001` for the matching season) and is cross-checked against the game file.

Normalized records preserve MoneyPuck's published values and stamp provider metadata through the normal pipeline: teams map `xGoalsFor`, `xGoalsAgainst`, `goalsFor`, `goalsAgainst`, `iceTime` → `toiSeconds`, `shotAttemptsFor` → `attempts`, and `shotsOnGoalFor` → `shotsOnGoal`; skaters map `I_F_xGoals` → `xg`, `I_F_goals` → `goals`, `icetime` → `toiSeconds`, `I_F_shotAttempts` → `attempts`, and `I_F_shotsOnGoal` → `shotsOnGoal`; goalies map `xGoals` → `xg`, `goals` → `goals`, `icetime` → `toiSeconds`, `unblocked_shot_attempts` → `attempts`, and `ongoal` → `shotsOnGoal`. Goalie GSAx is left to the derived-analytics layer rather than invented from provider fields.

Each shot preserves `shotId`, `timeSeconds`, `outcome` (`goal`, `shot-on-goal`, or `miss`), `shotType`, raw and adjusted coordinates (`xCord`, `yCord`, `xCordAdjusted`, `yCordAdjusted`, `arenaAdjustedXCord`, `arenaAdjustedYCord`), `distanceFeet` (`arenaAdjustedShotDistance`), `shotDistance`, `onGoal`, `goal`, `emptyNet`, `goalieInNet`, `goalieId` when a goalie is in net, `strength` (for example `5v5`, `5v4`), `situation` (`5on5`, `5on4`, `4on5`, or `other`), shooter `playerId`, `teamAbbrev`, and `opponentTeamAbbrev`. The adapter records `modelVersion` as `moneypuck-xg-<startYear>-<endYear>` and returns the sync timestamp and `xG data: MoneyPuck.com` attribution.

MoneyPuck shot files exclude blocked attempts. If an upstream row reports `BLOCKED`, the adapter omits it instead of assigning synthetic xG. Required-column checks, strict numeric/season validation, per-team skater/goalie/game/shot coverage, game-count checks against `games_played`, shot coverage for every game, and game/team cross-checks fail clearly on missing files, schema drift, or partial seasons. MoneyPuck's player/team and shot data dictionaries are linked from [Provider Setup](providers.md#moneypuck).

### Natural Stat Trick adapter

`scripts/data/adapters/naturalstattrick.mjs` is the implemented approved-key aggregate-only adapter. It reads `NATURALSTATTRICK_KEY` (or `NATURALSTATTRICK_KEY_FILE` / `--credentials-dir`) and sends the key only in the `nst-key` header, so URLs and cache entries never contain credentials. It requests only `https://data.naturalstattrick.com/` table pages (never `www.naturalstattrick.com` or other subdomains), through the shared cache and a sliding-window request limiter that stays conservative for the published 80 loads per 5 minutes and 180 loads per hour token limits.

- Team Season Totals: `https://data.naturalstattrick.com/teamtable.php?fromseason=<season>&thruseason=<season>&stype=2&sit=all&score=all&rate=n&team=all&loc=B&gpfilt=none&fd=&td=&tgp=410`. All 32 teams map `xGF` → `xgFor`, `xGA` → `xgAgainst`, `xGF%` → `xgPct`, `GF`/`GA` → `goalsFor`/`goalsAgainst`, `TOI` → `toiSeconds`, `CF` → `attempts`, `SF` → `shotsOnGoal`, and `GP` → `gamesPlayed`.
- Skater Individual Season Totals: `https://data.naturalstattrick.com/playerteams.php?...&stdoi=std&rate=n&team=ALL&pos=S...`, mapping `ixG` → `xg`, `Goals` → `goals`, `TOI` → `toiSeconds`, `iCF` → `attempts`, and `Shots` → `shotsOnGoal`, with player IDs parsed from player links.
- Goalie Season Totals: `https://data.naturalstattrick.com/playerteams.php?...&stdoi=g&rate=n&team=ALL&pos=G...`, mapping `xG Against` → `xg`, `Goals Against` → `goals`, `Shots Against` → `attempts`/`shotsOnGoal`, `TOI` → `toiSeconds`, and `GSAA` → `goalsSavedAboveAverage` (retained as NST’s Goals Saved Above Average, not mislabeled as xG-based Goalie GSAx).
- Team Game Log: `https://data.naturalstattrick.com/games.php?fromseason=<season>&thruseason=<season>&stype=2&sit=all&score=all&rate=n&team=all&loc=B`. Two team rows per game normalize into one `ProviderGameRecord` with canonical NHL `gameId` mapping (`20590` → `2026020590` for `20262027`), home/away team abbreviations, and `xgHome`/`xgAway`, `goalsHome`/`goalsAway`, and shots-on-goal values.

Every snapshot records `modelVersion` as `naturalstattrick-xg-<startYear>-<endYear>`, returns the sync timestamp and `Natural Stat Trick (naturalstattrick.com)` attribution, and stores `tableContext` with the table types, strength/score/venue state, and query settings on the snapshot and provider metadata for display alongside the attribution. Missing keys, rejected/unapproved keys, and rate-limit responses make the provider unavailable with actionable guidance (including the 80-per-5-minute and 180-per-hour limits) instead of scraping or falling back. Required-column checks, numeric/season validation, 32-team coverage, and canonical game/team checks fail clearly on schema drift or partial tables. The adapter never returns shots and keeps `shotLevel` and `periodSplits` false.

### onice.dev adapter

`scripts/data/adapters/onice.mjs` is the implemented free-plan aggregate-only adapter. It reads `ONICE_API_KEY` (or `ONICE_API_KEY_FILE` / `--credentials-dir`) and sends the key only in the `X-API-Key` header, so URLs and cache entries never contain credentials. It requests only approved endpoints under `https://onice.dev/api/v1/` and never requests paid-plan endpoints such as shots, shifts, EDGE tracking, or same-day processed games (free-plan games appear at 12:00 UTC the next day).

- `https://onice.dev/api/v1/tables/teams?seasons=<season>&stype=2&sit=all&score=all&rate=n&loc=B&limit=1000&offset=<offset>` — one row per team; maps `xgf`/`xga`/`xgf_pct`, `gf`/`ga`, `cf`/`ff`/`sf`, `toi` (minutes → `toiSeconds`), `gp`, and related metrics.
- `https://onice.dev/api/v1/tables/skaters?seasons=<season>&stype=2&sit=all&score=all&rate=n&loc=B&kind=std&split=true&limit=1000&offset=<offset>` — one row per player and team; maps `ixg` → `xg`, `goals`, `icf`/`iff` → `attempts`, `shots`/`isf` → `shotsOnGoal`, `toi`, and `gp`. Rows are grouped by `playerId`: the canonical team is the row with the most games played, then most TOI, then the alphabetically first team abbreviation; additive fields are summed across the player's team rows, and optional additive fields are kept only when present on every grouped row.
- `https://onice.dev/api/v1/tables/goalies?seasons=<season>&stype=2&sit=all&score=all&rate=n&loc=B&split=true&limit=1000&offset=<offset>` — one row per goalie and team; maps `xga` → `xg`, `goals_against` → `goals`, `shots_against` → `attempts`/`shotsOnGoal`, `toi`, `gp`, published `gsax` → `gsax`, and published `gsaa` → `goalsSavedAboveAverage` (not mislabeled as xG-based GSAx). Grouped by `playerId` with the same canonical-team and additive-field rules; multi-team `sv_pct` → `savePct` and `gaa` → `goalsAgainstAverage` are weighted by `shots_against` and TOI respectively, while single-row values pass through unchanged.
- `https://onice.dev/api/v1/tables/games?seasons=<season>&stype=2&sit=all&score=all&rate=n&loc=B&limit=1000&offset=<offset>` — team-and-game rows; two sides per `game_id` normalize into one `ProviderGameRecord` with canonical home/away teams, `xgHome`/`xgAway`, `goalsHome`/`goalsAway`, and shots on goal. The `game` label is parsed in both API perspectives (`AWAY @ HOME` and `HOME vs AWAY`) and cross-checked against `team`/`opponent`.

Every list endpoint honors `meta.next_offset` pagination with `limit=1000` through the shared cache (`auto`, `force`, and `offline` refresh modes). The adapter enforces the Free plan’s 30-calls-per-minute limit and per-sync daily credit ceiling locally, checks quota headers/remaining credits, honors short `429`/`Retry-After` backoff while capping long retry waits, and reports missing/invalid keys, plan restrictions (newest two seasons, free-plan tables, 12:00 UTC game delay), and quota/rate limits (3,000 credits/month, 100 credits/day, 30 calls/minute) with actionable guidance. Snapshots record `modelVersion` as `onice-metrics-<meta.metrics_version>`, attribution `Data: onice.dev` linking to <https://onice.dev/>, and `tableContext` noting the free plan is non-commercial and that values are onice.dev calculations from public NHL data, not official NHL statistics. Required-field checks, 32-team coverage, duplicate player/team rows, orientation checks, and game-side matching fail clearly on schema drift or partial responses. The adapter never returns shots and keeps `shotLevel` and `periodSplits` false.

### Puck Nightly adapter

`scripts/data/adapters/pucknightly.mjs` is the implemented CC BY 4.0 shot-level open-data adapter. It requests only published JSON tables from `https://pucknightly.com/api/open?part=<table>` (never website pages) through the shared cache.

- Required current-season tables: `teams` (32 teams; `xgf`/`xga`/`xg_share`/`gf`/`ga`/`shots_for`/`gp`), `skaters` (`ixg` → `xg`, goals, assists, points, shots, TOI per game → total `toiSeconds`, games, signed goals above expected), `goalies` (`xga` → `xg`, goals against, saves, shots against, save %, signed `gsax`), `games` (canonical home/away game logs with xG, scores, shots on goal), and `shots` (every unblocked shot with `game_id`, `event_id`, period, `game_seconds`, team, shooter/goalie IDs, event outcome, goal, shot type, strength, empty-net flag, coordinates, distance, and Puck Nightly xG).
- Optional published tables: `players` (player directory), `team-games` (enriches game logs with attempts, 5v5 xG, hits, blocked shots, and penalty minutes), `skater-games` and `goalie-games` (player game logs), `team-strength-splits`, `team-score-states`, and `team-period-splits` (team situation/score/period splits), and `xg-model` (model version metadata).

Every response must match the requested season and provide `model_version` and `data_as_of`; snapshots record `dataAsOf`, `modelVersion`, the sync timestamp, required attribution `Source: Puck Nightly (pucknightly.com)` linking to <https://pucknightly.com/>, and `tableContext` noting the CC BY 4.0 license, current-season-only coverage, and unblocked-shot/shootout exclusions. Shot records map Puck Nightly coordinates (attacking right, net at x=89) into canonical `xCord`/`yCord` fields and preserve outcomes (`goal`, `shot-on-goal`, `miss`), strengths, situations, and goalie context. Blocked events are omitted without inventing xG; shootout attempts (period 5) are excluded. Missing required tables, season mismatches, invalid xG, duplicate/missing game or team references, and schema drift fail clearly. Weekly CSV exports are published separately by Puck Nightly; large datasets must not be committed to the repository.

## Validation

Validation runs before delivery and fails with `DataValidationError` listing every actionable problem:

- exactly 32 teams with unique ids/abbreviations, names, conferences, divisions, colours, and light/dark logos;
- 32 unique standings rows matching teams and the snapshot date;
- unique regular-season games with valid dates, known teams, non-negative scores, at least 82 games per team, and identical duplicate schedules (conflicting duplicate game metadata fails);
- active players with known teams, unique ids, position groups, at least one active skater and goalie per team, initials fallback when headshots are null, matching season stats, and at least one skater and goalie stat line per team;
- provider metadata/snapshot consistency, supported provider IDs, optional table context shape (`tableType`, state fields, settings, and nested tables), available providers exposing at least one capability with non-empty matching record arrays, unique provider team/game record ids, positive unique provider player record ids (season participants may extend beyond the current active roster; those provider records remain in provider payloads while canonical player files cover active roster players), canonical team/game references, finite non-negative xG/expected-goals metrics at any nesting depth, finite (possibly negative) `goalsAboveExpected` / `goalsSavedAboveExpected` / `gsaa` / `gsax` fields, and complete metadata on every record;
- count totals matching the arrays.

Delivery and publication add integrity checks on top of snapshot validation: `manifest.json` lists every slice with its byte length and SHA-256, local writing verifies the slice files it produces, and `--publish`/`--rollback` verify hashes and counts before flipping `current.json`.
