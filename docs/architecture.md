# Architecture

DataDeke is a client-side React Single Page Application built with [Vite](https://vite.dev/guide/) and [TypeScript](https://www.typescriptlang.org/docs/handbook/intro.html). League and provider data are precomputed by a Node.js data sync and published as a **Published snapshot** of immutable JSON slices to Cloudflare R2 (`data.datadeke.com`); the SPA resolves a small `current.json` pointer and fetches only the slices a Page needs. The Docker image carries no snapshot data, and there is no application server or database at runtime. Package management is [pnpm](https://pnpm.io/motivation).

DataDeke consumes public expected-goals models. It does not fit, train, tune, calibrate, or publish its own xG model, and it never blends values from different Public model providers.

## Runtime application

```text
index.html
  └─ src/main.tsx                 # React entry (shared styles imported from src/styles/entry.ts)
       └─ App.tsx                 # hash Route state, Page metadata, scroll reset, TeamProvider
            ├─ AppShell           # sidebar/mobile nav, TeamSwitcher, ModelSelector, footer
            └─ Page component
                 ├─ OverviewPage  # live team Overview Page
                 ├─ ModelHubPage  # live selector, provider cards, capability matrix, comparison, formula reference
                 ├─ ShotLabPage   # live filter/perspective workspace, summary, charts, shot map, heat map, shot log
                 ├─ PlayersPage   # live skater finishing scatter, player card, and league-wide leaderboard
                 └─ StandingsPage # live league pace map from the official NHL standings snapshot
```

- **Pages and Routes:** `src/lib/pageMeta.ts` owns the Page catalog, Site metadata, titles in the `{Page} · DataDeke` convention, and build-time `%DD_*%` metadata placeholders. `src/lib/router.ts` resolves canonical hash Routes and normalizes unknown routes to Overview.
- **Shell:** `src/components/AppShell.tsx` provides the desktop sidebar, mobile navigation, shared top bar with the league-wide TeamSwitcher and accessible ModelSelector menu, skip link, live Page announcement, and footer. The selected team and active model remain available from the top bar across Pages; page-specific model attribution is shown once in each Page’s content. All data views keep all 32 NHL teams in scope; every club is first-class.
- **Team context:** `src/context/TeamContext.tsx` resolves the snapshot's `current.json` pointer, loads the snapshot `league.json` slice, builds the 32-team directory grouped by conference/division, persists the selected team in `?team=<ABBR>` plus `localStorage` (`datadeke:selected-team`), and resolves the active model from `?model=<id>`, `localStorage` (`datadeke:active-model`), or the configured default. Invalid, disabled, or unconfigured values fall back to the default with a visible notice; `selectModel` persists the selection, refreshes the active provider's bounded slices, clears `selectedPlayerId`, and resets Page-local state created with `useTeamScopedState` while keeping the selected team. `ModelSelector` and the inline Model Hub list surface provider status, model version, access tier, sync date, and capabilities; `ActiveModelCredit` keeps the active provider, version, sync date, and required attribution link visible once on Pages that show model-derived values. `CapabilityGate` renders an unavailable `CapabilityWarning` naming the missing Capability and offering supported-model switch actions (used for shot-level views on Shot Lab and the Player card mini shot map). `TeamSwitcher` provides menu-button semantics, search by full name/common name/abbreviation, keyboard navigation, Escape/outside-click close, and focus return. Team xG share is transparent DataDeke-derived arithmetic (`xG for ÷ (xG for + xG against)`) over the active provider's published team xG values. `TeamXgBadge` displays the share with a neutral `—` fallback, while `TeamModelAttribution` (shown in the switcher footer) displays the derived label, provider credit link, model version, sync date, and loading/error/unavailable reason. Overview, Shot Lab, and Players use the selected team; Standings stays league-wide. Model Hub’s comparison can scope to the selected team or all 32 teams. Team changes clear `selectedPlayerId` and reset Page-local state created with `useTeamScopedState`. `TeamProvider` exposes active-provider metadata plus memoized view-scoped loaders (`loadProviderTeamData`, `loadProviderSkaterSnapshot`, `loadProviderComparisonSnapshot`, `loadPlayerStats`, and the team/player/index loaders) instead of a full `activeProviderSnapshot`; `useTeamProviderData` and `useActiveProviderSkaters` fetch only the slices a Page needs, and a memoized slice cache keeps one snapshot pinned per session.
- **Design system:** `src/styles/tokens.css` defines the locked Glacier palette and typography tokens; `src/components/ui/` contains shared primitives documented in [Design System](design-system.md). Pages use those primitives instead of Page-specific clones.
- **Document metadata:** `src/lib/documentMeta.ts` applies runtime title, description, Open Graph, and Twitter text per Page. `index.html` carries the static markup and placeholders resolved by the Vite plugin in `vite.config.ts`.

### Page map

| Page | Route | Current state | Target content and Capability behavior |
| --- | --- | --- | --- |
| Overview | `#/overview` | Team snapshot header, KPI cards, expected-goals trend chart, finishing leaders card, shot-map xG density preview, goaltending (GSAx) card, recent-form card | Team header with logo, full name, record, points, league rank, and active-model/version attribution; four KPI cards: xG share donut with xGF/xGA totals, xGF and xGA per game with rolling 5-game sparklines and league-average deltas (disclosing partial coverage), and finishing (official goals minus provider xG) with a signed value and cumulative game-log sparkline. Expected-goals trend chart uses Observable Plot with Rolling 5 and Per game modes, d3-scale scales from the same domains and plot margins, padded UTC/series domains, direct end labels, end dots, an aligned crosshair/focus overlay, keyboard/touch inspection with an HTML tooltip, an accessible game-by-game table, and footer metrics for last-five xGF/xGA, last-10 xG share, and attempts per game. Finishing leaders card ranks the selected team’s top five skaters by G−xG with deterministic tie-breaks, avatars/identity, zero-centred d3-scale bars, signed one-decimal values, team total/context, and row activation that selects the player and opens Players; an All players link goes to Players. Shot-map preview renders a normalized offensive-zone D3 rink (boards, center/blue/goal lines, faceoff circles, crease, net, trapezoid) with d3-hexbin xG density bins in a yellow → orange → red heatmap ramp whose fill opacity scales with bin xG, from active-provider shot records, quantile colour ceiling, low-count thinning for large samples, sequential legend, stats strip (attempts, mapped goals, expected goals, average distance, high-danger xG share at or under 25 ft and ±45° from center), hover/touch/keyboard bin tooltip and Open Shot Lab CTA. Goaltending (GSAx) card shows the selected team’s top two active roster goalies by games played with Starter/Backup roles (or Goalie when games played is unavailable), GSAx with provider-published vs DataDeke-derived provenance and positive-is-good semantics, xGA faced, and official NHL GAA, save %, goals allowed, saves, shutouts, and GP. Recent-form card lists the five most recent completed official games newest first with W/L/OTL badges, opponent logo/common name and vs/@, date, team-first final score, active-model xGF–xGA when game-log values exist, a five-game record chip, and current streak, last-10, and division-rank footer; missing game-log xG shows a clear capability note while preserving official results and scores. Missing team, game-log, skater, goalie, shot-level, or provider Capabilities show unavailable states with attribution and Model Hub/model-switch actions rather than zeros. |
| Shot Lab | `#/shot-lab` | Live filter, shot summary, period chart, top shooters, shot-map, heat-map, and shot log workspace | Perspective (For/Against), situation, period, team/opponent shooter options with search, view mode (Shots / xG heat / Both), reset button, filtered attempt pill, live selection summary, and active-provider attribution. The Shot Summary panel derives Attempts, Shots on goal, Goals, Expected goals, Goals − xG, Shooting %, Average distance, and High-danger attempts from the filtered active-model shots; it shows a perspective chip (`ANA · For` or `OPP · Against`), the team/opponent/situation/period selection, locale-separated values, true-minus signed G−xG, dashes plus an empty-state note for zero-attempt selections, shared metric definitions, and a model-version label while the page-level active-model credit shows provider attribution and sync date. The Expected goals by period chart uses Observable Plot to plot summed active-model xG per period (1st/2nd/3rd plus OT only when overtime shots exist or the period filter selects OT), with two-decimal value labels (em dash for empty periods), bounded goal pips (up to five per period plus a `+N` overflow count), xG/goals legends, orange For and blue Against perspective accents, soft baseline and faint mid-line, site font tokens, `ResizeObserver` responsive width (re-attached when returning from an empty state), an empty state for zero attempts, and a derived/source note; it never shows values from other models or filtered-out periods. The Top shooters panel ranks the filtered active-model shots by shooter identity (`playerId` + team with a stable name + team fallback when IDs are missing), sums xG/attempts/goals, sorts by xG with attempts/goals/name tie-breaks, and shows the top five with rank, avatar (headshot or initials fallback), name, team/position, attempts, goals, xG, and horizontal bars scaled to the displayed max with orange For or blue Against accents; Against rows show opponent team abbreviations, the heading chip names team/opponent context, zero selections show an empty state, and the source note credits the active provider/model/sync date. The interactive D3 shot map renders a normalized offensive-zone rink from shared `rinkGeometry.ts` paths (boards, center/blue/goal lines, faceoff circles/dots/hash marks, crease, net, trapezoid, and attack-direction cue) with clipped shot markers sized by a d3-scale square-root active-model xG scale and styled by outcome (goal, shot on goal, missed, blocked). Attempts without active-model xG render at a fixed size and report xG unavailable; no value is fabricated. Attempts lacking valid rink coordinates are counted and disclosed rather than plotted. The xG heat map aggregates only filtered active-model shots with valid xG and offensive-zone coordinates into configurable d3-hexbin bins clipped to the offensive zone, summing bin xG and identifying the leading shooter by summed xG. Large samples (≥900 eligible attempts) thin one-off bins via a count threshold with a fallback to all bins, and colour uses a square-root transform of summed xG capped at the 90th-percentile bin xG with opacity scaling from 0.35 to 0.95. Shots shows markers only, xG heat shows bins only with a Low/High legend, and Both layers reduced-opacity bins behind markers; pointer inspection prefers markers in Both, and keyboard arrows/Home/End step the selected layer (bins in xG heat, markers in Shots, or Enter/Space toggles between markers and bins in Both). Hover, touch, and focus inspect markers with a viewport-clamped tooltip showing player, team, period/time, situation, shot type, distance, xG, outcome, official game date loaded from the selected team payload, and active provider; bins show attempts, summed xG, leading shooter, and provider. Keyboard arrows/Home/End/Escape and a screen-reader live shot summary provide non-pointer access, and legends name outcomes, “Size = xG”, and heat Low/High. Zoom controls scale the rink viewBox from 0.75× to 4× in 0.25× steps with reset to the 1× default: below 1× the expanded viewBox stays centered around the full rink, and at or above 1× it focuses toward the offensive slot while clamping inside the rink bounds. Visible markers/bins are filtered for pointer and keyboard inspection, and pointer mapping and tooltip placement use the zoomed viewBox. Marker and bin state resets on filter, team, model, view-mode, or zoom changes with no stale tooltips, bins, or mixed-model data; team/model resets clear filters, and aggregate-only or unconfigured models show a page-level capability state with switch action. The Shot log ranks the top eight eligible filtered attempts by active-model xG (empty-net attempts are excluded with a footnote count when non-empty-net attempts exist, and kept without exclusion wording when only empty-net attempts remain), shows Shooter (name + team · position), Period (period · time), Situation, Shot type, Distance (ft), xG (three decimals), and Result pills (Goal / On goal / Missed / Blocked) in a semantic DataTable with right-aligned numerics; at phone widths Situation, Shot type, and Distance collapse so Shooter, Period, xG, and Result fit without page-level horizontal scrolling, zero selections show an empty state, and the card footnote names the active provider, model version, and sync date. |
| Players | `#/players` | Live finishing scatter, player card with mini shot map, and league-wide skater leaderboard | The Player card renders the selected skater (or deterministic selected-team fallback) with a team-coloured hero (team logo, headshot/initials fallback, jersey number/watermark, name, position/team meta, GP/G/A/PTS tags), and a derived stat block (xG, G−xG, xG/60, shooting %, finishing/60, and attempts from shot records when shotLevel exists, otherwise provider attempts) labelled with active-model attribution. A miniature D3 shot map renders only that player’s active-model attempts (all situations) with shared rink geometry and square-root xG markers, disclosing mapped vs total attempts, showing an empty map state for zero attempts and an unavailable map state when coordinates are missing; aggregate-only providers show the shotLevel Capability notice with model-switch guidance instead of a map. Selection from scatter, leaderboard, and Overview leaders stays in sync; invalid/goalie/missing selections fall back deterministically to the selected team’s highest-points skater; avatar/logo failures fall back to initials/abbreviation; card reflows to one column at tablet/mobile. The League-wide skater leaderboard shows sortable columns (Player with avatar/name/number/team/position, Pos, GP, G, A, PTS, xG, zero-centred G−xG bar, xG/60, SOG, SH%) with `aria-sort`/active indicators, deterministic tie-breaks, default G−xG descending, text columns ascending first, and a selected-row highlight. A scope toggle switches Selected team / All 32 teams (all-team applies minimum 10 GP and displays it in the subheading); search covers player/team/position with a clear button and live `Showing X of Y skaters` count; clicking, Enter, or Space selects a row and updates `selectedPlayerId`. On mobile Pos/GP/G/A/SOG/SH%/xG/60 collapse so Player/PTS/xG/G−xG remain readable without body scroll; all-team mode uses an internal vertical scroll region with sticky header. Missing xG/rates show dashes and neutral zero-width bars, never zero-filled; empty searches show an empty state; footer names provider/model/sync date. Finishing scatter uses Observable Plot with a top-level sqrt bubble radius scale over total xG, x = xG/60 and y = (G−xG)/60 derived from active-model skater xG, official NHL games/goals/TOI, and provider fallbacks; a dashed zero baseline labelled `EXPECTED FINISHING`, grid, signed y ticks, axis titles, Fwd orange circles / Def blue squares with shape legend, and discloses missing-xG/TOI exclusion counts, dark selected stroke plus dashed overlay selection ring, and haloed labels for the top five by |finishing/60| plus the selected player. Scope toggles Selected team / All 32 teams (all-team minimum 10 GP) and Position toggles All / Fwd / Def; live counts and aria descriptions update with filters. Hover/focus shows an HTML tooltip with position, team, name, GP, points, xG/60, finishing/60, total G−xG, total xG, and click hint; click selects the nearest bubble and updates `selectedPlayerId` shared with Overview leaders, the Players leaderboard, and the Players card. Keyboard arrows/Home/End cycle, Enter/Space selects, Escape clears. Legend identifies Forwards, Defense, and bubble size = total xG; missing skater capability or missing xG/TOI shows an unavailable state; empty scopes show an empty state. Missing skater or shot-level Capabilities are shown as unavailable. |
| Standings | `#/standings` | Live league pace map, insights rail, and conference standings tables | A league insights rail computes best offense (max GF/GP), stingiest defense (min GA/GP), top record (max points with one-decimal points percentage), and each conference’s playoff cut line from the NHL standings snapshot. Cut-line copy handles ahead (gap in points), tied (level points with current tiebreaker holder), and division-seed edge cases where a qualified third seed has fewer points than the top team outside; a footnote names the top-three-per-division plus two wild cards format, simplified tiebreakers, and snapshot date. The rail sits beside the pace map on desktop and stacks below in one or two columns on tablet/mobile. Two semantic conference tables list all 16 Eastern and 16 Western teams sorted by points, wins, goal differential, and goals for with rank 1–16, team logo/abbreviation, division-seed D1–D3 or wild-card WC1–WC2 badges (distinct styling), subtle qualified-row highlights and left indicators without misleading ordering claims, signed goal differentials with zero-centred D3 bars, last-10 W–L–OTL records, and W/L/OT streak pills. Below 760 px the W, L, OTL, and L10 columns collapse so #, Team, GP, PTS, Goal diff, and Strk fit without document-level horizontal scrolling. The league pace map plots all 32 teams with Observable Plot: x = official goals for per game, inverted y = goals against per game (lower is better), sqrt-scaled bubble radius by points, orange Eastern / blue Western conference fills, higher opacity for seeded playoff teams, dashed league-average crosshairs, quadrant captions, label placements for the top 10 teams on desktop and top 6 on phones with right-edge flipping and white halos, a hover/focus ring and HTML tooltip with team identity, conference/division, record, points, seed, GF/GP, GA/GP, goal differential per game, and season differential, plus an accessible data-table alternative. The snapshot date and model-agnostic official-goals source are disclosed; the view never waits on or reads active-provider xG data and handles loading, error, and empty snapshots. |
| Model Hub | `#/models` | Live selector, Provider cards, Capability matrix, comparison view, and formula/provenance reference | Live active-model selector, Provider cards with status (`enabled`, `configured`, `unconfigured`, `disabled`), access tiers, setup guidance, credited methodology/validation/terms links, Capability matrix, usage rules, side-by-side model comparison with restricted scope/search, derived-analytics formula table, provenance legend, and active-model attribution. Never displays credentials. |

Every Page route is shareable and updates document metadata, active navigation state, and the polite page-change announcement. See the current shell behavior in `src/App.test.tsx` and routing in `src/lib/router.test.ts`.

## League data flow

```text
NHL API + configured Public model providers
  │
  ▼
scripts/sync-data.mjs                  # CLI entry: load env/config, status, sync, fixtures, publish, rollback
  ├─ scripts/data/config.mjs           # env/CLI settings and credential paths
  ├─ scripts/data/providerConfig.mjs   # resolves credentials, sanitized status output
  ├─ scripts/data/fixtureSnapshot.mjs  # deterministic offline fixture Published snapshot
  ├─ scripts/data/publish.mjs          # R2/S3 SigV4 store, publish, checksum verification, rollback
  └─ scripts/data/pipeline.mjs         # orchestrates fetch, normalize, validate, deliver
       ├─ cache.mjs / nhl-client.mjs   # cached NHL Web API requests
       ├─ providers.mjs                # registry adapter loading through XgProvider.sync
       ├─ transform.mjs                # canonical Teams, Games, Players, season stats
       ├─ validate.mjs                 # rejects incomplete/inconsistent snapshots
       └─ delivery.mjs                 # staged, atomic Published snapshot slice delivery
            │
            ▼
<outputDir>/                           # local build output (public/data/, gitignored)
  ├─ current.json                      # { schemaVersion, snapshotId, season, generatedAt }
  └─ snapshots/<snapshotId>/
       ├─ manifest.json                # counts, providers, sources, slices{path:{sha256,bytes}}
       ├─ league.json + teams/{abbrev}.json
       ├─ players/index.json + stats.json + {playerId}.json
       └─ providers/{providerId}/meta.json
            ├─ teams.json + skaters.json + goalies.json
            └─ teams/{abbrev}.json + shots-for.json + shots-against.json
            │
            ▼  pnpm data --publish (GitHub Actions daily 07:00 UTC)
Cloudflare R2  →  https://data.datadeke.com/snapshots/<snapshotId>/…
            │
            ▼
SPA: resolve current.json once per session, fetch the slices the Page needs
```

The full pipeline contract, refresh modes, canonical entities, published slice schema, validation, publishing, and rollback rules are documented in [League Data Pipeline](data-pipeline.md). The sync and publishing run server-side only; the Delivered slices are static immutable data for the Page layer.

Key delivery guarantees:

- Raw responses cache by URL under `.cache/nhl/` with ETag/Last-Modified support and atomic writes.
- Snapshots are validated before any output is written. Delivery stages files and swaps directories so failed syncs never leave partial data.
- `manifest.json` records every slice's byte length and SHA-256; `--publish` verifies local slices and uploads before flipping `current.json`, and failed uploads never move the pointer. `--rollback` verifies the target manifest, counts, and every slice checksum before repointing it.
- Publishing is a no-op when every slice hash matches the current snapshot, and only the current plus two prior Published snapshots are retained.
- Provider records are isolated by provider. Every record carries `providerId`, `modelVersion`, `syncedAt`, and `attribution`; records from different providers or model versions are never merged into one field.
- Missing provider credentials produce an explicit unavailable Provider status/reason, never a silent fallback to another provider or a scraping path.
- The SPA pins one snapshot id per session and fetches only slices needed by the active Page (for example the selected team's `shots-for.json` and `shots-against.json`, or the provider skater/goalie summaries); it never downloads a full provider snapshot. Slices are immutable and cached for a year; `current.json` revalidates no-cache.

## Provider registry and Capability gating

The Provider registry is the single source of truth for provider identity, model version metadata, access tier (`public-download` or `key-required`), methodology summary/URL, terms URL, exact attribution label/URL, coverage, sync methods, and Capability flags.

- **Canonical registry:** `src/lib/providerRegistry.mjs`, typed by `src/lib/providerRegistry.d.mts`, and re-exported through `src/lib/modelRegistry.ts`.
- **Capabilities:** `shotLevel`, `team`, `skater`, `goalie`, `gameLog`, `situation`, and `periodSplits`. Capability flags drive UI availability and labels through `CAPABILITY_LABELS` and `getEnabledCapabilities()`; they also determine which snapshot record arrays may contain data.
- **Page-facing contract:** `src/content/providers.ts` maps registry entries into the normalized public metadata used by Pages. Pages do not read provider-specific raw fields. `src/lib/modelSelection.ts` combines registry metadata with delivered provider status into selectable model options, resolves `?model=<id>` / stored / default precedence with fallback notices, and builds the URL query without dropping the selected team or Route hash. `TeamProvider` exposes `modelOptions`, `selectModel`, `activeModelOption`, `activeProviderMeta`, `modelNotice`, `modelChangeVersion`, `loadProviderTeamData`, `loadProviderSkaterSnapshot`, `loadProviderComparisonSnapshot`, `loadPlayerStats`, `loadPlayerIndex`, `loadTeamPayload`, and `loadPlayerPayload`; a controlled `activeModelId` prop remains available for tests. `loadProviderTeamData` composes a bounded team-scoped view from the provider team slice and that team's `shots-for.json`/`shots-against.json` (no full provider snapshot), `loadProviderSkaterSnapshot`/`loadProviderComparisonSnapshot` load the all-team skater and goalie summaries, `loadPlayerStats` loads `players/stats.json` for official leaderboard/scatter stats, `loadPlayerIndex` supplies optional player names when the delivered player index is available, `loadTeamPayload` reads `teams/{abbrev}.json` for official game dates, opponents, results, and scores, and `loadPlayerPayload` reads `players/{playerId}.json` for official skater season games/identity and player shots.
- **Provider status:** resolved from enabled providers and credential availability as `enabled`, `configured`, `unconfigured`, or `disabled`; the sync delivers that registry state as `configStatus` alongside availability, and `league.json` carries the configured `defaultModel`. `pnpm data --status` prints status, Capabilities, attribution, and credential locations without credential values. The client selector reflects delivered provider availability and registry metadata; malformed provider metadata or failed snapshot validation appears as an explicit unavailable/error reason instead of being silently selected.
- **Capability gating:** the registry, CLI, and fixtures drive Capability labels and unavailable states. `CapabilityGate` checks the active model's Capability flags; when a Capability is missing, the affected Page shows an unavailable state naming the missing Capability and, where supported, actions to switch to an enabled model that provides it. DataDeke never fills missing Capability values from another provider.
- **Adapter contract:** adapters expose `XgProvider.sync(config)` (or the legacy `fetchSnapshot(context)` shape) and return a normalized `ProviderSnapshot` or `{ status: 'unavailable', reason }`. `scripts/data/adapters/moneypuck.mjs` implements the default shot-level provider from its listed current-season downloads, `scripts/data/adapters/naturalstattrick.mjs` implements aggregate-only approved-key tables on `data.naturalstattrick.com` with stored table context, `scripts/data/adapters/onice.mjs` implements free-plan aggregate-only tables on `onice.dev/api/v1/` with stored free-plan table context, and `scripts/data/adapters/pucknightly.mjs` implements CC BY 4.0 shot-level open-data tables on `pucknightly.com/api/open` with `dataAsOf` metadata. See [Provider Setup](providers.md) and [Contributing](../CONTRIBUTING.md#adding-a-provider-adapter).
- **Fixtures:** `src/lib/providerFixtures.mjs` provides full, partial, aggregate-only, and unconfigured provider fixtures for contract tests.

## Derived analytics and provenance

`src/lib/derivedAnalytics.ts` is the pure derived-analytics layer over the active provider's
published outputs. It computes only transparent arithmetic and never fits, trains, tunes, calibrates,
or blends an xG model. The team switcher's xG-share badge consumes the same layer through
`teamDirectory.computeXgShare()`. Full formulas, canonical input fields, Capability gating, and
edge-case behavior are documented in [Derived Analytics and Provenance](derived-analytics.md).

- Every output is a `MetricResult<T>` carrying `value`, `provenance` (`provider`, `derived`, or
  `unavailable`), `reason`, and provider metadata (`providerId`, `modelVersion`, `syncedAt`,
  `attribution`).
- Overview KPI cards consume `teamOverview.ts` over `derivedAnalytics.ts`: xG share and totals, xGF/xGA
  per game with rolling 5-game sparklines, per-game league-average deltas with coverage denominators,
  and finishing from official team goals minus provider xG with a cumulative game-log sparkline.
  The trend chart consumes `teamTrends.ts` to merge the active model's game log with official team game
  results for Rolling 5 and Per game modes, keyboard/touch inspection, and summary metrics.
  Finishing leaders consume `finishingLeaders.ts` to rank skaters by official goals minus active-model
  xG and derive zero-centred d3-scale bar positions. The shot-map preview consumes `shotMapPreview.ts`
  to aggregate active-provider shots into offensive-zone `d3-hexbin` bins and derive mapped stats,
  and `rinkGeometry.ts` to generate normalized rink paths through `d3-path`. The Shot Lab shot map
  consumes `shotMap.ts` to turn filtered active-model shots into markers with square-root xG radii,
  outcome classification, fixed-size missing-xG handling, nearest-marker hit testing, zoomed
  offensive-slot viewBox mapping, visible-item filtering, and viewport-clamped tooltip placement over
  the shared `rinkGeometry.ts` paths and official game dates from the selected team payload. The Shot Lab heat map consumes `shotHeat.ts` to aggregate filtered
  active-model shots into offensive-zone `d3-hexbin` bins, thin one-off bins for large samples, cap
  colour at the 90th-percentile bin xG with a square-root transform, reduce bin opacity in combined
  view, and share the heat ramp and fill helper with the Overview preview. The Shot Lab shot summary
  panel consumes `shotSummary.ts` to derive the eight filtered-set metrics and format them with the
  shared `numberFormat.ts` helpers. The Shot Lab expected-goals-by-period chart consumes
  `shotPeriods.ts` to aggregate filtered shots by period and renders Plot columns, goal pips, and
  perspective accents through `ShotPeriodChart.tsx`. The Shot Lab top shooters panel consumes
  `topShooters.ts` to aggregate filtered shots by shooter identity, rank the top five, scale
  perspective bars, and resolve avatar/position metadata from the player index. The Shot Lab shot
  log consumes `shotLog.ts` and shared `shotIdentity.ts` to rank attempts by xG, apply empty-net
  exclusion/footnote rules, format columns and result labels, and drive the semantic DataTable.
  The Players page consumes `skaterDataset.ts` (joining active-provider skater xG with official
  player-payload stats and derived TOI), `PlayersDataContext`/`useSkaterDataset` for batched official
  stats loading, and `finishingScatter.ts` for scatter filtering, domains, geometry, and hit testing;
  the leaderboard consumes `skaterLeaderboard.ts` for filtering, sorting, and zero-centred bars through
  the extended shared `DataTable` primitive (sortable headers, row selection, sticky scroll). The
  player card consumes `buildSkaterPlayerRow`/`chooseDefaultSkaterRow`, shared `ShotRinkBase` rink
  rendering, `buildShotMapData` marker sizing, and `CapabilityGate` for shot-level availability.
  High-danger counts use the documented 25-ft-or-closer and ±45°
  rule. The goaltending card
  consumes `goaltendingCard.ts` to rank active roster goalies, parse official NHL goalie stats, and
  pair provider xGA faced with provider-published or shot-derived GSAx. The recent-form card consumes
  `recentForm.ts` to order official completed games, resolve W/L/OTL results, join active-model
  game-log xGF–xGA, and format the standings footer.
  The header reflects the selected team from all 32 with record, points, league rank, and active-model
  attribution; missing team or game-log Capabilities show unavailable states with Model Hub links.
- Missing or invalid fields return `value: null` plus a reason. They never become zero, an inferred
  value, or another model's values.
- Team, skater, goalie, game-log, period-split, and shot-level metrics are gated by their registry
  Capabilities; a missing Capability returns `unavailable` with a reason naming it.
- League averages cover all 32 teams when complete and always expose a denominator (`covered`,
  `expected`, `complete`, covered teams, and missing teams when an expected list is supplied).
- Goalie GSAx uses provider-published `gsax` / `goalsSavedAboveExpected` / `gsaa` fields when present,
  or `xG allowed − goals allowed` from shot-level records with `goalieInNet = true`; missing goalie
  context is unavailable, never zero. xGA faced reads the active provider goalie record's `xgAgainst`
  field, falling back to `xg`, and is never inferred from team totals.
- High-danger attempts use DataDeke's documented high-danger rule: shot attempts with `distanceFeet <= 25`
  (25 feet or closer; 25 ft included) and a shot angle within ±45° of the center line from the net (45°
  included), measured from normalized shot coordinates with the net at `(89, 0)`. Average distance and
  high-danger counts return unavailable if any shot in scope lacks a valid distance or normalized
  coordinates.
- Shared `MetricValue` and `ProvenanceBadge` primitives render values, provenance labels, reasons, and
  metadata. The Model Hub renders the `DERIVED_FORMULAS` reference and active-model attribution; every
  xG-dependent view must show the active provider's attribution, model version, and sync date.

## Visualization responsibilities

Chart libraries are split by chart type:

- **Observable Plot** — standard statistical charts: the Overview expected-goals trend chart (with a matching responsive crosshair/focus overlay), Model Hub provider comparison scatter (with an accessible table alternative), the Shot Lab expected-goals-by-period chart, the Players finishing scatter, trends, cross-model comparison dots/bars, and sorted rankings. Plot’s grammar keeps scales, axes, and marks consistent with accessible defaults and tabular alternatives. Reference: [Observable Plot documentation](https://observablehq.com/plot/).
- **D3** — custom rink geometry and spatial visuals: the Shot Lab rink, shot map, hexbin heat map, the Overview shot-map preview, the Players card mini shot map, and any custom spatial annotations that need precise coordinate control. Reference: [D3 documentation](https://d3js.org/).

Both paths use the shared Glacier tokens in `src/styles/tokens.css`; multi-series charts pair colour with direct labels, markers, or patterns instead of relying on colour alone. Charts must expose accessible tabular alternatives or summaries, respect `prefers-reduced-motion`, and show Capability-unavailable states when the active provider cannot support the view.

## Model Hub behavior

Model Hub (`#/models`) renders the active-model selector, Provider cards with setup guidance,
the Capability matrix, the side-by-side model comparison view, the derived-analytics formula and
provenance reference, and active-model attribution. Its contract:

- Provider cards show methodology summary with links, access tier and setup steps, required attribution/terms links, Capability labels, Provider status, model version, and sync date.
- Controls enable/configure Public model providers and link to local setup instructions; credentials are never displayed.
- A Capability matrix compares `shotLevel`, `team`, `skater`, `goalie`, `gameLog`, `situation`, and `periodSplits` across enabled providers and highlights aggregate-only providers.
- Active-model selection (live in #13) persists in the URL query (`?model=<id>`) and `localStorage`, falls back to the configured default with a visible notice when invalid/disabled/unconfigured, and drives every xG-dependent view with exactly one provider.
- Model comparison allows choosing entity (team, skater, goalie), metric (including xG, xG share, xG/60, goals − xG, and GSAx where available), and scope (all 32 teams or selected team). Only enabled, configured, capable providers are included; excluded providers appear with reasons, missing values show as N/A, and values are never interpolated, blended, or filled from another provider. Observable Plot renders the provider-vs-baseline scatter with identity line and provider/model/sync metadata, while the accessible table (with search, bounded player rows, show-all, and CSV export) remains the authoritative alternative. Fewer than two available providers shows setup guidance linking back to Model Hub.
- Explanations state that DataDeke does not train or publish xG, why model values differ, and how derived metrics and provenance work.

## Documentation map

- [Getting Started](getting-started.md) — clone, run, sync, cache reset, assets.
- [Docker Deployment](deployment.md) — production image, runtime contract, data refresh, homelab production deployment.
- [Provider Setup](providers.md) — access tiers, configuration, attribution, terms, key handling, reporting issues.
- [League Data Pipeline](data-pipeline.md) — full sync configuration, schema, validation, adapter contract.
- [Derived Analytics and Provenance](derived-analytics.md) — formula reference, provenance labels, input fields, capability gating, league averages, goalie GSAx.
- [Design System](design-system.md) — Glacier tokens, shared UI primitives, state patterns, accessibility.
- [Contributing Guide](../CONTRIBUTING.md) — workflow, checks, adding provider adapters.
- `docs/agents/` — agent workflow notes for issues, labels, and domain docs.
