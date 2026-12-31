# Provider Setup

DataDeke is a model consumer, not a model author. It works only with free, non-paid Public model providers that publish clear, legitimate access paths, and it keeps each provider’s outputs separate and credited. DataDeke does not fit, train, tune, calibrate, or blend an expected-goals model.

The canonical metadata lives in the Provider registry (`src/lib/providerRegistry.mjs`, typed by `src/lib/providerRegistry.d.mts`, and re-exported through `src/lib/modelRegistry.ts`). Pages consume the normalized contract from `src/content/providers.ts` instead of provider-specific fields. That content contract combines registry identity, access tier, Capabilities, coverage, attribution, methodology, terms, and credential metadata with per-provider setup steps, access notes, and the cited provider-published validation/metrics reference; it never carries credential values. Provider player records may also include an optional `playerName` field used for display when present.

## Provider matrix

| Provider | Provider ID | Access tier | Required local setup | Capabilities | Coverage | Exact attribution |
| --- | --- | --- | --- | --- | --- | --- |
| [MoneyPuck](https://moneypuck.com/) | `moneypuck` | `public-download` | None (default model) | `shotLevel`, `team`, `skater`, `goalie`, `gameLog`, `situation`, `periodSplits` | All 32 teams; current season and listed historical public downloads | `xG data: MoneyPuck.com` linking to [moneypuck.com](https://moneypuck.com/) |
| [Natural Stat Trick](https://www.naturalstattrick.com/) | `naturalstattrick` | `key-required` | Approved free key via `NATURALSTATTRICK_KEY`, `NATURALSTATTRICK_KEY_FILE`, or `--credentials-dir` (`naturalstattrick.key`) | `team`, `skater`, `goalie`, `gameLog`, `situation`; no `shotLevel`, no `periodSplits` | All 32 teams; supported aggregate tables and current season | `Natural Stat Trick (naturalstattrick.com)` linking to [naturalstattrick.com](https://www.naturalstattrick.com/) |
| [onice.dev](https://onice.dev/) | `onice` | `key-required` | Free API key via `ONICE_API_KEY`, `ONICE_API_KEY_FILE`, or `--credentials-dir` (`onice.key`) | `team`, `skater`, `goalie`, `gameLog`, `situation`; no `shotLevel`, no `periodSplits` | All 32 teams; newest two seasons on the free API plan | `Data: onice.dev` linking to [onice.dev](https://onice.dev/) |
| [Puck Nightly](https://pucknightly.com/) | `pucknightly` | `public-download` | None | `shotLevel`, `team`, `skater`, `goalie`, `gameLog`, `situation`, `periodSplits` | All 32 teams; current-season open tables | `Source: Puck Nightly (pucknightly.com)` linking to [pucknightly.com](https://pucknightly.com/) |

Provider metadata also links each provider’s methodology and terms:

| Provider | Methodology | Terms / policy / license |
| --- | --- | --- |
| MoneyPuck | [About & How It Works](https://moneypuck.com/about.htm) | [About & How It Works](https://moneypuck.com/about.htm) |
| Natural Stat Trick | [Glossary](https://www.naturalstattrick.com/glossary.php?lines=) | [Bot & Scraping Policy](https://www.naturalstattrick.com/scraping.php) |
| onice.dev | [API documentation](https://onice.dev/docs/api/) | [Terms & Conditions](https://onice.dev/terms/) |
| Puck Nightly | [Methodology](https://pucknightly.com/methodology/) | [Terms of use](https://pucknightly.com/terms/) · [Data license (CC BY 4.0)](https://pucknightly.com/data-license) |

DataDeke is independent and is not affiliated with or endorsed by any provider. Provider names, marks, and data belong to their creators.

## Local configuration

Provider configuration is read from environment variables and CLI flags by `pnpm data`. The scheduled publish workflow reads provider keys from GitHub Actions environment secrets; nothing provider-specific is shipped to the client. The CLI loads `.env.local` and `.env` from the working directory; existing environment variables take precedence. Copy `.env.example` to `.env.local` before adding local values.

Credential resolution order for key-required providers:

1. Direct environment variable (`ONICE_API_KEY`, `NATURALSTATTRICK_KEY`).
2. A dotenv-file path passed with `--credentials-file` or `DD_CREDENTIALS_FILE`.
3. A per-provider key-file path from `ONICE_API_KEY_FILE` / `NATURALSTATTRICK_KEY_FILE`, or `<providerId>.key` inside `--credentials-dir` / `DD_CREDENTIALS_DIR`.

Provider-related settings:

| Setting | Default | Purpose |
| --- | --- | --- |
| `--providers`, `--enabled-providers` | all four provider IDs | Enables a comma-separated subset; an empty value enables none. Env: `DD_ENABLED_PROVIDERS`, fallback `DD_PROVIDERS`. |
| `--default-model` | `moneypuck` if enabled, otherwise first enabled provider; retains `moneypuck` when none are enabled | Default Public model provider. Env: `DD_DEFAULT_MODEL`. When at least one provider is enabled, an explicitly configured model must be one of the enabled providers. |
| `--concurrency` | `6` | Concurrent request limit. Env: `DD_CONCURRENCY`. |
| `--rate-limit` | `60` | Per-minute provider request budget. Env: `DD_RATE_LIMIT`. |
| `--credentials-file` | none | Local env file containing provider keys. Env: `DD_CREDENTIALS_FILE`. |
| `--credentials-dir` | none | Directory containing `<providerId>.key` files. Env: `DD_CREDENTIALS_DIR`. |

Inspect Provider status without syncing:

```bash
pnpm data --status
```

| Status | Meaning |
| --- | --- |
| `enabled` | Enabled public-download provider with no credential requirement |
| `configured` | Enabled key-required provider whose credential was found |
| `unconfigured` | Enabled key-required provider whose credential is missing, empty, or unreadable |
| `disabled` | Provider is not in the enabled provider list |

Status output shows the default model, provider names, statuses, capabilities, attribution, and credential locations for configured providers (environment-variable names or file paths). For `unconfigured` providers it names the missing environment-variable/file-variable options. It never prints credential values.

### Missing-key guidance and provider adapters

- If a key-required provider is `unconfigured`, set its documented environment variable in `.env.local` or an ignored credential file, then run `pnpm data --status` again.
- If a provider reports a missing, rejected, or rate-limited key during sync, it is recorded as unavailable with an actionable reason. DataDeke never falls back to scraping a human-facing page or to another provider’s values.
- Provider adapter implementations: all four providers are implemented — MoneyPuck (#9), Natural Stat Trick (#10), onice.dev (#11), and Puck Nightly (#12).

## Provider access rules and attribution

### MoneyPuck

- **Access:** Listed public downloads only from MoneyPuck; no unapproved scraping of other pages or unlisted files. Free for non-commercial and ad-hoc journalistic use with clear credit.
- **Configuration:** Public download; no API key or credential path required. Default model when enabled.
- **Adapter:** `scripts/data/adapters/moneypuck.mjs` requests the listed current-season downloads only: `teams.csv`, `skaters.csv`, and `goalies.csv` from `moneypuck.com/moneypuck/playerData/seasonSummary/<startYear>/regular/`; `all_teams.csv` from the Game By Game Level Data link, filtered to current-season regular-season Team Level rows; and `shots_<startYear>.zip` from the Shot Data links, filtered to regular-season shots. It normalizes all 32 teams, skaters, goalies, regular-season games, all-situation aggregates with nested per-situation splits (`5on5`, `5on4`, `4on5`, `other`), and unblocked shots (coordinates/arena-adjusted coordinates, outcome, shot type, period/time, strength/situation, shooter, goalie, team/opponent, and MoneyPuck xG), and records model version `moneypuck-xg-<startYear>-<endYear>` plus the sync timestamp. MoneyPuck shot files exclude blocked attempts; any blocked row is omitted rather than assigned synthetic xG. Missing files, schema/column drift, current-season summary or shot season mismatches, missing per-team coverage or shots for any game, and game-count/`games_played` mismatches fail with clear errors; the multi-season game file is filtered to the requested season.
- **Capabilities:** Full shot-level, team, skater, goalie, game-log, situation, and period-split coverage. Public play-by-play data cannot see passes, screens, rush type, or goalie positioning.
- **Attribution and terms:** Display `xG data: MoneyPuck.com` with a link to <https://moneypuck.com/> and the sync date wherever MoneyPuck values appear. Reference: [MoneyPuck — Download Data](https://moneypuck.com/data.htm), [About & How It Works](https://moneypuck.com/about.htm), [Player and Team Data Dictionary](https://peter-tanner.com/moneypuck/downloads/MoneyPuckDataDictionaryForPlayers.csv), [Shot Data Dictionary](https://peter-tanner.com/moneypuck/downloads/MoneyPuck_Shot_Data_Dictionary.csv).

### Natural Stat Trick

- **Access:** Approved free account access key on `data.naturalstattrick.com` only. Do not crawl `www.naturalstattrick.com` or human-facing subdomains. Follow the [Bot & Scraping Policy](https://www.naturalstattrick.com/scraping.php); the documented limits are 80 loads per 5 minutes and 180 loads per hour, from 800 burst and 150 standard tokens regenerating every 5 minutes (10 of each token per page load). An approved key is required; test links issued on approval do not consume tokens.
- **Configuration:** Set `NATURALSTATTRICK_KEY` or point `NATURALSTATTRICK_KEY_FILE` / `--credentials-dir` at a local key file. The adapter sends the key only in the `nst-key` request header (never in URLs, cache entries, logs, or delivered payloads); requests missing, rejected, or rate-limited keys make the provider unavailable with actionable guidance and never fall back to scraping or another provider.
- **Adapter:** `scripts/data/adapters/naturalstattrick.mjs` requests only approved `https://data.naturalstattrick.com/` table pages through the shared cache (`auto`, `force`, and `offline` refresh modes) with conservative concurrency and the published token budgets: `teamtable.php` (Team Season Totals), `playerteams.php?stdoi=std` (skater Individual Season Totals), `playerteams.php?stdoi=g` (Goalie Season Totals), and `games.php` (Team Game Log), all for the current season with `sit=all`, `score=all`, `rate=n`, and `loc=B`. Skater and goalie requests use `lines=multi` split team rows so traded players keep separate team rows; those rows are summed into one record with the canonical team selected by most games played, then TOI, then team abbreviation. It normalizes all 32 teams, skaters, goalies, and game-log rows (mapping `xGF`/`xGA`/`xGF%`, `GF`/`GA`, `GP`, TOI, `ixG`, `iCF`, `Shots`, `xG Against`, and `GSAA` (stored as `goalsSavedAboveAverage` rather than xG-based GSAx)), records model version `naturalstattrick-xg-<startYear>-<endYear>`, and stores the selected table context (table types, strength/score/venue state, and query settings) on the snapshot and provider metadata for display with the attribution. Missing files, column/schema drift, partial team coverage, or unapproved hosts fail clearly. The adapter does not publish shot-level records and marks `shotLevel` and `periodSplits` false.
- **Capabilities:** Aggregate team, skater, goalie, game-log, and situation tables. Shot-level and period-split Capabilities are unavailable; Shot Lab must show the Capability-unavailable state instead of substituting another provider.
- **Attribution and terms:** Display `Natural Stat Trick (naturalstattrick.com)` with a link to <https://www.naturalstattrick.com/>. Retain table type, strength state, and settings alongside the numbers. Reference: [Natural Stat Trick — Glossary](https://www.naturalstattrick.com/glossary.php?lines=), [Bot & Scraping Policy](https://www.naturalstattrick.com/scraping.php).

### onice.dev

- **Access:** Free API plan only on `onice.dev/api/v1/` using a user-supplied key; never expose the key in the browser bundle. Send the key only in the `X-API-Key` header. The free plan covers the newest two seasons with 3,000 credits per month, 100 credits per day, and 30 calls per minute. Do not request paid-plan-only endpoints such as shots, shifts, EDGE tracking, or same-day processed games; free-plan games become available at 12:00 UTC the next day. Free non-commercial CSV downloads are an optional offline fallback; do not mirror or redistribute files. Use is non-commercial under onice.dev’s terms.
- **Configuration:** Set `ONICE_API_KEY` or point `ONICE_API_KEY_FILE` / `--credentials-dir` at a local key file. A missing, invalid, disabled, plan-restricted, or over-quota key makes the provider unavailable with actionable guidance and never triggers scraping, paid endpoints, or another provider’s values.
- **Adapter:** `scripts/data/adapters/onice.mjs` requests only approved free-plan aggregate endpoints on `https://onice.dev/api/v1/`: `tables/teams`, `tables/skaters?kind=std`, `tables/goalies`, and `tables/games`, filtered to the configured `seasons`, `stype=2`, `sit=all`, `score=all`, `rate=n`, and `loc=B`. Skater and goalie requests use `split=true`; rows are grouped by `player_id` into one provider record per player using the canonical team (most games played, then most TOI, then team abbreviation), summed additive stats, and weighted goalie rate stats when a player has multiple team rows. Game rows parse both `AWAY @ HOME` and `HOME vs AWAY` labels and cross-check them against `team`/`opponent`. It pages through `meta.next_offset` with `limit=1000` through the shared cache (`auto`, `force`, and `offline` refresh modes), enforces the 30-calls-per-minute plan limit locally, honors `429`/`Retry-After` with backoff, and records the metric version from `meta.metrics_version` as `onice-metrics-<metricsVersion>`. Team rows map `xgf`/`xga`/`xgf_pct`/`gf`/`ga`/`cf`/`ff`/`sf`/`toi`/`gp`; skater individual rows map `ixg`/`goals`/`icf`/`shots`/`toi`/`gp`; goalie rows map `xga`/`goals_against`/`shots_against`/`gsax`/`gsaa`/`toi`/`gp` (with published `gsaa` stored as `goalsSavedAboveAverage`, not mislabeled as xG-based GSAx); game rows normalize two team sides per `game_id` into canonical home/away game logs. Snapshots store `tableContext` with free-plan/non-commercial settings and the attribution note that values are onice.dev calculations from public NHL data, not official NHL statistics.
- **Capabilities:** Aggregate team, skater, goalie, game-log, and situation tables on the free plan; no shot-level or period-split Capability. Shot-level views show the Capability-unavailable state and point users to MoneyPuck or Puck Nightly instead of substituting values.
- **Attribution and terms:** Display `Data: onice.dev` with a visible link to <https://onice.dev/> next to the numbers. State that values are onice.dev calculations from public NHL data, not official NHL statistics, and that the free plan is non-commercial. Reference: [onice.dev — API documentation](https://onice.dev/docs/api/), [API plans and limits](https://onice.dev/developers/plans/), [Data downloads](https://onice.dev/data/), [How to credit onice](https://onice.dev/developers/attribution/), [Terms & Conditions](https://onice.dev/terms/).

### Puck Nightly

- **Access:** Published open datasets under CC BY 4.0 via hourly JSON at `https://pucknightly.com/api/open?part=<table>` or weekly CSV exports on GitHub/Hugging Face/Kaggle/Zenodo. Prefer weekly exports for bulk sync. No website scraping, site mirroring, or reuse of copyrighted visuals/logos/photos. Current-season open tables only.
- **Configuration:** Public download; no API key or credential path required.
- **Adapter:** `scripts/data/adapters/pucknightly.mjs` requests only `https://pucknightly.com/api/open?part=<table>` open-data JSON (never site pages) for current-season tables: required `teams`, `skaters`, `goalies`, `games`, and `shots`, plus optional `players`, `team-games`, `skater-games`, `goalie-games`, `team-strength-splits`, `team-score-states`, `team-period-splits`, and `xg-model`. It validates `season`, `model_version`, and `data_as_of` metadata, records `dataAsOf` and `modelVersion`, normalizes all 32 teams’ team/skater/goalie/game records and team situation/score/period splits, and preserves shot coordinates (attacking right, net at x=89), distance, shot type, strength, empty-net flag, goal/event outcome, shooter/goalie IDs, team/opponent, period, game seconds, and Puck Nightly xG. Unblocked shots only: any blocked event is omitted without inventing xG; shootouts are excluded. It stores `tableContext` with CC BY 4.0 license, current-season-only coverage, data-as-of, and table details. Missing required tables/files, schema drift, season mismatch, or partial payloads fail clearly.
- **Capabilities:** Full shot-level, team, skater, goalie, game-log, situation, and period-split coverage. Open exports include unblocked shots only; never fabricate xG for blocked attempts or shootouts.
- **Attribution and terms:** Display `Source: Puck Nightly (pucknightly.com)` with a link to <https://pucknightly.com/> wherever values appear, plus model version and data-as-of/sync date. Current-season open tables only; no website scraping or asset reuse. Weekly CSV exports are published separately by Puck Nightly; this adapter requests only the documented JSON endpoint. Reference: [Puck Nightly — Methodology](https://pucknightly.com/methodology/), [Data license](https://pucknightly.com/data-license), [Open JSON](https://pucknightly.com/api/open), [Terms of use](https://pucknightly.com/terms/).

## Key handling and security

- Never commit credentials, access keys, or credential files. `.env`, `.env.*`, `.secrets`, `.cache`, `dist`, and root/per-directory `*.key` files are ignored; keep custom credential file paths and directories out of version control. `.env.example` must contain placeholders only.
- Do not prefix provider secrets with `VITE_`. Vite exposes `VITE_*` values to client code.
- Status output and delivered Published snapshots must never contain credential values. The data sync resolves credentials only in its server-side process and passes them to adapters.
- Do not paste keys, bearer tokens, or credential file contents into issues, pull requests, logs, screenshots, or chat. If a key is accidentally exposed, revoke/rotate it with the provider immediately.
- Provider adapters must use only documented endpoints/downloads and must respect the provider’s rate limits, caching, and non-commercial terms.

## Reporting data issues

Open an issue in the [DataDeke issue tracker](https://github.com/lorenzomtz/datadeke/issues) and include:

- Provider ID/display name, `modelVersion`, `syncedAt`, `snapshotDate`, and `season`.
- The affected canonical entity (team abbreviation, game ID, player ID, or shot context) and whether the value came from the provider or from DataDeke-derived arithmetic.
- What you observed versus what you expected, with a link to the provider’s published definition or terms when relevant.
- For app bugs, the Page route (`#/overview`, `#/shot-lab`, etc.) and steps to reproduce.

Do not include credentials, private account details, or large provider exports in an issue. Data values belong to the provider; if a provider changes its schema, access policy, or terms, note the source and date so the adapter can be updated or disabled with clear guidance instead of falling back to another source.
