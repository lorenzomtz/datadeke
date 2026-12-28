# Derived Analytics and Provenance

DataDeke is a model consumer, not a model author. The derived-analytics layer in
`src/lib/derivedAnalytics.ts` is the pure comparison-metrics layer for the workspace: it turns the active
provider's published outputs into metrics using transparent arithmetic only. It does not fit, train, tune,
calibrate, or blend an xG model, and it never fills a missing value with zero, an inferred value, or
another provider's numbers. It is wired into the Overview team snapshot (header, xG share donut,
per-game xGF/xGA cards with rolling sparklines and league-average deltas, and finishing), the Overview
expected-goals trend chart (Rolling 5 / Per game series and footer metrics), the Overview finishing
leaders card (top-five skater G−xG, team total/context, and bar scales), the Overview goaltending card
(GSAx and xGA faced alongside official goalie stats), the Overview recent-form card (official completed
games joined to active-model game-log xGF–xGA), the Shot Lab shot summary panel (attempts, shots on
goal, goals, expected goals, goals − xG, shooting %, average distance, and high-danger attempts for the
filtered shot set), the Shot Lab expected-goals-by-period chart (summed xG and goal pips per period),
the Shot Lab top shooters list (top five shooters by summed active-model xG for the filtered shots),
the Shot Lab shot log (top eight eligible attempts ranked by active-model xG with empty-net exclusion),
the Players finishing scatter (xG/60 vs (G−xG)/60 with total-xG bubbles and all-team minimum GP),
the Players league-wide skater leaderboard (sortable/searchable skater table with zero-centred G−xG bars and all-team 10 GP minimum),
the Players player card (selected skater hero, stat block, and mini active-model shot map),
the Team switcher's derived xG-share badge (through
`teamDirectory.computeXgShare()`), and the Model Hub formula reference. Other Page-level metric views
consume the same module as they land.

## Provenance contract

Every function returns a `MetricResult<T>` (or a bundle of them):

```ts
interface MetricResult<T> {
  value: T | null;
  provenance: 'provider' | 'derived' | 'unavailable';
  reason: string | null;
  metadata: {
    providerId: ProviderId;
    modelVersion: string;
    syncedAt: string;
    attribution: { text: string; url: string };
  };
}
```

| Provenance | Meaning |
| --- | --- |
| `provider` | Published by the active provider and passed through unchanged (for example `xgFor`, `xgAgainst`, or a provider-published `gsax`). |
| `derived` | Transparent DataDeke arithmetic over provider-published fields (for example `xG share` or `goals − xG`). |
| `unavailable` | A required field or Capability is missing or invalid. `value` is `null` and `reason` explains what is missing. |

`metadata` on every result carries the active provider ID, model version, sync timestamp, and required
attribution. UI primitives `MetricValue` and `ProvenanceBadge` in `src/components/ui` render the value,
its provenance label, and the unavailable reason, with provider metadata in the value's title. The
Model Hub displays the formula reference from `DERIVED_FORMULAS` and the active model's attribution.

## Provider input fields

The derived layer reads the canonical fields below from normalized provider records. All four public
model providers — MoneyPuck (#9), Natural Stat Trick (#10), onice.dev (#11), and Puck Nightly (#12) —
supply the fields their source tables publish from their implemented adapter tables. Snapshots may
omit fields when the active provider does not publish them, in which case the affected metric returns
`unavailable`. The TypeScript field list is in `src/types/data.ts`.

- **Team record (`ProviderTeamRecord`)**: `teamAbbrev`, `xgFor`, `xgAgainst`, `goalsFor`, `goalsAgainst`,
  `toiSeconds`, `attempts`, `shotsOnGoal`.
- **Game record (`ProviderGameRecord`)**: `gameId`, `homeTeamAbbrev`, `awayTeamAbbrev`, `xgHome`,
  `xgAway`, `goalsHome`, `goalsAway`; `teamAbbrev` is an optional team hint not used for perspective.
- **Skater/goalie record (`ProviderPlayerRecord`)**: `playerId`, `teamAbbrev`, `playerName`, `xg`,
  `xgAgainst`, `goals`, `gamesPlayed`, `toiSeconds`, `attempts`, `shotsOnGoal`, `gsax`,
  `goalsSavedAboveExpected`, `gsaa`.
- **Shot record (`Shot`)**: `gameId`, `teamAbbrev`, `xg`, `playerId`, `period`, `distanceFeet`, `onGoal`,
  `goal`, `goalieId`, `goalieInNet`, `xCord`, `yCord`, `xCordAdjusted`, `yCordAdjusted`.

A missing or invalid field on a record only affects metrics that need it; other metrics on the same record
can still be available. A shot record is treated as one shot attempt for attempts, period splits, average
distance, and high-danger counts.

The derived layer requires finite numbers in its arithmetic checks and non-negative values for counting
and rate inputs; goalie GSAx and goals-above-expected values may be negative. In the data pipeline,
`scripts/data/validate.mjs` enforces finite nested numbers, non-negative xG/expected-goals metrics, and
finite (possibly negative) `goalsAboveExpected`/`goalsSavedAboveExpected`/`gsaa`/`gsax` fields. It does not
validate every canonical input field beyond those generic numeric checks.

## Formulas and assumptions

| Metric | Formula | Provenance | Missing-data behavior |
| --- | --- | --- | --- |
| xG for / xG against | Provider-published `xgFor` / `xgAgainst` | `provider` | Missing or invalid field → `unavailable` with the field name. |
| Goals for / goals against | Provider-published `goalsFor` / `goalsAgainst` | `provider` | Missing or invalid field → `unavailable` with the field name. |
| xG total | `xG for + xG against` | `derived` | Unavailable if either side is missing or invalid. |
| xG share | `xG for ÷ (xG for + xG against)` | `derived` | Unavailable if either side is missing or the combined total is zero. |
| xG per 60 | `xG ÷ (toiSeconds ÷ 3600)` | `derived` | Unavailable if xG or `toiSeconds` is missing or `toiSeconds` is zero. |
| xG per game | `xG ÷ gamesPlayed` | `derived` | Unavailable if xG or `gamesPlayed` is missing or invalid, or `gamesPlayed` is zero. |
| Goals minus xG | `goals − xG` | `derived` | Negative values are allowed. Unavailable if goals or xG is missing. Overview finishing uses the provider team record's official `goalsFor` minus provider `xgFor`, matching the cumulative game-log goals minus xG series. |
| Finishing per 60 | `(goals − xG) ÷ (toiSeconds ÷ 3600)` | `derived` | Unavailable if goals, xG, or `toiSeconds` is missing or `toiSeconds` is zero. |
| Shooting percentage | `goals ÷ shots on goal` (ratio; displayed as a percent) | `derived` | Unavailable if goals or shots on goal is missing, or shots on goal is zero. The Shot Lab shot summary panel displays `—` when no filtered attempts reach the net and never shows `NaN`. |
| Attempts | Count of normalized shot-attempt records | `derived` (shot-level) or `provider` (aggregate field) | Shot-level count is used when shot data exists; otherwise a provider-published `attempts` field is shown with `provider` provenance. If neither exists → `unavailable`. |
| Shots on goal | Count of shot attempts with `onGoal = true` or `goal = true` (goals plus saved shots) | `derived` (shot-level) or `provider` (aggregate field) | Requires a boolean `onGoal` on every non-goal shot attempt; recorded goals count as shots on goal even when `onGoal` is false or missing. Otherwise falls back to `shotsOnGoal` with `provider` provenance, or `unavailable`. |
| Shot expected goals | `sum(shot xg)` across filtered shot attempts | `derived` | Requires a finite non-negative `xg` on every filtered shot attempt; missing values make expected goals unavailable, never zero. |
| Average shot distance | `mean(distanceFeet)` across shot attempts | `derived` | Requires a finite non-negative `distanceFeet` on every shot attempt. Missing distance makes the average `unavailable`; partial records are never silently dropped. |
| High-danger attempts | Count of shot attempts with `distanceFeet <= 25` and shot angle within ±45° of the center line from the net (`abs(atan2(abs(y), 89 - x)) <= 45°`) | `derived` | Uses the documented DataDeke high-danger rule: **25 feet or closer to the net** (25 ft included, constant `HIGH_DANGER_DISTANCE_FEET = 25`) and **within a 45° angle to either side of the center** (45° included), measured from normalized shot coordinates with the net at `(89, 0)`. Requires a finite non-negative `distanceFeet` and valid normalized coordinates on every shot attempt; missing values → `unavailable`. This is a transparent proxy, not a provider's arena/zone classification. |
| Period splits | Group shot attempts by `period`; sum `xg`, count goals (`goal = true`), attempts, and shots on goal (`onGoal = true`) | `derived` | Requires both `periodSplits` and `shotLevel` Capabilities plus `period`, `xg`, `goal`, and `onGoal` on every shot attempt. Missing values → `unavailable`. |
| Shot period chart | Group the current filtered shot set by period (`1st`, `2nd`, `3rd`, and `OT` only when overtime attempts exist or the period filter selects OT); per period sum active-model `xg` and count attempts and goals (`goal = true`). Bar accent is `--dd-perspective-for` for For and `--dd-perspective-against` for Against; value label uses two decimals and `—` for an empty period. Goal pips show up to five goals per period with a `+N` overflow label for additional goals so pips stay inside the chart bounds. | `derived` | Periods with attempts but a missing/invalid `xg` mark that period's xG unavailable (`—` and no bar) rather than zero; empty selections show an empty state with no NaN/Infinity. Values from other models or filtered-out periods/attempts are never included. |
| Top shooters | Group the current filtered shot set by shooter identity (`player:<playerId>:<teamAbbrev>` when a numeric player ID exists, otherwise a stable `name:<team>:<name>` fallback; same names on different teams stay separate). Sum active-model `xg`, count attempts and goals (`goal = true`), then sort by xG descending with tie-breaks attempts descending, goals descending, name ascending; show the top five. Bar width scales linearly to the maximum displayed xG; For uses the active team abbreviation and Against uses the opponent team abbreviation from each shot. | `derived` | Rows with a missing/invalid `xg` attempt show xG unavailable (`—`, zero-length bar) and sort after numeric rows; player/team identity falls back to the player index, shot name, or `Player <id>` / `Unknown shooter` without merging distinct IDs or same-name players on different teams. Empty selections show an empty message; no NaN or Infinity. |
| Skater dataset & finishing scatter | Join non-goalie player identities from the player index with active-provider skater `xg`/provider fields and official player payload season stats (games played, goals, assists, points, shots, shooting %, TOI/game). Derived TOI = official `avgTimeOnIcePerGame × gamesPlayed` when available, otherwise provider `toiSeconds`; goals = official goals when available, otherwise provider goals. Derived rates: xG/60 = `xg ÷ (toiSeconds ÷ 3600)`, finishing/60 = `(goals − xg) ÷ (toiSeconds ÷ 3600)`, shooting % = official `shootingPctg` or `goals ÷ shotsOnGoal` when shots on goal > 0. The Players finishing scatter filters to finite xG/60 and finishing/60, filters Fwd/Def, defaults to the selected team, adds a 10 GP minimum in all-team scope, and labels the top five by absolute finishing/60 plus the selected player. Bubble radius uses a top-level sqrt `r` scale over total xG; Forwards use orange circles (`--dd-position-forward`) and Defense use blue squares (`--dd-position-defense`) with matching legend swatches. Players excluded for missing xG/TOI are counted and disclosed in the visible count note. | `derived` | Requires the `skater` Capability; missing skater capability returns `unavailable`. Missing `xg`/TOI or zero TOI leaves rates `null` (never zero-filled/infinite) and rows with invalid rates are excluded from scatter points; all-team rows below the 10 GP minimum are excluded and counted; official stats failures fall back to provider fields where available without inventing values. Empty scopes render an empty state with no NaN/Infinity. |
| Skater leaderboard | Filter the scoped skater dataset by search across player name, team abbreviation, position code, and position group aliases (accent-insensitive), then sort with deterministic tie-breaks (name ascending, playerId ascending): text columns (Player, Pos) start ascending, numeric columns start descending, clicking an active header toggles direction; default sort is G−xG descending; null values always sort last. G−xG bars are zero-centred at 50% with `[-maxAbs, maxAbs]` mapped to `[0%, 100%]` over the currently displayed filtered rows; positive/negative/neutral colours use shared state tokens. All-team scope applies the documented minimum `10 GP` threshold and displays it in the subheading; selected-team scope has no minimum. Header chip/count shows `Showing X of Y skaters`; footer marks derived metrics with the `derived` provenance badge. | `derived` | Sorting/searching never invents values: missing G−xG/xG/rates render `—`, get neutral zero-width bars, and sort last; missing skater capability returns `unavailable`. Empty scopes or no search matches render an empty state with a clear-search action. Attribution shows provider, model version, and sync date. |
| Player card | For the selected skater (or deterministic fallback: highest official points, then goals, then name/playerId among the selected team), show team-coloured identity hero (team logo, headshot/initials fallback, jersey number/watermark, name, position/team meta, GP/G/A/PTS tags) and derived stat block: xG, G−xG, xG/60, shooting %, finishing/60, and attempts (active-model shot-record attempts when shotLevel exists, otherwise provider attempts) using the shared skater dataset. Mini shot map renders that player’s active-model shot attempts (all situations) with shared rink geometry and square-root xG marker sizes; missing coordinates are excluded and disclosed. Aggregate-only providers show the shotLevel capability notice instead of a map. | `derived` | Requires `skater` Capability; missing xG/TOI/rates show `—` (never zero/NaN). Missing selection or invalid/goalie selection falls back deterministically to the active selected-team default; selection from scatter/leaderboard/Overview updates all sections. A player with zero attempts shows an empty map state; attempts lacking valid coordinates show an unavailable map state; image failures fall back to initials/team abbreviation without layout breakage. |
| Shot log | Rank the current filtered shot set by active-model `xg` descending (stable input order for ties) and show the top eight eligible attempts. When non-empty-net attempts exist, exclude shots with `emptyNet = true` from the ranking and footnote the excluded count; keep them ranked when only empty-net attempts remain. Columns: Shooter (`name` + `team · position`), Period (`1st`/`2nd`/`3rd`/`OT · elapsed time`), Situation, Shot type, Distance (ft), xG (three decimals), and Result (`Goal` / `On goal` / `Missed` / `Blocked` from `outcome`, `goal`, and `onGoal`). Header chip shows `Top {shown} of {eligible}`. | `derived` | Missing `xg` shows `—` and sorts after numeric attempts; missing player identity/position/period/time/distance/type/situation shows the documented fallback labels rather than fabricated values. Empty selections show an empty state with no NaN/Infinity. At phone widths DataTable hides Situation, Shot type, and Distance while keeping Shooter, Period, xG, and Result readable; attribution shows provider, model version, and sync date. |
| Game-log values | Per game: provider `xgHome`/`xgAway` and `goalsHome`/`goalsAway` from the team's perspective, plus `goals − xG` | `provider` fields + `derived` differences | Requires `gameLog` Capability. Partial game logs keep their row with missing fields marked `unavailable` and a reason; values are never interpolated. |
| Game-log trends | Rolling average over up to 5 games for xGF/xGA per game; cumulative sum for `goals − xG` | `derived` | Uses the game log in `gameId` order. If any game row lacks a required value, the affected sparkline series is unavailable rather than interpolated or silently skipped. |
| Trend chart summary | Last-five xGF and xGA: mean of the last up to 5 game values. Last-10 xG share: sum(xGF) ÷ (sum(xGF) + sum(xGA)) over the last up to 10 games. Attempts per game: active-provider attempts (shot-level count when available, otherwise provider-published attempts) ÷ `gamesPlayed`. | `derived` | Rolling/Per game series require `gameLog` and both xGF/xGA values for every plotted game. Official game dates, opponents, results, and scores come from `teams/{abbrev}.json`; missing official games or xG values make the series unavailable. Missing provider attempts or games played make attempts per game unavailable. |
| Finishing leaders | For each selected-team skater, official NHL season goals (from `players/{playerId}.json` when available, otherwise normalized provider goals) − provider xG; rank top five descending with ties by goals descending then `playerId` ascending. Bar positions map `[-maxAbs, maxAbs]` to `[0%, 100%]` around zero using the max absolute displayed (one-decimal) G−xG; rounded zero is neutral. Team total is official team `standings.goalsFor` − team provider xG. | `derived` | Requires `skater` Capability and valid non-negative goals/xG on team skater records. Skaters missing either value are excluded and counted; no valid skaters or missing skater capability returns `unavailable`, never zeros. Team total/context use official standings goals and provider team xG; missing values return unavailable. |
| Shot-map preview | Use active-provider adjusted shot coordinates when both `xCordAdjusted`/`yCordAdjusted` exist, otherwise normalized attack-right raw `xCord`/`yCord` (negative raw x is outside the offensive zone and is never mirrored). Map into the offensive zone (x >= 25, abs(y) <= 42.5), aggregate with `d3-hexbin` radius 3; bin xG = sum of shot xG, leading shooter by bin xG then attempts then playerId; colour ceiling = 90th percentile of positive bin xG; bins with 1 attempt are thinned when mapped shots >= 900. Visual encoding: yellow → orange → red heatmap ramp plus bin fill opacity from 0.35 (low intensity) to 0.95 (high intensity). Stats: mapped attempts, mapped goals, expected goals (sum xG), average `distanceFeet`, high-danger xG share = sum(xG where `distanceFeet <= 25` and angle from center ≤ 45°) ÷ sum(xG) over mapped shots. | `derived` | Requires `shotLevel` Capability and valid coordinates/xG on team shot records; map stats and high-danger xG share are scoped to mapped shot attempts (valid coordinates and xG are required to map), and missing `distanceFeet` on any mapped shot makes distance/high-danger share unavailable. Shots outside the offensive zone, missing xG, or missing valid coordinates are excluded and counted as skipped; no mapped shots returns unavailable, never zeros. |
| Recent form | Last five official games with `state = OFF`, newest first by `gameDate` then `gameId`; result = official perspective W/L/T, with L in OT/SO resolved to OTL; five-game record = W-L-OTL counts; per-game xGF/xGA from active-model game log by `gameId` when available; standings footer = NHL `streakCode`/`streakCount` (W/L/OT), `last10` W-L-OTL, and `divisionSequence` in `divisionName`. | `derived` (joins provider game-log xG fields with official NHL results/standings) | Missing `gameLog` Capability or matching game-log rows keeps official scores/results and marks xG unavailable for this model; partial game-log coverage marks those games only. Missing official games, final scores, or completed results returns unavailable; no zero-filling. |
| League averages | `sum(team values) ÷ covered teams` | `derived` | Covers every numeric team metric (xG, goals, rates, shooting percentage, shot counts, distance, high danger). Uses all 32 teams when coverage is complete; otherwise averages the teams with values and discloses the denominator `{ covered, expected, complete, coveredTeamAbbrevs, missingTeamAbbrevs }`. Zero covered teams → `unavailable`. |
| Goalie xGA faced | Provider goalie record `xgAgainst`, falling back to `xg` | `provider` | Values are read from the active model's goalie record only; never inferred from team xG or another provider. Invalid or missing fields → `unavailable`, never zero. |
| Goalie GSAx | Provider-published `gsax`, `goalsSavedAboveExpected`, or `gsaa`, or `xG allowed − goals allowed` from shot-level records with `goalieInNet = true` | `provider` or `derived` | Field lookup order is `gsax`, `goalsSavedAboveExpected`, `gsaa`. Shot-level derivation requires `goalie` and `shotLevel` Capabilities plus `goalieId`, `goalieInNet`, `xg`, and `goal` on the relevant shots and excludes empty-net shots (`goalieInNet = false`). Positive is good; negative is below expected. Missing goalie context → `unavailable`, never zero. |

The Shot Lab shot summary panel (`src/components/ShotSummaryPanel.tsx`) consumes
`buildShotSummary()` in `src/lib/shotSummary.ts`. The Shot Lab expected-goals-by-period chart
(`src/components/ShotPeriodChart.tsx`) consumes `buildShotPeriodData()` in `src/lib/shotPeriods.ts`
and renders an Observable Plot column chart with responsive width, goal pips, and perspective accents.
The Shot Lab top shooters panel (`src/components/TopShootersPanel.tsx`) consumes
`buildTopShooters()` in `src/lib/topShooters.ts` and renders ranked shooter rows with avatars,
identity context, scaled perspective bars, and fallback keys. The Shot Lab shot log
(`src/components/ShotLogPanel.tsx`) consumes `buildShotLog()` in `src/lib/shotLog.ts` and renders
the ranked semantic DataTable with empty-net exclusion, result pills, mobile column collapse, and
provider/model/sync attribution; shared shot identity resolution lives in `src/lib/shotIdentity.ts`.
The Players finishing scatter (`src/components/FinishingScatterPanel.tsx` and
`src/components/FinishingScatterChart.tsx`) consumes `buildSkaterDataset()` in
`src/lib/skaterDataset.ts` and `buildFinishingScatter()`/`buildScatterDomains()`/geometry helpers in
`src/lib/finishingScatter.ts`; the leaderboard (`src/components/SkaterLeaderboardPanel.tsx`) consumes
`buildLeaderboardData()`/sort/filter helpers in `src/lib/skaterLeaderboard.ts` and the shared DataTable
primitive's sortable/selectable/sticky modes; the player card (`src/components/PlayerCardPanel.tsx`)
uses `buildSkaterPlayerRow()`/`chooseDefaultSkaterRow()` from `skaterDataset.ts`, shared
`ShotRinkBase`/`shotMap.ts` data for the mini map, and `CapabilityGate` for aggregate-only models;
`PlayersDataContext` batches official player-payload loading for the selected scope while
`useSkaterDataset` assembles the active-model dataset.
The summary panel's zero-attempt state shows dashes and an empty-state
note for all eight metrics instead of misleading zeroes, and all values format with shared locale-aware
number helpers in `src/lib/numberFormat.ts` (locale separators and the true minus sign `−` for negative
signed values). `SHOT_SUMMARY_DEFINITIONS` in `src/lib/derivedAnalytics.ts` holds the definitions for
all eight metrics shared by the panel note/definitions disclosure and the Model Hub formula reference.
The panel labels the active model version, while the Shot Lab page-level credit displays provider
attribution and sync date.

### Capability gating

Team functions require the `team` Capability; skater functions require `skater`; goalie GSAx requires
`goalie`; game logs require `gameLog`; period splits require `periodSplits` and `shotLevel`; shot-level
counts, distance, and high-danger attempts require `shotLevel`. When a Capability is false, the affected
metrics return `unavailable` with a reason naming the missing Capability instead of falling back to
another provider.

### League averages

League averages are computed per metric with an explicit denominator. Pass `expectedTeamAbbrevs` (the
full 32-team list) to identify missing teams by name; when omitted, expected coverage is the 32-team
league count and `missingTeamAbbrevs` is `null`. When all 32 teams have a value, `complete` is `true` and
`reason` is `null`. When fewer teams have a value, the average uses only teams with values, `complete` is
`false`, and `reason` and `denominator` disclose the covered/expected counts and missing teams.

## Usage

```ts
import {
  deriveTeamAnalytics,
  deriveLeagueAverages,
  deriveGoalieGsax,
} from './lib/derivedAnalytics';

const team = deriveTeamAnalytics(snapshot, 'EDM');
team.metrics.xgShare.value; // number | null
team.metrics.xgShare.provenance; // 'provider' | 'derived' | 'unavailable'
team.metrics.xgShare.reason; // null or missing-data reason
team.metrics.xgShare.metadata; // providerId, modelVersion, syncedAt, attribution

const league = deriveLeagueAverages(snapshot, { expectedTeamAbbrevs: all32Abbrevs });
league.metrics.xgFor.value;
league.metrics.xgFor.denominator; // { covered, expected, complete, coveredTeamAbbrevs, missingTeamAbbrevs }

const trends = deriveTeamGameLogTrends(snapshot, 'EDM');
trends.xgForRolling.value; // rolling 5-game xGF per game series, or null + reason
trends.finishingCumulative.value; // cumulative game-log goals minus xG, or null + reason

const trendView = buildTeamTrends(snapshot, 'EDM', teamPayload); // Rolling 5 / Per game chart data + summary
trendView.value?.points[0]; // date, opponent, home/away, result, score, xGF/xGA per game and rolling

const gsax = deriveGoalieGsax(snapshot, playerId);
```

## Tests

Formula arithmetic, zero-TOI handling, missing/invalid fields, missing goalie context, partial game
logs, Capability gating, the high-danger distance and angle rule, and complete/partial all-32-team league averages
are covered in `src/lib/derivedAnalytics.test.ts`. Shot summary arithmetic, zero-attempt and
zero-shots-on-goal handling are covered in `src/lib/shotSummary.test.ts` and
`src/components/ShotSummaryPanel.test.tsx`; shared locale and true-minus formatting is covered in
`src/lib/numberFormat.test.ts`. Rendering of unavailable values and provenance labels
is covered in `src/components/ui/MetricValue.test.tsx`, and the Model Hub formula reference is covered
in `src/components/DerivedFormulaReference.test.tsx`.
