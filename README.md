# DataDeke

**Hockey Visualizations · All 32 teams · Public models, clearly credited**

DataDeke is an independent hockey analytics workspace for exploring publicly available expected-goals
models across every NHL team, skater, and shot. It does not train or publish an expected-goals model of its
own; it normalizes and presents outputs from user-configurable Public model providers with clear attribution.

> **Status:** Milestones M1–M7 are complete. Platform foundations include branding and metadata (#1), app
> shell and routing (#2), design system (#3), league-wide data sync and delivery (#5), Public model
> provider registry and configuration (#8), PR template and linkage workflow (#41–#43), developer
> documentation (#7), coding standards (#40), CI and check guardrails (#38), responsive browser smoke
> checks (#39), the league-wide team switcher (#4), and the derived-analytics and provenance layer (#6).
> Model Hub is live with active-model selection, persistence, capability gating (#13), provider cards,
> capability matrix, cross-model comparison (#15), and formula/provenance reference (#14) alongside all
> four provider adapters — MoneyPuck (#9), Natural Stat Trick (#10), onice.dev (#11), and Puck Nightly
> (#12). Overview is live. Shot Lab is live with its filter workspace, Shot Summary, expected-goals-by-
> period chart, top shooters, interactive D3 offensive-zone shot map, xG hexbin heat map, and shot log
> with attribution. Players is live with its finishing scatter, player card and mini shot map, and
> league-wide skater leaderboard. Standings is live with its league pace map, plain-language insights rail
> with East/West playoff cut lines, and accessible Eastern/Western conference tables. M6 Cross-page QA
> covers all 32 teams, provider states, active-model persistence and comparison, responsive layouts,
> keyboard/touch flows, axe accessibility checks, runtime error states, and snapshot reproducibility.
> M7 Release Pipeline adds build release metadata, production smoke checks, immutable GHCR image publishing
> from `main`, and dispatch to the private `homelab-infra` deploy workflow. Track work in
> [GitHub Issues](https://github.com/lorenzomtz/datadeke/issues).

## Principles

- **All 32 teams.** The full league is always in scope — every team, player, and game. Every NHL club is
  first-class.
- **Public models, chosen by the user.** DataDeke works with free, non-paid Public model providers that have
  clear, legitimate access paths. Each view names the active model, version, and sync date.
- **No blended black box.** Models stay separate. DataDeke does not average providers, invent missing values,
  fit, train, tune, calibrate, or blend an xG model of its own. Missing capabilities are shown as unavailable.
- **Attribution stays separate.** Provider names, marks, and data belong to their creators. DataDeke is not
  affiliated with or endorsed by any provider, and each adapter follows that provider’s published terms and
  access rules.

## Production

The live site is deployed at <https://datadeke.com>. It runs from a Dockerized origin in a homelab LXC
container behind a Cloudflare Tunnel, with Cloudflare DNS/TLS and edge hardening. Successful `main` CI
publishes immutable `ghcr.io/lorenzomtz/datadeke:sha-<full-sha>` production images and dispatches the
deployment to `homelab-infra`. See [Docker Deployment](docs/deployment.md) for the release contract, image
build/deploy sequence, and edge configuration; private operational details live in `homelab-infra`.

## Quick start

Requires [Node.js](https://nodejs.org/) 22.22.2+ and [pnpm](https://pnpm.io/) 12.

```bash
git clone https://github.com/lorenzomtz/datadeke.git
cd datadeke
pnpm install
pnpm data:fixtures   # deterministic offline Published snapshot into public/data/
pnpm dev          # app at http://localhost:5173
```

Check local settings and sync a league snapshot:

```bash
cp .env.example .env.local   # optional: add local settings and provider keys here
pnpm data --status           # Provider status without secrets
pnpm data                    # fetch, validate, and write a Published snapshot to public/data/
pnpm data --publish          # upload the validated snapshot to R2 and flip the live current pointer
pnpm data --rollback <id>    # verify a stored snapshot and roll it back
```

The default `pnpm data` run fetches league data, runs the enabled provider adapters, and writes a
Published snapshot (a `current.json` pointer plus immutable slices under `snapshots/<id>/`) to
`public/data/`, which is gitignored and never baked into the Docker image. Production serves slices
from Cloudflare R2 at `https://data.datadeke.com`. MoneyPuck (#9) is implemented from its listed current-season public
downloads, Natural Stat Trick (#10) is implemented from approved key-based aggregate tables on
`data.naturalstattrick.com`, onice.dev (#11) is implemented from free-plan aggregate tables on
`onice.dev/api/v1/`, and Puck Nightly (#12) is implemented from its CC BY 4.0 open JSON tables on
`pucknightly.com/api/open`. No credentials are required to run the app or the default MoneyPuck sync.

Other commands:

```bash
pnpm build           # type-check and production build
pnpm preview         # preview the production build at http://localhost:4173
pnpm test            # Vitest suite
pnpm test:browser    # seed fixtures, build, and run responsive Playwright smoke checks
pnpm browser:install # one-time Chromium download for browser checks
pnpm typecheck       # TypeScript project check
pnpm check           # tests, typecheck, build, and browser checks (CI parity)
pnpm hooks:install   # opt in to the pre-commit hook that runs pnpm check
```

Build and run the production container locally:

```bash
docker buildx build --platform linux/amd64 \
  --build-arg VITE_SITE_URL=https://datadeke.com \
  --build-arg BUILD_SHA="$(git rev-parse HEAD)" \
  -t datadeke:latest --load .
docker run --rm -p 8080:8080 datadeke:latest
```

See [Getting Started](docs/getting-started.md) for the full clone-to-sync walkthrough, cache/reset options,
asset handling, and troubleshooting, and [Docker Deployment](docs/deployment.md) for the image contract,
build arguments, runtime port and healthcheck, data refresh, and production homelab deployment.

## Local checks and CI

Run the same aggregate check locally before opening a pull request:

```bash
pnpm check
```

`pnpm check` runs `pnpm test`, `pnpm typecheck`, `pnpm build`, and `playwright test` in that order and fails on
the first red check. Browser checks temporarily seed fixtures into `public/data` and restore any existing local
snapshot afterward. GitHub Actions runs the same command in [`.github/workflows/ci.yml`](.github/workflows/ci.yml)
on every pull request and on pushes to `main`. CI installs dependencies with `pnpm install --frozen-lockfile`,
uses Node.js 22.22.2 from `.nvmrc`, uses the pnpm version pinned in `package.json` (`pnpm@12.18.0`), and
installs Playwright Chromium with system dependencies before running checks. A separate `docker` job builds
the production image with a non-production test origin (`VITE_SITE_URL=https://datadeke.example`) and runs
`scripts/docker-smoke.sh` against the container's HTTP contract.

After CI succeeds on `main`, [`.github/workflows/release.yml`](.github/workflows/release.yml) builds,
smoke-tests, and publishes an immutable GHCR production image, then dispatches the deploy to `homelab-infra`,
which pulls the image into CT 112, verifies `/healthz` and `/release.json`, and commits the Compose pin back
to `homelab-infra`. PRs and non-`main` pushes never publish or dispatch. Cross-repo setup requires the
`HOMELAB_INFRA_DISPATCH_TOKEN` secret (fine-grained PAT scoped only to `homelab-infra`; rotate before expiry)
and a public-read `ghcr.io/lorenzomtz/datadeke` package. See
[Docker Deployment](docs/deployment.md#release-images-and-ghcr) for the image tag contract, required GHCR
package visibility and dispatch secret, release serialization, host deploy prerequisites, rotation
reminders, and manual fallback.

To run the browser smoke checks on their own, install Chromium once and run the suite:

```bash
pnpm browser:install
pnpm test:browser
```

`pnpm test:browser` builds production output and runs Playwright Chromium against the app and the committed
design-system preview (`design-system.html`) at phone, tablet, laptop, and desktop widths. It checks
document-level horizontal overflow, mobile and desktop navigation coverage, `DataTable` secondary-column
collapse (`≤680 px`; Standings tables below 760 px), visible `:focus-visible` outlines, reduced-motion
spinner behavior, console errors, the Team switcher and Model selector keyboard/touch behavior, all 32
teams across team Pages, provider and capability/attribution matrix states, active-model persistence and
comparison, loading/error/retry states, and automated axe accessibility scans with no serious or critical
violations.

The pre-commit hook is opt-in. Run `pnpm hooks:install` once per clone to point Git at `.githooks/`; the
`pre-commit` hook then runs `pnpm check` before each commit. You can bypass it for a work-in-progress commit
with `git commit --no-verify`.

## Public model providers

DataDeke’s set is intentionally limited to free, non-paid Public model providers with documented access
paths. Paid or subscription-gated providers, unapproved scraping, and credential sharing are out of scope.

| Provider | Access tier | Local setup | Capabilities | Required attribution |
| --- | --- | --- | --- | --- |
| [MoneyPuck](https://moneypuck.com/) | `public-download` | None; default model | Full shot-level, team, skater, goalie, game log, situation, period splits | `xG data: MoneyPuck.com` |
| [Natural Stat Trick](https://www.naturalstattrick.com/) | `key-required` | Approved free key via `NATURALSTATTRICK_KEY` or key file | Aggregate team/skater/goalie, game log, situation; no shot-level or period splits | `Natural Stat Trick (naturalstattrick.com)` |
| [onice.dev](https://onice.dev/) | `key-required` | Free API key via `ONICE_API_KEY` or key file | Aggregate team/skater/goalie, game log, situation; no shot-level or period splits | `Data: onice.dev` |
| [Puck Nightly](https://pucknightly.com/) | `public-download` | None | Full shot-level, team, skater, goalie, game log, situation, period splits | `Source: Puck Nightly (pucknightly.com)` |

Provider access rules, limits, terms, key handling, missing-key guidance, and issue-reporting steps are in
[Provider Setup](docs/providers.md). Provider metadata, methodology/terms links, access tiers, coverage, and
Capability flags live in the Provider registry (`src/lib/providerRegistry.mjs`, typed by
`src/lib/providerRegistry.d.mts` and exposed through `src/lib/modelRegistry.ts`). Provider status is resolved
from local configuration and credential availability; adapter implementation details and the full pipeline
contract are in [League Data Pipeline](docs/data-pipeline.md).

DataDeke is independent and is not affiliated with or endorsed by these providers. Provider names and marks
belong to their respective owners.

## Architecture and Pages

DataDeke is a client-side React SPA built with Vite and TypeScript. `pnpm data` caches NHL API responses,
runs configured provider adapters, validates the canonical snapshot, and writes a Published snapshot of
immutable JSON slices; the SPA pins the `current.json` pointer per session and fetches only the slices a
Page needs, from `https://data.datadeke.com` in production. Provider records stay isolated by provider and carry `providerId`,
`modelVersion`, `syncedAt`, and `attribution`; Capability flags drive UI availability and labels through the
normalized contract. The Team switcher derives its xG-share badge transparently as `xG for ÷ (xG for + xG against)`
from the active provider's team xG values and labels that value as derived with provider credit. The
pure derived-analytics layer in `src/lib/derivedAnalytics.ts` computes team, skater, goalie, game-log,
period-split, shot, and all-32-team league-average metrics with `provider` / `derived` / `unavailable`
provenance and provider model metadata on every result. See [Derived Analytics and Provenance](docs/derived-analytics.md)
for formulas and assumptions, and [Architecture](docs/architecture.md) for data flow, provenance rules,
visualization responsibilities, and Model Hub behavior.

| Page | Route | Current state | Details |
| --- | --- | --- | --- |
| Overview | `#/overview` | Live team Overview | Team header/KPIs, expected-goals trend chart, finishing leaders, shot-map xG density preview, goaltending (GSAx) card, and recent-form card |
| Shot Lab | `#/shot-lab` | Live filter, shot summary, period chart, top shooters, shot-map, heat-map, and shot log workspace | Perspective, situation, period, shooter search, view modes (Shots / xG heat / Both), zoom controls (0.75×–4× in 0.25× steps), reset/attempt count, page-level capability state, a live Shot Summary panel (Attempts, Shots on goal, Goals, Expected goals, Goals − xG, Shooting %, Average distance, High-danger attempts) with perspective chip, zero-attempt dashes/note, and shared definitions, an interactive D3 offensive-zone rink shot map with xG-sized outcome markers, missing-xG handling, viewport-clamped keyboard/touch tooltips, screen-reader shot summary, legend, and provider attribution, a d3-hexbin xG heat map with thinning, quantile colour ceiling, combined reduced-opacity overlay, Low/High legend, and bin tooltips, an Observable Plot expected-goals-by-period chart, a top-shooters panel, and a shot log with attribution |
| Players | `#/players` | Live finishing scatter, player card with mini shot map, and league-wide skater leaderboard | League-wide finishing scatter, player card with mini shot map, and bounded leaderboard with shared selection across Overview and Players |
| Standings | `#/standings` | Live league pace map, insights rail, and conference standings tables | Observable Plot pace map, plain-language leaders and East/West cut lines, and accessible Eastern/Western tables |
| Model Hub | `#/models` | Live selector, provider cards, capability matrix, comparison, and formula reference | Active-model selector, provider cards with setup guidance, Capability matrix, side-by-side comparison, derived-analytics formula table, provenance labels, and active-model attribution |

Every Page route is shareable, resolves metadata as `{Page} · DataDeke`, and keeps all 32 NHL teams in
scope. The top-bar Team switcher lists every club grouped by conference/division, supports name/common
name/abbreviation search, shows current record and points, and adds xG-share badges when the active provider
has team values. The selected team persists in `?team=<ABBR>` and `localStorage` and drives Overview and
Shot Lab, and Players; Standings stays league-wide. When the active provider lacks a Capability, the affected Page shows
an unavailable state instead of substituting another provider’s values. Page details are in the
[Page map](docs/architecture.md#page-map).

## Documentation

- [Getting Started](docs/getting-started.md) — clone, run, sync, cache reset, assets, troubleshooting.
- [Docker Deployment](docs/deployment.md) — production image, build arguments, port and healthcheck, cache/compression, data refresh, homelab LXC/Cloudflare deployment.
- [Provider Setup](docs/providers.md) — provider matrix, local configuration, access rules, attribution, key handling, data issues.
- [Architecture](docs/architecture.md) — SPA structure, data flow, Provider registry, Capability gating, provenance, Page map, visualization and Model Hub responsibilities.
- [League Data Pipeline](docs/data-pipeline.md) — sync configuration, refresh modes, canonical entities, validation, adapter contract, delivered files.
- [Derived Analytics and Provenance](docs/derived-analytics.md) — transparent formulas, provenance labels, input fields, capability gating, league averages, goalie GSAx.
- [Design System](docs/design-system.md) — Glacier tokens, shared UI primitives, state patterns, accessibility.
- [Contributing Guide](CONTRIBUTING.md) — workflow, checks, coding standards, and adding a provider adapter.
- [GLOSSARY.md](GLOSSARY.md) — domain language used across the codebase and docs.

## Brand and metadata

- **Name:** DataDeke
- **Tagline:** Hockey Visualizations
- **Short description:** An independent hockey analytics workspace for exploring public expected-goals models
  across all 32 NHL teams.
- **Wordmark:** `Data` (ink `#132629` or white) + `Deke` (deep teal `#006B6E` on light surfaces, mint
  `#74E5DC` on dark surfaces), set in Barlow Condensed.
- **Mark:** A deep teal tile (`#1A4447` → `#0B2022`) with a mint-teal deke route (`#46D9CB`) around a pale
  aqua possession node (`#A5E3E2`), starting at an ice-white puck and ending at a teal puck. The same artwork
  powers the app favicon and OG image.
- **Palette — Glacier:** canvas `#F1F5F4`, surface `#FFFFFF`, ink `#132629`, deep ink `#1F3D41`, slate
  `#405B60`, muted `#587176`, accent `#0B8A8C`, deep accent `#006B6E`, bright accent `#6FE3D8`, soft accent
  `#DFF3F0`, brand tile `#1A4447` → `#0B2022`.
- **Character:** teal, graphite, and rink ice — crisp, editorial, and cold-weather clean. The palette is
  locked in and defined once as tokens in `src/styles/tokens.css`; there is no runtime theme switcher.

### Page title convention

Document titles follow **`{Page} · DataDeke`**. Pages are defined in the Page catalog in
`src/lib/pageMeta.ts` (`Overview`, `Shot Lab`, `Players`, `Standings`, `Model Hub`); resolve Page metadata
through `getPageMetadata()` so titles, the description fallback, and social metadata stay consistent when
routing changes.

### Metadata locations

- `src/lib/pageMeta.ts` — Site metadata, the Page catalog, `getPageMetadata()`, and
  `resolveMetadataPlaceholders()` used by the Vite HTML transform.
- `src/lib/documentMeta.ts` — runtime adapter that applies Page-scoped title, description, Open Graph, and
  Twitter text.
- `index.html` — structured document markup and `%DD_*%` metadata placeholders, including theme colour,
  favicon, and web manifest links.
- `public/favicon.svg`, `public/og-image.png`, `public/site.webmanifest` — static brand/install assets.
- `src/components/Brand.tsx` — inline `BrandMark` and `Brand` components.
- `src/content/providers.ts` — normalized Public model provider metadata used by Pages.
- `docs/design-system.md` — design tokens, shared primitives, state patterns, and accessibility rules.

Set `VITE_SITE_URL` (see `.env.example`) to the production origin before building; the Vite HTML transform
resolves `%DD_*%` placeholders (including `og:url`, `og:image`, and `twitter:image`) from the metadata module
and fails the build on unknown placeholders. When unset, local builds fall back to `http://localhost:5173`.

## Project structure

```text
.
├── .dockerignore                     # keeps tests, caches, docs, env, and keys out of the image build context
├── .github/
│   ├── pull_request_template.md      # issue-linked PR body (Summary, Evidence, Merge Danger)
│   ├── scripts/issue-resolution.mjs  # comment on linked issues after merge (+ test)
│   └── workflows/
│       ├── ci.yml                    # pull-request/main check gate (pnpm check + Docker build/smoke)
│       ├── release.yml               # main CI success → smoke test → GHCR immutable push → homelab dispatch
│       └── issue-resolution.yml
├── .githooks/pre-commit              # opt-in hook running pnpm check
├── .nvmrc                            # pinned Node.js version (22.22.2)
├── .npmrc                            # engine-strict install guard
├── CODING_STANDARDS.md               # review-only judgement calls
├── CONTRIBUTING.md                   # workflow, standards, adding provider adapters
├── Dockerfile                        # Node 22.22.2/pnpm 12.18.0 build stage + non-root nginx runtime stage
├── design-system.html                # committed design-system preview entry for browser smoke checks
├── docker/
│   └── default.conf.template         # port, cache, compression, MIME, and healthcheck nginx config
├── docs/
│   ├── agents/                       # issue tracker, triage labels, domain docs guidance
│   ├── architecture.md               # app/data flow, registry, provenance, Page map
│   ├── data-pipeline.md              # sync config, schema, adapter contract, validation
│   ├── deployment.md                 # Docker build/run contract, data refresh, homelab production deployment
│   ├── derived-analytics.md          # derived formulas, provenance contract, capability gating
│   ├── design-system.md              # Glacier tokens and UI primitives
│   ├── getting-started.md            # clone to running app and synced snapshot
│   └── providers.md                  # provider setup matrix, terms, attribution, key handling
├── e2e/
│   ├── helpers.ts                    # shared Playwright viewport and console-check helpers
│   ├── responsive.spec.ts            # Playwright browser smoke checks at 390/1024/1440 px
│   └── team-switcher.spec.ts         # team menu, keyboard, persistence, and context checks
├── public/
│   ├── data/                         # generated all-32-team split snapshot (manifest, league, teams, players, providers)
│   ├── favicon.svg                   # DataDeke mark / favicon
│   ├── og-image.png                  # social preview image
│   └── site.webmanifest              # install metadata
├── scripts/
│   ├── check-release-json.mjs        # validates image /release.json sha and JSON (+ test)
│   ├── docker-smoke.sh               # container HTTP and image-contract smoke test
│   ├── sync-data.mjs                 # `pnpm data` CLI
│   └── data/                         # config, Provider status, pipeline, cache, NHL client, transform, validate, delivery, tests
│       └── adapters/
│           └── moneypuck.mjs         # MoneyPuck public-download provider adapter (#9)
├── src/
│   ├── App.tsx                       # hash Route state + Page rendering
│   ├── main.tsx                      # React entry
│   ├── components/
│   │   ├── AppShell.tsx              # sidebar, mobile nav, top bar slots, footer
│   │   ├── Brand.tsx                 # BrandMark + Brand wordmark
│   │   └── ui/                       # shared design-system primitives
│   ├── content/providers.ts          # normalized Public model provider metadata from the registry
│   ├── lib/
│   │   ├── documentMeta.ts           # runtime Page-scoped metadata adapter
│   │   ├── modelRegistry.ts          # typed re-export of the Provider registry contract
│   │   ├── pageMeta.ts               # Site metadata, Page catalog, build placeholder resolver
│   │   ├── providerFixtures.mjs/.ts/.d.mts # full, partial, aggregate-only, unconfigured fixtures
│   │   ├── providerRegistry.mjs/.d.mts     # provider metadata, validation, status, Capability labels
│   │   └── router.ts                 # canonical hash Route resolution
│   ├── pages/
│   │   ├── ModelHubPage.tsx          # live Model Hub Page
│   │   ├── OverviewPage.tsx          # live team Overview Page
│   │   ├── PlayersPage.tsx           # live Players Page
│   │   ├── StandingsPage.tsx         # live Standings Page
│   │   └── ShotLabPage.tsx           # live Shot Lab Page
│   ├── preview/
│   │   ├── main.tsx                  # design-system preview entry
│   │   └── DesignSystemPreview.tsx   # shared primitive showcase for browser checks
│   ├── styles/
│   │   ├── entry.ts                  # shared local font and stylesheet imports for app and preview
│   │   ├── tokens.css                # published design tokens
│   │   ├── ui.css                    # shared primitive styles
│   │   └── global.css                # shell and Page layout
│   └── types/data.ts                 # canonical league and provider snapshot contracts
├── .env.example                      # documented local setting placeholders
├── index.html                        # document markup and %DD_*% metadata placeholders
├── package.json
├── playwright.config.ts              # Playwright Chromium preview smoke configuration
├── pnpm-workspace.yaml
├── tsconfig*.json
├── vite.config.ts
└── vitest.config.ts
```

## Roadmap

Work is organized into seven milestones in [GitHub Issues](https://github.com/lorenzomtz/datadeke/issues):

1. **M1 — Platform, Brand & League Data** — **Complete.** Branding (#1), app shell/routing (#2), design
   system (#3), league-wide sync/delivery (#5), Provider registry/config (#8), docs (#7), coding standards
   (#40), CI/check guardrails (#38), responsive browser smoke checks (#39), the league-wide team switcher
   (#4), and the derived-analytics layer (#6).
2. **M2 — Model Hub & Public Providers** — **Complete.** Registry/contract/config (#8), all four
   provider adapters — MoneyPuck (#9), Natural Stat Trick (#10), onice.dev (#11), and Puck Nightly
   (#12) — active-model selection/persistence/Capability gating (#13), Model Hub (#14), and
   cross-model comparison (#15).
3. **M3 — Overview** — **Complete.** Team header/KPIs, expected-goals trend chart, finishing leaders,
   shot-map xG density preview, goaltending (GSAx) card, and recent-form card are live.
4. **M4 — Shot Lab** — **Complete.** Filter/perspective workspace, shooter search, reset behavior,
   attempt count, aggregate-only capability state (#22), the interactive D3 offensive-zone shot map
   with xG-scaled outcome markers, tooltips, and legend (#23), the xG hexbin heat map with Shots /
   xG heat / Both modes, thinning, Low/High legend, and bin tooltips (#24), the Shot Summary panel
   (#25), the expected-goals-by-period chart (#26), top shooters (#27), and the shot log with
   attribution (#28).
5. **M5 — Players** — **Complete.** Finishing scatter and skater dataset (#29), player card with mini
   shot map (#30), and league-wide skater leaderboard (#31) are live.
6. **M6 — Standings & Quality** — **Complete.** League pace map, conference tables, cut-line insights,
   cross-page QA, responsive smoke checks, and automated accessibility checks.
7. **M7 — Release Pipeline** — **Complete.** Release metadata and production smoke checks (#97),
   immutable GHCR publishing from `main`, and homelab dispatch (#98).

See the issue tracker for feature specs, acceptance criteria, dependencies, and attribution requirements.

## Notes

- This repository is independent and not a gambling or projection product.
- Public play-by-play data lacks player and puck tracking, so public xG models cannot see passes, screens,
  rush type, or goalie positioning. Those limits belong in every provider’s methodology summary.
- DataDeke does not train, fit, tune, calibrate, or blend an xG model.
- No provider credentials or access keys should ever be committed. Local environment files, credential
  directories, and `*.key` files are ignored by Git; keep custom credential paths out of version control and
  see [Provider Setup](docs/providers.md#key-handling-and-security).
