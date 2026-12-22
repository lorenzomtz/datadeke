# League Data Pipeline

The league-wide snapshot is produced by one command:

```bash
pnpm data
```

It fetches league-wide NHL facts for all 32 teams, runs configured provider adapters, validates the canonical snapshot, and writes split payloads for lazy loading to `public/data/`.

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
- **Player** — active roster bio, team, position group, headshot URL or initials fallback, season stats.
- **SkaterSeason / GoalieSeason** — regular-season NHL counting and rate stats.
- **ProviderMeta** — configured provider status, model version, sync time, capabilities, attribution, and file href.
- **ProviderSnapshot** — provider-isolated xG records: `teams`, `games`, `skaters`, `goalies`, and optional `shots`. Every record carries `providerId`, `modelVersion`, `syncedAt`, and `attribution`. Optional normalized fields used by the derived-analytics layer are documented in [Derived Analytics and Provenance](derived-analytics.md#provider-input-fields).
- **Shot** — shot-level provider xG record with metadata and non-negative finite `xg`, plus optional normalized `period`, `distanceFeet`, `onGoal`, `goal`, `goalieId`, and `goalieInNet` context.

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

Adapters live at `scripts/data/adapters/{providerId}.mjs` and provide the registry's `XgProvider.sync(config)` contract, where `ProviderConfig` includes `providerId`, `season`, `cacheDir`, `refreshMode`, `env`, `concurrency`, `rateLimitPerMinute`, and `credentialPath`. Adapters can export `sync(config)` directly (canonical) or the legacy `fetchSnapshot(context)` shape, where context includes those fields plus `now`, `fetchImpl`, `logger`, and `config`. Built-in definitions without an adapter return an explicit unavailable reason.

An adapter returns either:

- A snapshot object with `modelVersion`, `capabilities` (`shotLevel`, `team`, `skater`, `goalie`, `gameLog`, `situation`, `periodSplits` booleans), optional `syncedAt` / `attribution`, and optional record arrays `teams`, `games`, `skaters`, `goalies`, `shots`. The pipeline stamps `providerId`, `modelVersion`, `syncedAt`, and `attribution` onto every record and rejects mismatches.
- `{ status: 'unavailable', reason: '...' }` when credentials or data are intentionally unavailable.

If no adapter module exists, the provider is recorded as unavailable with an explicit reason. Adapter exceptions fail the sync before any output is written. Adapters must not substitute another provider's values when a capability or field is missing.

Registry metadata and required attribution:

| Provider | Access tier | Capabilities | Attribution | Methodology / terms |
| --- | --- | --- | --- | --- |
| MoneyPuck | `public-download` | all flags | `MoneyPuck (moneypuck.com)` | [About](https://moneypuck.com/about.htm) |
| Natural Stat Trick | `key-required` | aggregate + game log + situation (no shots/period splits) | `Natural Stat Trick (naturalstattrick.com)` | [Glossary](https://www.naturalstattrick.com/glossary.php?lines=) · [Policy](https://www.naturalstattrick.com/scraping.php) |
| onice.dev | `key-required` | aggregate + game log + situation (no shots/period splits) | `Data: onice.dev` | [API docs](https://onice.dev/docs/api/) · [Terms](https://onice.dev/terms/) |
| Puck Nightly | `public-download` | all flags | `Source: Puck Nightly (pucknightly.com)` | [Methodology](https://pucknightly.com/methodology/) · [Terms](https://pucknightly.com/terms/) |

## Validation

Validation runs before delivery and fails with `DataValidationError` listing every actionable problem:

- exactly 32 teams with unique ids/abbreviations, names, conferences, divisions, colours, and light/dark logos;
- 32 unique standings rows matching teams and the snapshot date;
- unique regular-season games with valid dates, known teams, non-negative scores, at least 82 games per team, and identical duplicate schedules (conflicting duplicate game metadata fails);
- active players with known teams, unique ids, position groups, at least one active skater and goalie per team, initials fallback when headshots are null, matching season stats, and at least one skater and goalie stat line per team;
- provider metadata/snapshot consistency, supported provider IDs, available providers exposing at least one capability with non-empty matching record arrays, unique team/game/player record ids, canonical references, finite non-negative xG/expected-goals metrics at any nesting depth, finite (possibly negative) `goalsAboveExpected` / `goalsSavedAboveExpected` / `gsaa` / `gsax` fields, and complete metadata on every record;
- count totals matching the arrays.
