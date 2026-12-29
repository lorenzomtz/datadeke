# Getting Started

This guide takes a new contributor from a fresh clone to a running DataDeke workspace and a synced league snapshot. For provider credentials, read [Provider Setup](providers.md); for the pipeline configuration reference, read [League Data Pipeline](data-pipeline.md).

## Requirements

- [Node.js](https://nodejs.org/) 22.22.2 or newer
- [pnpm](https://pnpm.io/) 12 (`packageManager` is pinned in `package.json`)
- Git
- Playwright Chromium for browser smoke checks (`pnpm browser:install` downloads it after `pnpm install`)

Check the installed versions:

```bash
node --version
pnpm --version
```

## Clone and install

```bash
git clone https://github.com/lorenzomtz/datadeke.git
cd datadeke
pnpm install
```

No provider credentials are required just to start the app. Public-download providers need no key; key-required providers stay `unconfigured` until you add a local key.

## Run the app

```bash
pnpm data:fixtures    # seed public/data/ with the deterministic offline fixture snapshot
pnpm dev             # Vite development server at http://localhost:5173
pnpm build           # TypeScript check + production build into dist/
pnpm preview         # preview the production build at http://localhost:4173
pnpm test            # Vitest suite
pnpm test:browser    # seed fixtures, build, and run Playwright responsive smoke checks
pnpm browser:install # one-time Chromium download for browser checks
pnpm typecheck       # TypeScript project build check
pnpm check           # tests, typecheck, fixture seed, build, and browser checks (CI parity)
```

Published snapshot data is not tracked in Git. Run `pnpm data:fixtures` before `pnpm dev` for a deterministic offline snapshot, or run `pnpm data` to build one from the NHL/Provider sources and local cache; the generated `public/data/` directory is gitignored.

Open `http://localhost:5173/`. The default Route normalizes to `#/overview`. Use `#/shot-lab`, `#/players`, `#/standings`, and `#/models` to visit the other Pages; Overview, Shot Lab (filter workspace, Shot Summary, expected-goals-by-period chart, top shooters, interactive D3 offensive-zone shot map, xG hexbin heat map, and shot log), Players (finishing scatter, player card with mini shot map, and league-wide skater leaderboard), Standings (league pace map, insights rail, and Eastern/Western conference tables), and Model Hub are live. The top-bar Team switcher loads all 32 teams from the Published snapshot league slice, supports search, keyboard navigation, and Escape/outside-click close, and persists the selected team in `?team=<ABBR>` and `localStorage`. Overview, Shot Lab, and Players reflect the selected team; Standings stays league-wide.

## Responsive browser checks

The committed Playwright suite verifies the app, the league-wide Team switcher, and the `design-system.html` primitive preview in Chromium at 390 px, 768 px, 1024 px, 1280 px, and 1440 px. It covers document-level horizontal overflow, mobile navigation and desktop sidebar visibility, `DataTable` secondary-column collapse at `≤680 px` (Standings tables below 760 px), visible `:focus-visible` outlines, reduced-motion loading-spinner behavior, console errors, all 32 teams and asset fallbacks, provider/capability/attribution states, active-model persistence and comparison, keyboard/touch flows, loading/error/retry states, and automated axe scans with no serious or critical violations.

Install Chromium once per machine, then run the suite:

```bash
pnpm browser:install
pnpm test:browser
```

`pnpm test:browser` seeds the deterministic fixture snapshot and builds production output before running Playwright; `pnpm check` includes the browser suite after Vitest, typecheck, fixture seeding, and build. CI installs Chromium with system dependencies before running `pnpm check`.

## Configure local settings

Copy the example environment file before adding local settings:

```bash
cp .env.example .env.local
```

`.env.local` and other `.env.*` files are ignored by Git; `.env.example` is the only committed example and contains placeholders only.

- `VITE_SITE_URL` — public origin used for absolute Open Graph and Twitter metadata URLs during a production build. Local builds fall back to `http://localhost:5173`.
- `VITE_DATA_BASE_URL` — base URL of the Published snapshot data host. Local builds fall back to `/data/`; production builds use `https://data.datadeke.com`.
- `DD_*` settings — season, enabled providers, default model, refresh mode, cache/output directories, concurrency, rate limit, and credential paths. See [League Data Pipeline](data-pipeline.md#configuration) for the full table.
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` — server-side-only credentials and bucket for `--publish` and `--rollback`. Never prefix these with `VITE_` or expose them to the client.

Never put credentials in a `VITE_*` variable. Vite exposes `VITE_*` values to the browser bundle. Provider credentials belong only in ignored local environment files or local key files and are read server-side by the data sync command.

## Sync a league snapshot

The league data command is:

```bash
pnpm data
```

It fetches league-wide NHL facts for all 32 teams, runs configured Public model provider adapters, validates the canonical snapshot, and atomically writes a **Published snapshot** to the output directory (`public/data/` by default): a `current.json` pointer plus immutable, view-sized JSON slices under `snapshots/<snapshotId>/`. A failed run writes no partial snapshot.

Publishing uploads the validated snapshot to Cloudflare R2 and flips the live pointer:

```bash
pnpm data --fixtures         # deterministic offline fixture snapshot for dev/tests (no network or keys)
pnpm data --publish          # sync, validate, upload to R2, and flip current.json
pnpm data --rollback <id>    # verify a stored snapshot and repoint current.json to it
```

Check provider configuration first without making network requests:

```bash
pnpm data --status
```

Status output distinguishes `enabled`, `configured`, `unconfigured`, and `disabled` Public model providers and never prints credential values. See [Provider Setup](providers.md) to configure key-required providers.

Useful sync variants:

```bash
pnpm data --season=20262027
pnpm data --providers=moneypuck,onice
pnpm data --enabled-providers=moneypuck,pucknightly
pnpm data --default-model=moneypuck
pnpm data --refresh=force
pnpm data --refresh=offline
pnpm data --cache-dir=.cache/nhl --output-dir=public/data
pnpm data --fixtures
pnpm data --publish
pnpm data --rollback 20261224T184123Z
pnpm data --help
```

With the current foundation, MoneyPuck (#9) is implemented from its listed current-season public downloads and runs as the default provider when enabled. Natural Stat Trick (#10) is implemented as an approved-key aggregate-only adapter on `data.naturalstattrick.com`, onice.dev (#11) is implemented as a free-plan aggregate-only adapter on `onice.dev/api/v1/`, and Puck Nightly (#12) is implemented as a CC BY 4.0 shot-level open-data adapter on `pucknightly.com/api/open`.

### Cache and reset options

Raw NHL responses and provider downloads are cached one file per URL under `.cache/nhl/` by default. Cache entries include ETag, Last-Modified, fetch time, and body; JSON, text/CSV, and binary ZIP responses all support conditional reuse and offline reads.

- `--refresh=auto` (default) sends conditional requests and reuses cached bodies on `304`.
- `--refresh=force` ignores cached validators and overwrites cache entries.
- `--refresh=offline` makes no network requests and fails with an actionable cache-miss error when an entry is missing.
- Reset the raw response cache by deleting `.cache/nhl/` (or the directory passed with `--cache-dir`), then run `pnpm data` again.
- The local output directory (`public/data/` by default) is replaced by an atomic directory swap containing the current pointer and snapshot slices; stale snapshot files are removed. Re-run `pnpm data` to regenerate them. The directory is generated and gitignored, never committed.

## Assets and build output

- Static public assets live in `public/`: branding files (`favicon.svg`, `og-image.png`, `site.webmanifest`). The generated `public/data/` snapshot directory is gitignored and excluded from the Docker image; production loads slices from the data host instead.
- Fonts (Barlow Condensed, DM Sans, JetBrains Mono) are bundled locally through `@fontsource/*` imports in `src/styles/entry.ts`, shared by the app and design-system preview entries; the app does not depend on a remote font CDN.
- Design tokens and primitive styles live in `src/styles/` and `src/components/ui/`; see [Design System](design-system.md).
- Production builds write to `dist/`, which is ignored by Git. Preview a build with `pnpm preview`.
- Vite’s HTML transform resolves `%DD_*%` metadata placeholders from `src/lib/pageMeta.ts` at build time. Unknown placeholders fail the build.

## Troubleshooting

- **`pnpm data --status` shows a provider as `unconfigured`** — the provider requires a key and none was found. Follow [Provider Setup](providers.md); do not paste keys into logs or issues.
- **`pnpm data` fails with a validation error** — the error lists every actionable data problem and no output is delivered. Fix or report the data issue; see [Reporting data issues](providers.md#reporting-data-issues).
- **`offline` sync fails with a cache miss** — populate `.cache/nhl/` with an online run (`pnpm data`) or pass a different `--cache-dir`.
- **The app shows a loading/error state for snapshot data** — ensure `pnpm data:fixtures` or `pnpm data` has written `public/data/` for local development, or that the configured data host is reachable.
- **A publish or rollback fails on credentials** — set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET` in `.env.local` or the process environment; the CLI reports which value is missing without printing secrets.
- **Port already in use** — stop the other process or pass Vite’s `--port` option to `pnpm dev`/`pnpm preview`.
- **Browser checks cannot find Chromium** — run `pnpm browser:install` once; on Linux CI, use `pnpm exec playwright install --with-deps chromium` so system dependencies are installed too.
- **Build metadata points at localhost** — set `VITE_SITE_URL` in `.env.local` or the build environment before `pnpm build`.

## Next steps

- [Provider Setup](providers.md) — access tiers, local configuration, attribution, terms, and key handling.
- [Docker Deployment](deployment.md) — production image build/run, port and healthcheck, cache/compression, data refresh, homelab production deployment.
- [Architecture](architecture.md) — data flow, Provider registry, Capability gating, provenance, visualization responsibilities, and Page map.
- [Derived Analytics and Provenance](derived-analytics.md) — formula reference, provenance labels, missing-data behavior, league averages, and goalie GSAx.
- [League Data Pipeline](data-pipeline.md) — full configuration and pipeline reference.
- [Contributing Guide](../CONTRIBUTING.md) — workflow and how to add a provider adapter.
