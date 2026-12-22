# Derived Analytics and Provenance

DataDeke is a model consumer, not a model author. The derived-analytics layer in
`src/lib/derivedAnalytics.ts` turns the active provider's published outputs into the comparison metrics
shown across the workspace using transparent arithmetic only. It does not fit, train, tune, calibrate,
or blend an xG model, and it never fills a missing value with zero, an inferred value, or another
provider's numbers.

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

Adapters normalize provider records into the canonical fields below. Any field can be absent or invalid;
that produces `unavailable` for the affected metric rather than a substituted value.

- **Team record (`ProviderTeamRecord`)**: `teamAbbrev`, `xgFor`, `xgAgainst`, optional `goalsFor`,
  `goalsAgainst`, `toiSeconds`, `attempts`, `shotsOnGoal`.
- **Game record (`ProviderGameRecord`)**: `gameId`, `homeTeamAbbrev`, `awayTeamAbbrev`, `xgHome`,
  `xgAway`, optional `goalsHome`, `goalsAway`.
- **Skater/goalie record (`ProviderPlayerRecord`)**: `playerId`, `teamAbbrev`, optional `xg`, `goals`,
  `toiSeconds`, `attempts`, `shotsOnGoal`, `gsax`, `goalsSavedAboveExpected`, `gsaa`.
- **Shot record (`Shot`)**: `gameId`, `teamAbbrev`, `xg`, optional `playerId`, `period`, `distanceFeet`,
  `onGoal`, `goal`, `goalieId`, `goalieInNet`.

All numeric inputs must be finite. Counting/rate inputs must be non-negative; goalie GSAx may be
negative. A shot record is treated as one shot attempt for attempts, period splits, average distance,
and high-danger counts.

## Formulas and assumptions

| Metric | Formula | Provenance | Missing-data behavior |
| --- | --- | --- | --- |
| xG for / xG against | Provider-published `xgFor` / `xgAgainst` | `provider` | Missing or invalid field → `unavailable` with the field name. |
| xG total | `xG for + xG against` | `derived` | Unavailable if either side is missing or invalid. |
| xG share | `xG for ÷ (xG for + xG against)` | `derived` | Unavailable if either side is missing or the combined total is zero. |
| xG per 60 | `xG ÷ (toiSeconds ÷ 3600)` | `derived` | Unavailable if xG or `toiSeconds` is missing or `toiSeconds` is zero. |
| Goals minus xG | `goals − xG` | `derived` | Negative values are allowed. Unavailable if goals or xG is missing. |
| Finishing per 60 | `(goals − xG) ÷ (toiSeconds ÷ 3600)` | `derived` | Unavailable if goals, xG, or `toiSeconds` is missing or `toiSeconds` is zero. |
| Shooting percentage | `goals ÷ shots on goal` (ratio; displayed as a percent) | `derived` | Unavailable if goals or shots on goal is missing, or shots on goal is zero. |
| Attempts | Count of normalized shot-attempt records | `derived` (shot-level) or `provider` (aggregate field) | Shot-level count is used when shot data exists; otherwise a provider-published `attempts` field is shown with `provider` provenance. If neither exists → `unavailable`. |
| Shots on goal | Count of shot attempts with `onGoal = true` | `derived` (shot-level) or `provider` (aggregate field) | Requires a boolean `onGoal` on every shot attempt; otherwise falls back to `shotsOnGoal` with `provider` provenance, or `unavailable`. |
| Average shot distance | `mean(distanceFeet)` across shot attempts | `derived` | Requires a finite non-negative `distanceFeet` on every shot attempt. Missing distance makes the average `unavailable`; partial records are never silently dropped. |
| High-danger attempts | Count of shot attempts with `distanceFeet ≤ 20` | `derived` | Uses the documented DataDeke distance rule: **20 feet or closer, inclusive**. This is a transparent proxy, not a provider's arena/zone classification. Missing distance → `unavailable`. |
| Period splits | Group shot attempts by `period`; sum `xg`, count goals (`goal = true`), attempts, and shots on goal (`onGoal = true`) | `derived` | Requires both `periodSplits` and `shotLevel` Capabilities plus `period`, `xg`, `goal`, and `onGoal` on every shot attempt. Missing values → `unavailable`. |
| Game-log values | Per game: provider `xgHome`/`xgAway` and `goalsHome`/`goalsAway` from the team's perspective, plus `goals − xG` | `provider` fields + `derived` differences | Requires `gameLog` Capability. Partial game logs keep their row with missing fields marked `unavailable` and a reason; values are never interpolated. |
| League averages | `sum(team values) ÷ covered teams` | `derived` | Uses all 32 teams when coverage is complete; otherwise averages the teams with values and discloses the denominator `{ covered, expected, complete, coveredTeamAbbrevs, missingTeamAbbrevs }`. Zero covered teams → `unavailable`. |
| Goalie GSAx | Provider-published `gsax`, `goalsSavedAboveExpected`, or `gsaa`, or `xG allowed − goals allowed` from shot-level records with `goalieInNet = true` | `provider` or `derived` | Field lookup order is `gsax`, `goalsSavedAboveExpected`, `gsaa`. Shot-level derivation requires `goalie` and `shotLevel` Capabilities plus `goalieId`, `goalieInNet`, `xg`, and `goal` on the relevant shots and excludes empty-net shots (`goalieInNet = false`). Missing goalie context → `unavailable`, never zero. |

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

const gsax = deriveGoalieGsax(snapshot, playerId);
```

## Tests

Formula arithmetic, zero-TOI handling, missing/invalid fields, missing goalie context, partial game
logs, Capability gating, the high-danger distance rule, and complete/partial all-32-team league averages
are covered in `src/lib/derivedAnalytics.test.ts`. Rendering of unavailable values and provenance labels
is covered in `src/components/ui/MetricValue.test.tsx`, and the Model Hub formula reference is covered
in `src/components/DerivedFormulaReference.test.tsx`.
